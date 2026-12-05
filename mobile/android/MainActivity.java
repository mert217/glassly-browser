package biz.glassly.browser;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(GlasslyWebViewPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
