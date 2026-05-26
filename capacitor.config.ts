import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.stockmaster.app',
  appName: 'STOCKMASTER',
  webDir: 'dist',
  server: {
    androidScheme: 'https'
  }
};

export default config;
