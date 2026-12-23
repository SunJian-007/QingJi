package cn.qingji.portfolio;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Arrays;
import java.util.Map;

/** Run without arguments for offline parser checks. Add --live to exercise real endpoints. */
public final class ExposureTest {
    private static void check(boolean condition, String label) {
        if (!condition) throw new AssertionError(label);
    }

    public static void main(String[] args) throws Exception {
        String[] fields = new String[33];
        Arrays.fill(fields, "");
        fields[1] = "创业板指";
        fields[2] = "399006";
        fields[3] = "2227.33";
        fields[4] = "2284.84";
        fields[30] = "20261223161412";
        fields[32] = "-2.52";
        String body = "v_sz399006=\"" + String.join("~", fields) + "\";";
        Map<String, JSONObject> parsed = Exposure.parseQuotes(body);
        JSONObject quote = parsed.get("sz399006");
        check(quote.getDouble("pct") == -2.52, "percentage units");
        check(quote.getString("quoteTime").equals("2026-12-23 16:14"), "market timestamp");
        check(Exposure.parseQuotes(body.replace("sz399006", "sz399001")).isEmpty(), "wrong code");
        check(Exposure.parseQuotes(body.replace("20261223", "20260230")).isEmpty(), "bad date");
        check(Exposure.parseQuotes(body.replace("2227.33", "0")).isEmpty(), "missing price");
        check(Exposure.parseQuotes(body.replace("-2.52", "0")).isEmpty(), "inconsistent percentage");
        check(Exposure.parseQuotes("v_pv_none_match=\"1\";").isEmpty(), "no data");

        JSONArray rows = new JSONArray().put("0925 2286.00").put("0930 2284.84")
                .put("0930 2200.00").put("1200 2199.99").put("1301 NaN").put("1500 2227.33");
        JSONObject series = new JSONObject().put("date", "20261223").put("data", rows);
        JSONObject block = new JSONObject().put("data", series)
                .put("qt", new JSONObject().put("sz399006", new JSONArray(Arrays.asList(fields))));
        JSONArray points = Exposure.parseMinutes("sz399006", block).getJSONArray("points");
        check(points.length() == 2, "skip duplicate, after-hours and invalid values");
        check(points.getJSONObject(0).getDouble("pct") == 0, "previous close");
        check(Math.abs(points.getJSONObject(1).getDouble("pct") + 2.52) < 0.005, "closing change");
        series.put("date", "20261222");
        check(Exposure.parseMinutes("sz399006", block).getJSONArray("points").length() == 0, "reject mixed trading dates");
        System.out.println("Exposure parser tests passed");

        if (!Arrays.asList(args).contains("--live")) return;
        JSONArray indices = Exposure.indices();
        System.out.println(indices);
        check(indices.length() == 3, "three indices");
        JSONObject report = Exposure.holdings("015795");
        JSONArray stocks = report.getJSONArray("stocks");
        System.out.println(report);
        check(stocks.length() > 0 && stocks.length() <= 10, "stock count");
        check(stocks.getJSONObject(0).has("quoteTime"), "stock quote timestamp");
        JSONObject index = Exposure.index("015795", "天弘创业板指数增强C");
        JSONArray minutes = index.getJSONArray("points");
        check(index.getString("code").equals("399006") && minutes.length() > 0, "benchmark");
        System.out.println(index.getString("name") + " " + index.getString("date") + " "
                + minutes.length() + " points, last " + minutes.get(minutes.length() - 1));
    }
}
