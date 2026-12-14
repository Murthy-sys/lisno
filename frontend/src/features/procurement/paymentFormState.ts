import { useEffect } from "react";

export interface PaymentFormState { dirty: boolean; busy: boolean; }
export type PaymentFormStateListener = (state: PaymentFormState) => void;
export const cleanPaymentForm: PaymentFormState = { dirty: false, busy: false };

export function usePaymentFormState(listener: PaymentFormStateListener | undefined, dirty: boolean, busy: boolean) {
  useEffect(() => { listener?.({ dirty, busy }); }, [listener, dirty, busy]);
  useEffect(() => () => { listener?.(cleanPaymentForm); }, [listener]);
}
