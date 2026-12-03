import { redirect } from 'next/navigation';
import { CalendarDays } from 'lucide-react';
import { getCurrentAdmin } from '@/lib/admin/getCurrentAdmin';
import { getMonthlyStats } from '@/lib/admin/monthlyStats';
import { LEVELS } from '@/content/registry';

export const dynamic = 'force-dynamic';

// Monthly aggregate statistics. Counts only (no user data), kept after
// inactive accounts are deleted. Updated daily by the cron.
export default async function AdminMonthlyPage() {
  const admin = await getCurrentAdmin();
  if (!admin) redirect('/admin-verify');

  const months = await getMonthlyStats();
  const latestTotals = months.find((m) => m.totals)?.totals;

  return (
    <div>
      <div className="flex items-center gap-2 mb-1">
        <CalendarDays className="w-5 h-5 text-[#0072BC]" />
        <h1 className="text-2xl font-bold text-gray-900">Monthly statistics</h1>
      </div>
      <p className="text-sm text-gray-500 mb-6">
        Anonymous counts per month, updated daily. Active = clicked or checked an exercise or wrote to the AI assistant.
        Months marked * were reconstructed later and may undercount active learners.
      </p>

      {months.length === 0 ? (
        <p className="text-sm text-gray-400">No monthly statistics yet. They are created by the daily update.</p>
      ) : (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-x-auto mb-8">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100 text-gray-600">
                <th className="px-4 py-3 text-left font-medium">Month</th>
                <th className="px-4 py-3 text-right font-medium">Registrations</th>
                <th className="px-4 py-3 text-right font-medium">Active learners</th>
                {LEVELS.map((l) => (
                  <th key={l} className="px-4 py-3 text-right font-medium">Active {l.toUpperCase()}</th>
                ))}
                <th className="px-4 py-3 text-right font-medium">Used AI assistant</th>
                <th className="px-4 py-3 text-right font-medium">AI conversations</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {months.map((m) => (
                <tr key={m.month} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-800">
                    {m.month}{m.backfilled && ' *'}
                    {m.partial && <span className="ml-2 text-xs text-gray-400">(in progress)</span>}
                  </td>
                  <td className="px-4 py-3 text-right">{m.registrations}</td>
                  <td className="px-4 py-3 text-right">{m.activeUsers}</td>
                  {LEVELS.map((l) => (
                    <td key={l} className="px-4 py-3 text-right">{m.activeByLevel[l] ?? 0}</td>
                  ))}
                  <td className="px-4 py-3 text-right">{m.chatUsers}</td>
                  <td className="px-4 py-3 text-right">{m.chatConversations}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {latestTotals && (
        <>
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-2">
            Totals ({latestTotals.users} registered learners)
          </h2>
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-100 text-gray-600">
                  <th className="px-4 py-3 text-left font-medium">Level</th>
                  <th className="px-4 py-3 text-right font-medium">Learners</th>
                  <th className="px-4 py-3 text-right font-medium">Completed level</th>
                  <th className="px-4 py-3 text-right font-medium">Avg. level %</th>
                  <th className="px-4 py-3 text-right font-medium">Lessons completed</th>
                  <th className="px-4 py-3 text-right font-medium">Tests completed</th>
                  <th className="px-4 py-3 text-right font-medium">Avg. test score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {LEVELS.map((l) => {
                  const t = latestTotals.byLevel[l];
                  return (
                    <tr key={l}>
                      <td className="px-4 py-3 font-medium text-gray-800">{l.toUpperCase()}</td>
                      <td className="px-4 py-3 text-right">{t.learners}</td>
                      <td className="px-4 py-3 text-right">{t.usersCompletedLevel}</td>
                      <td className="px-4 py-3 text-right">{t.avgLevelPct}%</td>
                      <td className="px-4 py-3 text-right">{t.lessonsCompleted}</td>
                      <td className="px-4 py-3 text-right">{t.testsCompleted}</td>
                      <td className="px-4 py-3 text-right">{t.avgTestScorePct === null ? '—' : `${t.avgTestScorePct}%`}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
