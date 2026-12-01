import type {
  AdminAuditLog,
  AdminFundOverview,
  AppRole,
  FundDetail,
  FundPeriod,
  FundRemovalMode,
  FundSummary,
  Language,
  MemberInviteRecord,
  SuperAdminStatus,
  ThemePresetId,
  UserProfile,
} from '../shared/types';

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      credentials: 'same-origin',
      ...options,
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(options.headers || {}),
      },
    });
  } catch {
    throw new Error('Network connection error. Unable to reach the server.');
  }

  const rawText = await res.text().catch(() => '');
  let data: { error?: unknown } = {};
  if (rawText) {
    try {
      data = JSON.parse(rawText) as { error?: unknown };
    } catch {
      data = {};
    }
  }

  if (!res.ok) {
    if (typeof data.error === 'string' && data.error.trim()) {
      throw new Error(data.error);
    }
    throw new Error(`Request failed (HTTP ${res.status})`);
  }
  return data as T;
}

export const api = {
  getMe: () => request<{ user: UserProfile | null }>('/api/auth/me'),

  login: (email: string, password: string) =>
    request<{ user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  register: (payload: { name: string; email: string; phone: string; password: string }) =>
    request<{ user: UserProfile }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  selectRole: (role: AppRole) =>
    request<{ user: UserProfile }>('/api/auth/role', {
      method: 'POST',
      body: JSON.stringify({ role }),
    }),

  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  updateTheme: (theme: ThemePresetId) =>
    request<{ user: UserProfile }>('/api/auth/theme', {
      method: 'PATCH',
      body: JSON.stringify({ theme }),
    }),

  updateProfile: (payload: { name: string; phone: string; bio: string; avatarUrl: string }) =>
    request<{ user: UserProfile }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  listFunds: () => request<{ funds: FundSummary[] }>('/api/funds'),

  getFund: (fundId: string) =>
    request<{ fund: FundDetail }>(`/api/funds/${encodeURIComponent(fundId)}`),

  createFund: (payload: {
    name: string;
    description: string;
    contributionAmount: number;
    period: FundPeriod;
    startDate: string;
    maxMembers: number;
  }) =>
    request<{ fund: FundDetail }>('/api/funds', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteFund: (fundId: string, confirmName: string) =>
    request<{ ok: boolean }>(`/api/funds/${encodeURIComponent(fundId)}`, {
      method: 'DELETE',
      body: JSON.stringify({ confirmName }),
    }),

  joinFund: (inviteCode: string) =>
    request<{ fund: FundDetail }>('/api/funds/join', {
      method: 'POST',
      body: JSON.stringify({ inviteCode }),
    }),

  createInvitation: (
    fundId: string,
    payload: { targetName: string; targetEmail: string; targetPhone: string }
  ) =>
    request<{ invite: MemberInviteRecord; fund: FundDetail }>(
      `/api/funds/${encodeURIComponent(fundId)}/invitations`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  revokeInvitation: (fundId: string, inviteId: string) =>
    request<{ fund: FundDetail }>(
      `/api/funds/${encodeURIComponent(fundId)}/invitations/${encodeURIComponent(inviteId)}`,
      {
        method: 'DELETE',
      }
    ),

  addMember: (
    fundId: string,
    payload: { name: string; email: string; phone: string }
  ) =>
    request<{
      mode: 'added_directly' | 'invite_created';
      inviteCode?: string;
      invite?: MemberInviteRecord;
      fund: FundDetail;
    }>(`/api/funds/${encodeURIComponent(fundId)}/members`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  removeMember: (fundId: string, memberUserId: string) =>
    request<{ fund: FundDetail }>(
      `/api/funds/${encodeURIComponent(fundId)}/members/${encodeURIComponent(memberUserId)}`,
      {
        method: 'DELETE',
      }
    ),

  replaceMember: (
    fundId: string,
    memberUserId: string,
    payload: {
      newName: string;
      newEmail: string;
      newPhone: string;
      transferCurrentPayment?: boolean;
    }
  ) =>
    request<{
      mode: 'replaced_directly' | 'replaced_with_invite';
      inviteCode?: string;
      invite?: MemberInviteRecord;
      fund: FundDetail;
    }>(
      `/api/funds/${encodeURIComponent(fundId)}/members/${encodeURIComponent(memberUserId)}/replace`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  confirmOwnPayment: (fundId: string) =>
    request<{ fund: FundDetail }>(
      `/api/funds/${encodeURIComponent(fundId)}/contributions/confirm`,
      {
        method: 'POST',
      }
    ),

  verifyMemberPayment: (fundId: string, payload: { memberUserId?: string; verifyAll?: boolean }) =>
    request<{ fund: FundDetail }>(
      `/api/funds/${encodeURIComponent(fundId)}/contributions/verify`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  runDraw: (fundId: string) =>
    request<{
      fund: FundDetail;
      draw: FundDetail['draws'][number];
      cycleCompleted: boolean;
    }>(`/api/funds/${encodeURIComponent(fundId)}/draw`, {
      method: 'POST',
    }),

  chatAi: (payload: {
    message: string;
    fundId: string | null;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
    lang: Language;
  }) =>
    request<{ reply: string }>('/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getSuperAdminStatus: () => request<SuperAdminStatus>('/api/super-admin/status'),

  claimSuperAdmin: (passcode: string) =>
    request<{ ok: boolean; status: SuperAdminStatus }>('/api/super-admin/claim', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),

  loginSuperAdmin: (passcode: string) =>
    request<{ ok: boolean; status: SuperAdminStatus }>('/api/super-admin/login', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),

  lockSuperAdmin: () =>
    request<{ ok: boolean; status: SuperAdminStatus }>('/api/super-admin/lock', {
      method: 'POST',
    }),

  listSuperAdminFunds: () =>
    request<{ funds: AdminFundOverview[]; auditLogs: AdminAuditLog[] }>('/api/super-admin/funds'),

  removeFundAsSuperAdmin: (
    fundId: string,
    payload: { mode: FundRemovalMode; confirmName: string; reason?: string }
  ) =>
    request<{ ok: boolean; funds: AdminFundOverview[]; auditLogs: AdminAuditLog[] }>(
      `/api/super-admin/funds/${encodeURIComponent(fundId)}`,
      {
        method: 'DELETE',
        body: JSON.stringify(payload),
      }
    ),

  restoreFundAsSuperAdmin: (fundId: string, reason?: string) =>
    request<{ ok: boolean; funds: AdminFundOverview[]; auditLogs: AdminAuditLog[] }>(
      `/api/super-admin/funds/${encodeURIComponent(fundId)}/restore`,
      {
        method: 'POST',
        body: JSON.stringify({ reason: reason || '' }),
      }
    ),
};
