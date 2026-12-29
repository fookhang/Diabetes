package cn.diabetes.daily;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.*;

public final class MainActivity extends Activity {
    private WebView browser;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(0xff086860);
        getWindow().setNavigationBarColor(0xff086860);
        browser = new WebView(this);
        WebSettings config = browser.getSettings();
        config.setJavaScriptEnabled(true);
        config.setDomStorageEnabled(true);
        config.setAllowFileAccess(false);
        config.setAllowContentAccess(false);
        browser.setWebChromeClient(new WebChromeClient());
        browser.setWebViewClient(new LocalPages(getAssets()));
        setContentView(browser);
        browser.loadUrl(LocalPages.ORIGIN + "phone.html");
    }

    @Override public void onBackPressed() {
        if (browser.canGoBack()) browser.goBack();
        else super.onBackPressed();
    }

    @Override protected void onDestroy() {
        browser.destroy();
        super.onDestroy();
    }
}
