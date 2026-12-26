'use client';

import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';
import { useSession } from './session';

/** Reports the balance to spend, or undefined. The server decides how much is actually used. */
export default function CoinOption({ onChange }: { onChange: (coinMinor: string | undefined) => void }) {
  const { user } = useSession();
  const [balance, setBalance] = useState('0');

  useEffect(() => {
    if (user) apiRequest<{ balanceMinor: string }>('/me/transfers/wallet').then((wallet) => setBalance(wallet.balanceMinor)).catch(() => setBalance('0'));
  }, [user]);

  if (!user || BigInt(balance) <= 0n) return null;
  return <label className="form-note">
    <input type="checkbox" onChange={(event) => onChange(event.target.checked ? balance : undefined)} /> Use my Folio Coins (balance {(Number(balance) / 100).toLocaleString('en-IN')}). At least ₹1 is paid in money, and an order already started keeps its original amount.
  </label>;
}
