import { useEffect, useRef, useState } from 'react';
import { subscribeToToasts, ToastMessage } from '../utils/toast';

export function AppToastCapsule() {
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [visible, setVisible] = useState(false);
  const hideTimerRef = useRef<number | null>(null);
  const clearTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeToToasts((incoming) => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      if (clearTimerRef.current) window.clearTimeout(clearTimerRef.current);

      setToast(incoming);
      // Small tick ensures CSS transition animates cleanly when re-triggered
      window.requestAnimationFrame(() => setVisible(true));

      hideTimerRef.current = window.setTimeout(() => {
        setVisible(false);
        clearTimerRef.current = window.setTimeout(() => {
          setToast(null);
        }, 220);
      }, 2800);
    });

    return () => {
      unsubscribe();
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      if (clearTimerRef.current) window.clearTimeout(clearTimerRef.current);
    };
  }, []);

  if (!toast) return null;

  const dismiss = () => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    setVisible(false);
    clearTimerRef.current = window.setTimeout(() => setToast(null), 180);
  };

  return (
    <div className="app-toast-capsule-host" aria-live="assertive" role="status">
      <button
        type="button"
        className={`app-toast-capsule variant-${toast.variant} ${visible ? 'visible' : ''}`}
        onClick={dismiss}
      >
        <span className="toast-capsule-icon" aria-hidden="true">
          {toast.variant === 'caution' && (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
          )}
          {toast.variant === 'error' && (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <line x1="15" y1="9" x2="9" y2="15" />
              <line x1="9" y1="9" x2="15" y2="15" />
            </svg>
          )}
          {toast.variant === 'success' && (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          )}
          {toast.variant === 'info' && (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="16" x2="12" y2="12" />
              <line x1="12" y1="8" x2="12.01" y2="8" />
            </svg>
          )}
        </span>
        <span className="toast-capsule-text">{toast.message}</span>
      </button>
    </div>
  );
}
