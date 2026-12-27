import type { ExpoConfig } from 'expo/config';
const config: ExpoConfig = {
  name: 'FOLIO', slug: 'folio-mobile', version: '0.1.0', scheme: 'folio',
  plugins: ['expo-router', 'expo-secure-store', 'expo-sqlite'],
  // No Android backup: reading notes must stay on this device.
  android: { versionCode: 1, allowBackup: false, ...(process.env.FOLIO_ANDROID_PACKAGE ? { package: process.env.FOLIO_ANDROID_PACKAGE } : {}) },
  extra: { apiUrl: process.env.EXPO_PUBLIC_FOLIO_API_URL, websiteUrl: process.env.EXPO_PUBLIC_FOLIO_WEBSITE_URL },
};
export default config;
