import type { DrawRecord } from './types';

export type RealtimeEventType = 'fund:updated' | 'fund:deleted' | 'funds:changed';

export type RealtimeEventKind =
  | 'contribution'
  | 'verify'
  | 'draw'
  | 'member'
  | 'invite'
  | 'profile'
  | 'fund_created'
  | 'fund_deleted'
  | 'fund_restored'
  | 'quota_updated';

export interface RealtimeEventMessage {
  seq?: number;
  eventId: string;
  type: RealtimeEventType;
  fundId: string;
  kind: RealtimeEventKind;
  drawId?: string;
  actorUserId?: string;
  timestamp: string;
}

const VALID_EVENT_TYPES = new Set<string>(['fund:updated', 'fund:deleted', 'funds:changed']);
const VALID_EVENT_KINDS = new Set<string>([
  'contribution',
  'verify',
  'draw',
  'member',
  'invite',
  'profile',
  'fund_created',
  'fund_deleted',
  'fund_restored',
  'quota_updated',
]);

export function parseRealtimeEventPayload(raw: string): RealtimeEventMessage | null {
  if (!raw || typeof raw !== 'string') return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (typeof parsed !== 'object' || parsed === null) return null;
  const obj = parsed as Record<string, unknown>;

  if (
    typeof obj.eventId !== 'string' ||
    !obj.eventId.trim() ||
    typeof obj.type !== 'string' ||
    !VALID_EVENT_TYPES.has(obj.type) ||
    typeof obj.fundId !== 'string' ||
    typeof obj.kind !== 'string' ||
    !VALID_EVENT_KINDS.has(obj.kind) ||
    typeof obj.timestamp !== 'string'
  ) {
    return null;
  }

  return {
    seq: typeof obj.seq === 'number' && Number.isFinite(obj.seq) ? obj.seq : undefined,
    eventId: obj.eventId,
    type: obj.type as RealtimeEventType,
    fundId: obj.fundId,
    kind: obj.kind as RealtimeEventKind,
    drawId: typeof obj.drawId === 'string' && obj.drawId ? obj.drawId : undefined,
    actorUserId:
      typeof obj.actorUserId === 'string' && obj.actorUserId ? obj.actorUserId : undefined,
    timestamp: obj.timestamp,
  };
}

export function createSeenEventTracker(maxSize = 200) {
  const seenQueue: string[] = [];
  const seenSet = new Set<string>();

  return {
    markAndCheckNew(eventId: string): boolean {
      if (!eventId || seenSet.has(eventId)) return false;
      seenSet.add(eventId);
      seenQueue.push(eventId);
      while (seenQueue.length > maxSize) {
        const evicted = seenQueue.shift();
        if (evicted) seenSet.delete(evicted);
      }
      return true;
    },
    has(eventId: string): boolean {
      return seenSet.has(eventId);
    },
  };
}

export function findDrawForRealtimeNotification(
  prevDraws: readonly DrawRecord[],
  nextDraws: readonly DrawRecord[],
  incomingDrawId?: string
): DrawRecord | null {
  if (nextDraws.length === 0) return null;
  if (incomingDrawId) {
    const exact = nextDraws.find((d) => d.id === incomingDrawId);
    if (exact) return exact;
  }
  const prevIds = new Set(prevDraws.map((d) => d.id));
  return nextDraws.find((d) => !prevIds.has(d.id)) ?? null;
}
