import test from 'node:test';
import assert from 'node:assert/strict';
import { getPortfolioCopy, simulateSampleCycle } from './portfolioData';

test('getPortfolioCopy provides balanced bilingual showcase, 4 steps per role, and 4 FAQs', () => {
  for (const lang of ['fa', 'en'] as const) {
    const data = getPortfolioCopy(lang);
    assert.equal(data.highlights.length, 4);
    assert.equal(data.stepsByRole.admin.length, 4);
    assert.equal(data.stepsByRole.member.length, 4);
    assert.equal(data.faqs.length, 4);
    assert.ok(data.heroTitle.trim().length > 10);
    assert.ok(data.navLabel.trim().length > 0);
  }
});

test('simulateSampleCycle calculates total pot accurately and excludes prior winners deterministically', () => {
  const seenWinners = new Set<string>();

  for (let round = 1; round <= 4; round += 1) {
    const state = simulateSampleCycle(round, 'en');
    assert.equal(state.round, round);
    assert.equal(state.totalMembers, 4);
    assert.equal(state.totalPot, 8_000_000);
    assert.equal(state.eligibleCount, 4 - round);
    assert.equal(state.winnersSoFar.length, round);
    assert.equal(seenWinners.has(state.currentWinner), false);
    seenWinners.add(state.currentWinner);

    const wonMembers = state.members.filter((m) => m.wonInRound !== null);
    assert.equal(wonMembers.length, round);
  }

  assert.equal(seenWinners.size, 4);
});

test('simulateSampleCycle clamps out-of-range round numbers safely', () => {
  assert.equal(simulateSampleCycle(0, 'fa').round, 1);
  assert.equal(simulateSampleCycle(-5, 'fa').round, 1);
  assert.equal(simulateSampleCycle(99, 'fa').round, 4);
});
