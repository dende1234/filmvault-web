"use server";

import { cookies, headers } from "next/headers";
import { getOrCreateProfile } from "@/actions/profile";
import { createClient } from "@/lib/supabase/server";
import { getDictionary } from "@/lib/i18n/dictionary";
import { getLocale, LOCALE_COOKIE, SOURCE_COOKIE } from "@/lib/preferences";
import { authErrorMessage } from "@/lib/auth-errors";
import { authRedirectOrigin, campaignRef, confirmRedirectUrl } from "@/lib/return-path";
import { SITE_URL } from "@/lib/site";

export async function signIn(email: string, password: string): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const dict = getDictionary(await getLocale());
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: authErrorMessage(error, dict, "login_error_fallback") };

  // Create the profile before the redirect. The destination can be a public
  // page, which does not run the app layout that also ensures the row.
  // The language set on the profile (web or Android) follows the user to
  // this device. No profile language = keep the current choice/detection.
  const profile = await getOrCreateProfile();
  if (profile?.language === "nl" || profile?.language === "en") {
    const store = await cookies();
    store.set(LOCALE_COOKIE, profile.language, { maxAge: 60 * 60 * 24 * 365, path: "/" });
  }
  return { error: null };
}

/** `newsletterOptIn` and an explicit guest language travel as auth user
 * metadata. The profile row may not exist yet (no session while e-mail
 * confirmation is pending). getOrCreateProfile() and the auth.users trigger
 * both copy them onto the profile. `signup_pending` tells that first
 * signed-in request to record the signup event. `next` is a safe relative
 * path put on the confirmation link. */
export async function signUp(
  email: string,
  password: string,
  newsletterOptIn = false,
  next?: string | null,
): Promise<{ error: string | null; needsConfirmation?: boolean }> {
  const supabase = await createClient();
  const dict = getDictionary(await getLocale());
  const store = await cookies();
  // A language the visitor explicitly picked as a guest becomes the profile
  // language. A detected one does not.
  const chosen = store.get(LOCALE_COOKIE)?.value;
  const language = chosen === "nl" || chosen === "en" ? chosen : undefined;
  const source = campaignRef(store.get(SOURCE_COOKIE)?.value);
  const headerList = await headers();
  const origin = authRedirectOrigin(headerList.get("x-forwarded-host") ?? headerList.get("host"), SITE_URL);
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: confirmRedirectUrl(origin, next, source),
      data: {
        newsletter_opt_in: newsletterOptIn === true,
        signup_pending: true,
        ...(language ? { language } : {}),
      },
    },
  });
  if (error) return { error: authErrorMessage(error, dict, "register_error_fallback") };
  if (data.session) {
    try {
      await getOrCreateProfile(source);
    } catch {
      // The account exists. The next signed-in request creates the profile.
    }
  }
  return { error: null, needsConfirmation: !data.session };
}

export async function requestPasswordReset(email: string): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const dict = getDictionary(await getLocale());
  const { error } = await supabase.auth.resetPasswordForEmail(email);
  if (error) return { error: authErrorMessage(error, dict, "forgot_password_error_fallback") };
  return { error: null };
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
}
