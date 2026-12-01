import React, { useEffect, useRef, useState } from 'react';
import { Trash2, Upload, X } from 'lucide-react';
import { getCopy } from '../shared/i18n';
import {
  AVATAR_PRESETS,
  MAX_AVATAR_DATA_URI_LENGTH,
  MAX_PROFILE_BIO_LENGTH,
  MAX_PROFILE_NAME_LENGTH,
  MAX_PROFILE_PHONE_LENGTH,
  validateAndNormalizeProfileInput,
} from '../shared/profileUtils';
import { formatNumber } from '../shared/roscaRules';
import type { Language, UserProfile } from '../shared/types';
import { UserAvatar } from './UserAvatar';

interface ProfileModalProps {
  lang: Language;
  open: boolean;
  user: UserProfile;
  onClose: () => void;
  onSave: (payload: {
    name: string;
    phone: string;
    bio: string;
    avatarUrl: string;
  }) => Promise<void>;
}

function resizeImageFileToDataUri(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('FILE_READ_FAILED'));
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        reject(new Error('EMPTY_FILE'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('INVALID_IMAGE'));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('NO_CANVAS'));
          return;
        }
        const minSide = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
        const sx = Math.max(0, Math.floor(((img.naturalWidth || img.width) - minSide) / 2));
        const sy = Math.max(0, Math.floor(((img.naturalHeight || img.height) - minSide) / 2));
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

        let result = canvas.toDataURL('image/jpeg', 0.84);
        if (result.length > MAX_AVATAR_DATA_URI_LENGTH) {
          result = canvas.toDataURL('image/jpeg', 0.65);
        }
        if (result.length > MAX_AVATAR_DATA_URI_LENGTH) {
          reject(new Error('IMAGE_TOO_LARGE'));
          return;
        }
        resolve(result);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function ProfileModal({ lang, open, user, onClose, onSave }: ProfileModalProps) {
  const t = getCopy(lang);
  const p = t.profile;
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone);
  const [bio, setBio] = useState(user.bio);
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(user.name);
    setPhone(user.phone);
    setBio(user.bio);
    setAvatarUrl(user.avatarUrl);
    setError(null);
  }, [open, user]);

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    try {
      const dataUri = await resizeImageFileToDataUri(file);
      setAvatarUrl(dataUri);
    } catch {
      setError(p.uploadError);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const checked = validateAndNormalizeProfileInput({ name, phone, bio, avatarUrl });
    if (!checked.ok) {
      if (checked.errorCode === 'NAME_REQUIRED' || checked.errorCode === 'NAME_TOO_LONG') {
        setError(p.nameRequired);
      } else if (checked.errorCode === 'BIO_TOO_LONG') {
        setError(p.bioTooLong);
      } else {
        setError(p.uploadError);
      }
      return;
    }

    setBusy(true);
    try {
      await onSave(checked.data);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errors.generic);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-lg glass-modal rounded-t-3xl sm:rounded-2xl p-6 space-y-5 max-h-[92vh] overflow-y-auto">
        <div className="sm:hidden w-10 h-1.5 bg-[var(--theme-border-strong)] rounded-full mx-auto -mt-2 mb-1" />

        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 id="profile-modal-title" className="text-lg font-bold text-[var(--theme-ink)]">
              {p.modalTitle}
            </h2>
            <p className="text-xs text-[var(--theme-ink-muted)] leading-relaxed">{p.modalSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.actions.close}
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[var(--theme-ink-muted)] hover:bg-[var(--theme-surface-alt)] shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Avatar Preview + Upload + Presets */}
          <div className="p-4 rounded-2xl bg-[var(--theme-surface-soft)] border border-[var(--theme-border)] space-y-3.5">
            <div className="flex items-center gap-4">
              <UserAvatar name={name || user.name} avatarUrl={avatarUrl} size="xl" />
              <div className="flex-1 min-w-0 space-y-2">
                <p className="text-xs font-semibold text-[var(--theme-ink)]">{p.avatarLabel}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleFileChange}
                    className="sr-only"
                    aria-label={p.uploadPhoto}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-card)] text-xs font-semibold text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)] transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5 text-[var(--theme-primary)]" aria-hidden="true" />
                    <span>{p.uploadPhoto}</span>
                  </button>
                  {avatarUrl && (
                    <button
                      type="button"
                      onClick={() => setAvatarUrl('')}
                      className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl text-xs font-medium text-[var(--theme-danger-text)] hover:bg-[var(--theme-danger-bg)] transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{p.removePhoto}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-[var(--theme-border)]">
              <p className="text-[11px] font-medium text-[var(--theme-ink-muted)]">{p.presetsLabel}</p>
              <div
                role="radiogroup"
                aria-label={p.presetsLabel}
                className="grid grid-cols-6 gap-2"
              >
                {AVATAR_PRESETS.map((preset) => {
                  const selected = avatarUrl === preset.id;
                  const label = lang === 'fa' ? preset.nameFa : preset.nameEn;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={label}
                      title={label}
                      onClick={() => setAvatarUrl(preset.id)}
                      className={`min-h-[44px] rounded-xl flex items-center justify-center border transition-all ${
                        selected
                          ? 'border-[var(--theme-primary)] bg-[var(--theme-surface-card)] ring-2 ring-[var(--theme-primary)]/30'
                          : 'border-transparent hover:border-[var(--theme-border-strong)]'
                      }`}
                    >
                      <UserAvatar name={label} avatarUrl={preset.id} size="sm" />
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-[var(--theme-ink-subtle)]">{p.uploadHint}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="profile-name" className="block text-xs font-medium text-[var(--theme-ink-secondary)] mb-1.5">
                {p.nameLabel}
              </label>
              <input
                id="profile-name"
                type="text"
                required
                maxLength={MAX_PROFILE_NAME_LENGTH}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm text-[var(--theme-ink)] focus:outline-none focus:border-[var(--theme-primary)] focus:bg-[var(--theme-surface-card)]"
              />
            </div>

            <div>
              <label htmlFor="profile-phone" className="block text-xs font-medium text-[var(--theme-ink-secondary)] mb-1.5">
                {p.phoneLabel}
              </label>
              <input
                id="profile-phone"
                type="tel"
                dir="ltr"
                maxLength={MAX_PROFILE_PHONE_LENGTH}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={p.phonePlaceholder}
                className="w-full h-11 px-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm font-mono-tabular text-left text-[var(--theme-ink)] focus:outline-none focus:border-[var(--theme-primary)] focus:bg-[var(--theme-surface-card)]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="profile-email" className="block text-xs font-medium text-[var(--theme-ink-secondary)] mb-1.5">
              {p.emailLabel}
            </label>
            <input
              id="profile-email"
              type="email"
              dir="ltr"
              value={user.email}
              readOnly
              disabled
              className="w-full h-11 px-3.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-surface-alt)] text-sm text-[var(--theme-ink-muted)] text-left cursor-not-allowed"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label htmlFor="profile-bio" className="block text-xs font-medium text-[var(--theme-ink-secondary)]">
                {p.bioLabel}
              </label>
              <span className="text-[11px] text-[var(--theme-ink-subtle)] tabular-nums">
                {formatNumber(bio.length, lang)} / {formatNumber(MAX_PROFILE_BIO_LENGTH, lang)}
              </span>
            </div>
            <textarea
              id="profile-bio"
              rows={3}
              maxLength={MAX_PROFILE_BIO_LENGTH}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder={p.bioPlaceholder}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-sm text-[var(--theme-ink)] leading-relaxed focus:outline-none focus:border-[var(--theme-primary)] focus:bg-[var(--theme-surface-card)] resize-none"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-[var(--theme-danger-bg)] border border-[var(--theme-danger-border)] px-3.5 py-2.5 text-xs font-medium text-[var(--theme-danger-text)]"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl border border-[var(--theme-border-strong)] text-xs font-semibold text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)]"
            >
              {t.actions.cancel}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] px-5 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-xs font-semibold hover:bg-[var(--theme-primary-hover)] disabled:opacity-60"
            >
              {busy ? p.saving : p.saveChanges}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
