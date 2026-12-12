import React, { useEffect, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import type { Language } from '../shared/types';

interface PasswordInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'dir'> {
  lang: Language;
  resetTrigger?: string | number | boolean;
}

export function PasswordInput({
  lang,
  resetTrigger,
  className = '',
  ...inputProps
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setVisible(false);
  }, [resetTrigger]);

  const toggleLabel = visible
    ? lang === 'fa'
      ? 'مخفی کردن رمز عبور'
      : 'Hide password'
    : lang === 'fa'
      ? 'نمایش رمز عبور'
      : 'Show password';

  return (
    <div className="relative">
      <input
        {...inputProps}
        type={visible ? 'text' : 'password'}
        dir="ltr"
        className={`w-full h-11 pl-3.5 pr-11 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm text-[var(--theme-ink)] text-left focus:outline-none focus:border-[var(--theme-primary)] focus:bg-[var(--theme-surface-card)] ${className}`}
      />
      <button
        type="button"
        onClick={() => setVisible((prev) => !prev)}
        aria-label={toggleLabel}
        aria-pressed={visible}
        title={toggleLabel}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-[var(--theme-ink-muted)] hover:text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--theme-primary)] cursor-pointer"
      >
        {visible ? (
          <EyeOff className="w-4 h-4" aria-hidden="true" />
        ) : (
          <Eye className="w-4 h-4" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
