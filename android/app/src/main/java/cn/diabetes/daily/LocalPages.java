package cn.diabetes.daily;

import android.content.res.AssetManager;
import android.webkit.*;
import java.io.IOException;

/** All pages come from the APK. Only the computer API is passed to the USB tunnel. */
final class LocalPages extends WebViewClient {
    static final String ORIGIN = "http://127.0.0.1:8788/";
    private final AssetManager assets;

    LocalPages(AssetManager assets) {
        this.assets = assets;
    }

    @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        String url = request.getUrl().toString();
        return !url.startsWith(ORIGIN) || url.startsWith(ORIGIN + "api/");
    }

    @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        String url = request.getUrl().toString();
        if (url.startsWith(ORIGIN + "api/")) return null;
        if (url.startsWith(ORIGIN)) {
            String path = request.getUrl().getPath().substring(1);
            try {
                return new WebResourceResponse(mime(path), null, assets.open(path));
            } catch (IOException unavailable) {
                // A missing bundled page must not be loaded from another server.
            }
        }
        return new WebResourceResponse("text/plain", null, null);
    }

    private static String mime(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".js")) return "application/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".png")) return "image/png";
        if (path.endsWith(".svg")) return "image/svg+xml";
        if (path.endsWith(".woff2")) return "font/woff2";
        if (path.endsWith(".ttf")) return "font/ttf";
        return "image/jpeg";
    }
}
