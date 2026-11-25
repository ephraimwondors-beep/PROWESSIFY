import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.prowessify.app',
  appName: 'Prowessify',
  webDir: 'dist',
  backgroundColor: '#37003C',
  android: {
    allowMixedContent: false,
    backgroundColor: '#37003C',
  },
  ...(process.env.CAPACITOR_SERVER_URL
    ? {
        server: {
          url: process.env.CAPACITOR_SERVER_URL,
          cleartext: process.env.CAPACITOR_SERVER_URL.startsWith('http://'),
        },
      }
    : {}),
};

export default config;
