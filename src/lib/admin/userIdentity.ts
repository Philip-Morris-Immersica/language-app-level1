/**
 * Data-protection rule (UNHCR commitment): in the admin panel, platform users
 * are identified ONLY by their numeric ID — never by name or email.
 * Admin APIs must not select users.name / users.email (exceptions: IT-only
 * admin management and the audit log, which concern admins themselves).
 */

/** Display label for a platform user in the admin panel. */
export const userLabel = (id: number) => `User #${id}`;

/**
 * Parse an admin search box value as a user ID ("123" or "#123").
 * Returns null for anything else — callers must then return no matches.
 */
export function parseUserIdSearch(input: string): number | null {
  const m = input.trim().match(/^#?\s*(\d{1,9})$/);
  if (!m) return null;
  const id = Number(m[1]);
  return id > 0 ? id : null;
}
