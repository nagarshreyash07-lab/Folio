import { router, useLocalSearchParams } from 'expo-router';
import { Market, Wallet } from '../features/commerce/components';
import { Screen, Action } from '../ui/components';
export default function CommerceScreen() { const { tab } = useLocalSearchParams<{ tab: string }>(); return <Screen><Action secondary title="Back" onPress={() => router.back()} />{tab === 'market' ? <Market /> : <Wallet />}</Screen>; }
