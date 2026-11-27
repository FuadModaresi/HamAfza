export interface SpinHistoryEntry {
  id: string;
  dayKey: string;
  spunAt: string;
  fundId: string;
  fundName: string;
  winnerUserId: string;
  winnerName: string;
  winnerAvatarUrl: string;
  participantsCount: number;
}

export interface SpinWheelParticipant {
  userId: string;
  name: string;
  avatarUrl: string;
}

export const MAX_SPIN_HISTORY = 12;

export function getLuckySpinStorageKey(userId: string): string {
  return `hamafza_lucky_spin_v1:${userId}`;
}

export function getLocalDayKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isValidDayKey(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function parseSpinHistory(raw: string | null): SpinHistoryEntry[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const valid: SpinHistoryEntry[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as Partial<SpinHistoryEntry>;
      if (
        typeof entry.id !== 'string' ||
        !isValidDayKey(entry.dayKey) ||
        typeof entry.spunAt !== 'string' ||
        typeof entry.fundId !== 'string' ||
        typeof entry.fundName !== 'string' ||
        typeof entry.winnerUserId !== 'string' ||
        typeof entry.winnerName !== 'string'
      ) {
        continue;
      }
      valid.push({
        id: entry.id,
        dayKey: entry.dayKey,
        spunAt: entry.spunAt,
        fundId: entry.fundId,
        fundName: entry.fundName,
        winnerUserId: entry.winnerUserId,
        winnerName: entry.winnerName,
        winnerAvatarUrl: typeof entry.winnerAvatarUrl === 'string' ? entry.winnerAvatarUrl : '',
        participantsCount:
          typeof entry.participantsCount === 'number' && entry.participantsCount > 0
            ? Math.round(entry.participantsCount)
            : 1,
      });
    }

    return valid
      .sort((a, b) => new Date(b.spunAt).getTime() - new Date(a.spunAt).getTime())
      .slice(0, MAX_SPIN_HISTORY);
  } catch {
    return [];
  }
}

export function serializeSpinHistory(history: SpinHistoryEntry[]): string {
  return JSON.stringify(history.slice(0, MAX_SPIN_HISTORY));
}

export function getTodaySpin(
  history: SpinHistoryEntry[],
  todayKey: string = getLocalDayKey()
): SpinHistoryEntry | null {
  return history.find((entry) => entry.dayKey === todayKey) ?? null;
}

export function canSpinToday(
  history: SpinHistoryEntry[],
  todayKey: string = getLocalDayKey()
): boolean {
  return getTodaySpin(history, todayKey) === null;
}

export function recordSpinEntry(
  history: SpinHistoryEntry[],
  entry: SpinHistoryEntry
): SpinHistoryEntry[] {
  const withoutSameDay = history.filter((item) => item.dayKey !== entry.dayKey);
  return [entry, ...withoutSameDay].slice(0, MAX_SPIN_HISTORY);
}

export function pickRandomParticipantIndex(length: number, randomValue: number = Math.random()): number {
  if (length <= 0) {
    throw new Error('NO_PARTICIPANTS');
  }
  if (length === 1) return 0;
  const clamped = Math.min(0.999999999, Math.max(0, randomValue));
  return Math.floor(clamped * length);
}

export function normalizeDegrees(deg: number): number {
  const mod = deg % 360;
  return mod < 0 ? mod + 360 : mod;
}

/**
 * Computes the next cumulative clockwise rotation (in degrees) so that slice `winnerIndex`
 * lands squarely under the top 12-o'clock pointer.
 *
 * Wheel slice `i` spans `[i * sliceAngle, (i + 1) * sliceAngle]` clockwise from 12 o'clock.
 * After rotating clockwise by `rotationDeg`, the wheel angle located at 12 o'clock is:
 * `wheelAngleAtTop = normalizeDegrees(360 - normalizeDegrees(rotationDeg))`.
 */
export function computeNextWheelRotation(params: {
  currentRotation: number;
  winnerIndex: number;
  totalSlices: number;
  fullTurns?: number;
  jitterRatio?: number;
}): number {
  const { currentRotation, winnerIndex, totalSlices, fullTurns = 5, jitterRatio = 0 } = params;
  if (totalSlices <= 0) {
    throw new Error('INVALID_SLICE_COUNT');
  }
  if (winnerIndex < 0 || winnerIndex >= totalSlices) {
    throw new Error('INVALID_WINNER_INDEX');
  }

  const sliceAngle = 360 / totalSlices;
  const clampedJitter = Math.max(-0.34, Math.min(0.34, jitterRatio));
  const targetWheelAngle = (winnerIndex + 0.5 + clampedJitter) * sliceAngle;
  const desiredMod = normalizeDegrees(360 - targetWheelAngle);
  const currentMod = normalizeDegrees(currentRotation);
  let deltaMod = desiredMod - currentMod;
  if (deltaMod <= 0) {
    deltaMod += 360;
  }

  return currentRotation + Math.max(1, Math.round(fullTurns)) * 360 + deltaMod;
}

export function getSliceIndexAtTopPointer(rotationDeg: number, totalSlices: number): number {
  if (totalSlices <= 0) return -1;
  const sliceAngle = 360 / totalSlices;
  const wheelAngleAtTop = normalizeDegrees(360 - normalizeDegrees(rotationDeg));
  return Math.min(totalSlices - 1, Math.floor(wheelAngleAtTop / sliceAngle));
}

export function formatShortParticipantLabel(name: string, maxChars: number = 14): string {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}
