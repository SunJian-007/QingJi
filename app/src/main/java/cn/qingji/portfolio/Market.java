package cn.qingji.portfolio;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.Collections;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Blocking reads for the app's worker threads. All percentage fields use percentage points. */
final class Market {
    private static final String MOBILE = "https://fundmobapi.eastmoney.com/FundMNewApi/";
    private static final String OPTIONS = "&deviceid=Wap&plat=Wap&product=EFund&version=6.3.8";
    private static final String SEARCH = "https://fundsuggest.eastmoney.com/FundSearch/api/FundSearchAPI.ashx?m=1&key=";
    private static final String HISTORY = "https://api.fund.eastmoney.com/f10/lsjz?fundCode=";
    private static final int MAX_BYTES = 512 * 1024;
    // Three years contain fewer than 800 weekdays. The mobile endpoint returns
    // the whole range in one request, unlike the website's short page limit.
    private static final int EXTENDED_ROWS = 800;
    static final ZoneId BEIJING = ZoneId.of("Asia/Shanghai");
    private static final Pattern WEIGHT = Pattern.compile("([0-9]{1,3}(?:[.][0-9]{1,4})?) *[%％]");

    // The benchmark and name change infrequently. Never store live prices in this cache.
    private static final Map<String, Profile> PROFILES = Collections.synchronizedMap(
            new LinkedHashMap<String, Profile>(64, 0.75f, true) {
                @Override protected boolean removeEldestEntry(Map.Entry<String, Profile> entry) {
                    return size() > 96;
                }
            });

    private Market() {}

    static String get(String url, String charsetName) throws IOException {
        URL target = new URL(url);
        String host = target.getHost();
        boolean tencent = host.equals("qt.gtimg.cn") || host.equals("web.ifzq.gtimg.cn");
        boolean eastmoney = host.equals("fundmobapi.eastmoney.com")
                || host.equals("fundsuggest.eastmoney.com") || host.equals("api.fund.eastmoney.com");
        boolean batch = (host.equals("fundcomapi.tiantianfunds.com") || host.equals("fundcomapi.eastmoney.com"))
                && target.getPath().equals(Feeds.BATCH_PATH);
        boolean pulse = host.equals("stock.finance.sina.com.cn") && target.getPath().equals(Feeds.PULSE_PATH);
        if (!target.getProtocol().equals("https") || target.getPort() != -1
                || target.getUserInfo() != null || !(tencent || eastmoney || batch || pulse)) {
            throw new IOException("不支持的行情地址");
        }
        HttpURLConnection connection = (HttpURLConnection) target.openConnection();
        try {
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setConnectTimeout(4500);
            connection.setReadTimeout(4500);
            connection.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android) AppleWebKit/537.36");
            String referer = tencent ? "https://gu.qq.com/" : pulse ? "https://finance.sina.com.cn/"
                    : batch ? "https://h5.1234567.com.cn/" : "https://fund.eastmoney.com/";
            connection.setRequestProperty("Referer", referer);
            if (connection.getResponseCode() != 200) throw new IOException("行情服务暂不可用");
            try (InputStream stream = connection.getInputStream()) {
                ByteArrayOutputStream bytes = new ByteArrayOutputStream(8192);
                byte[] buffer = new byte[8192];
                int count;
                while ((count = stream.read(buffer)) != -1) {
                    if (bytes.size() + count > MAX_BYTES) throw new IOException("行情数据过大");
                    bytes.write(buffer, 0, count);
                }
                String body = bytes.toString(charsetName);
                return body.startsWith("\uFEFF") ? body.substring(1) : body;
            }
        } finally {
            connection.disconnect();
        }
    }

    private static JSONObject json(String url) throws IOException, JSONException {
        JSONObject response = new JSONObject(get(url, "UTF-8"));
        if (response.optInt("ErrCode", -1) != 0) throw new IOException("暂未获取到基金信息");
        return response;
    }

    private static boolean validLabel(String value) {
        return !value.isEmpty() && value.length() <= 100 && !value.equals("null")
                && !value.equals("--") && !value.matches(".*[<>\\p{Cntrl}].*");
    }

    private static boolean supported(String type) {
        // For money-market products DWJZ may mean income per 10,000 units rather than NAV.
        return validLabel(type) && !type.contains("货币") && !type.contains("理财");
    }

    private static JSONArray suggestions(String query) throws IOException, JSONException {
        JSONArray data = json(SEARCH + URLEncoder.encode(query, "UTF-8")).optJSONArray("Datas");
        JSONArray results = new JSONArray();
        if (data == null) return results;
        for (int i = 0; i < data.length() && results.length() < 20; i++) {
            JSONObject item = data.optJSONObject(i);
            if (item == null || item.optInt("CATEGORY") != 700) continue;
            JSONObject info = item.optJSONObject("FundBaseInfo");
            if (info == null) continue;
            String code = info.optString("FCODE");
            String name = info.optString("SHORTNAME");
            String type = info.optString("FTYPE");
            if (!code.matches("[0-9]{6}") || !validLabel(name) || !supported(type)) continue;
            if (query.matches("[0-9]{6}") && !code.equals(query)) continue;
            results.put(new JSONObject().put("code", code).put("name", name).put("type", type));
        }
        return results;
    }

    static JSONArray search(String query) throws IOException, JSONException {
        String key = query == null ? "" : query.trim();
        if (key.isEmpty() || key.length() > 50) return new JSONArray();
        try {
            return suggestions(key);
        } catch (IOException | JSONException unavailable) {
            if (!key.matches("[0-9]{6}")) throw unavailable;
            Profile fund = profile(key);
            return new JSONArray().put(fund.identity());
        }
    }

    // Only parse an explicit index-plus-deposit comparison. Do not apply a mixed-fund
    // benchmark to its holdings or infer allocations for products without a tracked index.
    static double indexWeight(String benchmark) {
        String[] components = benchmark.split("[+＋]");
        if (components.length == 2 && components[1].contains("存款")) {
            Matcher match = WEIGHT.matcher(components[0]);
            if (match.find()) {
                double percent = Double.parseDouble(match.group(1));
                if (percent >= 50 && percent <= 100) return percent / 100;
            }
        }
        return 1;
    }

    private static final class Profile {
        final String code, name, type, symbol, reference;
        final boolean etf;
        final double weight;
        final long validUntil;

        Profile(JSONObject info) throws IOException {
            code = info.optString("FCODE");
            name = info.optString("SHORTNAME");
            type = info.optString("FTYPE");
            if (!supported(type) || !validLabel(name)) throw new IOException("暂不支持此基金");
            String index = info.optString("INDEXCODE");
            String title = info.optString("INDEXNAME");
            String ticker = "";
            boolean viaEtf = false, retry = false;
            if (type.startsWith("指数") && !type.contains("海外") && !type.contains("债券")
                    && !name.contains("QDII")) {
                if (index.matches("399[0-9]{3}")) ticker = "sz" + index;
                else if (index.matches("000[0-9]{3}")) ticker = "sh" + index;
                else if (name.contains("ETF")) {
                    // Some CSI sector indexes have no Tencent ticker. Use only the ETF
                    // actually named by the disclosure, never a similarly named product.
                    String etfCode = code;
                    title = name;
                    if (name.contains("联接")) {
                        etfCode = "";
                        try {
                            JSONObject position = Exposure.position(code).getJSONObject("Datas");
                            etfCode = position.optString("ETFCODE");
                            title = position.optString("ETFSHORTNAME");
                        } catch (IOException | JSONException unavailable) {
                            retry = true;
                        }
                    }
                    if (etfCode.matches("5[0-9]{5}")) ticker = "sh" + etfCode;
                    else if (etfCode.matches("1[56][0-9]{4}")) ticker = "sz" + etfCode;
                    viaEtf = !ticker.isEmpty();
                }
            }
            symbol = ticker;
            reference = validLabel(title) ? title : ticker;
            etf = viaEtf;
            weight = indexWeight(info.optString("BENCH"));
            validUntil = System.currentTimeMillis() + (retry ? 60_000L : 6 * 3_600_000L);
        }

        JSONObject identity() throws JSONException {
            return new JSONObject().put("code", code).put("name", name).put("type", type);
        }
    }

    private static Profile profile(String code) throws IOException, JSONException {
        if (code == null || !code.matches("[0-9]{6}")) throw new IOException("基金代码应为六位数字");
        Profile cached = PROFILES.get(code);
        if (cached != null && cached.validUntil > System.currentTimeMillis()) return cached;
        JSONObject info = json(MOBILE + "FundMNDetailInformation?FCODE=" + code + OPTIONS).optJSONObject("Datas");
        if (info == null || !code.equals(info.optString("FCODE"))) throw new IOException("未找到该基金");
        Profile result = new Profile(info);
        PROFILES.put(code, result);
        return result;
    }

    static String indexSymbol(String code) {
        try {
            return profile(code).symbol;
        } catch (IOException | JSONException unavailable) {
            return "";
        }
    }

    static JSONArray normalizeHistory(JSONArray records) throws JSONException, IOException {
        return normalizeHistory(records, false);
    }

    static JSONArray normalizeHistory(JSONArray records, boolean extended) throws JSONException, IOException {
        JSONArray history = new JSONArray();
        String lastDate = "";
        LocalDate today = LocalDate.now(BEIJING);
        LocalDate cutoff = extended ? today.minusYears(3) : LocalDate.MIN;
        int limit = extended ? EXTENDED_ROWS : 90;
        // Both data sources return the most recent day first.
        for (int i = Math.min(records.length(), limit) - 1; i >= 0; i--) {
            JSONObject record = records.optJSONObject(i);
            if (record == null) continue;
            String date = record.optString("FSRQ");
            double nav = record.optDouble("DWJZ", Double.NaN);
            if (date.length() != 10 || date.compareTo(lastDate) <= 0 || !(nav > 0 && nav < 1_000_000)) continue;
            try {
                LocalDate day = LocalDate.parse(date);
                if (day.isAfter(today) || day.isBefore(cutoff)) continue;
            } catch (DateTimeParseException invalidDate) {
                continue;
            }
            JSONObject row = new JSONObject().put("date", date).put("nav", nav);
            double pct = record.optDouble("JZZZL", Double.NaN);
            if (pct >= -100 && pct < 1_000_000) row.put("pct", pct);
            history.put(row);
            lastDate = date;
        }
        if (history.length() == 0) throw new IOException("这只基金暂无可用净值");
        return history;
    }

    static JSONArray longHistory(String code) throws IOException, JSONException {
        // Validate the code and exclude money-market yields even on a direct
        // history request. The regular quote normally has the profile cached.
        profile(code);
        String page = "&pageIndex=1&pageSize=" + EXTENDED_ROWS;
        JSONObject response = json(MOBILE + "FundMNHisNetList?FCODE=" + code + page + OPTIONS);
        return normalizeHistory(response.getJSONArray("Datas"), true);
    }

    private static JSONArray history(String code) throws IOException, JSONException {
        String page = "&pageIndex=1&pageSize=90";
        try {
            return normalizeHistory(json(MOBILE + "FundMNHisNetList?FCODE=" + code + page + OPTIONS)
                    .getJSONArray("Datas"));
        } catch (IOException | JSONException unavailable) {
            return normalizeHistory(json(HISTORY + code + page).getJSONObject("Data").getJSONArray("LSJZList"));
        }
    }

    // Keep the local benchmark estimate independent of the two external feeds.
    static void applyEstimate(JSONObject result, JSONObject ticker, double weight, String source, Date now)
            throws JSONException {
        String stamp = ticker.optString("quoteTime");
        if (!stamp.matches("[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}")) return;
        LocalDate today = now.toInstant().atZone(BEIJING).toLocalDate();
        String tradingDate = stamp.substring(0, 10);
        String navDate = result.getString("navDate");
        if (!tradingDate.equals(today.toString()) || tradingDate.compareTo(navDate) <= 0
                || navDate.compareTo(today.minusDays(12).toString()) < 0
                || stamp.substring(11).compareTo("09:25") < 0) return;
        double pct = ticker.optDouble("pct", Double.NaN) * weight;
        if (!(pct > -100 && pct < 100)) return;
        String ratio = weight == 1 ? "" : " × " + String.format(Locale.US, "%.2f", weight * 100)
                .replaceFirst("[.]?0+$", "") + "%";
        result.put("referencePct", ticker.getDouble("pct"))
                .put("estimate", result.getDouble("nav") * (1 + pct / 100))
                .put("estimatePct", pct).put("estimateTime", stamp).put("estimateSource", source + ratio);
    }

    static JSONObject quote(String code) throws IOException, JSONException {
        if (code == null || !code.matches("[0-9]{6}")) throw new IOException("基金代码应为六位数字");
        Profile fund;
        JSONObject result;
        try {
            fund = profile(code);
            result = fund.identity();
        } catch (IOException | JSONException unavailable) {
            // The website can still serve the name and NAV if the mobile API is down.
            JSONArray matches = suggestions(code);
            if (matches.length() == 0) throw unavailable;
            result = matches.getJSONObject(0);
            fund = null;
        }

        JSONArray history = history(code);
        JSONObject last = history.getJSONObject(history.length() - 1);
        result.put("history", history).put("nav", last.getDouble("nav")).put("navDate", last.getString("date"));
        if (last.has("pct")) result.put("navPct", last.getDouble("pct"));
        if (history.length() > 1) result.put("prevNav", history.getJSONObject(history.length() - 2).getDouble("nav"));
        if (fund != null && !fund.symbol.isEmpty()) {
            String prefix = fund.etf ? "场内 " : "";
            result.put("indexSymbol", fund.symbol).put("indexName", prefix + fund.reference)
                    .put("referenceType", fund.etf ? "etf" : "index");
            try {
                JSONObject ticker = Exposure.ticker(fund.symbol);
                String source = prefix + ticker.optString("name", fund.reference);
                applyEstimate(result, ticker, fund.weight, source, new Date());
            } catch (IOException | JSONException unavailable) {
                // Reference quotes are optional. A failed quote must not hide published NAV.
            }
        }
        return result;
    }
}
