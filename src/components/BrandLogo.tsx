import React from 'react';
import { getCopy } from '../shared/i18n';
import type { Language } from '../shared/types';

interface BrandLogoProps {
  lang: Language;
  size?: 'sm' | 'md';
  className?: string;
}

export function BrandLogo({ lang, size = 'md', className = '' }: BrandLogoProps) {
  const t = getCopy(lang);
  const isSm = size === 'sm';

  const fontClass =
    lang === 'fa'
      ? isSm
        ? "font-['Lalezar','Vazirmatn',sans-serif] text-[22px] leading-none font-normal tracking-normal"
        : "font-['Lalezar','Vazirmatn',sans-serif] text-[27px] leading-none font-normal tracking-normal"
      : isSm
        ? "font-['Fraunces',Georgia,serif] text-lg leading-none font-bold tracking-[-0.02em]"
        : "font-['Fraunces',Georgia,serif] text-2xl leading-none font-bold tracking-[-0.02em]";

  const imgClass = isSm ? 'w-6 h-6 rounded-md shrink-0' : 'w-7 h-7 rounded-lg shrink-0';

  return (
    <span
      className={`inline-flex items-center ${isSm ? 'gap-2' : 'gap-2.5'} text-[var(--theme-primary)] whitespace-nowrap shrink-0 select-none ${fontClass} ${className}`}
    >
      <img
        src="/favicon.svg"
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className={imgClass}
      />
      <span>{t.brand}</span>
    </span>
  );
}
