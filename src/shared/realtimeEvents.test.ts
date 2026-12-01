import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSeenEventTracker,
  findDrawForRealtimeNotification,
  parseRealtimeEventPayload,
} from './realtimeEvents';
import type { DrawRecord } from './types';

test('parseRealtimeEventPayload validates structured events and rejects malformed payloads', () => {
  const valid = parseRealtimeEventPayload(
    JSON.stringify({
      seq: 12,
      eventId: 'evt-1',
      type: 'fund:updated',
      fundId: 'fund-abc',
      kind: 'draw',
      drawId: 'draw-9',
      actorUserId: 'user-admin',
      timestamp: '2026-12-01T12:00:00.000Z',
    })
  );
  assert.deepEqual(valid, {
    seq: 12,
    eventId: 'evt-1',
    type: 'fund:updated',
    fundId: 'fund-abc',
    kind: 'draw',
    drawId: 'draw-9',
    actorUserId: 'user-admin',
    timestamp: '2026-12-01T12:00:00.000Z',
  });

  assert.equal(parseRealtimeEventPayload('not json'), null);
  assert.equal(
    parseRealtimeEventPayload(
      JSON.stringify({ eventId: 'evt-2', type: 'unknown:type', fundId: 'f', kind: 'draw', timestamp: 'x' })
    ),
    null
  );
  assert.equal(
    parseRealtimeEventPayload(
      JSON.stringify({ eventId: '', type: 'fund:updated', fundId: 'f', kind: 'draw', timestamp: 'x' })
    ),
    null
  );
});

test('createSeenEventTracker deduplicates event IDs idempotently and bounds memory', () => {
  const tracker = createSeenEventTracker(3);
  assert.equal(tracker.markAndCheckNew('e1'), true);
  assert.equal(tracker.markAndCheckNew('e1'), false);
  assert.equal(tracker.markAndCheckNew('e2'), true);
  assert.equal(tracker.markAndCheckNew('e3'), true);
  assert.equal(tracker.markAndCheckNew('e4'), true);
  // e1 was evicted after maxSize=3
  assert.equal(tracker.has('e1'), false);
  assert.equal(tracker.has('e4'), true);
});

test('findDrawForRealtimeNotification identifies new or matching draw records', () => {
  const draw1: DrawRecord = {
    id: 'draw-1',
    fundId: 'fund-1',
    cycleNumber: 1,
    periodNumber: 1,
    winnerUserId: 'u1',
    winnerName: 'Ali',
    winnerAvatarUrl: '',
    potAmount: 5000000,
    eligibleUserIds: ['u1', 'u2'],
    nonceHex: 'abc',
    proofHash: 'def',
    drawnByUserId: 'u-admin',
    drawnByName: 'Admin',
    drawnAt: '2026-12-01T10:00:00.000Z',
  };
  const draw2: DrawRecord = {
    ...draw1,
    id: 'draw-2',
    periodNumber: 2,
    winnerUserId: 'u2',
    winnerName: 'Sara',
  };

  assert.equal(findDrawForRealtimeNotification([draw1], [draw2, draw1], 'draw-2')?.id, 'draw-2');
  assert.equal(findDrawForRealtimeNotification([draw1], [draw2, draw1])?.id, 'draw-2');
  assert.equal(findDrawForRealtimeNotification([draw1], [draw1]), null);
});
