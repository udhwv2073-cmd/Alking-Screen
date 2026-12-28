package com.alking.cameraai;

import android.os.Bundle;
import com.alking.cameraai.recorder.AlkingScreenRecorderPlugin;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AlkingScreenRecorderPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
