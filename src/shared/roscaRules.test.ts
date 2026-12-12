import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLotteryCommitmentPayload,
  canAdminCreateAnotherFund,
  canAdminDeleteFund,
  canManageFundMembers,
  canViewFundInRole,
  caretIndexAfterFormatting,
  computeEffectiveFundLimit,
  computeFundProgress,
  countOpenMemberSlots,
  DEFAULT_FREE_MAX_FUNDS,
  deriveMemberDisplayStatus,
  filterSuperAdminFunds,
  formatCurrency,
  formatTomanInput,
  getEligibleCandidates,
  isSuperAdminEmail,
  isValidAppRole,
  matchesFundDeleteConfirmation,
  normalizeInviteCode,
  parseTomanInput,
  resolveDrawSelection,
  SUPER_ADMIN_EMAIL,
  toPersianDigits,
  validateFundLimitRequestInput,
} from './roscaRules';
import {
  DEFAULT_THEME_ID,
  THEME_PRESETS,
  getThemeDefinition,
  isValidThemePreset,
  resolveThemePreset,
} from './themes';
import {
  AVATAR_PRESETS,
  MAX_PROFILE_BIO_LENGTH,
  getUserInitials,
  isValidAvatarValue,
  validateAndNormalizeProfileInput,
} from './profileUtils';
import type { AdminFundOverview } from './types';

test('getEligibleCandidates excludes members who already won in the current cycle', () => {
  const members = [
    { userId: 'u1', name: 'Sara' },
    { userId: 'u2', name: 'Reza' },
    { userId: 'u3', name: 'Maryam' },
  ];
  const draws = [
    { cycleNumber: 1, winnerUserId: 'u3' },
    { cycleNumber: 2, winnerUserId: 'u1' },
  ];

  const eligibleCycle1 = getEligibleCandidates(members, draws, 1);
  assert.deepEqual(
    eligibleCycle1.map((c) => c.userId),
    ['u1', 'u2']
  );

  const eligibleCycle2 = getEligibleCandidates(members, draws, 2);
  assert.deepEqual(
    eligibleCycle2.map((c) => c.userId),
    ['u2', 'u3']
  );
});

test('computeFundProgress calculates collected amount and status counts accurately', () => {
  const progress = computeFundProgress(5_000_000, [
    { contributionStatus: 'admin_verified' },
    { contributionStatus: 'admin_verified' },
    { contributionStatus: 'member_confirmed' },
    { contributionStatus: 'pending' },
  ]);

  assert.equal(progress.totalMembers, 4);
  assert.equal(progress.verifiedCount, 2);
  assert.equal(progress.reportedCount, 1);
  assert.equal(progress.pendingCount, 1);
  assert.equal(progress.collectedAmount, 10_000_000);
  assert.equal(progress.expectedPotAmount, 20_000_000);
  assert.equal(progress.progressPercent, 50);
  assert.equal(progress.allVerified, false);
});

test('deriveMemberDisplayStatus prioritizes winner over payment state', () => {
  assert.equal(deriveMemberDisplayStatus(true, 'pending'), 'winner');
  assert.equal(deriveMemberDisplayStatus(false, 'admin_verified'), 'active');
  assert.equal(deriveMemberDisplayStatus(false, 'member_confirmed'), 'pending_payment');
  assert.equal(deriveMemberDisplayStatus(false, 'pending'), 'pending_payment');
});

test('resolveDrawSelection advances period within cycle and rolls over cycle when last eligible member wins', () => {
  const midCycle = resolveDrawSelection({
    eligibleCandidates: [
      { userId: 'u1', name: 'Sara' },
      { userId: 'u2', name: 'Reza' },
    ],
    currentCycle: 1,
    currentPeriod: 3,
    totalMembers: 4,
    randomIndex: 1,
  });

  assert.equal(midCycle.winner.userId, 'u2');
  assert.equal(midCycle.nextCycle, 1);
  assert.equal(midCycle.nextPeriod, 4);
  assert.equal(midCycle.cycleCompleted, false);

  const endCycle = resolveDrawSelection({
    eligibleCandidates: [{ userId: 'u1', name: 'Sara' }],
    currentCycle: 1,
    currentPeriod: 4,
    totalMembers: 4,
    randomIndex: 0,
  });

  assert.equal(endCycle.winner.userId, 'u1');
  assert.equal(endCycle.nextCycle, 2);
  assert.equal(endCycle.nextPeriod, 1);
  assert.equal(endCycle.cycleCompleted, true);
});

test('resolveDrawSelection throws when no eligible candidates remain', () => {
  assert.throws(() =>
    resolveDrawSelection({
      eligibleCandidates: [],
      currentCycle: 1,
      currentPeriod: 1,
      totalMembers: 3,
      randomIndex: 0,
    })
  );
});

test('buildLotteryCommitmentPayload sorts eligible IDs deterministically', () => {
  const payloadA = buildLotteryCommitmentPayload({
    fundId: 'f1',
    cycleNumber: 1,
    periodNumber: 2,
    eligibleUserIds: ['u3', 'u1', 'u2'],
    winnerUserId: 'u2',
    nonceHex: 'abcd',
    drawnAt: '2026-11-26T10:00:00.000Z',
  });
  const payloadB = buildLotteryCommitmentPayload({
    fundId: 'f1',
    cycleNumber: 1,
    periodNumber: 2,
    eligibleUserIds: ['u2', 'u3', 'u1'],
    winnerUserId: 'u2',
    nonceHex: 'abcd',
    drawnAt: '2026-11-26T10:00:00.000Z',
  });
  assert.equal(payloadA, payloadB);
});

test('Persian digit and currency formatting work cleanly', () => {
  assert.equal(toPersianDigits('12345'), '۱۲۳۴۵');
  assert.ok(formatCurrency(5000000, 'fa').includes('تومان'));
  assert.ok(formatCurrency(5000000, 'en').includes('Toman'));
});

test('matchesFundDeleteConfirmation validates exact fund name with safe Persian normalization', () => {
  assert.equal(matchesFundDeleteConfirmation('صندوق خانوادگی بهار', 'صندوق خانوادگی بهار'), true);
  assert.equal(matchesFundDeleteConfirmation('  صندوق   خانوادگی بهار  ', 'صندوق خانوادگی بهار'), true);
  assert.equal(matchesFundDeleteConfirmation('صندوق خانوادگي بهار', 'صندوق خانوادگی بهار'), true);
  assert.equal(matchesFundDeleteConfirmation('صندوق بهار', 'صندوق خانوادگی بهار'), false);
  assert.equal(matchesFundDeleteConfirmation('', 'صندوق خانوادگی بهار'), false);
});

test('filterSuperAdminFunds filters by archive status and search query', () => {
  const sampleFunds: AdminFundOverview[] = [
    {
      id: 'f1',
      name: 'صندوق خانوادگی بهار',
      description: '',
      contributionAmount: 5_000_000,
      period: 'monthly',
      startDate: '2026-09-23',
      maxMembers: 6,
      inviteCode: 'BAHAR-2026',
      adminId: 'u1',
      adminName: 'سارا محمدی',
      adminEmail: 'sara@hamafza.ir',
      currentCycle: 1,
      currentPeriod: 3,
      status: 'active',
      createdAt: '2026-09-20T09:00:00.000Z',
      deletedAt: null,
      memberCount: 6,
      drawCount: 2,
      verifiedCount: 4,
    },
    {
      id: 'f2',
      name: 'صندوق آزمایشی مهر',
      description: '',
      contributionAmount: 3_000_000,
      period: 'weekly',
      startDate: '2026-10-01',
      maxMembers: 5,
      inviteCode: 'HAF-TEST99',
      adminId: 'u2',
      adminName: 'رضا کریمی',
      adminEmail: 'reza@hamafza.ir',
      currentCycle: 1,
      currentPeriod: 1,
      status: 'active',
      createdAt: '2026-10-01T09:00:00.000Z',
      deletedAt: '2026-11-26T00:00:00.000Z',
      memberCount: 1,
      drawCount: 0,
      verifiedCount: 0,
    },
  ];

  assert.equal(filterSuperAdminFunds(sampleFunds, 'all', '').length, 2);
  assert.deepEqual(
    filterSuperAdminFunds(sampleFunds, 'active', '').map((f) => f.id),
    ['f1']
  );
  assert.deepEqual(
    filterSuperAdminFunds(sampleFunds, 'archived', '').map((f) => f.id),
    ['f2']
  );
  assert.deepEqual(
    filterSuperAdminFunds(sampleFunds, 'all', 'TECH').map((f) => f.id),
    []
  );
  assert.deepEqual(
    filterSuperAdminFunds(sampleFunds, 'all', 'BAHAR').map((f) => f.id),
    ['f1']
  );
  assert.deepEqual(
    filterSuperAdminFunds(sampleFunds, 'all', 'رضا').map((f) => f.id),
    ['f2']
  );
});

test('THEME_PRESETS defines 6 distinct themes (5 light + 1 dark obsidian) and validates/resolves presets safely', () => {
  assert.equal(THEME_PRESETS.length, 6);
  const ids = new Set(THEME_PRESETS.map((p) => p.id));
  assert.equal(ids.size, 6);
  for (const preset of THEME_PRESETS) {
    assert.equal(isValidThemePreset(preset.id), true);
    assert.match(preset.primaryHex, /^#[0-9A-F]{6}$/i);
    assert.match(preset.onPrimaryHex, /^#[0-9A-F]{6}$/i);
    assert.match(preset.accentHex, /^#[0-9A-F]{6}$/i);
    assert.match(preset.inkHex, /^#[0-9A-F]{6}$/i);
    assert.equal(getThemeDefinition(preset.id).id, preset.id);
  }
  assert.equal(DEFAULT_THEME_ID, 'obsidian');
  assert.equal(getThemeDefinition('obsidian').isDark, true);
  assert.equal(getThemeDefinition('forest').isDark, false);
  assert.equal(getThemeDefinition('forest').nameFa, 'کاخ زمرد');
  assert.equal(isValidThemePreset('unknown_theme'), false);
  assert.equal(resolveThemePreset('sunset'), 'sunset');
  assert.equal(resolveThemePreset('obsidian'), 'obsidian');
  assert.equal(resolveThemePreset('invalid'), DEFAULT_THEME_ID);
});

test('isValidAvatarValue allows safe presets, empty string, and raster base64 while blocking XSS vectors', () => {
  assert.equal(isValidAvatarValue(''), true);
  for (const preset of AVATAR_PRESETS) {
    assert.equal(isValidAvatarValue(preset.id), true);
  }
  assert.equal(isValidAvatarValue('data:image/jpeg;base64,/9j/4AAQSkZJRg=='), true);
  assert.equal(isValidAvatarValue('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(isValidAvatarValue('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isValidAvatarValue('javascript:alert(1)'), false);
  assert.equal(isValidAvatarValue('https://evil.example/a.png'), false);
  assert.equal(isValidAvatarValue('preset:unknown'), false);
});

test('validateAndNormalizeProfileInput enforces lengths, trims whitespace, and preserves safe values', () => {
  const valid = validateAndNormalizeProfileInput({
    name: '  سارا   محمدی  ',
    phone: ' 09123456781 ',
    bio: ' مدیر صندوق خانوادگی بهار ',
    avatarUrl: 'preset:arc',
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.name, 'سارا محمدی');
    assert.equal(valid.data.phone, '09123456781');
    assert.equal(valid.data.bio, 'مدیر صندوق خانوادگی بهار');
    assert.equal(valid.data.avatarUrl, 'preset:arc');
  }

  assert.deepEqual(validateAndNormalizeProfileInput({ name: ' س ' }), {
    ok: false,
    errorCode: 'NAME_REQUIRED',
  });
  assert.deepEqual(
    validateAndNormalizeProfileInput({
      name: 'Sara',
      bio: 'a'.repeat(MAX_PROFILE_BIO_LENGTH + 1),
    }),
    { ok: false, errorCode: 'BIO_TOO_LONG' }
  );
  assert.deepEqual(
    validateAndNormalizeProfileInput({
      name: 'Sara',
      avatarUrl: 'data:image/svg+xml;base64,PHN2Zz4=',
    }),
    { ok: false, errorCode: 'INVALID_AVATAR' }
  );
});

test('getUserInitials formats single and multi-word Persian/English names', () => {
  assert.equal(getUserInitials('سارا محمدی'), 'سم');
  assert.equal(getUserInitials('Sara Mohammadi'), 'SM');
  assert.equal(getUserInitials('Reza'), 'R');
  assert.equal(getUserInitials('   '), '؟');
});

test('isValidAppRole and normalizeInviteCode handle role checks and invite URLs cleanly', () => {
  assert.equal(isValidAppRole('admin'), true);
  assert.equal(isValidAppRole('member'), true);
  assert.equal(isValidAppRole('superadmin'), false);
  assert.equal(isValidAppRole(null), false);

  assert.equal(normalizeInviteCode(' haf-ab12cd34 '), 'HAF-AB12CD34');
  assert.equal(
    normalizeInviteCode('https://hamafza.example/?invite=haf-9f8e7d6c'),
    'HAF-9F8E7D6C'
  );
  assert.equal(normalizeInviteCode('/?invite=HAF-11223344'), 'HAF-11223344');
});

test('canViewFundInRole enforces strict admin fund isolation and member role scoping', () => {
  // Admin A owns Fund 1, Admin B owns Fund 2
  assert.equal(
    canViewFundInRole({
      fundAdminId: 'admin-a',
      viewerUserId: 'admin-a',
      activeRole: 'admin',
      membershipRole: 'admin',
    }),
    true
  );
  // Admin A cannot see Admin B's fund even if Admin A had a member row on Fund 2
  assert.equal(
    canViewFundInRole({
      fundAdminId: 'admin-b',
      viewerUserId: 'admin-a',
      activeRole: 'admin',
      membershipRole: 'member',
    }),
    false
  );
  // Unselected role cannot see any fund
  assert.equal(
    canViewFundInRole({
      fundAdminId: 'admin-a',
      viewerUserId: 'admin-a',
      activeRole: null,
      membershipRole: 'admin',
    }),
    false
  );
  // Member role sees member funds only
  assert.equal(
    canViewFundInRole({
      fundAdminId: 'admin-b',
      viewerUserId: 'user-m1',
      activeRole: 'member',
      membershipRole: 'member',
    }),
    true
  );
  assert.equal(
    canViewFundInRole({
      fundAdminId: 'admin-a',
      viewerUserId: 'admin-a',
      activeRole: 'member',
      membershipRole: 'admin',
    }),
    false
  );
});

test('canManageFundMembers and countOpenMemberSlots enforce admin ownership and slot limits', () => {
  assert.equal(
    canManageFundMembers({ fundAdminId: 'admin-a', actorUserId: 'admin-a', activeRole: 'admin' }),
    true
  );
  assert.equal(
    canManageFundMembers({ fundAdminId: 'admin-b', actorUserId: 'admin-a', activeRole: 'admin' }),
    false
  );
  assert.equal(
    canManageFundMembers({ fundAdminId: 'admin-a', actorUserId: 'admin-a', activeRole: 'member' }),
    false
  );
  assert.equal(countOpenMemberSlots(6, 2, 1), 3);
  assert.equal(countOpenMemberSlots(5, 4, 2), 0);
});

test('parseTomanInput, formatTomanInput, and caretIndexAfterFormatting format 3-digit Toman groups cleanly', () => {
  assert.equal(formatTomanInput('3000000'), '3,000,000');
  assert.equal(formatTomanInput('100000'), '100,000');
  assert.equal(formatTomanInput('12500000'), '12,500,000');
  assert.equal(formatTomanInput('۳۵۰۰۰۰۰'), '3,500,000');
  assert.equal(formatTomanInput('003000'), '3,000');
  assert.equal(formatTomanInput(''), '');
  assert.equal(parseTomanInput('3,500,000'), '3500000');
  assert.equal(parseTomanInput('۳,۵۰۰,۰۰۰'), '3500000');
  assert.equal(caretIndexAfterFormatting('35', '350,000'), 2);
  assert.equal(caretIndexAfterFormatting('35,00', '350,000'), 5);
  assert.equal(caretIndexAfterFormatting('3,500,000', '3,500,000'), 9);
  assert.equal(caretIndexAfterFormatting('', '3,000,000'), 0);
});

test('isSuperAdminEmail restricts super admin strictly to designated Gmail and canAdminDeleteFund enforces ownership', () => {
  assert.equal(SUPER_ADMIN_EMAIL, 'fuadmodaresirad@gmail.com');
  assert.equal(isSuperAdminEmail('fuadmodaresirad@gmail.com'), true);
  assert.equal(isSuperAdminEmail('  FUADMODARESIRAD@GMAIL.COM  '), true);
  assert.equal(isSuperAdminEmail('other@gmail.com'), false);
  assert.equal(isSuperAdminEmail(''), false);
  assert.equal(isSuperAdminEmail(null), false);

  assert.equal(canAdminDeleteFund({ adminId: 'user-1' }, 'user-1', 'admin'), true);
  assert.equal(canAdminDeleteFund({ adminId: 'user-1' }, 'user-2', 'admin'), false);
  assert.equal(canAdminDeleteFund({ adminId: 'user-1' }, 'user-1', 'member'), false);
  assert.equal(canAdminDeleteFund({ adminId: 'user-1' }, 'user-1', null), false);
  assert.equal(canAdminDeleteFund(null, 'user-1', 'admin'), false);
});

test('computeEffectiveFundLimit and canAdminCreateAnotherFund enforce free-tier 1-fund cap and super admin bypass', () => {
  assert.equal(DEFAULT_FREE_MAX_FUNDS, 1);
  assert.deepEqual(computeEffectiveFundLimit(null, 'user@example.com'), {
    isUnlimited: false,
    maxFunds: 1,
  });
  assert.deepEqual(computeEffectiveFundLimit(0, 'user@example.com'), {
    isUnlimited: false,
    maxFunds: 1,
  });
  assert.deepEqual(computeEffectiveFundLimit(4, 'user@example.com'), {
    isUnlimited: false,
    maxFunds: 4,
  });
  assert.deepEqual(computeEffectiveFundLimit(1, SUPER_ADMIN_EMAIL), {
    isUnlimited: true,
    maxFunds: 999,
  });

  // Regular free user can create 1st fund, blocked on 2nd
  assert.equal(canAdminCreateAnotherFund(0, 1, 'user@example.com'), true);
  assert.equal(canAdminCreateAnotherFund(1, 1, 'user@example.com'), false);
  // Approved user with max_funds=3 can create up to 3 funds
  assert.equal(canAdminCreateAnotherFund(1, 3, 'user@example.com'), true);
  assert.equal(canAdminCreateAnotherFund(2, 3, 'user@example.com'), true);
  assert.equal(canAdminCreateAnotherFund(3, 3, 'user@example.com'), false);
  // Super admin email is unrestricted
  assert.equal(canAdminCreateAnotherFund(25, 1, SUPER_ADMIN_EMAIL), true);
});

test('validateFundLimitRequestInput validates integer bounds, current limit progression, and reason text', () => {
  assert.deepEqual(
    validateFundLimitRequestInput({
      requestedLimit: 3,
      reason: '  نیاز به ایجاد   صندوق خانوادگی و همکاران  ',
      currentLimit: 1,
    }),
    {
      ok: true,
      requestedLimit: 3,
      reason: 'نیاز به ایجاد صندوق خانوادگی و همکاران',
    }
  );

  assert.deepEqual(
    validateFundLimitRequestInput({ requestedLimit: 1, reason: 'Valid reason here', currentLimit: 1 }),
    { ok: false, errorCode: 'INVALID_LIMIT' }
  );
  assert.deepEqual(
    validateFundLimitRequestInput({ requestedLimit: 51, reason: 'Valid reason here' }),
    { ok: false, errorCode: 'INVALID_LIMIT' }
  );
  assert.deepEqual(
    validateFundLimitRequestInput({ requestedLimit: 2.5, reason: 'Valid reason here' }),
    { ok: false, errorCode: 'INVALID_LIMIT' }
  );
  assert.deepEqual(
    validateFundLimitRequestInput({ requestedLimit: 3, reason: 'Valid reason here', currentLimit: 3 }),
    { ok: false, errorCode: 'LIMIT_NOT_HIGHER' }
  );
  assert.deepEqual(
    validateFundLimitRequestInput({ requestedLimit: 3, reason: 'abc' }),
    { ok: false, errorCode: 'REASON_TOO_SHORT' }
  );
  assert.deepEqual(
    validateFundLimitRequestInput({ requestedLimit: 3, reason: 'x'.repeat(401) }),
    { ok: false, errorCode: 'REASON_TOO_LONG' }
  );
});
