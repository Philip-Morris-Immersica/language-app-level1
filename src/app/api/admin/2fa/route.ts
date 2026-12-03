import { NextRequest, NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { db } from '@/db';
import { adminUsersTable } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { verifyToken } from '@/lib/auth/jwt';
import { encryptKey, decryptKey } from '@/lib/admin/cryptoKeys';
import { auditLog } from '@/lib/admin/audit';
import {
  ADMIN_2FA_COOKIE, checkTotpCode, newTotpSecret, rememberDeviceCookieOptions,
  rememberDeviceToken, totpUri,
} from '@/lib/admin/twoFactor';
import { isLoginLocked, recordLoginFailure, clearLoginFailures, LOGIN_LOCK_MINUTES } from '@/lib/auth/loginRateLimit';

// Two-step verification for the logged-in admin. These endpoints run *before*
// the device is verified, so they check the session and admin row themselves
// instead of using requireAdmin.

async function loadAdmin(req: NextRequest) {
  const token = req.cookies.get('auth_token')?.value;
  const payload = token ? await verifyToken(token) : null;
  if (!payload) return null;
  const [row] = await db.select().from(adminUsersTable).where(eq(adminUsersTable.userId, payload.userId)).limit(1);
  return row ? { payload, row } : null;
}

export async function GET(req: NextRequest) {
  const admin = await loadAdmin(req);
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json({ enrolled: !!admin.row.totpEnabledAt });
}

export async function POST(req: NextRequest) {
  const admin = await loadAdmin(req);
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { payload, row } = admin;
  const body = await req.json().catch(() => ({}));

  if (body.action === 'setup') {
    if (row.totpEnabledAt) return NextResponse.json({ error: 'Already set up' }, { status: 409 });
    const secret = newTotpSecret();
    await db.update(adminUsersTable)
      .set({ totpPendingEnc: await encryptKey(secret) })
      .where(eq(adminUsersTable.userId, payload.userId));
    const qr = await QRCode.toDataURL(totpUri(secret, payload.email), { margin: 1, width: 220 });
    return NextResponse.json({ qr, secret });
  }

  if (body.action === 'verify') {
    const lockKey = `2fa:${payload.userId}`;
    if (isLoginLocked(lockKey)) {
      return NextResponse.json(
        { error: `Too many wrong codes. Try again in ${LOGIN_LOCK_MINUTES} minutes.` },
        { status: 429 },
      );
    }

    const enrolling = !row.totpEnabledAt;
    const secretEnc = enrolling ? row.totpPendingEnc : row.totpSecretEnc;
    if (!secretEnc) return NextResponse.json({ error: 'Set up two-step verification first' }, { status: 400 });

    const step = checkTotpCode(await decryptKey(secretEnc), String(body.code ?? ''), row.totpLastStep);
    if (step === null) {
      recordLoginFailure(lockKey);
      return NextResponse.json({ error: 'Wrong or expired code' }, { status: 401 });
    }
    clearLoginFailures(lockKey);

    await db.update(adminUsersTable)
      .set(enrolling
        ? { totpSecretEnc: secretEnc, totpPendingEnc: null, totpEnabledAt: new Date(), totpLastStep: step }
        : { totpLastStep: step })
      .where(eq(adminUsersTable.userId, payload.userId));
    if (enrolling) await auditLog(payload.userId, 'enabled_2fa', `user:${payload.userId}`);

    const response = NextResponse.json({ success: true });
    response.cookies.set(ADMIN_2FA_COOKIE, await rememberDeviceToken(payload.userId), rememberDeviceCookieOptions);
    return response;
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}
