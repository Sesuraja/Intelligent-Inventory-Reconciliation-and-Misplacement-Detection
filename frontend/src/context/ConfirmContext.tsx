import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertTriangle, HelpCircle, X } from 'lucide-react';

export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'theme';
}

interface ActiveDialog extends ConfirmOptions {
  mode: 'confirm' | 'alert';
  resolve: (value: boolean) => void;
}

interface ConfirmContextType {
  confirm: (opts: ConfirmOptions | string) => Promise<boolean>;
  notify: (opts: Omit<ConfirmOptions, 'cancelLabel'> | string) => Promise<void>;
}

const ConfirmContext = createContext<ConfirmContextType | undefined>(undefined);

export const ConfirmProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [dialog, setDialog] = useState<ActiveDialog | null>(null);
  const confirmBtnRef = useRef<HTMLButtonElement>(null);

  const confirm = useCallback((opts: ConfirmOptions | string): Promise<boolean> => {
    const normalized: ConfirmOptions = typeof opts === 'string' ? { message: opts } : opts;
    return new Promise<boolean>((resolve) => {
      setDialog({
        title: normalized.title || 'Confirm Action',
        message: normalized.message,
        confirmLabel: normalized.confirmLabel || 'Confirm',
        cancelLabel: normalized.cancelLabel || 'Cancel',
        tone: normalized.tone || 'theme',
        mode: 'confirm',
        resolve,
      });
    });
  }, []);

  const notify = useCallback((opts: Omit<ConfirmOptions, 'cancelLabel'> | string): Promise<void> => {
    const normalized: ConfirmOptions = typeof opts === 'string' ? { message: opts } : opts;
    return new Promise<void>((resolve) => {
      setDialog({
        title: normalized.title || 'Notice',
        message: normalized.message,
        confirmLabel: normalized.confirmLabel || 'OK',
        tone: normalized.tone || 'theme',
        mode: 'alert',
        resolve: () => resolve(),
      });
    });
  }, []);

  const closeWith = useCallback((result: boolean) => {
    setDialog((prev) => {
      if (prev) prev.resolve(result);
      return null;
    });
  }, []);

  useEffect(() => {
    if (!dialog) return;
    confirmBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeWith(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dialog, closeWith]);

  const isDanger = dialog?.tone === 'danger';

  return (
    <ConfirmContext.Provider value={{ confirm, notify }}>
      {children}
      {dialog && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="themed-confirm-title"
          onClick={() => closeWith(false)}
        >
          <div
            className="form-panel w-full max-w-md overflow-hidden bg-white"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Theme Accent Top Strip */}
            <div
              className="h-1.5 w-full"
              style={{ backgroundColor: isDanger ? '#dc2626' : 'var(--action)' }}
            />

            <div className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                      isDanger
                        ? 'bg-rose-50 border-rose-200 text-rose-600'
                        : 'bg-[var(--brand-tint)] border-[var(--peach)] text-[var(--action)]'
                    }`}
                  >
                    {isDanger ? <AlertTriangle className="w-5 h-5" /> : <HelpCircle className="w-5 h-5" />}
                  </div>
                  <h3 id="themed-confirm-title" className="text-[17px] font-bold text-[#222222]">
                    {dialog.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => closeWith(false)}
                  aria-label="Close dialog"
                  className="p-1.5 rounded-full text-slate-500 hover:bg-slate-100 transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-[14px] leading-relaxed text-[#3f3b36] break-words">
                {dialog.message}
              </p>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[var(--line)]">
                {dialog.mode === 'confirm' && (
                  <button
                    type="button"
                    onClick={() => closeWith(false)}
                    className="action-secondary"
                  >
                    {dialog.cancelLabel}
                  </button>
                )}
                <button
                  ref={confirmBtnRef}
                  type="button"
                  onClick={() => closeWith(true)}
                  className="action-primary"
                  style={
                    isDanger
                      ? { backgroundColor: '#dc2626', borderColor: 'transparent' }
                      : undefined
                  }
                >
                  {dialog.confirmLabel}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
};

export const useConfirm = (): ConfirmContextType => {
  const ctx = useContext(ConfirmContext);
  if (!ctx) {
    throw new Error('useConfirm must be used within a ConfirmProvider');
  }
  return ctx;
};
