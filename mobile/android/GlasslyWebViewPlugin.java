package biz.glassly.browser;

import android.annotation.SuppressLint;
import android.graphics.Bitmap;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayInputStream;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/**
 * Her sekme (ve "ai" paneli) ayrı bir native WebView'dır. React arayüzü konumlarını
 * setBounds ile bildirir; böylece masaüstü sürümle aynı mimari kullanılır.
 */
@CapacitorPlugin(name = "GlasslyWebView")
public class GlasslyWebViewPlugin extends Plugin {

    private static final Set<String> BLOCK = new HashSet<>(Arrays.asList(
        "doubleclick.net", "googlesyndication.com", "googleadservices.com", "googletagservices.com",
        "googletagmanager.com", "google-analytics.com", "adservice.google.com", "connect.facebook.net",
        "scorecardresearch.com", "quantserve.com", "hotjar.com", "taboola.com", "outbrain.com",
        "adnxs.com", "criteo.com", "criteo.net", "rubiconproject.com", "pubmatic.com", "openx.net",
        "amazon-adsystem.com", "adsrvr.org", "moatads.com", "mixpanel.com", "fullstory.com",
        "mouseflow.com", "clarity.ms", "bat.bing.com", "ads.twitter.com", "analytics.twitter.com",
        "ads.linkedin.com", "px.ads.linkedin.com", "snap.licdn.com", "adform.net", "smartadserver.com",
        "casalemedia.com", "2mdn.net", "advertising.com", "zedo.com", "media.net", "adsafeprotected.com",
        "serving-sys.com", "bluekai.com", "krxd.net", "demdex.net", "everesttech.net", "agkn.com",
        "teads.tv", "revcontent.com", "mgid.com", "popads.net", "propellerads.com", "exoclick.com"
    ));

    private static final String CONTEXT_SCRIPT =
        "(function(){var r=document.querySelector('article, main')||document.body;"
        + "var t=(r.innerText||'').replace(/\\n{3,}/g,'\\n\\n').trim().slice(0,24000);"
        + "return {url:location.href,title:document.title,lang:document.documentElement.lang||'',"
        + "selection:String(window.getSelection()||'').slice(0,4000),text:t};})()";

    private final Map<String, WebView> views = new HashMap<>();
    private FrameLayout container;
    private volatile boolean blockerOn = true;
    private volatile int blocked = 0;

    @Override
    public void load() {
        getActivity().runOnUiThread(() -> {
            container = new FrameLayout(getContext());
            // Dokunuşları kendisi tutmaz; alttaki Capacitor arayüzüne geçirir.
            getActivity().addContentView(container, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        });
    }

    private static boolean isHttp(String url) {
        return url != null && url.matches("(?i)^https?://.*");
    }

    private static boolean isGlassly(String host) {
        return host != null && (host.equals("glassly.biz") || host.endsWith(".glassly.biz"));
    }

    private static boolean isBlocked(String host) {
        if (host == null) return false;
        String[] p = host.split("\\.");
        for (int i = 0; i < p.length - 1; i++) {
            StringBuilder sb = new StringBuilder();
            for (int j = i; j < p.length; j++) {
                if (j > i) sb.append('.');
                sb.append(p[j]);
            }
            if (BLOCK.contains(sb.toString())) return true;
        }
        return false;
    }

    private void emit(String key, WebView v, boolean loading, boolean finished) {
        JSObject o = new JSObject();
        o.put("key", key);
        o.put("url", v.getUrl());
        o.put("title", v.getTitle());
        o.put("loading", loading);
        o.put("finished", finished);
        o.put("canGoBack", v.canGoBack());
        o.put("canGoForward", v.canGoForward());
        o.put("blocked", blocked);
        notifyListeners("tabEvent", o);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private WebView create(final String key) {
        WebView v = new WebView(getContext());
        WebSettings s = v.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setSupportZoom(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setUserAgentString(s.getUserAgentString().replace("; wv", ""));
        CookieManager.getInstance().setAcceptThirdPartyCookies(v, true);

        v.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest r) {
                String scheme = r.getUrl().getScheme();
                if (!"http".equals(scheme) && !"https".equals(scheme)) return true;
                if ("ai".equals(key) && !isGlassly(r.getUrl().getHost())) {
                    JSObject o = new JSObject();
                    o.put("key", key);
                    o.put("external", r.getUrl().toString());
                    notifyListeners("tabEvent", o);
                    return true;
                }
                return false;
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                emit(key, view, true, false);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                emit(key, view, false, true);
            }

            @Override
            public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
                emit(key, view, view.getProgress() < 100, false);
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest r) {
                if (blockerOn && !"ai".equals(key) && !r.isForMainFrame() && isBlocked(r.getUrl().getHost())) {
                    blocked++;
                    return new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
                }
                return null;
            }
        });
        v.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onReceivedTitle(WebView view, String title) {
                emit(key, view, view.getProgress() < 100, false);
            }
        });

        v.setVisibility(View.GONE);
        container.addView(v, new FrameLayout.LayoutParams(0, 0));
        views.put(key, v);
        return v;
    }

    @PluginMethod
    public void open(final PluginCall call) {
        final String key = call.getString("key");
        final String url = call.getString("url");
        getActivity().runOnUiThread(() -> {
            WebView v = views.get(key);
            if (v == null) v = create(key);
            if (isHttp(url)) v.loadUrl(url);
            call.resolve();
        });
    }

    @PluginMethod
    public void setBounds(final PluginCall call) {
        final String key = call.getString("key");
        getActivity().runOnUiThread(() -> {
            WebView v = views.get(key);
            if (v == null) { call.resolve(); return; }
            float d = getContext().getResources().getDisplayMetrics().density;
            int x = call.getInt("x", 0), y = call.getInt("y", 0);
            int w = call.getInt("width", 0), h = call.getInt("height", 0);
            boolean visible = Boolean.TRUE.equals(call.getBoolean("visible", false)) && w > 0 && h > 0;
            FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(Math.round(w * d), Math.round(h * d));
            lp.leftMargin = Math.round(x * d);
            lp.topMargin = Math.round(y * d);
            v.setLayoutParams(lp);
            v.setVisibility(visible ? View.VISIBLE : View.GONE);
            call.resolve();
        });
    }

    @PluginMethod
    public void action(final PluginCall call) {
        final String key = call.getString("key");
        final String name = call.getString("name", "");
        getActivity().runOnUiThread(() -> {
            WebView v = views.get(key);
            if (v != null) {
                if ("back".equals(name) && v.canGoBack()) v.goBack();
                else if ("forward".equals(name) && v.canGoForward()) v.goForward();
                else if ("reload".equals(name)) v.reload();
                else if ("stop".equals(name)) v.stopLoading();
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void close(final PluginCall call) {
        final String key = call.getString("key");
        getActivity().runOnUiThread(() -> {
            WebView v = views.remove(key);
            if (v != null) {
                container.removeView(v);
                v.stopLoading();
                v.destroy();
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void pageContext(final PluginCall call) {
        final String key = call.getString("key");
        getActivity().runOnUiThread(() -> {
            WebView v = views.get(key);
            if (v == null) { call.reject("Sekme yok"); return; }
            v.evaluateJavascript(CONTEXT_SCRIPT, value -> {
                JSObject o = new JSObject();
                o.put("json", value);
                call.resolve(o);
            });
        });
    }

    /** Yalnızca "ai" paneline mesaj gönderir (window.postMessage). */
    @PluginMethod
    public void post(final PluginCall call) {
        final String key = call.getString("key");
        final String json = call.getString("json", "null");
        getActivity().runOnUiThread(() -> {
            WebView v = "ai".equals(key) ? views.get(key) : null;
            if (v != null && isGlassly(android.net.Uri.parse(String.valueOf(v.getUrl())).getHost())) {
                String safe = json.replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
                v.evaluateJavascript("window.postMessage(" + safe + ",'*');", null);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setBlocker(PluginCall call) {
        blockerOn = !Boolean.FALSE.equals(call.getBoolean("enabled", true));
        call.resolve();
    }
}
