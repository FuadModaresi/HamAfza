export type Language = 'fa' | 'en';

export type AppRole = 'admin' | 'member';

export type ThemePresetId = 'forest' | 'loyalty' | 'sunset' | 'golden_age' | 'sunrise' | 'obsidian';

export type FundPeriod = 'monthly' | 'weekly';

export type ContributionStatus = 'pending' | 'member_confirmed' | 'admin_verified';

export type MemberDisplayStatus = 'winner' | 'active' | 'pending_payment';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone: string;
  bio: string;
  avatarUrl: string;
  activeRole: AppRole | null;
  theme: ThemePresetId;
}

export interface MemberInviteRecord {
  id: string;
  fundId: string;
  inviteCode: string;
  targetName: string;
  targetEmail: string;
  targetPhone: string;
  status: 'pending' | 'accepted' | 'revoked';
  acceptedByUserId: string | null;
  acceptedByName: string | null;
  createdAt: string;
  acceptedAt: string | null;
}

export interface FundSummary {
  id: string;
  name: string;
  description: string;
  contributionAmount: number;
  period: FundPeriod;
  startDate: string;
  maxMembers: number;
  adminId: string;
  adminName: string;
  currentCycle: number;
  currentPeriod: number;
  status: 'active' | 'completed';
  createdAt: string;
  memberCount: number;
  myRole: 'admin' | 'member';
}

export interface FundMemberDetail {
  userId: string;
  name: string;
  email: string;
  phone: string;
  bio: string;
  avatarUrl: string;
  inviteCode: string;
  role: 'admin' | 'member';
  joinedAt: string;
  hasWonCurrentCycle: boolean;
  wonInPeriod: number | null;
  contributionStatus: ContributionStatus;
  memberConfirmedAt: string | null;
  adminVerifiedAt: string | null;
  displayStatus: MemberDisplayStatus;
}

export interface DrawRecord {
  id: string;
  fundId: string;
  cycleNumber: number;
  periodNumber: number;
  winnerUserId: string;
  winnerName: string;
  winnerAvatarUrl: string;
  potAmount: number;
  eligibleUserIds: string[];
  nonceHex: string;
  proofHash: string;
  drawnByUserId: string;
  drawnByName: string;
  drawnAt: string;
}

export interface FundDetail extends FundSummary {
  members: FundMemberDetail[];
  draws: DrawRecord[];
  invites: MemberInviteRecord[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export interface SuperAdminStatus {
  configuredViaEnv: boolean;
  claimed: boolean;
  isSuperAdmin: boolean;
}

export type SuperAdminFundFilter = 'all' | 'active' | 'archived';

export type FundRemovalMode = 'soft' | 'hard';

export interface AdminFundOverview {
  id: string;
  name: string;
  description: string;
  contributionAmount: number;
  period: FundPeriod;
  startDate: string;
  maxMembers: number;
  inviteCode: string;
  adminId: string;
  adminName: string;
  adminEmail: string;
  currentCycle: number;
  currentPeriod: number;
  status: 'active' | 'completed';
  createdAt: string;
  deletedAt: string | null;
  memberCount: number;
  drawCount: number;
  verifiedCount: number;
}

export type FundLimitRequestStatus = 'pending' | 'approved' | 'rejected';

export interface FundLimitRequestRecord {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  currentActiveFunds: number;
  currentMaxFunds: number;
  requestedLimit: number;
  reason: string;
  status: FundLimitRequestStatus;
  approvedLimit: number | null;
  reviewNote: string;
  reviewedByLabel: string;
  createdAt: string;
  reviewedAt: string | null;
}

export interface UserFundQuota {
  activeAdminFunds: number;
  maxFunds: number;
  isUnlimited: boolean;
  canCreateMore: boolean;
  latestRequest: FundLimitRequestRecord | null;
}

export interface AdminAuditLog {
  id: string;
  action:
    | 'soft_delete'
    | 'restore'
    | 'hard_delete'
    | 'claim_passcode'
    | 'approve_limit_request'
    | 'reject_limit_request';
  targetFundId: string;
  targetFundName: string;
  actorLabel: string;
  reason: string;
  createdAt: string;
}
