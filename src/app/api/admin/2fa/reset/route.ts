import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin, isNextResponse } from '@/lib/admin/requireRole';
import { auditLog } from '@/lib/admin/audit';
import { db } from '@/db';
import { adminUsersTable } from '@/db/schema';
import { eq } from 'drizzle-orm';

// IT-only: clears an admin's two-step verification (e.g. lost phone). Every
// remembered device of that admin stops working; they set it up again at the
// next admin login.
export async function POST(req: NextRequest) {
  const auth = await requireAdmin(req, 'it');
  if (isNextResponse(auth)) return auth;

  const { userId } = await req.json().catch(() => ({}));
  if (!userId) return NextResponse.json({ error: 'userId required' }, { status: 400 });

  await db.update(adminUsersTable)
    .set({ totpSecretEnc: null, totpPendingEnc: null, totpEnabledAt: null, totpLastStep: null, totpResetAt: new Date() })
    .where(eq(adminUsersTable.userId, Number(userId)));
  await auditLog(auth.userId, 'reset_2fa', `user:${userId}`);

  return NextResponse.json({ success: true });
}
