export interface UserAuthContext {
  userId: string;
  sessionId: string;
}

export interface AdminAuthContext {
  adminId: string;
  sessionId: string;
  role: "super_admin" | "operator" | "read_only";
  email: string;
  mfaEnrollmentRequired: boolean;
}
