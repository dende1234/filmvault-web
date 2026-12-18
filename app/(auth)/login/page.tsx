import { LoginForm } from "@/components/auth/login-form";
import { campaignRef, safeReturnPath } from "@/lib/return-path";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; ref?: string }> }) {
  const { next, ref } = await searchParams;
  return <LoginForm nextPath={safeReturnPath(next)} refCode={campaignRef(ref)} />;
}
