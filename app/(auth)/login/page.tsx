import { LoginForm } from "@/components/auth/login-form";
import { safeReturnPath } from "@/lib/return-path";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return <LoginForm nextPath={safeReturnPath(next)} />;
}
