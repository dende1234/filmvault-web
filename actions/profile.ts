"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isMissingError } from "@/lib/admin/migrations";
import { NOTIFY_KINDS, type NotifyPrefs } from "@/lib/notify-prefs";
import { profileUpdateSchema } from "@/lib/validation";
import { requireUserId } from "@/lib/auth";
import { removeMember, upsertMember } from "@/lib/newsletter";
import { THEME_COOKIE, LOCALE_COOKIE, SOURCE_COOKIE, type ThemePreference } from "@/lib/preferences";
import { campaignRef } from "@/lib/return-path";
import { isFreshSignup } from "@/lib/signup-profile";
import type { Locale } from "@/lib/i18n/dictionary";
import type { Profile, PublicProfile } from "@/types/database";

type SessionUser = {
  id: string;
  email?: string | null;
  created_at?: string;
  user_metadata?: { newsletter_opt_in?: unknown; signup_pending?: unknown };
};

/** Mirrors ProfileRepository.getOrCreateProfile — selects the caller's own
 * row, inserting a bare one when it is missing (Supabase Auth already created
 * the auth.users row). auto_create_profile.sql also inserts on auth.users
 * insert; this still runs so accounts from before that migration, and any
 * insert the trigger had to skip, get a row on the next signed-in request.
 *
 * `sourceHint` is the ?ref= on the confirmation link, used only when the
 * fv_src cookie is not on this request yet.
 *
 * Race-safe by design: this is called independently from `(app)/layout.tsx`
 * (for the nav avatar) AND from whichever page is rendering underneath it —
 * on a brand-new account's very first authenticated request, both calls run
 * concurrently, see no existing row, and both attempt the insert. One wins;
 * the other gets a unique-constraint conflict on `id`. Falling through to a
 * re-select on any insert error (instead of returning null) resolves that
 * race instead of silently rendering an empty page — hit for real during
 * this round's smoke testing, not a hypothetical. */
export async function getOrCreateProfile(sourceHint?: string | null): Promise<Profile | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: existing } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
  if (existing) {
    await maybeCompleteSignup(user, existing as Profile, sourceHint, false);
    return existing as Profile;
  }

  // `name` is NOT NULL with no column default on the live schema — must be
  // supplied explicitly (found via this round's smoke testing: omitting it
  // failed every fresh registration with a 23502 not-null-violation).
  // Leave it empty: onboarding still asks the member to choose a display name.
  const chosenLanguage = user.user_metadata?.language;
  const base = {
    id: user.id,
    email: user.email,
    name: "",
    ...(chosenLanguage === "nl" || chosenLanguage === "en" ? { language: chosenLanguage } : {}),
  };
  const optedIn = user.user_metadata?.newsletter_opt_in === true;
  const consent = optedIn ? { newsletter_opt_in: true, newsletter_opt_in_at: new Date().toISOString() } : {};
  let { data: created, error } = await supabase.from("profiles").insert({ ...base, ...consent }).select("*").single();
  // PGRST204 = unknown column: growth_tracking.sql hasn't run yet. Never let
  // that block a registration — create the profile without the consent.
  if (error?.code === "PGRST204" && optedIn) {
    ({ data: created, error } = await supabase.from("profiles").insert(base).select("*").single());
  }
  if (!error && created) {
    await maybeCompleteSignup(user, created as Profile, sourceHint, true);
    return created as Profile;
  }

  const { data: afterRace } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
  if (afterRace) await maybeCompleteSignup(user, afterRace as Profile, sourceHint, false);
  return (afterRace as Profile) ?? null;
}

/** Records the signup once and, when they opted in, adds them to the list.
 * The auth metadata flag is set at signUp and cleared here, so a trigger-created
 * profile still gets the event on the first signed-in request. */
async function maybeCompleteSignup(user: SessionUser, profile: Profile, sourceHint: string | null | undefined, createdNow: boolean) {
  const pending = user.user_metadata?.signup_pending === true;
  const fresh = isFreshSignup(user.created_at, profile.created_at);
  if (!createdNow && !pending) return;
  if (pending && !createdNow && !fresh) {
    await clearSignupPending();
    return;
  }
  const logged = await logSignupEvent(user.id, sourceHint);
  if (pending && logged) await clearSignupPending();
  if (logged && profile.newsletter_opt_in && user.email && (createdNow || fresh)) {
    const email = user.email;
    after(() => upsertMember(email));
  }
}

async function clearSignupPending() {
  try {
    const supabase = await createClient();
    await supabase.auth.updateUser({ data: { signup_pending: false } });
  } catch {
    // The flag stays set and the next signed-in request tries again.
  }
}

/** Best-effort "signup" growth event with the first-party source cookie set
 * by the proxy (?ref= / ?utm_source=). Failures are swallowed: metrics
 * must never break sign-up (e.g. before growth_tracking.sql has run).
 * Returns true when the event is stored, already stored, or the table is
 * not there yet. */
async function logSignupEvent(userId: string, sourceHint?: string | null): Promise<boolean> {
  try {
    const store = await cookies();
    const source = campaignRef(store.get(SOURCE_COOKIE)?.value) || campaignRef(sourceHint) || "direct";
    const supabase = await createClient();
    const { error } = await supabase.from("app_events").insert({ user_id: userId, event: "signup", source });
    return !error || error.code === "23505" || isMissingError(error);
  } catch {
    return false;
  }
}

/** Explicit e-mail consent toggle (profile page). Stores when it was given. */
export async function setNewsletterOptIn(optIn: boolean): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "not authenticated" };
  const { error } = await supabase
    .from("profiles")
    .update({ newsletter_opt_in: optIn, newsletter_opt_in_at: optIn ? new Date().toISOString() : null })
    .eq("id", user.id);
  if (!error && user.email) {
    const email = user.email;
    after(async () => {
      if (!optIn) {
        await removeMember(email);
        return;
      }
      const { data: profile } = await supabase.from("profiles").select("name").eq("id", user.id).maybeSingle();
      await upsertMember(email, profile?.name);
    });
  }
  revalidatePath("/profile");
  return { error: error?.message ?? null };
}

/** Weekly e-mail summary of notifications (email_digest.sql). */
export async function setEmailDigest(on: boolean): Promise<{ error: "not_ready" | "failed" | null }> {
  const userId = await requireUserId();
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ email_digest: on }).eq("id", userId);
  if (isMissingError(error)) return { error: "not_ready" };
  if (error) return { error: "failed" };
  revalidatePath("/profile");
  return { error: null };
}

/** Per-kind push/e-mail choices (notification_prefs.sql). */
export async function setNotifyPrefs(prefs: NotifyPrefs): Promise<{ error: "not_ready" | "failed" | null }> {
  const userId = await requireUserId();
  const clean: NotifyPrefs = {};
  for (const ch of ["push", "email"] as const) {
    for (const k of NOTIFY_KINDS) {
      if (prefs[ch]?.[k] === false) (clean[ch] ??= {})[k] = false;
    }
  }
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ notify_prefs: clean }).eq("id", userId);
  if (isMissingError(error)) return { error: "not_ready" };
  if (error) return { error: "failed" };
  revalidatePath("/profile");
  return { error: null };
}

export async function updateProfile(update: {
  name: string | null;
  bio: string | null;
  location: string | null;
  website: string | null;
  avatar_url: string | null;
}): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "not authenticated" };

  // Only the editable fields: never trust the shape a caller sends.
  const parsed = profileUpdateSchema.safeParse(update);
  if (!parsed.success) return { error: "invalid" };
  const { error } = await supabase.from("profiles").update(parsed.data).eq("id", user.id);
  revalidatePath("/profile");
  return { error: error?.message ?? null };
}

/** Persists the theme choice both as a cookie (read on every SSR request, see
 * lib/preferences.ts) and on the profile row (so it's remembered cross-device,
 * matching Android's `profiles.theme_preference`). */
export async function setThemePreference(theme: ThemePreference): Promise<void> {
  const store = await cookies();
  store.set(THEME_COOKIE, theme, { maxAge: 60 * 60 * 24 * 365, path: "/" });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) await supabase.from("profiles").update({ theme_preference: theme }).eq("id", user.id);

  revalidatePath("/", "layout");
}

export async function setLocale(locale: Locale): Promise<void> {
  const store = await cookies();
  store.set(LOCALE_COOKIE, locale, { maxAge: 60 * 60 * 24 * 365, path: "/" });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) await supabase.from("profiles").update({ language: locale }).eq("id", user.id);

  revalidatePath("/", "layout");
}

/** Safe, public read of another user's profile (bio/location/website
 * included, but never email/is_admin/theme_preference/language) — used by
 * the public profile page. Same RPC the Android app calls. */
export async function getPublicProfileDetails(userId: string): Promise<PublicProfile | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_public_profile_details", { target_user_id: userId });
  if (error) throw error;
  return (data as PublicProfile[])[0] ?? null;
}

/** Invokes the existing delete-account Edge Function — unchanged from the
 * Android app, including this session's fix that also clears posts/follows/
 * curated_lists/push_tokens/content_reports before deleting the auth user. */
export async function deleteAccount(): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const { error } = await supabase.functions.invoke("delete-account");
  if (error) return { error: error.message };
  await supabase.auth.signOut();
  return { error: null };
}
