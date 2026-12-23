package cn.qingji.portfolio;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import java.io.IOException;
import java.time.Duration;
import java.time.LocalTime;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.TreeMap;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Best-effort snapshots only. The foreground scorer joins these to published returns. */
public final class ClosingJob extends JobService {
    private static final String STORE = "closing_samples";
    private static final LocalTime CLOSE = LocalTime.of(15, 6);
    private static final int FIRST = 1506, SECOND = 1507;
    private Thread worker;

    static ZonedDateTime next(ZonedDateTime now) {
        ZonedDateTime target = now.with(CLOSE);
        if (!target.isAfter(now)) target = target.plusDays(1);
        while (target.getDayOfWeek().getValue() > 5) target = target.plusDays(1);
        return target;
    }

    public static void schedule(Context context) {
        enqueue(context, 0);
    }

    // Use a distinct ID for the successor. Replacing a running job cancels it.
    private static void enqueue(Context context, int active) {
        try {
            JobScheduler scheduler = context.getSystemService(JobScheduler.class);
            if (scheduler == null || (active != FIRST && scheduler.getPendingJob(FIRST) != null)
                    || (active != SECOND && scheduler.getPendingJob(SECOND) != null)) return;
            ZonedDateTime now = ZonedDateTime.now(Market.BEIJING);
            long delay = Duration.between(now, next(now)).toMillis();
            scheduler.schedule(new JobInfo.Builder(active == FIRST ? SECOND : FIRST,
                    new ComponentName(context, ClosingJob.class))
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setMinimumLatency(delay).setPersisted(true).build());
        } catch (RuntimeException unavailable) {
            // Restricted devices can still collect quotes with the app open.
        }
    }

    static String read(Context context, String code) {
        if (code == null || !code.matches("[0-9]{6}")) return "[]";
        return context.getSharedPreferences(STORE, MODE_PRIVATE).getString(code, "[]");
    }

    @Override public boolean onStartJob(JobParameters params) {
        enqueue(this, params.getJobId());
        ZonedDateTime now = ZonedDateTime.now(Market.BEIJING);
        if (now.getDayOfWeek().getValue() > 5 || now.toLocalTime().isBefore(CLOSE)
                || now.getHour() >= 17 || worker != null) return false;
        worker = new Thread(() -> {
            Thread running = Thread.currentThread();
            try {
                collect(now.toLocalDate().toString());
            } catch (Exception ignored) {
                // Never rewrite a malformed portfolio, nor touch the live quote cache.
            } finally {
                new Handler(Looper.getMainLooper()).post(() -> {
                    if (worker != running) return;
                    worker = null;
                    jobFinished(params, false);
                });
            }
        }, "QingJi-close");
        worker.start();
        return true;
    }

    @Override public boolean onStopJob(JobParameters params) {
        if (worker != null) worker.interrupt();
        worker = null;
        return false; // The next weekday has already been scheduled.
    }

    static List<String> codes(String state) throws JSONException {
        JSONArray rows = new JSONObject(state).getJSONArray("rows");
        LinkedHashSet<String> result = new LinkedHashSet<>();
        for (int i = 0; i < rows.length(); i++) {
            JSONObject r = rows.optJSONObject(i);
            if (r == null || !r.optString("code").matches("[0-9]{6}")) continue;
            boolean active = r.optBoolean("watch") || r.optDouble("shares", 0) > 0;
            JSONArray trades = r.optJSONArray("trades");
            for (int j = 0; !active && trades != null && j < trades.length(); j++) {
                JSONObject trade = trades.optJSONObject(j);
                active = trade != null && !trade.optBoolean("done");
            }
            if (active) result.add(r.getString("code"));
        }
        return new ArrayList<>(result);
    }

    private interface Call { JSONObject load() throws IOException, JSONException; }

    private static boolean stopped(long deadline) {
        return Thread.currentThread().isInterrupted() || SystemClock.elapsedRealtime() >= deadline;
    }

    private static JSONObject attempt(long deadline, Call call) {
        if (stopped(deadline)) return null;
        try { return call.load(); }
        catch (Exception unavailable) { return null; }
    }

    private void collect(String day) throws JSONException {
        long deadline = SystemClock.elapsedRealtime() + 6 * 60_000L;
        List<String> codes = codes(getSharedPreferences("portfolio", MODE_PRIVATE)
                .getString("state", "{\"rows\":[]}"));
        SharedPreferences store = getSharedPreferences(STORE, MODE_PRIVATE);
        SharedPreferences.Editor trim = store.edit();
        for (String key : store.getAll().keySet()) if (!codes.contains(key)) trim.remove(key);
        trim.apply();
        for (int i = 0; i < codes.size() && !stopped(deadline); i += 20) {
            List<String> group = codes.subList(i, Math.min(i + 20, codes.size()));
            JSONObject batch = attempt(deadline, () -> Feeds.batch(String.join(",", group)));
            SharedPreferences.Editor edit = store.edit();
            for (String code : group) {
                if (stopped(deadline)) break;
                JSONObject q = attempt(deadline, () -> Market.quote(code));
                if (q == null || q.optString("navDate").compareTo(day) >= 0) continue;
                JSONObject ex = attempt(deadline, () -> Exposure.holdings(code));
                JSONObject pulse = attempt(deadline, () -> Feeds.pulse(code));
                JSONObject fit = attempt(deadline, () -> Fitting.load(code, q));
                JSONObject sample = compact(day, q, ex,
                        batch == null ? null : batch.optJSONObject(code), pulse, fit);
                if (sample != null) edit.putString(code, append(read(this, code), sample));
            }
            if (!Thread.currentThread().isInterrupted()) edit.apply();
        }
    }

    private static boolean dated(String day, String time) {
        return time.startsWith(day + " ") && time.compareTo(day + " 14:55") >= 0
                && time.compareTo(day + " 17:00") < 0;
    }

    private static void add(JSONObject sample, String key, JSONObject feed, String day)
            throws JSONException {
        if (feed == null || !dated(day, feed.optString("time"))) return;
        sample.put(key, new JSONObject(feed, new String[]{
                "code", "time", "pct", "base", "baseDate", "nav", "samples"}));
    }

    static JSONObject compact(String day, JSONObject q, JSONObject ex, JSONObject direct,
                              JSONObject pulse, JSONObject fit) throws JSONException {
        if (q.optString("navDate").isEmpty() || q.optString("navDate").compareTo(day) >= 0
                || !(q.optDouble("nav", 0) > 0)) return null;
        JSONObject sample = new JSONObject();
        add(sample, "direct", direct, day);
        add(sample, "pulse", pulse, day);
        add(sample, "fit", fit, day);
        JSONArray stocks = ex == null ? null : ex.optJSONArray("stocks");
        JSONArray fresh = new JSONArray();
        for (int i = 0; stocks != null && i < Math.min(10, stocks.length()); i++) {
            JSONObject s = stocks.optJSONObject(i);
            if (s != null && dated(day, s.optString("quoteTime"))) {
                fresh.put(new JSONObject(s, new String[]{"code", "weight", "pct", "quoteTime"}));
            }
        }
        if (fresh.length() >= 3) sample.put("ex", new JSONObject()
                .put("date", ex.optString("date")).put("stocks", fresh));
        if (sample.length() == 0 && !dated(day, q.optString("estimateTime"))) return null;
        return sample.put("date", day).put("q", new JSONObject(q, new String[]{
                "code", "name", "type", "nav", "navDate", "estimatePct", "estimateTime",
                "estimate", "referenceType", "referencePct", "indexSymbol"}));
    }

    static String append(String previous, JSONObject sample) throws JSONException {
        TreeMap<String, JSONObject> byDate = new TreeMap<>();
        JSONArray past;
        try { past = new JSONArray(previous); }
        catch (JSONException malformed) { past = new JSONArray(); }
        for (int i = 0; i < past.length(); i++) {
            JSONObject item = past.optJSONObject(i);
            if (item != null && item.has("date")) byDate.put(item.optString("date"), item);
        }
        byDate.put(sample.getString("date"), sample);
        while (byDate.size() > 25) byDate.pollFirstEntry();
        return new JSONArray(byDate.values()).toString();
    }
}
