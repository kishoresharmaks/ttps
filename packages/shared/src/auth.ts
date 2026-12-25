import { z } from 'zod';
import { ALL_ROLE_CODES, SELF_REGISTER_ROLES } from './roles';

const trimmedNonEmpty = z.string().trim().min(1);

export const registerRequestSchema = z
  .object({
    role: z.enum(SELF_REGISTER_ROLES).default('FARMER'),
    email: z.string().trim().email().optional(),
    phone: z.string().trim().min(8).max(20).optional(),
    password: z.string().min(8).max(128),
    fullName: trimmedNonEmpty.max(120).optional(),
    displayName: trimmedNonEmpty.max(120).optional(),
  })
  .refine((data) => Boolean(data.email || data.phone), {
    message: 'Either email or phone is required',
  });

export const loginRequestSchema = z.object({
  identifier: trimmedNonEmpty.max(255),
  password: z.string().min(1).max(128),
  totpCode: z.string().trim().regex(/^\d{6}$/).optional(),
});

export const googleLoginRequestSchema = z.object({
  idToken: trimmedNonEmpty,
  role: z.enum(SELF_REGISTER_ROLES).default('CUSTOMER'),
  totpCode: z.string().trim().regex(/^\d{6}$/).optional(),
});

export const refreshTokenRequestSchema = z.object({
  refreshToken: trimmedNonEmpty,
});

export const totpCodeSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/),
});

export const createInviteRequestSchema = z.object({
  email: z.string().trim().email(),
  roleCode: z.enum(ALL_ROLE_CODES).refine((role) => role !== 'CUSTOMER' && role !== 'FARMER', {
    message: 'Invites are for staff, admin, DDDP, and partner roles',
  }),
  districtIds: z.array(z.string().uuid()).default([]),
});

export const acceptInviteRequestSchema = z.object({
  token: trimmedNonEmpty,
  password: z.string().min(8).max(128),
  fullName: trimmedNonEmpty.max(120).optional(),
});

export const suspendUserRequestSchema = z.object({
  reason: trimmedNonEmpty.max(500),
});

export const passwordResetRequestSchema = z.object({
  email: z.string().trim().email(),
});

export const passwordResetConfirmSchema = z.object({
  token: trimmedNonEmpty,
  newPassword: z.string().min(8).max(128),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password').max(128),
    newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
  })
  .refine((v) => v.newPassword !== v.currentPassword, {
    message: 'New password must be different from your current password',
  });

export const emailVerificationRequestSchema = z.object({
  email: z.string().trim().email().optional(),
});

export const emailVerificationConfirmSchema = z.object({
  token: trimmedNonEmpty,
});

export const requestPhoneOtpSchema = z.object({
  phone: z
    .string()
    .trim()
    .regex(/^\+[1-9]\d{7,14}$/, 'Enter phone number in E.164 format (e.g. +919876543210)'),
});

export const verifyPhoneOtpSchema = z.object({
  phone: z
    .string()
    .trim()
    .regex(/^\+[1-9]\d{7,14}$/, 'Enter phone number in E.164 format (e.g. +919876543210)'),
  otp: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit verification code'),
});

export const deleteAccountSchema = z.object({
  confirmText: z.literal('DELETE', {
    message: 'Type DELETE to permanently delete your account',
  }),
  password: z.string().min(1).max(128).optional(),
});

export const disableMfaSchema = z.object({
  password: z.string().min(1, 'Enter your current password').max(128),
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit authenticator code'),
});

export type RegisterRequest = z.infer<typeof registerRequestSchema>;
export type LoginRequest = z.infer<typeof loginRequestSchema>;
export type GoogleLoginRequest = z.infer<typeof googleLoginRequestSchema>;
export type RefreshTokenRequest = z.infer<typeof refreshTokenRequestSchema>;
export type TotpCodeRequest = z.infer<typeof totpCodeSchema>;
export type CreateInviteRequest = z.infer<typeof createInviteRequestSchema>;
export type AcceptInviteRequest = z.infer<typeof acceptInviteRequestSchema>;
export type SuspendUserRequest = z.infer<typeof suspendUserRequestSchema>;
export type PasswordResetRequest = z.infer<typeof passwordResetRequestSchema>;
export type PasswordResetConfirmRequest = z.infer<typeof passwordResetConfirmSchema>;
export type ChangePasswordRequest = z.infer<typeof changePasswordSchema>;
export type EmailVerificationRequest = z.infer<typeof emailVerificationRequestSchema>;
export type EmailVerificationConfirmRequest = z.infer<typeof emailVerificationConfirmSchema>;
export type RequestPhoneOtpRequest = z.infer<typeof requestPhoneOtpSchema>;
export type VerifyPhoneOtpRequest = z.infer<typeof verifyPhoneOtpSchema>;
export type DeleteAccountRequest = z.infer<typeof deleteAccountSchema>;
export type DisableMfaRequest = z.infer<typeof disableMfaSchema>;
