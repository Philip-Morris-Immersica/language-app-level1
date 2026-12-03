/**
 * Monthly aggregate statistics (agreed with UNHCR): counts only, no user IDs,
 * so the history survives when inactive accounts are deleted.
 *
 * One row per month in `monthly_stats`:
 *   • activity in the month — registrations, active learners (overall and per
 *     level), learners who used the AI assistant, conversations started
 *   • totals at the time of computing — learners, completed lessons and tests,
 *     average test score, per level (not available for back-filled months)
 *
 * The daily cron updates the current month, closes the previous one in the
 * first days of a new month, and back-fills months that have no row yet.
 * "Active" = clicked or checked an exercise, or wrote to the AI assistant.
 * For past months this is reconstructed from first/last activity dates, so it
 * can be lower than the real number.
 */

import { db } from '@/db';
import {
  chatConversationsTable, chatMessagesTable, exerciseActivityTable,
  lessonProgressSummaryTable, monthlyStatsTable, usersTable,
} from '@/db/schema';
import { and, eq, gte, lt, or, sql, asc } from 'drizzle-orm';
import { LEVELS, getLessonLevel, getTestLevel, type Level } from '@/content/registry';
import { getPlatformProgressStats } from './userProgress';

export interface MonthlyLevelTotals {
  learners: number;
  usersCompletedLevel: number;
  avgLevelPct: number;
  lessonsCompleted: number;
  testsCompleted: number;
  /** Average best score % over completed tests; null if none. */
  avgTestScorePct: number | null;
}

export interface MonthlyStats {
  month: string;
  registrations: number;
  activeUsers: number;
  activeByLevel: Record<Level, number>;
  chatUsers: number;
  chatConversations: number;
  totals?: { users: number; byLevel: Record<Level, MonthlyLevelTotals> };
  /** The month is still running. */
  partial: boolean;
  /** Reconstructed later from activity dates (activity can be undercounted). */
  backfilled: boolean;
}

export interface MonthlyStatsRow extends MonthlyStats {
  computedAt: string;
}

const monthKey = (d: Date) => d.toISOString().slice(0, 7);

function monthRange(month: string): { start: Date; end: Date } {
  const [y, m] = month.split('-').map(Number);
  return { start: new Date(Date.UTC(y, m - 1, 1)), end: new Date(Date.UTC(y, m, 1)) };
}

function previousMonth(month: string): string {
  const { start } = monthRange(month);
  return monthKey(new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() - 1, 1)));
}

const emptyLevels = (): Record<Level, number> =>
  Object.fromEntries(LEVELS.map((l) => [l, 0])) as Record<Level, number>;

const inRange = (col: Parameters<typeof gte>[0], start: Date, end: Date) => and(gte(col, start), lt(col, end));

async function computeActivity(month: string) {
  const { start, end } = monthRange(month);
  const ea = exerciseActivityTable;

  const [[reg], exerciseRows, chatRows, [conv]] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int` }).from(usersTable).where(inRange(usersTable.createdAt, start, end)),
    db.selectDistinct({ userId: ea.userId, lessonId: ea.lessonId })
      .from(ea)
      .where(or(
        inRange(ea.firstTouchedAt, start, end),
        inRange(ea.lastTouchedAt, start, end),
        inRange(ea.firstSubmittedAt, start, end),
        inRange(ea.lastSubmittedAt, start, end),
      )),
    db.selectDistinct({ userId: chatConversationsTable.userId })
      .from(chatMessagesTable)
      .innerJoin(chatConversationsTable, eq(chatMessagesTable.conversationId, chatConversationsTable.id))
      .where(and(eq(chatMessagesTable.role, 'user'), inRange(chatMessagesTable.createdAt, start, end))),
    db.select({ n: sql<number>`count(*)::int` }).from(chatConversationsTable)
      .where(inRange(chatConversationsTable.startedAt, start, end)),
  ]);

  const active = new Set<number>();
  const perLevel = Object.fromEntries(LEVELS.map((l) => [l, new Set<number>()])) as Record<Level, Set<number>>;
  for (const r of exerciseRows) {
    active.add(r.userId);
    const level = getLessonLevel(r.lessonId) ?? getTestLevel(r.lessonId);
    if (level) perLevel[level].add(r.userId);
  }
  for (const r of chatRows) active.add(r.userId);

  const activeByLevel = emptyLevels();
  for (const l of LEVELS) activeByLevel[l] = perLevel[l].size;

  return {
    registrations: reg.n,
    activeUsers: active.size,
    activeByLevel,
    chatUsers: chatRows.length,
    chatConversations: conv.n,
  };
}

async function computeTotals(): Promise<NonNullable<MonthlyStats['totals']>> {
  const s = lessonProgressSummaryTable;
  const [[users], rows, platform] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int` }).from(usersTable),
    db.select({
      level: s.level,
      isTest: s.isTest,
      completed: sql<number>`count(*) filter (where ${s.completed})::int`,
      avgScore: sql<number | null>`round(avg(100.0 * ${s.pointsBest} / nullif(${s.pointsTotal}, 0))
        filter (where ${s.completed} and ${s.isTest}))::int`,
    }).from(s).groupBy(s.level, s.isTest),
    getPlatformProgressStats(),
  ]);

  const byLevel = {} as Record<Level, MonthlyLevelTotals>;
  for (const l of LEVELS) {
    const lessons = rows.find((r) => r.level === l && !r.isTest);
    const tests = rows.find((r) => r.level === l && r.isTest);
    const p = platform.byLevel[l];
    byLevel[l] = {
      learners: p?.activeUsers ?? 0,
      usersCompletedLevel: p?.usersCompleted ?? 0,
      avgLevelPct: p?.avgPct ?? 0,
      lessonsCompleted: lessons?.completed ?? 0,
      testsCompleted: tests?.completed ?? 0,
      avgTestScorePct: tests?.avgScore ?? null,
    };
  }
  return { users: users.n, byLevel };
}

async function readRow(month: string): Promise<MonthlyStats | null> {
  const [row] = await db.select().from(monthlyStatsTable).where(eq(monthlyStatsTable.month, month));
  return row ? (JSON.parse(row.dataJson) as MonthlyStats) : null;
}

async function writeRow(stats: MonthlyStats) {
  const now = new Date();
  const dataJson = JSON.stringify(stats);
  await db.insert(monthlyStatsTable)
    .values({ month: stats.month, dataJson, computedAt: now })
    .onConflictDoUpdate({ target: monthlyStatsTable.month, set: { dataJson, computedAt: now } });
}

/** Called by the daily cron after the progress snapshot was refreshed. */
export async function updateMonthlyStats(now = new Date()): Promise<{ updated: string[] }> {
  const current = monthKey(now);
  const updated: string[] = [];

  await writeRow({
    month: current, ...(await computeActivity(current)), totals: await computeTotals(),
    partial: true, backfilled: false,
  });
  updated.push(current);

  // Close the previous month in the first days of a new one: the last daily run
  // of that month missed its final hours. Learners active then who came back
  // since are no longer visible, so never lower a count that was already stored.
  const prev = previousMonth(current);
  const stored = await readRow(prev);
  if (now.getUTCDate() <= 3 && stored?.partial) {
    const fresh = await computeActivity(prev);
    const activeByLevel = emptyLevels();
    for (const l of LEVELS) activeByLevel[l] = Math.max(fresh.activeByLevel[l], stored.activeByLevel[l]);
    await writeRow({
      ...stored,
      registrations: fresh.registrations,
      chatConversations: fresh.chatConversations,
      activeUsers: Math.max(fresh.activeUsers, stored.activeUsers),
      chatUsers: Math.max(fresh.chatUsers, stored.chatUsers),
      activeByLevel,
      partial: now.getUTCDate() < 3,
    });
    updated.push(prev);
  }

  updated.push(...(await backfillMonthlyStats(current)));
  return { updated };
}

/** Fills months before `current` that have no row yet, back to the first registration. */
async function backfillMonthlyStats(current: string): Promise<string[]> {
  const [first] = await db.select({ at: usersTable.createdAt }).from(usersTable).orderBy(asc(usersTable.createdAt)).limit(1);
  if (!first) return [];
  const existing = new Set((await db.select({ month: monthlyStatsTable.month }).from(monthlyStatsTable)).map((r) => r.month));

  const filled: string[] = [];
  for (let m = monthKey(first.at); m < current; m = monthKey(monthRange(m).end)) {
    if (existing.has(m)) continue;
    await writeRow({ month: m, ...(await computeActivity(m)), partial: false, backfilled: true });
    filled.push(m);
  }
  return filled;
}

/** All months, newest first (admin panel). */
export async function getMonthlyStats(): Promise<MonthlyStatsRow[]> {
  const rows = await db.select().from(monthlyStatsTable);
  return rows
    .map((r) => ({ ...(JSON.parse(r.dataJson) as MonthlyStats), computedAt: r.computedAt.toISOString() }))
    .sort((a, b) => b.month.localeCompare(a.month));
}
