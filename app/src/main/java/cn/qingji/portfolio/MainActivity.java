package cn.qingji.portfolio;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Iterator;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START = "https://" + HOST + "/index.html";
    private final ExecutorService fetch = new ThreadPoolExecutor(5,5,30,TimeUnit.SECONDS,
            new ArrayBlockingQueue<>(128));
    private final ExecutorService search = Executors.newFixedThreadPool(2);
    private SharedPreferences data, cache, books;
    private WebView page;
    private volatile boolean closed;

    @SuppressLint("SetJavaScriptEnabled")
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        data = getSharedPreferences("portfolio", MODE_PRIVATE);
        cache = getSharedPreferences("market_cache", MODE_PRIVATE);
        books = getSharedPreferences("source_book", MODE_PRIVATE);
        ClosingJob.schedule(this);
        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(Color.rgb(244,247,252));
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            frame.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets edges = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.ime() | WindowInsets.Type.displayCutout());
                view.setPadding(edges.left, edges.top, edges.right, edges.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        page = new WebView(this);
        frame.addView(page, new FrameLayout.LayoutParams(-1,-1));
        setContentView(frame);
        page.setBackgroundColor(Color.rgb(244,247,252));
        WebSettings settings = page.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setJavaScriptEnabled(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setTextZoom(100);
        page.setWebViewClient(new LocalFiles());
        page.addJavascriptInterface(new Bridge(), "Native");
        page.loadUrl(START);
    }

    // Only bundled assets ever reach the WebView. Remote responses are data, never scripts.
    private final class LocalFiles extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
            return true;
        }
        @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
            Uri u = req.getUrl();
            String path = u.getPath();
            if ("https".equals(u.getScheme()) && HOST.equals(u.getHost()) && path != null
                    && path.matches("/(index\\.html|(styles|charts|trades|sources|profit)\\.css|(core|calendar|ledger|charts|trades|sources|profit|profit-ui|app)\\.js)")) {
                String mime = path.endsWith("js") ? "application/javascript" :
                        path.endsWith("css") ? "text/css" : "text/html";
                try {
                    return new WebResourceResponse(mime, "UTF-8", getAssets().open(path.substring(1)));
                } catch (IOException ignored) {}
            }
            return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",null,
                    new ByteArrayInputStream(new byte[0]));
        }
    }

    private final class Bridge {
        @JavascriptInterface public String read() { return data.getString("state","{}"); }
        @JavascriptInterface public boolean save(String json) {
            return json != null && json.length() < 4194304
                && data.edit().putString("state",json).commit();
        }
        @JavascriptInterface public String cached(String key) { return cache.getString(key,"null"); }
        @JavascriptInterface public String closings(String code) {
            return code != null && code.matches("[0-9]{6}") ? ClosingJob.read(MainActivity.this, code) : "[]";
        }
        @JavascriptInterface public String getBook(String code) {
            return code != null && code.matches("[0-9]{6}") ? books.getString(code, "[]") : "[]";
        }
        @JavascriptInterface public boolean saveBook(String code, String json) {
            if (code == null || !code.matches("[0-9]{6}") || json == null || json.length() > 32768 ||
                    !json.startsWith("[") || !json.endsWith("]")) return false;
            books.edit().putString(code, json).apply();
            return true;
        }
        @JavascriptInterface public void leave() { runOnUiThread(() -> moveTaskToBack(true)); }

        @JavascriptInterface public void request(int id, String method, String arg, String name) {
            boolean lookup = "search".equals(method);
            boolean batch = "batch".equals(method);
            if (closed || arg == null || name == null || name.length() > 150 ||
                    (lookup ? (arg.trim().isEmpty() || arg.length() > 40)
                    : batch ? !Feeds.validBatch(arg)
                    : !("indices".equals(method) || arg.matches("[0-9]{6}")))) {
                reply(id, null);
                return;
            }
            try {
                (lookup ? search : fetch).execute(() -> {
                    try {
                        Object value;
                        switch (method) {
                            case "quote": value = Market.quote(arg); break;
                            case "history": value = Market.longHistory(arg); break;
                            case "search": value = Market.search(arg); break;
                            case "holdings": value = Exposure.holdings(arg); break;
                            case "index": value = Exposure.index(arg, name); break;
                            case "indices": value = Exposure.indices(); break;
                            case "batch": value = Feeds.batch(arg); break;
                            case "pulse": value = Feeds.pulse(arg); break;
                            case "fit":
                                JSONObject quote = new JSONObject(cache.getString("quote" + arg, "{}"));
                                value = Fitting.load(arg, quote.optJSONObject("value"));
                                break;
                            default: throw new IOException();
                        }
                        if (value == null) {
                            reply(id, null);
                            return;
                        }
                        long at = System.currentTimeMillis();
                        String payload = new JSONObject().put("at", at).put("value", value).toString();
                        if (batch) {
                            // Only cache individual quotes. Batch membership and order change.
                            JSONObject quotes = (JSONObject) value;
                            for (Iterator<String> keys = quotes.keys(); keys.hasNext();) {
                                String code = keys.next();
                                remember("direct" + code, new JSONObject().put("at", at)
                                        .put("value", quotes.getJSONObject(code)).toString());
                            }
                        } else if (!lookup && !value.toString().equals("[]")) {
                            remember(method + arg, payload);
                        }
                        reply(id, payload);
                    } catch (Exception failure) {
                        reply(id, null);
                    }
                });
            } catch (RejectedExecutionException full) { reply(id, null); }
        }
    }

    private synchronized void remember(String key, String payload) {
        SharedPreferences.Editor edit = cache.edit();
        Map<String, ?> entries = cache.getAll();
        if (entries.size() >= 120 && !entries.containsKey(key)) {
            long oldest = Long.MAX_VALUE;
            String victim = null;
            for (Map.Entry<String, ?> entry : entries.entrySet()) {
                long time = 0;
                try { time = new JSONObject((String) entry.getValue()).optLong("at"); }
                catch (Exception ignored) {}
                if (time < oldest) { oldest = time; victim = entry.getKey(); }
            }
            if (victim != null) edit.remove(victim);
        }
        edit.putString(key, payload).apply();
    }

    private void reply(int id, String json) {
        if (closed) return;
        String safe = json == null ? "null" :
                JSONObject.quote(json).replace("\u2028","\\u2028").replace("\u2029","\\u2029");
        runOnUiThread(() -> {
            if (!closed) page.evaluateJavascript("window.receive(" + id + "," + safe + ")",null);
        });
    }
    @Override public void onBackPressed() {
        page.evaluateJavascript("window.goBack ? (window.goBack(),true) : false",
                ok -> { if ("false".equals(ok)) moveTaskToBack(true); });
    }
    @Override protected void onPause() {
        if (page != null) {
            page.evaluateJavascript("window.active && window.active(false)",null);
            page.onPause();
        }
        super.onPause();
    }
    @Override protected void onResume() {
        super.onResume();
        if (page != null) {
            page.onResume();
            page.evaluateJavascript("window.active && window.active(true)",null);
        }
    }
    @Override protected void onDestroy() {
        closed = true;
        fetch.shutdownNow();
        search.shutdownNow();
        page.removeJavascriptInterface("Native");
        page.destroy();
        super.onDestroy();
    }
}
