declare module 'react-native-razorpay' {
  type Result = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
  const Razorpay: { open(options: { key: string; order_id: string; amount: number; currency: string; name: string; description?: string }): Promise<Result> };
  export default Razorpay;
}
