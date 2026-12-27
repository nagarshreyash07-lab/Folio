// Razorpay accepts integer minor units. Never round or compute a payable amount here.
export function providerAmount(value: string | undefined, currency: string | undefined): number {
 if (!value || !/^\d+$/.test(value) || currency !== 'INR') throw new Error('Invalid checkout amount.');
 const amount = Number(value);
 if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('Invalid checkout amount.');
 return amount;
}
