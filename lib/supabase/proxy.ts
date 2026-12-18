import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { applyReturnPath, campaignRef } from "@/lib/return-path";

// Redirects an unauthenticated visitor away from everything except these.
const PUBLIC_PATHS = ["/login", "/register", "/forgot-password", "/privacy"];
// Unlike login/register, these stay reachable regardless of auth state —
// no redirect either way (a logged-in user must still be able to read the
// privacy policy from their account, not get bounced back to /dashboard).
const ALWAYS_ACCESSIBLE_PATHS = [
  "/voorbeeld",
  "/privacy",
  "/gids",
  "/c/",
  "/v/",
  "/feedback",
  "/nieuwsbrief",
  "/catalogus",
  "/uitgave",
  "/titel",
  // Confirmation link lands here before a session cookie exists. The route
  // exchanges the code itself; the proxy must not bounce it to /login first.
  "/auth/callback",
];

// First-party acquisition source, kept 30 days and recorded once on signup
// (actions/profile.ts). Not a tracking cookie: it holds only a campaign
// label such as "invite-1a2b3c4d" or "facebook", never an identifier.
const SOURCE_COOKIE = "fv_src";
// Same names as lib/preferences.ts (not imported: that module pulls in
// next/headers, which doesn't belong in the proxy).
const LOCALE_COOKIE = "fv_locale";
const LOCALE_CHECKED_COOKIE = "fv_lc";
const SOURCE_MAX_AGE = 60 * 60 * 24 * 30;

function sourceFrom(request: NextRequest): string | null {
  return campaignRef(request.nextUrl.searchParams.get("ref") ?? request.nextUrl.searchParams.get("utm_source"));
}

/** Refreshes the Supabase session on every request and gates authenticated
 * routes — the web equivalent of `FilmVaultApp.kt`'s sessionStatus switch
 * (Splash/Auth/Main), except there's no splash state on web (SSR resolves
 * the session before the response is sent). */
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => supabaseResponse.cookies.set(name, value, options));
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  // "/" is the public landing page — exact match only, since every path
  // starts with "/" (a prefix match would make the whole app public).
  const isPublicPath = path === "/" || PUBLIC_PATHS.some((p) => path.startsWith(p));
  const isAlwaysAccessible = ALWAYS_ACCESSIBLE_PATHS.some((p) => path.startsWith(p));

  // Remember where an anonymous visitor came from (first touch wins).
  const source = !user && !request.cookies.get(SOURCE_COOKIE) ? sourceFrom(request) : null;

  // Signed in on this device without a language cookie (e.g. an existing
  // session from before login applied it): adopt profiles.language once.
  // fv_lc marks "checked this session" so this costs one query, not one
  // per request, for users who never set a language.
  let profileLocale: "nl" | "en" | null = null;
  let markLocaleChecked = false;
  if (user && !request.cookies.get(LOCALE_COOKIE) && !request.cookies.get(LOCALE_CHECKED_COOKIE)) {
    const { data: profile } = await supabase.from("profiles").select("language").eq("id", user.id).maybeSingle();
    profileLocale = profile?.language === "nl" || profile?.language === "en" ? profile.language : null;
    markLocaleChecked = true;
  }

  const withSource = (response: NextResponse) => {
    if (source) {
      response.cookies.set(SOURCE_COOKIE, source, { maxAge: SOURCE_MAX_AGE, httpOnly: true, sameSite: "lax", path: "/" });
    }
    if (profileLocale) response.cookies.set(LOCALE_COOKIE, profileLocale, { maxAge: 60 * 60 * 24 * 365, path: "/" });
    if (markLocaleChecked) response.cookies.set(LOCALE_CHECKED_COOKIE, "1", { httpOnly: true, sameSite: "lax", path: "/" });
    return response;
  };

  if (isAlwaysAccessible) return withSource(supabaseResponse);

  if (!user && !isPublicPath) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return withSource(NextResponse.redirect(url));
  }

  if (user && isPublicPath) {
    const url = request.nextUrl.clone();
    const destination = PUBLIC_PATHS.some((p) => path.startsWith(p))
      ? applyReturnPath(url.searchParams.get("next"))
      : { pathname: "/dashboard", search: "" };
    url.pathname = destination.pathname;
    url.search = destination.search;
    url.hash = "";
    return withSource(NextResponse.redirect(url));
  }

  return withSource(supabaseResponse);
}
