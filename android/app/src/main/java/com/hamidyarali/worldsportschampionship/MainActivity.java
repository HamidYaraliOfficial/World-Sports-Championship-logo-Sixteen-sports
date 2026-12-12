package com.hamidyarali.worldsportschampionship;

import android.annotation.TargetApi;
import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * World Sports Championship - WebView shell.
 * The whole game (HTML/CSS/JS) lives in assets/www and is served from the virtual origin
 * https://appassets.androidplatform.net/ through shouldInterceptRequest, so it runs as a normal
 * https page (service-worker-free, no file:// access) and nothing is ever requested from the network.
 * The app declares no permissions at all (no INTERNET).
 * Author: Hamid &amp; Hamed Yarali.
 */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START_URL = "https://" + HOST + "/index.html";
    private WebView web;
    private long lastBackAt = 0;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Window w = getWindow();
        w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams lp = w.getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            w.setAttributes(lp);
        }
        w.setBackgroundDrawableResource(R_COLOR_BG());
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#0A1024"));
        setContentView(web);
        configure(web);
        if (savedInstanceState != null) {
            web.restoreState(savedInstanceState);
        }
        if (web.getUrl() == null) {
            web.loadUrl(START_URL);
        }
        hideSystemUi();
    }

    private int R_COLOR_BG() {
        return getResources().getIdentifier("bg", "color", getPackageName());
    }

    private void configure(final WebView v) {
        WebSettings s = v.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(false);
        s.setTextZoom(100);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setGeolocationEnabled(false);
        v.setOverScrollMode(View.OVER_SCROLL_NEVER);
        v.setLongClickable(false);
        v.setHapticFeedbackEnabled(false);
        v.setWebViewClient(new AssetClient());
    }

    /** Serves assets/www under the virtual host; blocks every other request. */
    private class AssetClient extends WebViewClient {
        private final Map<String, String> mime = new HashMap<String, String>();

        AssetClient() {
            mime.put("html", "text/html");
            mime.put("js", "application/javascript");
            mime.put("css", "text/css");
            mime.put("json", "application/json");
            mime.put("txt", "text/plain");
            mime.put("png", "image/png");
            mime.put("jpg", "image/jpeg");
            mime.put("jpeg", "image/jpeg");
            mime.put("webp", "image/webp");
            mime.put("svg", "image/svg+xml");
            mime.put("woff2", "font/woff2");
            mime.put("woff", "font/woff");
            mime.put("ogg", "audio/ogg");
            mime.put("mp3", "audio/mpeg");
            mime.put("wav", "audio/wav");
        }

        private WebResourceResponse empty(int code, String reason) {
            return new WebResourceResponse("text/plain", "utf-8", code, reason, new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            if (request == null || request.getUrl() == null) {
                return empty(400, "Bad Request");
            }
            String host = request.getUrl().getHost();
            if (host == null || !HOST.equals(host)) {
                return empty(403, "Blocked"); // the game never needs the network
            }
            String path = request.getUrl().getPath();
            if (path == null || path.length() == 0 || "/".equals(path)) {
                path = "/index.html";
            }
            if (path.contains("..")) {
                return empty(403, "Blocked");
            }
            String asset = "www" + path;
            String ext = path.substring(path.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
            String type = mime.get(ext);
            if (type == null) {
                type = "application/octet-stream";
            }
            try {
                InputStream in = getAssets().open(asset);
                WebResourceResponse r = new WebResourceResponse(type, "utf-8", in);
                if (Build.VERSION.SDK_INT >= 21) {
                    Map<String, String> h = new HashMap<String, String>();
                    h.put("Cache-Control", "no-cache");
                    h.put("X-Content-Type-Options", "nosniff");
                    r.setResponseHeaders(h);
                }
                return r;
            } catch (IOException e) {
                return empty(404, "Not Found");
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            String host = request.getUrl().getHost();
            return host == null || !HOST.equals(host); // never leave the game
        }

        @TargetApi(26)
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            // the web renderer died (usually low memory): restart the activity instead of crashing
            Intent i = getIntent();
            finish();
            startActivity(i);
            return true;
        }
    }

    private void hideSystemUi() {
        View d = getWindow().getDecorView();
        int flags = View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_FULLSCREEN;
        if (Build.VERSION.SDK_INT >= 19) {
            flags |= View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY;
        }
        d.setSystemUiVisibility(flags);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            hideSystemUi();
        }
    }

    @Override
    public void onBackPressed() {
        if (web == null) {
            finish();
            return;
        }
        web.evaluateJavascript("(window.__ic&&window.__ic.back)?window.__ic.back():'exit'", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String value) {
                String v = value == null ? "" : value.replace("\"", "");
                if ("game".equals(v) || "menu".equals(v) || "busy".equals(v)) {
                    return; // handled inside the page
                }
                long now = SystemClock.elapsedRealtime();
                if (now - lastBackAt < 2000) {
                    finish();
                } else {
                    lastBackAt = now;
                    Toast.makeText(MainActivity.this, getString(getResources().getIdentifier("press_back_again", "string", getPackageName())), Toast.LENGTH_SHORT).show();
                }
            }
        });
    }

    @Override
    protected void onPause() {
        if (web != null) {
            web.evaluateJavascript("if(window.__ic&&window.__ic.save){window.__ic.save();}", null);
            web.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) {
            web.onResume();
        }
        hideSystemUi();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (web != null) {
            web.saveState(outState);
        }
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
