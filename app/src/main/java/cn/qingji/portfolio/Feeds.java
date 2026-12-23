package cn.qingji.portfolio;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

/** Untrusted quote feeds. Times use Beijing time, rates use percentage points. */
final class Feeds {
    static final String BATCH_PATH = "/mm/newCore/FundValuationLast";
    static final String PULSE_PATH = "/fundInfo/api/openapi.php/FdFundService.getEstimateNetworthPic";
    private static final String FIELDS = "FCODE,GSZZL,GZTIME,GSZ,NAV,PDATE";
    private static final LocalTime OPEN = LocalTime.of(9, 25);
    private static final LocalTime BREAK = LocalTime.of(11, 30);
    private static final LocalTime RESUME = LocalTime.of(13, 0);
    private static final LocalTime CLOSE = LocalTime.of(15, 0);

    private Feeds() {}

    static boolean validBatch(String codes) {
        return codes != null && codes.length() <= 139 && codes.matches("[0-9]{6}(,[0-9]{6}){0,19}");
    }

    static JSONObject batch(String codes) throws IOException, JSONException {
        if (!validBatch(codes)) throw new IOException("基金代码列表无效");
        String query = BATCH_PATH + "?FCODES=" + codes + "&FIELDS=" + FIELDS;
        try {
            return fetchBatch("https://fundcomapi.tiantianfunds.com" + query, codes);
        } catch (IOException | JSONException unavailable) {
            // Same feed, alternate host. A normal null estimate does not warrant another request.
            return fetchBatch("https://fundcomapi.eastmoney.com" + query, codes);
        }
    }

    private static JSONObject fetchBatch(String url, String codes) throws IOException, JSONException {
        JSONObject response = new JSONObject(Market.get(url, "UTF-8"));
        return parseBatch(response, codes, LocalDateTime.now(Market.BEIJING));
    }

    static JSONObject parseBatch(JSONObject response, String codes, LocalDateTime now)
            throws IOException, JSONException {
        if (!response.optBoolean("success") || response.optInt("errorCode", -1) != 0)
            throw new IOException("暂未取得批量估值");
        JSONArray records = response.getJSONArray("data");
        Set<String> requested = new HashSet<>(Arrays.asList(codes.split(",")));
        JSONObject result = new JSONObject();
        for (int i = 0; i < records.length(); i++) {
            JSONObject item = records.optJSONObject(i);
            if (item == null) continue;
            String code = item.optString("FCODE");
            if (!requested.contains(code)) continue;
            String stamp = item.optString("GZTIME");
            if (!stamp.startsWith(now.toLocalDate() + " ") || !inSession(stamp.substring(11), now, true))
                continue;
            double base = item.optDouble("NAV", Double.NaN);
            String date = item.optString("PDATE");
            double nav = item.optDouble("GSZ", Double.NaN);
            double pct = item.optDouble("GSZZL", Double.NaN);
            if (!validBase(base, date, now) || !consistent(nav, base, pct)) continue;
            stamp = stamp.substring(0, 16);
            JSONObject previous = result.optJSONObject(code);
            if (previous != null && previous.optString("time").compareTo(stamp) >= 0) continue;
            result.put(code, new JSONObject().put("code", code).put("time", stamp)
                    .put("pct", pct).put("nav", nav).put("base", base).put("baseDate", date));
        }
        return result;
    }

    static JSONObject pulse(String code) throws IOException, JSONException {
        if (code == null || !code.matches("[0-9]{6}")) throw new IOException("基金代码无效");
        String url = "https://stock.finance.sina.com.cn" + PULSE_PATH + "?symbol=" + code;
        JSONObject response = new JSONObject(Market.get(url, "UTF-8"));
        return parsePulse(response, code, LocalDateTime.now(Market.BEIJING));
    }

    static JSONObject parsePulse(JSONObject response, String code, LocalDateTime now)
            throws IOException, JSONException {
        JSONObject envelope = response.getJSONObject("result");
        if (envelope.getJSONObject("status").optInt("code", -1) != 0)
            throw new IOException("暂未取得分时参考");
        JSONObject data = envelope.optJSONObject("data");
        if (data == null) return null;
        JSONArray records = data.optJSONArray("networth");
        if (records == null) return null;
        String date;
        try {
            date = LocalDate.parse(data.optString("worth_date"), DateTimeFormatter.BASIC_ISO_DATE).toString();
        } catch (DateTimeParseException invalid) {
            return null;
        }
        double base = data.optDouble("worth", Double.NaN);
        if (!validBase(base, date, now)) return null;
        // networth.nav_pct is the reported positions' reference return. Do not use
        // the comparison indices, the alternate nav2_pct or observations after close.
        String today = now.toLocalDate().toString();
        TreeMap<String, Double> series = new TreeMap<>();
        for (int i = 0; i < records.length(); i++) {
            JSONObject point = records.optJSONObject(i);
            if (point == null || !code.equals(point.optString("symbol")) ||
                    !today.equals(point.optString("pre_date"))) continue;
            String time = point.optString("min_time");
            if (!inSession(time, now, false)) continue;
            double pct = point.optDouble("nav_pct", Double.NaN);
            if (!validRate(pct) || (!point.isNull("pre_nav") &&
                    !consistent(point.optDouble("pre_nav", Double.NaN), base, pct))) continue;
            series.put(time.substring(0,5), pct);
        }
        if (series.isEmpty()) return null;
        JSONArray points = new JSONArray();
        for (Map.Entry<String, Double> point : series.entrySet()) {
            points.put(new JSONObject().put("time", point.getKey()).put("pct", point.getValue()));
        }
        return new JSONObject().put("code", code).put("base", base).put("baseDate", date)
                .put("time", today + " " + series.lastKey()).put("pct", series.lastEntry().getValue())
                .put("points", points);
    }

    private static boolean validBase(double base, String date, LocalDateTime now) {
        if (!(base > 0 && base < 1_000_000) || date.length() != 10) return false;
        LocalDate today = now.toLocalDate();
        try {
            LocalDate prior = LocalDate.parse(date);
            // Some feeds replace the base with today's official NAV after publication.
            // Allow a long holiday gap. Sources also checks the trading-day calendar.
            return prior.isBefore(today) && !prior.isBefore(today.minusDays(12));
        } catch (DateTimeParseException invalid) {
            return false;
        }
    }

    private static boolean validRate(double pct) {
        return pct > -100 && pct < 100;
    }

    private static boolean consistent(double nav, double base, double pct) {
        // Allow for rounded NAV (4 decimals) and return (2 decimals).
        return validRate(pct) && nav > 0 && nav < 1_000_000 &&
                Math.abs(nav - base * (1 + pct / 100)) <= 0.00011 + base * 0.00006;
    }

    private static boolean inSession(String text, LocalDateTime now, boolean direct) {
        if (text.length() != 5 && text.length() != 8) return false;
        try {
            LocalTime time = LocalTime.parse(text);
            if (time.isAfter(now.toLocalTime()) || time.isBefore(OPEN)) return false;
            // Some funds (e.g. gold funds) publish a direct closing estimate at 15:30.
            if (direct && time.equals(LocalTime.of(15, 30))) return true;
            return !time.isAfter(CLOSE) && (!time.isAfter(BREAK) || !time.isBefore(RESUME));
        } catch (DateTimeParseException invalid) {
            return false;
        }
    }
}
