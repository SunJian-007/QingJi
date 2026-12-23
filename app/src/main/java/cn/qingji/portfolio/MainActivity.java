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
    private SharedPreferences data, cache;
    private WebView page;
    private volatile boolean closed;

    @SuppressLint("SetJavaScriptEnabled")
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        data = getSharedPreferences("portfolio", MODE_PRIVATE);
        cache = getSharedPreferences("market_cache", MODE_PRIVATE);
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
                    && path.matches("/(index\\.html|(styles|charts|trades)\\.css|(core|calendar|ledger|charts|trades|app)\\.js)")) {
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
        @JavascriptInterface public void leave() { runOnUiThread(() -> moveTaskToBack(true)); }

        @JavascriptInterface public void request(int id, String method, String arg, String name) {
            boolean lookup = "search".equals(method);
            if (closed || arg == null || name == null || name.length() > 150 ||
                    (lookup ? (arg.trim().isEmpty() || arg.length() > 40)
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
                            default: throw new IOException();
                        }
                        String payload = new JSONObject().put("at", System.currentTimeMillis())
                                .put("value", value).toString();
                        if (!lookup && value != null && !value.toString().equals("[]")) {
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
