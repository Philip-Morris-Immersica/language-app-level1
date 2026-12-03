import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth/jwt';
import { db } from '@/db';
import { adminUsersTable } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { ADMIN_2FA_COOKIE, isTwoFactorVerified } from './twoFactor';

export type AdminRole = 'it' | 'admin' | 'viewer';

export interface CurrentAdmin {
  userId: number;
  name: string;
  email: string;
  role: AdminRole;
}

/**
 * 'none': not logged in or not an admin. 'needs2fa': admin, but this device
 * hasn't passed two-step verification yet. 'ok': full admin access.
 */
export async function getAdminAuthState(): Promise<
  { state: 'none' } | { state: 'needs2fa' } | { state: 'ok'; admin: CurrentAdmin }
> {
  const cookieStore = await cookies();
  const token = cookieStore.get('auth_token')?.value;
  if (!token) return { state: 'none' };

  const payload = await verifyToken(token);
  if (!payload) return { state: 'none' };

  const rows = await db
    .select({
      role: adminUsersTable.role,
      totpEnabledAt: adminUsersTable.totpEnabledAt,
      totpResetAt: adminUsersTable.totpResetAt,
    })
    .from(adminUsersTable)
    .where(eq(adminUsersTable.userId, payload.userId))
    .limit(1);

  if (!rows[0]) return { state: 'none' };

  const verified = await isTwoFactorVerified(cookieStore.get(ADMIN_2FA_COOKIE)?.value, payload.userId, rows[0]);
  if (!verified) return { state: 'needs2fa' };

  return {
    state: 'ok',
    admin: {
      userId: payload.userId,
      name: payload.name,
      email: payload.email,
      role: rows[0].role as AdminRole,
    },
  };
}

/** The current admin, only after two-step verification on this device. */
export async function getCurrentAdmin(): Promise<CurrentAdmin | null> {
  const auth = await getAdminAuthState();
  return auth.state === 'ok' ? auth.admin : null;
}

export async function getCurrentUser(): Promise<{ userId: number; name: string; email: string } | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get('auth_token')?.value;
  if (!token) return null;
  const payload = await verifyToken(token);
  if (!payload) return null;
  return { userId: payload.userId, name: payload.name, email: payload.email };
}
