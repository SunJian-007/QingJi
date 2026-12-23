package cn.qingji.portfolio;

import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.util.Arrays;
import org.json.JSONArray;
import org.json.JSONObject;

/** Runs the data and timing logic only. No device, network or user files. */
public final class ClosingTest {
    private static void check(boolean pass, String message) {
        if (!pass) throw new AssertionError(message);
    }

    public static void main(String[] args) throws Exception {
        ZonedDateTime friday = ZonedDateTime.parse("2026-12-25T15:06:00+08:00[Asia/Shanghai]");
        check(ClosingJob.next(friday.minusMinutes(1)).equals(friday), "later today");
        check(ClosingJob.next(friday).equals(friday.plusDays(3)), "next weekday");
        check(ClosingJob.next(friday.plusDays(1)).equals(friday.plusDays(3)), "weekend");

        String state = "{\"rows\":[{\"code\":\"900001\",\"shares\":100},"
                + "{\"code\":\"900002\",\"watch\":true},{\"code\":\"900001\",\"watch\":true},"
                + "{\"code\":\"900003\",\"trades\":[{\"done\":false}]},"
                + "{\"code\":\"900004\",\"trades\":[{\"done\":true}]},"
                + "{\"code\":\"bad\",\"watch\":true}]}";
        check(ClosingJob.codes(state).equals(Arrays.asList("900001","900002","900003")), "tracked codes");
        String day = "2026-12-23";
        JSONObject q = new JSONObject().put("code","900001").put("nav",1.2)
                .put("navDate","2026-12-22").put("history",new JSONArray());
        JSONObject p = new JSONObject().put("code","900001").put("pct",1.7)
                .put("time", day + " 14:58").put("points",new JSONArray());
        JSONObject stale = new JSONObject().put("time","2026-12-22 15:00");
        check(ClosingJob.compact(day, q, null, stale, null, null) == null, "no fresh source");
        JSONObject sample = ClosingJob.compact(day, q, null, stale, p, null);
        check(!sample.has("direct") && sample.getJSONObject("pulse").getDouble("pct") == 1.7,
                "independent feeds");
        check(!sample.toString().contains("history") && !sample.toString().contains("points"),
                "exclude long series");
        check(q.has("history") && p.has("points"), "do not alter upstream cache");

        JSONArray stocks = new JSONArray();
        for (int i = 0; i < 4; i++) {
            stocks.put(new JSONObject().put("code", "00000"+i).put("weight",5).put("pct",2)
                    .put("quoteTime", day + (i==0 ? " 09:55" : " 16:14")));
        }
        JSONObject ex = new JSONObject().put("date", "2026-09-30").put("stocks",stocks);
        sample = ClosingJob.compact(day, q, ex, null, null, null);
        check(sample.getJSONObject("ex").getJSONArray("stocks").length()==3, "closing holdings only");
        q.put("estimateTime", day+" 15:00").put("referencePct", 1.1);
        sample = ClosingJob.compact(day, q, null, null, null, null);
        check(sample.getJSONObject("q").getDouble("referencePct")==1.1, "keep reference return");
        q.put("navDate",day);
        check(ClosingJob.compact(day, q, ex, null, p, null)==null, "never learn after publication");

        String history = "[]";
        LocalDate start = LocalDate.parse("2026-10-01");
        for (int i=0; i<30; i++) {
            history = ClosingJob.append(history, new JSONObject().put("date",start.plusDays(i).toString()));
        }
        history = ClosingJob.append(history, new JSONObject().put("date","2026-10-30").put("updated",true));
        JSONArray tail = new JSONArray(history);
        check(tail.length()==25 && tail.getJSONObject(0).getString("date").equals("2026-10-06"),
                "bounded history");
        check(tail.getJSONObject(24).getBoolean("updated"), "same date appears once");
        System.out.println("Closing snapshot tests passed");
    }
}
