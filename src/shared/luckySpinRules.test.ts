import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canSpinToday,
  computeNextWheelRotation,
  formatShortParticipantLabel,
  getLocalDayKey,
  getLuckySpinStorageKey,
  getSliceIndexAtTopPointer,
  getTodaySpin,
  parseSpinHistory,
  pickRandomParticipantIndex,
  recordSpinEntry,
  serializeSpinHistory,
  type SpinHistoryEntry,
} from './luckySpinRules';

function makeEntry(overrides: Partial<SpinHistoryEntry> = {}): SpinHistoryEntry {
  return {
    id: 'spin-1',
    dayKey: '2026-11-27',
    spunAt: '2026-11-27T10:00:00.000Z',
    fundId: 'fund-1',
    fundName: 'صندوق نمونه',
    winnerUserId: 'user-2',
    winnerName: 'سارا محمدی',
    winnerAvatarUrl: '',
    participantsCount: 5,
    ...overrides,
  };
}

test('getLocalDayKey formats YYYY-MM-DD in local time', () => {
  const sample = new Date(2026, 10, 7, 23, 55, 0);
  assert.equal(getLocalDayKey(sample), '2026-11-07');
});

test('getLuckySpinStorageKey isolates state per user id', () => {
  assert.notEqual(getLuckySpinStorageKey('u1'), getLuckySpinStorageKey('u2'));
});

test('daily limit enforces 1 free spin per user per day', () => {
  const yesterday = makeEntry({ id: 'old', dayKey: '2026-11-26', spunAt: '2026-11-26T12:00:00.000Z' });
  assert.equal(canSpinToday([yesterday], '2026-11-27'), true);
  assert.equal(getTodaySpin([yesterday], '2026-11-27'), null);

  const today = makeEntry({ id: 'today', dayKey: '2026-11-27', spunAt: '2026-11-27T09:00:00.000Z' });
  const updated = recordSpinEntry([yesterday], today);
  assert.equal(updated.length, 2);
  assert.equal(updated[0].id, 'today');
  assert.equal(canSpinToday(updated, '2026-11-27'), false);
  assert.equal(getTodaySpin(updated, '2026-11-27')?.winnerName, 'سارا محمدی');
});

test('parseSpinHistory discards corrupt JSON or malformed records safely', () => {
  assert.deepEqual(parseSpinHistory(null), []);
  assert.deepEqual(parseSpinHistory('{bad-json'), []);

  const valid = makeEntry({ id: 'valid-1', dayKey: '2026-11-27' });
  const serialized = JSON.stringify([valid, { id: 123 }, { id: 'bad-date', dayKey: 'yesterday' }]);
  const parsed = parseSpinHistory(serialized);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].id, 'valid-1');
});

test('serializeSpinHistory and recordSpinEntry cap history at 12 newest entries', () => {
  let history: SpinHistoryEntry[] = [];
  for (let day = 1; day <= 15; day += 1) {
    const dayStr = String(day).padStart(2, '0');
    history = recordSpinEntry(
      history,
      makeEntry({
        id: `s-${day}`,
        dayKey: `2026-11-${dayStr}`,
        spunAt: `2026-11-${dayStr}T10:00:00.000Z`,
      })
    );
  }
  assert.equal(history.length, 12);
  assert.equal(history[0].dayKey, '2026-11-15');

  const roundTrip = parseSpinHistory(serializeSpinHistory(history));
  assert.equal(roundTrip.length, 12);
  assert.equal(roundTrip[0].id, 's-15');
});

test('computeNextWheelRotation always lands on exact winnerIndex under top pointer', () => {
  const counts = [1, 2, 3, 5, 7, 10, 14];
  const jitters = [-0.32, 0, 0.28];

  for (const totalSlices of counts) {
    let rotation = 37;
    for (let winnerIndex = 0; winnerIndex < totalSlices; winnerIndex += 1) {
      for (const jitterRatio of jitters) {
        const nextRot = computeNextWheelRotation({
          currentRotation: rotation,
          winnerIndex,
          totalSlices,
          fullTurns: 5,
          jitterRatio,
        });
        assert.ok(nextRot > rotation + 360 * 4);
        assert.equal(getSliceIndexAtTopPointer(nextRot, totalSlices), winnerIndex);
        rotation = nextRot;
      }
    }
  }
});

test('pickRandomParticipantIndex handles bounds safely', () => {
  assert.throws(() => pickRandomParticipantIndex(0), /NO_PARTICIPANTS/);
  assert.equal(pickRandomParticipantIndex(1, 0.8), 0);
  assert.equal(pickRandomParticipantIndex(4, 0), 0);
  assert.equal(pickRandomParticipantIndex(4, 0.999999), 3);
});

test('formatShortParticipantLabel trims and truncates cleanly', () => {
  assert.equal(formatShortParticipantLabel('  علی   رضایی ', 20), 'علی رضایی');
  assert.equal(formatShortParticipantLabel('امیرحسین محمدپور شیرازی', 10), 'امیرحسین…');
});
