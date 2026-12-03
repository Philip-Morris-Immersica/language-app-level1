import * as OTPAuth from 'otpauth';
import { signTwoFactorToken, verifyTwoFactorToken } from '@/lib/auth/jwt';

// Two-step verification for admin accounts: TOTP codes from an authenticator
// app (Microsoft or Google Authenticator). A verified device is remembered for
// REMEMBER_DAYS via the ADMIN_2FA_COOKIE.

export const ADMIN_2FA_COOKIE = 'admin_2fa';
export const REMEMBER_DAYS = 30;
const ISSUER = 'BG Language Platform';

export interface TwoFactorState {
  totpEnabledAt: Date | null;
  totpResetAt: Date | null;
}

function totpFor(secretBase32: string, label = 'admin'): OTPAuth.TOTP {
  return new OTPAuth.TOTP({
    issuer: ISSUER,
    label,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secretBase32),
  });
}

export function newTotpSecret(): string {
  return new OTPAuth.Secret({ size: 20 }).base32;
}

/** otpauth:// URI for the QR code. The label is shown in the authenticator app. */
export function totpUri(secretBase32: string, label: string): string {
  return totpFor(secretBase32, label).toString();
}

/**
 * Checks a 6-digit code (±1 period for clock drift). Returns the time step it
 * matched, or null. A step at or before lastStep is rejected, so a code can't
 * be replayed.
 */
export function checkTotpCode(secretBase32: string, code: string, lastStep: number | null): number | null {
  const token = code.replace(/\s/g, '');
  if (!/^\d{6}$/.test(token)) return null;
  const delta = totpFor(secretBase32).validate({ token, window: 1 });
  if (delta === null) return null;
  const step = Math.floor(Date.now() / 1000 / 30) + delta;
  if (lastStep !== null && step <= lastStep) return null;
  return step;
}

export function rememberDeviceToken(userId: number): Promise<string> {
  return signTwoFactorToken(userId, REMEMBER_DAYS);
}

export const rememberDeviceCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  maxAge: 60 * 60 * 24 * REMEMBER_DAYS,
  path: '/',
};

/** True if the admin has set up 2FA and this device verified it after any reset. */
export async function isTwoFactorVerified(
  cookieValue: string | undefined,
  userId: number,
  state: TwoFactorState,
): Promise<boolean> {
  if (!cookieValue || !state.totpEnabledAt) return false;
  const issuedAt = await verifyTwoFactorToken(cookieValue, userId);
  if (issuedAt === null) return false;
  // iat has 1-second precision; allow the same second as the reset/enrolment.
  const notBefore = Math.max(state.totpEnabledAt.getTime(), state.totpResetAt?.getTime() ?? 0);
  return issuedAt >= Math.floor(notBefore / 1000) * 1000;
}
