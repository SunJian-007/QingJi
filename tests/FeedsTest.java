package cn.qingji.portfolio;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.IOException;
import java.time.LocalDateTime;

public final class FeedsTest {
    private static final LocalDateTime AFTER_CLOSE = LocalDateTime.of(2026, 10, 22, 17, 0);
    private static final String CODE = "900001";

    private static void check(boolean condition, String detail) {
        if (!condition) throw new AssertionError(detail);
    }

    private static JSONObject direct(String code, String time) throws Exception {
        return new JSONObject().put("FCODE", code).put("NAV", 1.25).put("PDATE", "2026-10-21")
                .put("GSZ", 1.275).put("GSZZL", 2).put("GZTIME", "2026-10-22 " + time);
    }

    private static JSONObject batch(JSONArray records, LocalDateTime now) throws Exception {
        return Feeds.parseBatch(new JSONObject().put("success", true).put("errorCode", 0)
                .put("data", records), CODE + ",900002", now);
    }

    private static void testDirect() throws Exception {
        StringBuilder full = new StringBuilder(CODE);
        for (int i = 0; i < 19; i++) full.append(',').append(100000 + i);
        check(Feeds.validBatch(full.toString()) && Feeds.validBatch(CODE), "1 to 20 codes");
        check(!Feeds.validBatch(full + ",999999"), "maximum 20 codes");
        for (String bad : new String[]{null, "", ",", "12345", "900001,", "900001&x=1", "900001,900002 "})
            check(!Feeds.validBatch(bad), "invalid query");
        JSONArray records = new JSONArray()
                .put(direct(CODE, "15:00")).put(direct(CODE, "09:30").put("GSZ", 1.25).put("GSZZL", 0))
                .put(direct("900002", "15:00").put("GSZZL", JSONObject.NULL))
                .put(direct("900003", "15:00"));
        JSONObject quotes = batch(records, AFTER_CLOSE);
        check(quotes.length() == 1 && quotes.has(CODE), "missing values and unsolicited codes");
        JSONObject first = quotes.getJSONObject(CODE);
        check(first.getDouble("pct") == 2 && first.getDouble("nav") == 1.275, "percentage units");
        check(first.getDouble("base") == 1.25 && first.getString("baseDate").equals("2026-10-21"), "base");
        check(first.getString("time").equals("2026-10-22 15:00"), "newest wins");
        check(batch(records, AFTER_CLOSE.withHour(11)).getJSONObject(CODE).getDouble("pct") == 0,
                "skip future point and retain true zero");
        for (JSONObject bad : new JSONObject[]{
                direct(CODE, "08:30"), direct(CODE, "12:30"), direct(CODE, "16:03"),
                direct(CODE, "10:60"), direct(CODE, "14:00").put("GZTIME", "2026-10-21 14:00"),
                direct(CODE, "14:00").put("GZTIME", "2026-10-22 14:00:01oops"),
                direct(CODE, "14:00").put("PDATE", "2026-10-22"),
                direct(CODE, "14:00").put("PDATE", "2026-09-30"),
                direct(CODE, "14:00").put("PDATE", "2026-09-31"),
                direct(CODE, "14:00").put("GSZ", JSONObject.NULL),
                direct(CODE, "14:00").put("GSZ", 12.75),
                direct(CODE, "14:00").put("NAV", -1)}) {
            check(batch(new JSONArray().put(bad), AFTER_CLOSE).length() == 0, "reject invalid quote " + bad);
        }
        check(batch(new JSONArray().put(direct(CODE, "15:30")), AFTER_CLOSE).has(CODE), "later direct fixing");
        try {
            Feeds.parseBatch(new JSONObject().put("success", false), CODE, AFTER_CLOSE);
            throw new AssertionError("bad status");
        } catch (IOException expected) {}
    }

    private static JSONObject point(String time, double pct) throws Exception {
        return new JSONObject().put("symbol", CODE).put("pre_date", "2026-10-22")
                .put("min_time", time).put("nav_pct", String.valueOf(pct)).put("nav2_pct", -10)
                .put("growthrate", pct / 100).put("pre_nav", 1.25 * (1 + pct / 100));
    }

    private static JSONObject pulse(JSONObject data, LocalDateTime now) throws Exception {
        JSONObject result = new JSONObject().put("status", new JSONObject().put("code", 0)).put("data", data);
        return Feeds.parsePulse(new JSONObject().put("result", result), CODE, now);
    }

    private static void testPulse() throws Exception {
        JSONArray points = new JSONArray()
                .put(point("16:02:00", -2)).put(point("15:00:01", 9)).put(point("15:00:00", -1.125))
                .put(point("11:30:00", 0)).put(point("11:30:00", 0.1))
                .put(point("09:27:00", 0.5)).put(point("12:00:00", 1))
                .put(point("14:30:00", 8).put("symbol", "900002"))
                .put(point("14:31:00", 8).put("pre_date", "2026-10-21"))
                .put(point("14:32:00", 8).put("nav_pct", JSONObject.NULL))
                .put(point("14:33:00", 8).put("pre_nav", 8))
                .put(point("14:34:00", 110));
        JSONObject data = new JSONObject().put("worth_date", "20261021").put("worth", "1.2500")
                .put("networth", points).put("index", new JSONArray().put(point("15:00:00", -12)));
        JSONObject quote = pulse(data, AFTER_CLOSE);
        check(quote.getDouble("pct") == -1.125, "use only nav_pct");
        check(quote.getString("time").equals("2026-10-22 15:00"), "ignore post-close samples");
        check(quote.getString("baseDate").equals("2026-10-21"), "normalize date");
        JSONArray series = quote.getJSONArray("points");
        check(series.length() == 3 && series.getJSONObject(0).getString("time").equals("09:27"),
                "only eligible points, ordered and unique");
        check(pulse(data, AFTER_CLOSE.withHour(14)).getDouble("pct") == 0.1, "no lookahead");
        check(pulse(data, AFTER_CLOSE.withHour(8)) == null, "before open");
        check(pulse(data, AFTER_CLOSE.plusDays(1)) == null, "no stale estimates");
        check(pulse(data.put("worth_date", "20261022"), AFTER_CLOSE) == null, "already official");
    }

    private static void live() throws Exception {
        // Off hours or after publication the feeds may legitimately have no pending estimates.
        JSONObject batch = Feeds.batch("015795,161725,002207");
        JSONObject pulse = Feeds.pulse("002207");
        System.out.println("Direct valid quotes: " + batch);
        System.out.println(pulse == null ? "No intraday points" : "Pulse at " + pulse.getString("time")
                + ", rate " + pulse.getDouble("pct") + ", points " + pulse.getJSONArray("points").length());
    }

    public static void main(String[] args) throws Exception {
        testDirect();
        testPulse();
        if (args.length > 0 && "--live".equals(args[0])) live();
        System.out.println("Feed tests passed");
    }
}
