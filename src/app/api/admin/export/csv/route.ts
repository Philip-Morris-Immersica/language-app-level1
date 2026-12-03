import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin, isNextResponse } from '@/lib/admin/requireRole';
import { db } from '@/db';
import { chatConversationsTable, chatMessagesTable } from '@/db/schema';
import { gte, lte, and, desc } from 'drizzle-orm';

export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req, 'admin');
  if (isNextResponse(auth)) return auth;

  const { searchParams } = req.nextUrl;
  const from = searchParams.get('from') ? new Date(searchParams.get('from')!) : new Date(Date.now() - 30 * 86400_000);
  const to = searchParams.get('to') ? new Date(searchParams.get('to')!) : new Date();

  const conversations = await db
    .select({
      convId: chatConversationsTable.id,
      userId: chatConversationsTable.userId,
      language: chatConversationsTable.language,
      level: chatConversationsTable.level,
      startedAt: chatConversationsTable.startedAt,
      lastMessageAt: chatConversationsTable.lastMessageAt,
    })
    .from(chatConversationsTable)
    .where(and(
      gte(chatConversationsTable.startedAt, from),
      lte(chatConversationsTable.startedAt, to),
    ))
    .orderBy(desc(chatConversationsTable.startedAt));

  const lines: string[] = [
    // Users are identified by ID only — no name/email in exports.
    'conversation_id,user_id,language,level,started_at,last_message_at',
    ...conversations.map((c) => [
      c.convId,
      c.userId,
      c.language,
      c.level ?? '',
      c.startedAt?.toISOString() ?? '',
      c.lastMessageAt?.toISOString() ?? '',
    ].join(',')),
  ];

  // Prepend UTF-8 BOM (\uFEFF) so Excel on Windows opens Cyrillic correctly.
  // Without it, Excel guesses Windows-1251 on a BG locale and shows garbage.
  const body = '\uFEFF' + lines.join('\r\n');

  return new Response(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="robi-conversations-${from.toISOString().slice(0, 10)}.csv"`,
    },
  });
}
