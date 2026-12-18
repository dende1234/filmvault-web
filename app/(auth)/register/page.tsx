import type { Metadata } from "next";
import { RegisterForm } from "@/components/auth/register-form";
import { getDictionary } from "@/lib/i18n/dictionary";
import { getLocale } from "@/lib/preferences";
import { authHref, campaignRef, safeReturnPath } from "@/lib/return-path";

export async function generateMetadata(): Promise<Metadata> {
  const dict = getDictionary(await getLocale());
  return {
    title: dict.register_meta_title,
    description: dict.register_meta_description,
    alternates: { canonical: "/register" },
  };
}

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string; ref?: string }> }) {
  const { next, ref } = await searchParams;
  const nextPath = safeReturnPath(next);
  const refCode = campaignRef(ref);
  return <RegisterForm nextPath={nextPath} loginHref={authHref("login", { next: nextPath, ref: refCode })} />;
}
