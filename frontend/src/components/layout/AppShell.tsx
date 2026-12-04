import { Compass, LogOut, Menu, Shield, User as UserIcon, X } from "lucide-react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { useCurrentUser, useLogoutMutation } from "@/features/auth/useAuth";
import { useUiStore } from "@/stores/uiStore";

const NAV_ITEMS = [
  { to: "/", label: "System Hub", end: true },
  { to: "/g/bloodstone", label: "Group Shell (/g/bloodstone)", end: false },
];

export function AppShell() {
  const { data: user } = useCurrentUser();
  const logout = useLogoutMutation();
  const navigate = useNavigate();
  const { mobileNavOpen, setMobileNavOpen, toggleMobileNav } = useUiStore();

  const handleLogout = async () => {
    await logout.mutateAsync();
    setMobileNavOpen(false);
    navigate("/login");
  };

  return (
    <div className="flex min-h-dvh flex-col bg-stone-950 text-stone-100 print:bg-white print:text-black">
      <header className="no-print sticky top-0 z-30 border-b border-stone-800/90 bg-stone-950/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="flex items-center gap-2.5 text-base font-bold tracking-tight text-stone-100"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-crimson-700 text-white shadow-inner shadow-crimson-400/30">
                <Shield className="h-5 w-5" />
              </span>
              <span className="truncate">Bloodstone Questboard</span>
            </Link>

            <nav className="hidden items-center gap-1 pl-4 md:flex" aria-label="Main navigation">
              {NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                      isActive
                        ? "bg-crimson-900/50 text-crimson-200"
                        : "text-stone-300 hover:bg-stone-800/70 hover:text-white"
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="hidden items-center gap-3 md:flex">
            <div className="flex items-center gap-2 rounded-lg border border-stone-800 bg-stone-900 px-3 py-1.5 text-xs text-stone-400">
              <Compass className="h-3.5 w-3.5 text-crimson-400" />
              <span>Group Switcher (Milestone 1)</span>
            </div>

            {user && (
              <div className="flex items-center gap-2">
                <span className="flex items-center gap-1.5 rounded-lg border border-stone-800 bg-stone-900 px-3 py-1.5 text-sm text-stone-200">
                  <UserIcon className="h-4 w-4 text-crimson-400" />
                  {user.username}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleLogout}
                  disabled={logout.isPending}
                >
                  <LogOut className="h-4 w-4" />
                  Sign out
                </Button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={toggleMobileNav}
            aria-label={mobileNavOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileNavOpen}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-stone-800 bg-stone-900 text-stone-200 md:hidden"
          >
            {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {mobileNavOpen && (
          <div className="border-t border-stone-800 bg-stone-950 px-4 py-4 md:hidden">
            <nav className="flex flex-col gap-2" aria-label="Mobile navigation">
              {NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileNavOpen(false)}
                  className={({ isActive }) =>
                    `flex min-h-11 items-center rounded-lg px-3 text-sm font-medium ${
                      isActive
                        ? "bg-crimson-900/50 text-crimson-200"
                        : "text-stone-200 hover:bg-stone-800"
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
              {user && (
                <div className="mt-2 flex flex-col gap-2 border-t border-stone-800 pt-3">
                  <div className="px-3 text-xs text-stone-400">
                    Signed in as <strong className="text-stone-200">{user.username}</strong>
                  </div>
                  <Button
                    variant="secondary"
                    className="w-full justify-start"
                    onClick={handleLogout}
                    disabled={logout.isPending}
                  >
                    <LogOut className="h-4 w-4" />
                    Sign out
                  </Button>
                </div>
              )}
            </nav>
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-8">
        <Outlet />
      </main>

      <footer className="no-print border-t border-stone-900 bg-stone-950/90 px-4 py-4 text-center text-xs text-stone-500">
        <p className="mx-auto max-w-4xl leading-relaxed">
          This work includes material taken from the System Reference Document 5.1 (&ldquo;SRD
          5.1&rdquo;) by Wizards of the Coast LLC, licensed under{" "}
          <a
            href="https://creativecommons.org/licenses/by/4.0/legalcode"
            target="_blank"
            rel="noreferrer"
            className="text-stone-400 underline hover:text-stone-200"
          >
            CC-BY-4.0
          </a>
          .
        </p>
      </footer>
    </div>
  );
}
