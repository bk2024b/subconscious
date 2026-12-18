import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.bkgt.subconscious',
  appName: 'Subconscious',
  webDir: 'dist',
  backgroundColor: '#0B0E1A',
  plugins: {
    SystemBars: {
      style: 'DARK',
    },
  },
};

export default config;
