export type ToastVariant = 'caution' | 'error' | 'success' | 'info';

export interface ToastMessage {
  id: number;
  message: string;
  variant: ToastVariant;
}

type ToastListener = (toast: ToastMessage) => void;

const listeners = new Set<ToastListener>();
let nextToastId = 1;

export function showCautionToast(message: string, variant: ToastVariant = 'caution') {
  const payload: ToastMessage = {
    id: nextToastId++,
    message,
    variant
  };
  listeners.forEach((listener) => listener(payload));
}

export function subscribeToToasts(listener: ToastListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
