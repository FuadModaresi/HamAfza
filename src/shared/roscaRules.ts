import type {
  AdminFundOverview,
  AppRole,
  ContributionStatus,
  DrawRecord,
  FundMemberDetail,
  Language,
  MemberDisplayStatus,
  SuperAdminFundFilter,
} from './types';

export interface EligibleCandidate {
  userId: string;
  name: string;
}

export interface FundProgressStats {
  totalMembers: number;
  verifiedCount: number;
  reportedCount: number;
  pendingCount: number;
  collectedAmount: number;
  expectedPotAmount: number;
  progressPercent: number;
  allVerified: boolean;
}

export interface DrawSelectionInput {
  eligibleCandidates: EligibleCandidate[];
  currentCycle: number;
  currentPeriod: number;
  totalMembers: number;
  randomIndex: number;
}

export interface DrawSelectionResult {
  winner: EligibleCandidate;
  nextCycle: number;
  nextPeriod: number;
  cycleCompleted: boolean;
}

export function getEligibleCandidates(
  members: Array<{ userId: string; name: string }>,
  draws: Array<Pick<DrawRecord, 'cycleNumber' | 'winnerUserId'>>,
  currentCycle: number
): EligibleCandidate[] {
  const winnersInCycle = new Set(
    draws.filter((d) => d.cycleNumber === currentCycle).map((d) => d.winnerUserId)
  );
  return members
    .filter((m) => !winnersInCycle.has(m.userId))
    .map((m) => ({ userId: m.userId, name: m.name }));
}

export function deriveMemberDisplayStatus(
  hasWonCurrentCycle: boolean,
  contributionStatus: ContributionStatus
): MemberDisplayStatus {
  if (hasWonCurrentCycle) return 'winner';
  if (contributionStatus === 'admin_verified') return 'active';
  return 'pending_payment';
}

export function computeFundProgress(
  contributionAmount: number,
  members: Array<Pick<FundMemberDetail, 'contributionStatus'>>
): FundProgressStats {
  const totalMembers = members.length;
  let verifiedCount = 0;
  let reportedCount = 0;
  let pendingCount = 0;

  for (const m of members) {
    if (m.contributionStatus === 'admin_verified') verifiedCount += 1;
    else if (m.contributionStatus === 'member_confirmed') reportedCount += 1;
    else pendingCount += 1;
  }

  const expectedPotAmount = totalMembers * contributionAmount;
  const collectedAmount = verifiedCount * contributionAmount;
  const progressPercent =
    totalMembers === 0 ? 0 : Math.round((verifiedCount / totalMembers) * 100);

  return {
    totalMembers,
    verifiedCount,
    reportedCount,
    pendingCount,
    collectedAmount,
    expectedPotAmount,
    progressPercent,
    allVerified: totalMembers > 0 && verifiedCount === totalMembers,
  };
}

export function resolveDrawSelection(input: DrawSelectionInput): DrawSelectionResult {
  const { eligibleCandidates, currentCycle, currentPeriod, totalMembers, randomIndex } = input;
  if (eligibleCandidates.length === 0) {
    throw new Error('NO_ELIGIBLE_CANDIDATES');
  }
  if (randomIndex < 0 || randomIndex >= eligibleCandidates.length) {
    throw new Error('INVALID_RANDOM_INDEX');
  }

  const winner = eligibleCandidates[randomIndex];
  const remainingAfterDraw = eligibleCandidates.length - 1;
  const cycleCompleted = remainingAfterDraw === 0 && totalMembers > 0;

  return {
    winner,
    nextCycle: cycleCompleted ? currentCycle + 1 : currentCycle,
    nextPeriod: cycleCompleted ? 1 : currentPeriod + 1,
    cycleCompleted,
  };
}

export function buildLotteryCommitmentPayload(params: {
  fundId: string;
  cycleNumber: number;
  periodNumber: number;
  eligibleUserIds: string[];
  winnerUserId: string;
  nonceHex: string;
  drawnAt: string;
}): string {
  const sortedEligible = [...params.eligibleUserIds].sort();
  return JSON.stringify({
    fundId: params.fundId,
    cycleNumber: params.cycleNumber,
    periodNumber: params.periodNumber,
    eligibleUserIds: sortedEligible,
    winnerUserId: params.winnerUserId,
    nonceHex: params.nonceHex,
    drawnAt: params.drawnAt,
  });
}

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toPersianDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)]);
}

export function formatNumber(value: number, lang: Language): string {
  const formatted = new Intl.NumberFormat(lang === 'fa' ? 'fa-IR' : 'en-US').format(value);
  return formatted;
}

export function formatCurrency(amount: number, lang: Language): string {
  const num = formatNumber(amount, lang);
  return lang === 'fa' ? `${num} تومان` : `${num} Toman`;
}

export function formatDisplayDate(isoOrDate: string, lang: Language): string {
  const date = new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) return isoOrDate;
  if (lang === 'fa') {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(date);
  }
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

export function formatDisplayDateTime(iso: string, lang: Language): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  if (lang === 'fa') {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  }
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function normalizeFundConfirmationText(value: string): string {
  return value
    .replace(/\u200c/g, ' ')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .trim()
    .replace(/\s+/g, ' ');
}

export function matchesFundDeleteConfirmation(
  enteredName: string,
  targetFundName: string
): boolean {
  const normalizedTarget = normalizeFundConfirmationText(targetFundName);
  if (!normalizedTarget) return false;
  return normalizeFundConfirmationText(enteredName) === normalizedTarget;
}

export function filterSuperAdminFunds(
  funds: AdminFundOverview[],
  filter: SuperAdminFundFilter,
  searchQuery: string
): AdminFundOverview[] {
  const q = normalizeFundConfirmationText(searchQuery).toLowerCase();
  return funds.filter((fund) => {
    const isArchived = fund.deletedAt !== null;
    if (filter === 'active' && isArchived) return false;
    if (filter === 'archived' && !isArchived) return false;
    if (!q) return true;

    const haystack = [fund.name, fund.inviteCode, fund.adminName, fund.adminEmail]
      .map((field) => normalizeFundConfirmationText(field).toLowerCase())
      .join(' ');
    return haystack.includes(q);
  });
}

export const SUPER_ADMIN_EMAIL = 'fuadmodaresirad@gmail.com';
export const DEFAULT_FREE_MAX_FUNDS = 1;
export const MAX_FUND_LIMIT_REQUEST = 50;
export const MIN_LIMIT_REQUEST_REASON_LEN = 5;
export const MAX_LIMIT_REQUEST_REASON_LEN = 400;

export function isSuperAdminEmail(email: string | null | undefined): boolean {
  if (typeof email !== 'string') return false;
  return email.trim().toLowerCase() === SUPER_ADMIN_EMAIL;
}

export function computeEffectiveFundLimit(
  maxFundsFromDb: number | null | undefined,
  email: string | null | undefined
): { isUnlimited: boolean; maxFunds: number } {
  if (isSuperAdminEmail(email)) {
    return { isUnlimited: true, maxFunds: 999 };
  }
  const parsed = Number(maxFundsFromDb);
  const normalized = Number.isFinite(parsed)
    ? Math.max(DEFAULT_FREE_MAX_FUNDS, Math.floor(parsed))
    : DEFAULT_FREE_MAX_FUNDS;
  return { isUnlimited: false, maxFunds: normalized };
}

export function canAdminCreateAnotherFund(
  activeAdminFundCount: number,
  maxFundsFromDb: number | null | undefined,
  email: string | null | undefined
): boolean {
  const { isUnlimited, maxFunds } = computeEffectiveFundLimit(maxFundsFromDb, email);
  if (isUnlimited) return true;
  const safeActiveCount = Number.isFinite(activeAdminFundCount)
    ? Math.max(0, Math.floor(activeAdminFundCount))
    : 0;
  return safeActiveCount < maxFunds;
}

export type FundLimitRequestValidationResult =
  | { ok: true; requestedLimit: number; reason: string }
  | {
      ok: false;
      errorCode: 'INVALID_LIMIT' | 'LIMIT_NOT_HIGHER' | 'REASON_TOO_SHORT' | 'REASON_TOO_LONG';
    };

export function validateFundLimitRequestInput(input: {
  requestedLimit: unknown;
  reason: unknown;
  currentLimit?: number;
}): FundLimitRequestValidationResult {
  const numericLimit = Number(input.requestedLimit);
  if (
    !Number.isInteger(numericLimit) ||
    numericLimit < 2 ||
    numericLimit > MAX_FUND_LIMIT_REQUEST
  ) {
    return { ok: false, errorCode: 'INVALID_LIMIT' };
  }
  if (
    typeof input.currentLimit === 'number' &&
    Number.isFinite(input.currentLimit) &&
    numericLimit <= input.currentLimit
  ) {
    return { ok: false, errorCode: 'LIMIT_NOT_HIGHER' };
  }

  const rawReason = typeof input.reason === 'string' ? input.reason.trim().replace(/\s+/g, ' ') : '';
  if (rawReason.length < MIN_LIMIT_REQUEST_REASON_LEN) {
    return { ok: false, errorCode: 'REASON_TOO_SHORT' };
  }
  if (rawReason.length > MAX_LIMIT_REQUEST_REASON_LEN) {
    return { ok: false, errorCode: 'REASON_TOO_LONG' };
  }

  return { ok: true, requestedLimit: numericLimit, reason: rawReason };
}

export function canAdminDeleteFund(
  fund: { adminId: string } | null | undefined,
  userId: string | null | undefined,
  activeRole: AppRole | null | undefined
): boolean {
  if (!fund || !userId) return false;
  return activeRole === 'admin' && fund.adminId === userId;
}

export function isValidAppRole(value: unknown): value is AppRole {
  return value === 'admin' || value === 'member';
}

export function normalizeInviteCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    if (trimmed.includes('://') || trimmed.includes('invite=')) {
      const url = trimmed.includes('://')
        ? new URL(trimmed)
        : new URL(`https://local.invalid/${trimmed.replace(/^\/+/, '')}`);
      const param = url.searchParams.get('invite');
      if (param) {
        return param.trim().toUpperCase();
      }
    }
  } catch {
    // Fall back to direct string normalization
  }
  return trimmed.toUpperCase();
}

export function canViewFundInRole(params: {
  fundAdminId: string;
  viewerUserId: string;
  activeRole: AppRole | null;
  membershipRole: 'admin' | 'member' | null;
}): boolean {
  const { fundAdminId, viewerUserId, activeRole, membershipRole } = params;
  if (!activeRole || !viewerUserId || !membershipRole) return false;
  if (activeRole === 'admin') {
    return fundAdminId === viewerUserId && membershipRole === 'admin';
  }
  return membershipRole === 'member';
}

export function canManageFundMembers(params: {
  fundAdminId: string;
  actorUserId: string;
  activeRole: AppRole | null;
}): boolean {
  return (
    params.activeRole === 'admin' &&
    Boolean(params.actorUserId) &&
    params.fundAdminId === params.actorUserId
  );
}

export function countOpenMemberSlots(
  maxMembers: number,
  currentMembers: number,
  pendingInvites: number
): number {
  return Math.max(0, maxMembers - currentMembers - pendingInvites);
}

const PERSIAN_OR_ARABIC_DIGITS: Record<string, string> = {
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
};

export function parseTomanInput(raw: string): string {
  const normalized = raw.replace(/[۰-۹٠-٩]/g, (ch) => PERSIAN_OR_ARABIC_DIGITS[ch] ?? ch);
  return normalized.replace(/\D+/g, '');
}

export function formatTomanInput(raw: string): string {
  const digits = parseTomanInput(raw);
  if (!digits) return '';
  const trimmedLeadingZeros = digits.replace(/^0+(?=\d)/, '');
  return trimmedLeadingZeros.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function caretIndexAfterFormatting(rawBeforeCaret: string, formattedValue: string): number {
  const digitsBefore = parseTomanInput(rawBeforeCaret).length;
  if (digitsBefore === 0) return 0;
  let seenDigits = 0;
  for (let i = 0; i < formattedValue.length; i += 1) {
    if (/\d/.test(formattedValue[i])) {
      seenDigits += 1;
      if (seenDigits === digitsBefore) {
        return i + 1;
      }
    }
  }
  return formattedValue.length;
}

