import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { LoginPage } from "@/features/auth/LoginPage";
import { RegisterPage } from "@/features/auth/RegisterPage";
import { useCurrentUser } from "@/features/auth/useAuth";
import { DashboardPage } from "@/features/dashboard/DashboardPage";
import { FoundryActorSheetPage } from "@/features/worlds/FoundryActorSheetPage";
import { WorldInviteRedeemPage } from "@/features/worlds/WorldInviteRedeemPage";
import { WorldWorkspacePage } from "@/features/worlds/WorldWorkspacePage";

const defaultQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function RequireAuth({ children }: { children: ReactNode }) {
  const { data: user, isLoading } = useCurrentUser();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-stone-950 text-sm text-stone-400">
        Loading Bloodstone Companion...
      </div>
    );
  }

  if (!user) {
    const requestedPath = `${location.pathname}${location.search}`;
    const loginTarget =
      requestedPath && requestedPath !== "/"
        ? `/login?next=${encodeURIComponent(requestedPath)}`
        : "/login";
    return <Navigate to={loginTarget} replace />;
  }

  return <>{children}</>;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route path="/" element={<DashboardPage />} />
        <Route path="/w/:worldSlug" element={<WorldWorkspacePage />} />
        <Route path="/w/:worldSlug/actors/:foundryActorId" element={<FoundryActorSheetPage />} />
        <Route path="/invite/:token" element={<WorldInviteRedeemPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export function App({ queryClient = defaultQueryClient }: { queryClient?: QueryClient }) {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
