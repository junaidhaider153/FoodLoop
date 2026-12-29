import type {
  OrgMemberRole,
  OrganizationType,
  SystemRole,
  VerificationStatus,
} from "@foodloop/contracts";

export const AUTH_PROVIDER = Symbol("AUTH_PROVIDER");

export interface UserOrgMembership {
  organizationId: string;
  organizationType: OrganizationType;
  displayName: string;
  orgRole: OrgMemberRole;
  verificationStatus: VerificationStatus;
  verificationExpiresAt: string | null;
  isCurrentlyApproved: boolean;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  preferredLocale: string;
  systemRole: SystemRole;
  accountStatus: "ACTIVE" | "SUSPENDED" | "DEACTIVATED";
  emailVerifiedAt: string | null;
  memberships: UserOrgMembership[];
}

export interface AuthSessionResult {
  accessToken: string;
  refreshToken: string;
  user: AuthenticatedUser;
}

export interface RegisterInput {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
  preferredLocale: "en" | "ur";
  correlationId?: string;
}

export interface LoginInput {
  email: string;
  password: string;
  correlationId?: string;
}

export interface UpdateProfileInput {
  fullName?: string;
  phone?: string | null;
  preferredLocale?: "en" | "ur";
}

export interface VerifiedAccessToken {
  userId: string;
  systemRole: SystemRole;
}

export interface AuthProvider {
  register(input: RegisterInput): Promise<AuthSessionResult>;
  login(input: LoginInput): Promise<AuthSessionResult>;
  refresh(rawRefreshToken: string, correlationId?: string): Promise<AuthSessionResult>;
  logout(rawRefreshToken: string | undefined, correlationId?: string): Promise<void>;
  forgotPassword(email: string, correlationId?: string): Promise<void>;
  resetPassword(rawToken: string, newPassword: string, correlationId?: string): Promise<void>;
  verifyEmail(rawToken: string, correlationId?: string): Promise<void>;
  verifyAccessToken(accessToken: string): Promise<VerifiedAccessToken>;
  loadAuthenticatedUser(userId: string): Promise<AuthenticatedUser | null>;
  updateProfile(userId: string, patch: UpdateProfileInput): Promise<AuthenticatedUser>;
}
