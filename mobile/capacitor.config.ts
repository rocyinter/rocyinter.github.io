import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.rocyinter.marketplace',
  appName: 'ROCYINTER',
  webDir: 'public',
  android: {
    allowMixedContent: false,
    backgroundColor: '#101C2C',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      launchAutoHide: true,
      launchFadeOutDuration: 250,
      backgroundColor: '#101C2C',
      showSpinner: false,
    },
  },
};

export default config;
