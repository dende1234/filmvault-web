import { NextResponse } from "next/server";
import { getOrCreateProfile } from "@/actions/profile";
import { applyReturnPath, authHref, campaignRef, safeReturnPath } from "@/lib/return-path";
import { createClient } from "@/lib/supabase/server";

/** Supabase redirects the confirmation link here with ?code=. Exchange it
 * for a session, make sure the profile row exists, then send the member
 * back to the release or title they started from. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const next = safeReturnPath(url.searchParams.get("next"));
  const ref = campaignRef(url.searchParams.get("ref"));
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const otpType = url.searchParams.get("type");
  const emailOtp = otpType === "signup" || otpType === "email" ? otpType : null;
  const login = new URL(authHref("login", { next, ref }), url.origin);

  const supabase = await createClient();
  try {
    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) return NextResponse.redirect(login);
      }
    } else if (tokenHash && emailOtp) {
      const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: emailOtp });
      if (error) return NextResponse.redirect(login);
    }
  } catch {
    return NextResponse.redirect(login);
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(login);

  try {
    await getOrCreateProfile(ref);
  } catch {
    // Still leave the callback. The app layout retries the profile insert.
  }

  const destination = applyReturnPath(next);
  return NextResponse.redirect(new URL(`${destination.pathname}${destination.search}`, url.origin));
}
