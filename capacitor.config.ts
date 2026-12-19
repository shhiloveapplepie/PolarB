import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.polarb.music',
  appName: 'PolarB',
  webDir: 'www',
  android: {
    allowMixedContent: false
  }
};

export default config;
