import { Redirect } from 'expo-router';
import { useSession } from '../features/auth/session';
import { Action, Loading, Notice, Screen } from '../ui/components';
export default function Index() {
  const session = useSession();
  if (session.loading) return <Loading />;
  if (session.error) return <Screen><Notice error>{session.error}</Notice><Action title="Retry connection" onPress={() => void session.retry()} /></Screen>;
  return <Redirect href={session.user ? '/(main)/home' : '/login'} />;
}
