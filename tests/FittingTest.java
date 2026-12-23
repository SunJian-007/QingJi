package cn.qingji.portfolio;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

public final class FittingTest {
    private static final LocalDateTime NOW = LocalDateTime.parse("2026-06-24T14:50");
    private static final String ID = "sh000300";
    private static final String STAMP = "2026-06-24 14:49";
    private final Map<String, JSONArray> bars = new HashMap<>();
    private final Map<String, JSONObject> tickers = new HashMap<>();
    private final JSONObject fund = new JSONObject();

    private static void check(boolean condition, String label) {
        if (!condition) throw new AssertionError(label);
    }

    private void setup(int size, double beta) {
        JSONArray history = new JSONArray(), series = new JSONArray();
        double close = 1000, nav = 1;
        for (int i = 0; i <= size; i++) {
            LocalDate date = NOW.toLocalDate().minusDays(size + 1 - i);
            double pct = (i % 5) - 2;
            close *= 1 + pct / 100;
            nav *= 1 + pct * beta / 100;
            series.put(new JSONArray().put(date.toString()).put(0).put(close));
            history.put(new JSONObject().put("date",date.toString()).put("nav",nav).put("pct",pct * beta));
        }
        fund.put("code","900001").put("type","混合型-偏股").put("name","示例成长混合")
                .put("nav",nav).put("navDate","2026-06-23").put("history",history);
        bars.put(ID, series);
        tickers.put(ID, new JSONObject().put("code","000300").put("quoteTime",STAMP)
                .put("price",close * .99).put("pct",-1));
    }

    private JSONObject estimate() throws Exception {
        return Fitting.estimate(fund, bars, tickers, NOW);
    }

    private void run() throws Exception {
        setup(70,1.5);
        JSONObject fit = estimate();
        check(fit.getString("time").equals(STAMP) && fit.getString("code").equals("900001"), "identity");
        check(fit.getInt("samples") == 60 && Math.abs(fit.getDouble("pct") + 1.5) < 1e-8, "beta and window");
        check(fit.getDouble("base") == fund.getDouble("nav") && fit.getString("baseDate").equals("2026-06-23"), "base");
        bars.get(ID).put(new JSONArray().put("2026-06-24").put(0).put(900000));
        bars.get(ID).put(new JSONArray().put("2026-06-25").put(0).put(900001));
        check(estimate().toString().equals(fit.toString()), "current and future bars excluded");
        tickers.get(ID).put("quoteTime","2026-06-24 14:51");
        check(estimate().length() == 0, "future quote");
        tickers.get(ID).put("quoteTime","2026-06-24 09:55");
        check(estimate().length() == 0, "stale tick");
        tickers.get(ID).put("quoteTime","2026-06-23 15:00");
        check(estimate().length() == 0, "prior date");
        tickers.get(ID).put("quoteTime","2026-06-24 11:30");
        check(Fitting.estimate(fund,bars,tickers,NOW.withHour(12)).length() > 0, "lunch break");
        tickers.get(ID).put("quoteTime","2026-06-24 16:14");
        check(Fitting.estimate(fund,bars,tickers,NOW.withHour(19)).length() > 0, "post-close update");
        setup(29,1);
        check(estimate().length() == 0, "insufficient history");
        setup(30,1);
        check(estimate().getInt("samples") == 30, "minimum history");
        fund.getJSONArray("history").getJSONObject(2).remove("pct");
        check(estimate().length() == 0, "missing fund move is not zero");
        setup(60,-1);
        check(estimate().length() == 0, "negative correlation");
        setup(60,0);
        check(estimate().length() == 0, "constant series");
        setup(60,1);
        for (int i = 0; i <= 60; i++) fund.getJSONArray("history").getJSONObject(i).put("pct",i%2);
        check(estimate().length() == 0, "weak correlation");
        setup(30,1);
        bars.get(ID).remove(14);
        check(estimate().length() == 0, "missing date");
        setup(60,1);
        tickers.get(ID).put("price",10);
        check(estimate().length() == 0, "mismatched previous close");
        setup(60,1);
        fund.put("navDate","2026-06-22");
        check(estimate().length() == 0, "stale fund basis");
        fund.put("navDate","2026-06-24");
        check(estimate().length() == 0, "official NAV published");
        setup(60,1);
        for (String type : new String[]{"QDII","债券型","混合型-偏债","FOF","货币型","指数型-海外股票"}) {
            fund.put("type",type);
            check(estimate().length() == 0, "unsupported " + type);
        }
        setup(60,1);
        bars.put("sz399006",new JSONArray(bars.get(ID).toString()));
        double close = bars.get(ID).getJSONArray(60).getDouble(2);
        tickers.put("sz399006",new JSONObject().put("code","399006").put("quoteTime",STAMP)
                .put("price",close * 1.04).put("pct",4));
        // Make the first index a weaker match; the second should be selected.
        bars.get(ID).getJSONArray(15).put(2,bars.get(ID).getJSONArray(15).getDouble(2)*1.02);
        check(Math.abs(estimate().getDouble("pct")-4) < 1e-8, "pick the strongest matching index");
        check(Fitting.load("000000",fund).length() == 0, "wrong cached code");
    }

    public static void main(String[] args) throws Exception {
        new FittingTest().run();
        System.out.println("Fitting tests passed");
        if (args.length > 0 && "--live".equals(args[0])) {
            for (String code : new String[]{"015795","110022","290008"}) {
                JSONObject result = Fitting.load(code,Market.quote(code));
                System.out.println("Fit " + code + " (may be unavailable): " + result);
                if (result.length() > 0)
                    check(result.getInt("samples") >= 30 && result.getString("code").equals(code), "live sample");
            }
        }
    }
}
