package cn.qingji.portfolio;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.ReentrantLock;
import java.util.regex.Pattern;

/** Estimate a domestic equity fund's move from its historical sensitivity to a broad index. */
final class Fitting {
    private static final ZoneId CHINA = ZoneId.of("Asia/Shanghai");
    private static final String[] INDEXES = {"sh000300", "sh000905", "sz399006"};
    private static final Pattern EXCLUDED = Pattern.compile(
            "QDII|FOF|REIT|海外|全球|港股|美股|恒生|纳斯达克|标普|债|货币|黄金|原油|养老|商品|美元|固收|套利|对冲",
            Pattern.CASE_INSENSITIVE);

    private Fitting() {}

    // Prices and benchmark histories are public and identical across all funds.
    // Keep completed sessions for the day. Throttle retries even if a feed fails.
    private static final ReentrantLock cacheLock = new ReentrantLock();
    private static final Map<String, JSONArray> bars = new HashMap<>();
    private static Map<String, JSONObject> quotes = new HashMap<>();
    private static LocalDate cachedDay;
    private static long refreshBars, refreshQuotes;

    static JSONObject load(String code, JSONObject fund) throws JSONException {
        LocalDateTime now = LocalDateTime.now(CHINA);
        if (fund == null || code == null || !code.equals(fund.optString("code")) ||
                !eligible(fund,now.toLocalDate()) || now.getHour()*100 + now.getMinute() < 925)
            return new JSONObject();
        Map<String, JSONArray> daily;
        Map<String, JSONObject> live;
        // A slow initial K-line download must not stall the whole quote worker pool.
        try {
            if (!cacheLock.tryLock(2500,TimeUnit.MILLISECONDS)) return new JSONObject();
        } catch (InterruptedException cancelled) {
            Thread.currentThread().interrupt();
            return new JSONObject();
        }
        try {
            LocalDate today = now.toLocalDate();
            long nanos = System.nanoTime();
            if (!today.equals(cachedDay)) {
                bars.clear();
                quotes = new HashMap<>();
                cachedDay = today;
                refreshBars = refreshQuotes = nanos;
            }
            if (nanos - refreshQuotes >= 0) {
                try {
                    quotes = Exposure.parseQuotes(Market.get(
                            "https://qt.gtimg.cn/q=" + String.join(",", INDEXES), "GBK"));
                } catch (IOException | JSONException unavailable) {
                    quotes = new HashMap<>();
                }
                refreshQuotes = System.nanoTime() + 30_000_000_000L;
            }
            if (quotes.isEmpty()) return new JSONObject();
            if (nanos - refreshBars >= 0) {
                for (String id : INDEXES) {
                    if (Thread.currentThread().isInterrupted() || System.nanoTime()-nanos > 8_000_000_000L) break;
                    if (bars.containsKey(id) || !quotes.containsKey(id)) continue;
                    try {
                        String url = "https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param="
                                + id + ",day,,,95,qfq";
                        JSONArray days = new JSONObject(Market.get(url, "UTF-8"))
                                .getJSONObject("data").getJSONObject(id).getJSONArray("day");
                        if (days.length() > 30) bars.put(id,days);
                    } catch (IOException | JSONException unavailable) {
                        // Another benchmark may still have enough observations.
                    }
                }
                refreshBars = System.nanoTime() + 600_000_000_000L;
            }
            daily = new HashMap<>(bars);
            live = quotes;
        } finally {
            cacheLock.unlock();
        }
        return estimate(fund, daily, live, LocalDateTime.now(CHINA));
    }

    private static boolean eligible(JSONObject fund, LocalDate today) {
        String type = fund.optString("type");
        String base = fund.optString("navDate");
        double nav = fund.optDouble("nav", Double.NaN);
        JSONArray history = fund.optJSONArray("history");
        if (!fund.optString("code").matches("[0-9]{6}") || !(nav > 0 && nav < 1_000_000) ||
                !(type.startsWith("混合") || type.startsWith("股票") || type.startsWith("指数")) ||
                EXCLUDED.matcher(type + fund.optString("name")).find() ||
                history == null || history.length() < 31 || today.getDayOfWeek().getValue() > 5)
            return false;
        JSONObject last = history.optJSONObject(history.length()-1);
        return last != null && base.equals(last.optString("date")) && nav == last.optDouble("nav",Double.NaN)
                && base.compareTo(today.toString()) < 0 && base.compareTo(today.minusDays(8).toString()) >= 0;
    }

    private static boolean fresh(String stamp, LocalDateTime now) {
        try {
            LocalDateTime tick = LocalDateTime.parse(stamp.replace(' ','T'));
            if (!tick.toLocalDate().equals(now.toLocalDate()) || tick.isAfter(now)) return false;
            LocalTime t = tick.toLocalTime();
            if (t.isBefore(LocalTime.of(9,25)) || t.isAfter(LocalTime.of(16,30))) return false;
            if (!t.isBefore(LocalTime.of(15,0))) return true;
            if (!t.isBefore(LocalTime.of(11,30)) && t.isBefore(LocalTime.of(13,0)))
                return !now.toLocalTime().isAfter(LocalTime.of(13,5));
            return !tick.isBefore(now.minusMinutes(10));
        } catch (DateTimeParseException invalid) {
            return false;
        }
    }

    // Compare only identical one-session intervals. Use published returns so that
    // cash distributions are not misread as a sudden decline in the fund's NAV.
    static JSONObject estimate(JSONObject fund, Map<String, JSONArray> series, Map<String, JSONObject> live,
                               LocalDateTime now) throws JSONException {
        if (!eligible(fund,now.toLocalDate())) return new JSONObject();
        String base = fund.getString("navDate");
        String dateLimit = now.toLocalDate().toString();
        JSONArray history = fund.getJSONArray("history");
        Map<String, Integer> positions = new HashMap<>();
        for (int i = 0; i < history.length(); i++) {
            JSONObject point = history.optJSONObject(i);
            if (point != null) positions.put(point.optString("date"), i);
        }
        JSONObject best = new JSONObject();
        double highest = .55;
        for (String id : INDEXES) {
            JSONArray days = series.get(id);
            JSONObject tick = live.get(id);
            if (days == null || tick == null || !id.substring(2).equals(tick.optString("code")) ||
                    !fresh(tick.optString("quoteTime"), now)) continue;
            double pct = tick.optDouble("pct", Double.NaN);
            if (!(Math.abs(pct) <= 12)) continue;

            int n = 0;
            double x = 0, y = 0, xx = 0, yy = 0, xy = 0;
            boolean aligned = false;
            for (int i = days.length()-1; i > 0 && n < 60; i--) {
                JSONArray today = days.optJSONArray(i), prior = days.optJSONArray(i-1);
                if (today == null || prior == null) continue;
                String date = today.optString(0);
                if (date.compareTo(dateLimit) >= 0) continue;
                double price = today.optDouble(2,Double.NaN);
                if (!aligned) {
                    // Never apply a one-day move to a stale NAV or mismatched index.
                    double impliedPct = (tick.optDouble("price",Double.NaN)/price - 1)*100;
                    if (!date.equals(base) || !(Math.abs(impliedPct-pct) <= .06)) break;
                    aligned = true;
                }
                Integer k = positions.get(date);
                if (k == null || k == 0 || history.optJSONObject(k-1) == null ||
                        !prior.optString(0).equals(history.getJSONObject(k-1).optString("date")))
                    continue;
                double a = (price / prior.optDouble(2,Double.NaN)-1)*100;
                double b = history.getJSONObject(k).optDouble("pct",Double.NaN);
                if (!(Math.abs(a) <= 12 && Math.abs(b) <= 25)) continue;
                // Bound the influence of unusual days before measuring co-movement.
                a = Math.max(-6,Math.min(6,a));
                b = Math.max(-9,Math.min(9,b));
                n++;
                x += a; y += b; xx += a*a; yy += b*b; xy += a*b;
            }
            if (n < 30) continue;
            double vx = n*xx - x*x, vy = n*yy - y*y, cov = n*xy - x*y;
            if (vx <= 1e-6 || vy <= 1e-6) continue;
            double correlation = cov/Math.sqrt(vx*vy);
            double beta = cov/vx;
            if (correlation < highest || beta < .1 || beta > 2.5) continue;
            highest = correlation;
            // Do not project the historical mean residual into today's price.
            best = new JSONObject().put("code",fund.getString("code")).put("time",tick.getString("quoteTime"))
                    .put("pct",beta*pct).put("base",fund.getDouble("nav")).put("baseDate",base).put("samples",n);
        }
        return best;
    }
}
