import { Shield } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { AllauthApiError } from "@/api/allauth";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useAllauthConfig, useCurrentUser, useLoginMutation } from "@/features/auth/useAuth";

function getSafeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) {
    return "/";
  }
  return raw;
}

export function LoginPage() {
  const { data: user, isLoading } = useCurrentUser();
  const { data: allauthConfig } = useAllauthConfig();
  const loginMutation = useLoginMutation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextPath = getSafeNextPath(searchParams.get("next"));

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isLoading && user) {
    return <Navigate to={nextPath} replace />;
  }

  const discordProvider = allauthConfig?.data?.socialaccount?.providers.find(
    (p) => p.id === "discord",
  );

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    try {
      await loginMutation.mutateAsync({ identifier, password });
      navigate(nextPath, { replace: true });
    } catch (err) {
      if (err instanceof AllauthApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Unable to sign in right now. Verify the Django server is running.");
      }
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-stone-950 px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-crimson-700 text-white shadow-lg shadow-crimson-900/40">
            <Shield className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-100">
            Bloodstone Questboard
          </h1>
          <p className="mt-1 text-sm text-stone-400">
            Sign in to access your groups, campaigns, and character sheets.
          </p>
        </div>

        <Card>
          <form onSubmit={handleSubmit} className="space-y-4">
            {errorMessage && (
              <div
                role="alert"
                className="rounded-lg border border-red-800/70 bg-red-950/60 px-3.5 py-2.5 text-sm text-red-200"
              >
                {errorMessage}
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="identifier" className="block text-sm font-medium text-stone-200">
                Username or Email
              </label>
              <input
                id="identifier"
                name="identifier"
                type="text"
                required
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="kael_bloodstone or kael@example.com"
                className="h-11 w-full rounded-lg border border-stone-700 bg-stone-950 px-3.5 text-sm text-stone-100 placeholder:text-stone-500 focus:border-crimson-500 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="password" className="block text-sm font-medium text-stone-200">
                Password
              </label>
              <input
                id="password"
                name="password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-11 w-full rounded-lg border border-stone-700 bg-stone-950 px-3.5 text-sm text-stone-100 placeholder:text-stone-500 focus:border-crimson-500 focus:outline-none"
              />
            </div>

            <Button type="submit" className="w-full" disabled={loginMutation.isPending}>
              {loginMutation.isPending ? "Signing in..." : "Sign in"}
            </Button>
          </form>

          <div className="mt-5 border-t border-stone-800 pt-4">
            {discordProvider ? (
              <Button variant="secondary" className="w-full" asChild>
                <a href="/accounts/discord/login/">Continue with Discord</a>
              </Button>
            ) : (
              <Button variant="secondary" className="w-full" disabled>
                Discord Login (Ready — set DISCORD_CLIENT_ID in Phase 3)
              </Button>
            )}
          </div>

          <p className="mt-4 text-center text-sm text-stone-400">
            New to Bloodstone?{" "}
            <Link
              to={nextPath !== "/" ? `/register?next=${encodeURIComponent(nextPath)}` : "/register"}
              className="font-medium text-crimson-400 hover:text-crimson-300"
            >
              Create an account
            </Link>
          </p>
        </Card>
      </div>
    </div>
  );
}
