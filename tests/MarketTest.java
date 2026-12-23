package cn.qingji.portfolio;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.IOException;
import java.text.SimpleDateFormat;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/** JVM checks. Pass --live to exercise the external APIs in addition to deterministic tests. */
public final class MarketTest {
    private static void check(boolean ok, String label) {
        if (!ok) throw new AssertionError(label);
    }

    private static void rejectAddress(String address) throws Exception {
        try {
            Market.get(address, "UTF-8");
            throw new AssertionError("unexpected address allowed");
        } catch (IOException expected) {
            check("不支持的行情地址".equals(expected.getMessage()), "address must fail before network access");
        }
    }

    private static void runLive() throws Exception {
        check(Market.search("天弘创业板").length() > 0, "name search");
        JSONArray exact = Market.search("000001");
        check(exact.length() == 1 && exact.getJSONObject(0).getString("name").contains("华夏"), "code collision");
        check(Market.search("000198").length() == 0, "ignore money-market yield");
        for (String code : new String[] {"015795", "004753", "007339", "001632", "002207"}) {
            JSONObject fund = Market.quote(code);
            check(code.equals(fund.getString("code")) && fund.getDouble("nav") > 0, "NAV " + code);
            check(fund.getJSONArray("history").length() >= 60, "history " + code);
            if (code.equals("015795")) {
                check(fund.getString("indexSymbol").equals("sz399006"), "ChiNext");
                JSONArray series = Market.longHistory(code);
                check(series.length() > 600, "three-year history coverage");
                String first = series.getJSONObject(0).getString("date");
                String previous = "";
                for (int i = 0; i < series.length(); i++) {
                    JSONObject item = series.getJSONObject(i);
                    String date = item.getString("date");
                    check(date.compareTo(previous) > 0 && item.getDouble("nav") > 0, "history order");
                    previous = date;
                }
                check(previous.compareTo(fund.getString("navDate")) >= 0, "extended and recent NAV dates");
                System.out.println("History " + code + ": " + first + " to " + previous + ", " + series.length() + " points");
            }
            if (code.equals("001632")) check(fund.getString("referenceType").equals("etf"), "ETF fallback");
            if (code.equals("002207")) check(!fund.has("indexSymbol"), "active fund");
            fund.remove("history");
            System.out.println(fund);
        }
    }

    public static void main(String[] args) throws Exception {
        rejectAddress("http://qt.gtimg.cn/");
        rejectAddress("https://qt.gtimg.cn.example.com/");
        rejectAddress("https://example.com@qt.gtimg.cn/");
        check(Market.search("   ").length() == 0, "empty query");
        check(Market.indexSymbol("015795&bad").isEmpty(), "invalid code");
        try {
            Market.longHistory("015795&bad");
            throw new AssertionError("invalid history request");
        } catch (IOException expected) {
            check("基金代码应为六位数字".equals(expected.getMessage()), "history code checked before network");
        }

        JSONArray rows = new JSONArray()
                .put(new JSONObject().put("FSRQ", "2020-12-32").put("DWJZ", "1.2345"))
                .put(new JSONObject().put("FSRQ", "2020-12-23").put("DWJZ", "--"))
                .put(new JSONObject().put("FSRQ", "2020-12-22").put("DWJZ", "0.9779").put("JZZZL", "-3.10"))
                .put(new JSONObject().put("FSRQ", "2020-12-21").put("DWJZ", "1.0092").put("JZZZL", "--"));
        JSONArray history = Market.normalizeHistory(rows);
        check(history.length() == 2 && !history.getJSONObject(0).has("pct"), "missing data");
        check(history.getJSONObject(1).getDouble("pct") == -3.10, "official percentage");
        LocalDate today = LocalDate.now(ZoneId.of("Asia/Shanghai"));
        JSONArray series = new JSONArray();
        for (int i = -1; i <= 120; i++)
            series.put(new JSONObject().put("FSRQ", today.minusDays(i).toString()).put("DWJZ", "1.02"));
        series.put(new JSONObject().put("FSRQ", today.minusYears(3).toString()).put("DWJZ", "1.01"));
        series.put(new JSONObject().put("FSRQ", today.minusYears(3).minusDays(1).toString()).put("DWJZ", "1.00"));
        JSONArray extended = Market.normalizeHistory(series, true);
        check(extended.length() == 122, "long history ignores future and pre-cutoff rows");
        check(extended.getJSONObject(0).getString("date").equals(today.minusYears(3).toString()), "inclusive cutoff");
        check(Market.normalizeHistory(series).length() <= 90, "regular quote stays lightweight");
        check(Market.indexWeight("指数收益率×95%+活期存款利率*5%") == 0.95, "index weight");
        check(Market.indexWeight("上证50指数") == 1, "full index");

        SimpleDateFormat time = new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US);
        time.setTimeZone(TimeZone.getTimeZone("Asia/Shanghai"));
        Date now = time.parse("2026-12-23 16:00");
        JSONObject ticker = new JSONObject().put("quoteTime", "2026-12-23 15:00").put("pct", -2.52);
        JSONObject result = new JSONObject().put("nav", 0.9779).put("navDate", "2026-12-22");
        Market.applyEstimate(result, ticker, .95, "创业板指", now);
        check(Math.abs(result.getDouble("estimate") - .9779 * .97606) < 1e-9, "estimate");
        check(result.getString("estimateSource").equals("创业板指 × 95%"), "disclosure");
        check(result.getDouble("nav") == 0.9779, "NAV preserved");

        JSONObject unavailable = new JSONObject().put("nav", 1).put("navDate", "2026-12-23");
        Market.applyEstimate(unavailable, ticker, 1, "指数", now);
        check(!unavailable.has("estimate"), "never double count today's official NAV");
        unavailable.put("navDate", "2026-12-21");
        ticker.put("quoteTime", "2026-12-22 15:00");
        Market.applyEstimate(unavailable, ticker, 1, "指数", now);
        check(!unavailable.has("estimate"), "ignore previous market session");
        ticker.put("quoteTime", "2026-12-23 09:10");
        Market.applyEstimate(unavailable, ticker, 1, "指数", now);
        check(!unavailable.has("estimate"), "ignore pre-open quote");
        if (args.length != 0 && args[0].equals("--live")) runLive();
        System.out.println("Market tests passed");
    }
}
