import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin, isNextResponse } from '@/lib/admin/requireRole';
import { auditLog } from '@/lib/admin/audit';
import { db } from '@/db';
import { adminUsersTable, usersTable } from '@/db/schema';
import { eq, sql } from 'drizzle-orm';

export async function GET(req: NextRequest) {
  // Admin management (view, grant, change, remove) is IT-only.
  const auth = await requireAdmin(req, 'it');
  if (isNextResponse(auth)) return auth;

  const rows = await db
    .select({
      id: adminUsersTable.id,
      userId: adminUsersTable.userId,
      role: adminUsersTable.role,
      createdAt: adminUsersTable.createdAt,
      totpEnabledAt: adminUsersTable.totpEnabledAt,
      name: usersTable.name,
      email: usersTable.email,
    })
    .from(adminUsersTable)
    .leftJoin(usersTable, eq(adminUsersTable.userId, usersTable.id));

  return NextResponse.json({ admins: rows });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin(req, 'it');
  if (isNextResponse(auth)) return auth;

  const { userId, email, role } = await req.json();
  if ((!userId && !email) || !role) {
    return NextResponse.json({ error: 'userId or email, and role, are required' }, { status: 400 });
  }
  if (!['it', 'admin', 'viewer'].includes(role)) {
    return NextResponse.json({ error: 'Invalid role' }, { status: 400 });
  }

  // Resolve the target user server-side. Looking the user up here (instead of
  // relying on the client's capped/paginated user list) avoids false
  // "User not found" errors for accounts that simply aren't in the first page
  // of results the admin UI happened to load.
  let resolvedUserId: number | undefined = userId;
  if (!resolvedUserId) {
    const trimmedEmail = String(email).trim();
    const found = await db
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(sql`lower(${usersTable.email}) = lower(${trimmedEmail})`)
      .limit(1);
    if (!found[0]) {
      return NextResponse.json({ error: 'User not found. They must be registered first.' }, { status: 404 });
    }
    resolvedUserId = found[0].id;
  }

  const existing = await db.select().from(adminUsersTable).where(eq(adminUsersTable.userId, resolvedUserId)).limit(1);

  if (existing[0]) {
    await db.update(adminUsersTable).set({ role }).where(eq(adminUsersTable.userId, resolvedUserId));
  } else {
    await db.insert(adminUsersTable).values({ userId: resolvedUserId, role, createdBy: auth.userId });
  }

  await auditLog(auth.userId, 'granted_role', `user:${resolvedUserId}`, null, { role });
  return NextResponse.json({ success: true });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAdmin(req, 'it');
  if (isNextResponse(auth)) return auth;

  const { searchParams } = req.nextUrl;
  const userId = parseInt(searchParams.get('userId') ?? '0');
  if (!userId) return NextResponse.json({ error: 'userId required' }, { status: 400 });

  if (userId === auth.userId) {
    return NextResponse.json({ error: 'Cannot remove yourself' }, { status: 400 });
  }

  await db.delete(adminUsersTable).where(eq(adminUsersTable.userId, userId));
  await auditLog(auth.userId, 'revoked_role', `user:${userId}`);

  return NextResponse.json({ success: true });
}
