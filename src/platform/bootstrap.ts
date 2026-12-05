import { Capacitor } from '@capacitor/core';
import { installAndroidBridge } from './android';

// Electron'da window.glassly preload ile gelir; Android'de burada kurulur.
if (!(window as unknown as { glassly?: unknown }).glassly && Capacitor.isNativePlatform()) {
  installAndroidBridge();
}
