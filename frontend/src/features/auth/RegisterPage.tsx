import { Shield } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { AllauthApiError } from "@/api/allauth";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useCurrentUser, useSignupMutation } from "@/features/auth/useAuth";

function getSafeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) {
    return "/";
  }
  return raw;
}

export function RegisterPage() {
  const { data: user, isLoading } = useCurrentUser();
  const signupMutation = useSignupMutation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextPath = getSafeNextPath(searchParams.get("next"));

  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isLoading && user) {
    return <Navigate to={nextPath} replace />;
  }

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    try {
      await signupMutation.mutateAsync({ username, email, password });
      navigate(nextPath, { replace: true });
    } catch (err) {
      if (err instanceof AllauthApiError) {
        setErrorMessage(err.errors.map((item) => item.message).join(" "));
      } else {
        setErrorMessage("Unable to create account right now. Verify the Django server is running.");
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
          <h1 className="text-2xl font-bold tracking-tight text-stone-100">Create Account</h1>
          <p className="mt-1 text-sm text-stone-400">
            Join Bloodstone Questboard with your account.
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
              <label htmlFor="username" className="block text-sm font-medium text-stone-200">
                Username
              </label>
              <input
                id="username"
                name="username"
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="kael_bloodstone"
                className="h-11 w-full rounded-lg border border-stone-700 bg-stone-950 px-3.5 text-sm text-stone-100 placeholder:text-stone-500 focus:border-crimson-500 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="email" className="block text-sm font-medium text-stone-200">
                Email
              </label>
              <input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="kael@example.com"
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
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-11 w-full rounded-lg border border-stone-700 bg-stone-950 px-3.5 text-sm text-stone-100 placeholder:text-stone-500 focus:border-crimson-500 focus:outline-none"
              />
            </div>

            <Button type="submit" className="w-full" disabled={signupMutation.isPending}>
              {signupMutation.isPending ? "Creating account..." : "Create account"}
            </Button>
          </form>

          <p className="mt-4 text-center text-sm text-stone-400">
            Already have an account?{" "}
            <Link
              to={nextPath !== "/" ? `/login?next=${encodeURIComponent(nextPath)}` : "/login"}
              className="font-medium text-crimson-400 hover:text-crimson-300"
            >
              Sign in
            </Link>
          </p>
        </Card>
      </div>
    </div>
  );
}
