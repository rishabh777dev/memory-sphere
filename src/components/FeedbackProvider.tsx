import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import * as FramerMotion from 'motion/react';

const { AnimatePresence, motion } = FramerMotion;

type ToastVariant = 'info' | 'success' | 'error';

interface ToastItem {
  id: number;
  message: string;
  variant: ToastVariant;
}

interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

interface FeedbackContextValue {
  toast: (message: string, variant?: ToastVariant) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const FeedbackContext = createContext<FeedbackContextValue | undefined>(undefined);

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<(ConfirmOptions & { resolve: (ok: boolean) => void }) | null>(null);
  const nextIdRef = useRef(1);
  const timersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  const dismissToast = useCallback((id: number) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback((message: string, variant: ToastVariant = 'info') => {
    const id = nextIdRef.current++;
    setToasts((prev) => [...prev.slice(-3), { id, message, variant }]);
    const timer = setTimeout(() => dismissToast(id), 4000);
    timersRef.current.set(id, timer);
  }, [dismissToast]);

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setConfirmState({ ...options, resolve });
    });
  }, []);

  const handleConfirmChoice = useCallback((accepted: boolean) => {
    setConfirmState((current) => {
      current?.resolve(accepted);
      return null;
    });
  }, []);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  useEffect(() => {
    if (!confirmState) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleConfirmChoice(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmState, handleConfirmChoice]);

  return (
    <FeedbackContext.Provider value={{ toast, confirm }}>
      {children}

      {/* Toast stack */}
      <div
        aria-live="polite"
        className="fixed bottom-6 right-6 z-[120] flex flex-col gap-3 max-w-sm w-[calc(100%-3rem)] pointer-events-none"
      >
        <AnimatePresence>
          {toasts.map((item) => {
            const Icon = item.variant === 'success' ? CheckCircle2 : item.variant === 'error' ? AlertCircle : Info;
            const accentClass =
              item.variant === 'success'
                ? 'border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                : item.variant === 'error'
                  ? 'border-red-500/30 text-red-600 dark:text-red-400'
                  : 'border-art-accent/30 text-art-accent';

            return (
              <motion.div
                key={item.id}
                role="status"
                initial={{ opacity: 0, y: 16, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.96 }}
                className={`pointer-events-auto warm-glass border ${accentClass} rounded-2xl px-4 py-3.5 shadow-xl flex items-start gap-3`}
              >
                <Icon size={18} className="shrink-0 mt-0.5" />
                <p className="text-xs font-bold text-art-text flex-1 leading-relaxed">{item.message}</p>
                <button
                  type="button"
                  onClick={() => dismissToast(item.id)}
                  aria-label="Dismiss notification"
                  className="text-art-text-dim hover:text-art-text"
                >
                  <X size={14} />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {/* Confirm modal */}
      <AnimatePresence>
        {confirmState && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[130] bg-black/60 backdrop-blur-md flex items-center justify-center p-6"
            onClick={() => handleConfirmChoice(false)}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={confirmState.title}
              initial={{ scale: 0.95, y: 16 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 16 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-art-bg border border-art-line rounded-[2rem] p-8 max-w-md w-full shadow-2xl space-y-6"
            >
              <div className="space-y-2">
                <h3 className="text-lg font-black uppercase tracking-[0.2em] text-art-text">
                  {confirmState.title}
                </h3>
                <p className="text-sm text-art-text-dim leading-relaxed">{confirmState.message}</p>
              </div>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => handleConfirmChoice(false)}
                  className="px-5 py-2.5 rounded-full warm-glass text-[11px] font-black uppercase tracking-widest text-art-text hover:text-art-accent transition-all"
                >
                  {confirmState.cancelLabel || 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirmChoice(true)}
                  className={`px-6 py-2.5 rounded-full text-[11px] font-black uppercase tracking-widest transition-all ${
                    confirmState.destructive
                      ? 'bg-red-500 text-white hover:bg-red-600'
                      : 'bg-art-text text-art-bg hover:bg-art-accent hover:text-white'
                  }`}
                >
                  {confirmState.confirmLabel || 'Confirm'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </FeedbackContext.Provider>
  );
}

export function useFeedback() {
  const context = useContext(FeedbackContext);
  if (context === undefined) {
    throw new Error('useFeedback must be used within a FeedbackProvider');
  }
  return context;
}
