/** A profile row that was created together with the auth user, and the
 * account is still inside the 30-day acquisition window. The signup event
 * is recorded on the first signed-in request in that window (the database
 * trigger may have inserted the row before any session existed). */
const FRESH_ACCOUNT_MS = 30 * 24 * 60 * 60 * 1000;
const PROFILE_SKEW_MS = 24 * 60 * 60 * 1000;

export function isFreshSignup(
  userCreatedAt: string | null | undefined,
  profileCreatedAt: string | null | undefined,
  now = Date.now(),
): boolean {
  const userAt = Date.parse(userCreatedAt ?? "");
  const profileAt = Date.parse(profileCreatedAt ?? "");
  if (!Number.isFinite(userAt) || !Number.isFinite(profileAt)) return false;
  const age = now - userAt;
  return age >= 0 && age < FRESH_ACCOUNT_MS && Math.abs(profileAt - userAt) < PROFILE_SKEW_MS;
}
