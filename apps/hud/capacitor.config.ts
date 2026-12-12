import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.aaravkeyal.jarvis2',
  appName: 'J.A.R.V.I.S. 2.0',
  webDir: 'dist',
  backgroundColor: '#05070c',
  server: {
    androidScheme: 'https',
    cleartext: true,
    allowNavigation: ['*'],
  },
  android: {
    allowMixedContent: true,
    backgroundColor: '#05070c',
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
