import { useLocalSearchParams } from 'expo-router';
import { ChatScreen } from '../../features/social/screens';
export default function Chat() { const { id, name } = useLocalSearchParams<{ id: string; name?: string }>(); return <ChatScreen id={id} name={name ?? 'Chat'} />; }
