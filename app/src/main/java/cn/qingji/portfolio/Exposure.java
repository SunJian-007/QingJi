package cn.qingji.portfolio;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.text.ParsePosition;
import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Reported positions and exchange quotes. All changes and weights are percentages. */
final class Exposure {
    private Exposure() {}

    private static final Pattern SYMBOL = Pattern.compile("(?:(?:sh|sz|bj)[0-9]{6}|hk[0-9]{5})");
    private static final Pattern QUOTE = Pattern.compile("v_([a-z]{2}[0-9]{5,6})=\"([^\"\\r\\n]+)\"");
    private static final String[] BENCHMARKS = {"sh000001", "sz399001", "sz399006"};

    // Both ETF lookups and holdings use the same quarterly report. Never cache its live quotes here.
    private static final Map<String, Report> reports = new LinkedHashMap<>();
    private static final class Report {
        final String body;
        final long created = System.nanoTime();
        Report(String body) { this.body = body; }
    }

    static JSONObject position(String code) throws IOException, JSONException {
        if (code == null || !code.matches("[0-9]{6}")) throw new IOException("基金代码无效");
        Report cached;
        synchronized (reports) { cached = reports.get(code); }
        if (cached != null && System.nanoTime() - cached.created < 3_600_000_000_000L) {
            return new JSONObject(cached.body);
        }
        String body = Market.get("https://fundmobapi.eastmoney.com/FundMNewApi/FundMNInverstPosition"
                + "?FCODE=" + code + "&deviceid=Wap&plat=Wap&product=EFund&version=6.3.8", "UTF-8");
        JSONObject result = new JSONObject(body);
        if (!result.optBoolean("Success") || result.optJSONObject("Datas") == null) {
            throw new IOException("暂时无法获取持仓报告");
        }
        synchronized (reports) {
            reports.put(code, new Report(body));
            if (reports.size() > 64) reports.remove(reports.keySet().iterator().next());
        }
        return result;
    }

    static JSONObject holdings(String code) throws IOException, JSONException {
        JSONObject report = position(code);
        String date = report.optString("Expansion");
        JSONArray stocks = new JSONArray();
        JSONObject result = new JSONObject().put("date", date).put("stocks", stocks);
        if (!validDate(date)) return result.put("date", "");
        JSONArray rows = report.getJSONObject("Datas").optJSONArray("fundStocks");
        if (rows == null) return result;
        Map<String, JSONObject> quoted = new LinkedHashMap<>();
        for (int i = 0; i < rows.length() && stocks.length() < 10; i++) {
            JSONObject row = rows.optJSONObject(i);
            if (row == null) continue;
            String id = row.optString("GPDM").trim();
            String name = row.optString("GPJC").trim();
            double weight = row.optDouble("JZBL", Double.NaN);
            if (!id.matches("[A-Z0-9.\\-]{1,16}") || !validName(name) || !(weight > 0 && weight <= 100)) continue;
            JSONObject stock = new JSONObject().put("code", id).put("name", name).put("weight", weight);
            double change = row.optDouble("PCTNVCHG", Double.NaN);
            if (Math.abs(change) <= 100) stock.put("change", change);
            String type = row.optString("PCTNVCHGTYPE");
            if (type.matches("新增|增持|减持|不变|持平")) stock.put("changeType", type);
            stocks.put(stock);
            String exchange = row.optString("NEWTEXCH");
            if ("116".equals(exchange) && id.matches("[0-9]{5}")) quoted.put("hk" + id, stock);
            if (id.matches("[0-9]{6}")) {
                if ("1".equals(exchange)) quoted.put("sh" + id, stock);
                if ("0".equals(exchange)) quoted.put((id.startsWith("92") ? "bj" : "sz") + id, stock);
            }
        }
        try {
            Map<String, JSONObject> latest = quotes(quoted.keySet());
            for (String key : quoted.keySet()) {
                JSONObject q = latest.get(key);
                if (q != null) quoted.get(key).put("pct", q.getDouble("pct")).put("quoteTime", q.getString("quoteTime"));
            }
        } catch (IOException unavailable) {
            // A quotation outage must not hide the dated holdings or imply a zero move.
        }
        return result;
    }

    static JSONArray indices() throws IOException, JSONException {
        Map<String, JSONObject> latest = quotes(Arrays.asList(BENCHMARKS));
        JSONArray result = new JSONArray();
        for (String id : BENCHMARKS) if (latest.containsKey(id)) result.put(latest.get(id));
        if (result.length() == 0) throw new IOException("暂时无法获取指数行情");
        return result;
    }

    static JSONObject ticker(String symbol) throws IOException, JSONException {
        JSONObject quote = quotes(Arrays.asList(symbol)).get(symbol);
        return quote != null ? quote : new JSONObject();
    }

    private static Map<String, JSONObject> quotes(Iterable<String> symbols) throws IOException, JSONException {
        StringBuilder list = new StringBuilder();
        for (String symbol : symbols) {
            if (symbol == null || !SYMBOL.matcher(symbol).matches()) continue;
            if (list.length() > 0) list.append(',');
            list.append(symbol);
        }
        if (list.length() == 0) return new LinkedHashMap<>();
        return parseQuotes(Market.get("https://qt.gtimg.cn/q=" + list, "GBK"));
    }

    static Map<String, JSONObject> parseQuotes(String text) throws JSONException {
        Map<String, JSONObject> result = new LinkedHashMap<>();
        Matcher matcher = QUOTE.matcher(text);
        while (matcher.find()) {
            String symbol = matcher.group(1);
            String[] fields = matcher.group(2).split("~", 34);
            if (fields.length < 33 || !symbol.substring(2).equals(fields[2]) || !validName(fields[1])) continue;
            String timestamp = fields[30].replace("/", "").replace(" ", "").replace(":", "");
            if (!timestamp.matches("[0-9]{8}([01][0-9]|2[0-3])[0-5][0-9][0-5][0-9]")) continue;
            String date = isoDate(timestamp);
            double price = number(fields[3]);
            double previous = number(fields[4]);
            double pct = number(fields[32]);
            if (!validDate(date) || !(price > 0 && previous > 0 && pct >= -100 && pct < 10000)
                    || Math.abs((price / previous - 1) * 100 - pct) > 0.1) continue;
            result.put(symbol, new JSONObject().put("name", fields[1]).put("code", fields[2])
                    .put("price", price).put("pct", pct)
                    .put("quoteTime", date + " " + timestamp.substring(8, 10) + ":" + timestamp.substring(10, 12)));
        }
        return result;
    }

    static JSONObject index(String code, String name) throws IOException, JSONException {
        String symbol = Market.indexSymbol(code);
        if (symbol == null || !symbol.matches("(?:sz|sh)[0-9]{6}")) return new JSONObject().put("points", new JSONArray());
        String body = Market.get("https://web.ifzq.gtimg.cn/appstock/app/minute/query?code=" + symbol, "UTF-8");
        return parseMinutes(symbol, new JSONObject(body).getJSONObject("data").getJSONObject(symbol));
    }

    static JSONObject parseMinutes(String symbol, JSONObject block) throws JSONException {
        JSONArray points = new JSONArray();
        JSONObject result = new JSONObject().put("points", points);
        JSONObject series = block.getJSONObject("data");
        JSONArray rows = series.getJSONArray("data");
        JSONArray quote = block.getJSONObject("qt").optJSONArray(symbol);
        String date = series.optString("date");
        if (quote == null || !date.matches("[0-9]{8}") || !validDate(isoDate(date))
                || !quote.optString(30).startsWith(date) || !symbol.substring(2).equals(quote.optString(2))
                || !validName(quote.optString(1))) return result;
        double previous = quote.optDouble(4, Double.NaN);
        if (!(previous > 0)) return result;
        int last = 0;
        for (int i = 0; i < rows.length(); i++) {
            String[] parts = rows.optString(i).trim().split("\\s+", 3);
            if (parts.length < 2 || !parts[0].matches("[0-9]{2}[0-5][0-9]")) continue;
            int hhmm = Integer.parseInt(parts[0]);
            if (hhmm <= last || hhmm < 930 || (hhmm > 1130 && hhmm < 1300) || hhmm > 1500) continue;
            double pct = (number(parts[1]) / previous - 1) * 100;
            if (!(pct > -100 && pct < 100)) continue;
            String time = parts[0].substring(0, 2) + ":" + parts[0].substring(2);
            points.put(new JSONObject().put("time", time).put("pct", Math.round(pct * 10000) / 10000.0));
            last = hhmm;
        }
        return result.put("name", quote.getString(1)).put("code", quote.getString(2)).put("date", isoDate(date));
    }

    private static String isoDate(String digits) {
        return digits.substring(0, 4) + "-" + digits.substring(4, 6) + "-" + digits.substring(6, 8);
    }

    private static boolean validDate(String date) {
        if (!date.matches("20[0-9]{2}-[0-9]{2}-[0-9]{2}")) return false;
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        format.setLenient(false);
        format.setTimeZone(TimeZone.getTimeZone("Asia/Shanghai"));
        return format.parse(date, new ParsePosition(0)) != null;
    }

    private static boolean validName(String name) {
        return !name.isEmpty() && name.length() <= 80 && !"null".equals(name) && !"--".equals(name)
                && !name.matches(".*[<>\\p{Cntrl}].*");
    }

    private static double number(String value) {
        try { return Double.parseDouble(value); } catch (NumberFormatException ignored) { return Double.NaN; }
    }
}
