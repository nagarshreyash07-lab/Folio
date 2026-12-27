import React from 'react';
import Constants from 'expo-constants';
import { useQuery } from '@tanstack/react-query';
import { Alert, Linking } from 'react-native';
import { apiRequest } from '../../api/client';
import { Action, Copy, Heading, Screen } from '../../ui/components';
type Release = { latestVersionCode: number; minimumVersionCode: number; apkUrl: string; sha256: string };
export function VersionGate({ children }: { children: React.ReactNode }) {
  const [dismissed, setDismissed] = React.useState<number | null>(null);
  const release = useQuery({ queryKey: ['android-release'], queryFn: () => apiRequest<Release>('/app/version', {}, false), retry: false, staleTime: 60_000 });
  const current = Constants.expoConfig?.android?.versionCode ?? 1;
  const data = release.data;
  async function openUpdate() {
    if (!data) return;
    try { const url = new URL(data.apkUrl); if (url.protocol !== 'https:' || url.username || url.password) throw new Error(); await Linking.openURL(url.toString()); }
    catch { Alert.alert('Update', 'Unable to open the update link.'); }
  }
  if (data && current < data.minimumVersionCode) return <Screen><Heading>Update required</Heading><Copy>Install the latest FOLIO version to continue.</Copy><Copy>SHA-256: {data.sha256}</Copy><Action title="Download update" onPress={() => void openUpdate()} /></Screen>;
  return <>{data && current < data.latestVersionCode && dismissed !== data.latestVersionCode ? <Screen><Heading>Update available</Heading><Copy>A newer FOLIO version is available.</Copy><Copy>SHA-256: {data.sha256}</Copy><Action title="Download update" onPress={() => void openUpdate()} /><Action secondary title="Continue with current version" onPress={() => setDismissed(data.latestVersionCode)} /></Screen> : children}</>;
}
