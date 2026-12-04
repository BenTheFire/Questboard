import { useQuery } from "@tanstack/react-query";
import { Activity, Database, Printer, Radio, Send, ShieldCheck } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { apiClient } from "@/api/client";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader, CardTitle } from "@/components/ui/Card";
import { useCurrentUser } from "@/features/auth/useAuth";
import { buildWebSocketUrl } from "@/lib/utils";

type WsStatus = "connecting" | "connected" | "disconnected" | "error";

interface PongEntry {
  at: string;
  user_id: string;
  payload: string;
}

export function DashboardPage() {
  const { data: user } = useCurrentUser();
  const healthQuery = useQuery({
    queryKey: ["system", "health"],
    queryFn: async () => {
      const { data, response } = await apiClient.GET("/api/v1/health");
      if (!data) {
        throw new Error(`Health check returned ${response.status}`);
      }
      return data;
    },
    refetchInterval: 30_000,
  });

  const wsRef = useRef<WebSocket | null>(null);
  const [wsStatus, setWsStatus] = useState<WsStatus>("connecting");
  const [pingInput, setPingInput] = useState("Hello from Bloodstone!");
  const [pongLog, setPongLog] = useState<PongEntry[]>([]);

  useEffect(() => {
    const socket = new WebSocket(buildWebSocketUrl("/ws/system/ping/"));
    wsRef.current = socket;

    socket.onopen = () => setWsStatus("connected");
    socket.onclose = () => setWsStatus("disconnected");
    socket.onerror = () => setWsStatus("error");
    socket.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data as string) as {
          type?: string;
          user_id?: string;
          payload?: string;
        };
        if (parsed.type === "pong") {
          setPongLog((prev) => [
            {
              at: new Date().toLocaleTimeString(),
              user_id: parsed.user_id ?? "",
              payload: parsed.payload ?? "",
            },
            ...prev.slice(0, 7),
          ]);
        }
      } catch {
        // Ignore malformed non-JSON test frames
      }
    };

    return () => {
      socket.close();
      wsRef.current = null;
    };
  }, []);

  const handleSendPing = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      return;
    }
    wsRef.current.send(JSON.stringify({ type: "ping", payload: pingInput.trim() || "ping" }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-100 print:text-black">
            Phase 0 System Hub
          </h1>
          <p className="mt-1 text-sm text-stone-400 print:text-stone-700">
            End-to-end verification of Django Ninja, PostgreSQL 17, Valkey 8, Allauth Headless, and
            Django Channels WebSockets.
          </p>
        </div>

        <Button variant="secondary" size="sm" className="no-print" onClick={() => window.print()}>
          <Printer className="h-4 w-4" />
          Test Print Baseline
        </Button>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-crimson-400" />
              Authenticated Session (/api/v1/me)
            </CardTitle>
          </CardHeader>
          {user && (
            <dl className="space-y-2.5 text-sm">
              <div className="flex flex-wrap justify-between gap-2 border-b border-stone-800/80 pb-2">
                <dt className="text-stone-400">Username</dt>
                <dd className="font-medium text-stone-100 print:text-black">{user.username}</dd>
              </div>
              <div className="flex flex-wrap justify-between gap-2 border-b border-stone-800/80 pb-2">
                <dt className="text-stone-400">Email</dt>
                <dd className="font-medium text-stone-100 print:text-black">{user.email}</dd>
              </div>
              <div className="flex flex-wrap justify-between gap-2 border-b border-stone-800/80 pb-2">
                <dt className="text-stone-400">User UUID</dt>
                <dd className="font-mono text-xs text-stone-300 print:text-black">{user.id}</dd>
              </div>
              <div className="flex flex-wrap justify-between gap-2 border-b border-stone-800/80 pb-2">
                <dt className="text-stone-400">Platform Role</dt>
                <dd className="rounded bg-stone-800 px-2 py-0.5 text-xs font-medium text-crimson-300">
                  {user.platform_role}
                </dd>
              </div>
              <div className="flex flex-wrap justify-between gap-2">
                <dt className="text-stone-400">Linked Socials</dt>
                <dd className="text-stone-300">
                  {user.connected_providers.length > 0
                    ? user.connected_providers.join(", ")
                    : "None linked (Discord ready)"}
                </dd>
              </div>
            </dl>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Database className="h-5 w-5 text-crimson-400" />
              Backend Readiness (/api/v1/health)
            </CardTitle>
            <Button
              variant="ghost"
              size="sm"
              className="no-print"
              onClick={() => healthQuery.refetch()}
            >
              Refresh
            </Button>
          </CardHeader>

          {healthQuery.isLoading ? (
            <p className="text-sm text-stone-400">Checking PostgreSQL and Valkey...</p>
          ) : healthQuery.isError ? (
            <p className="text-sm text-red-400">Failed to reach /api/v1/health.</p>
          ) : (
            <dl className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between border-b border-stone-800/80 pb-2">
                <dt className="text-stone-400">Overall Status</dt>
                <dd className="inline-flex items-center gap-1.5 font-medium text-emerald-400">
                  <Activity className="h-4 w-4" />
                  {healthQuery.data?.status}
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-stone-800/80 pb-2">
                <dt className="text-stone-400">PostgreSQL 17</dt>
                <dd className="font-mono text-xs text-emerald-400">{healthQuery.data?.database}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-stone-400">Valkey 8 Cache</dt>
                <dd className="font-mono text-xs text-emerald-400">{healthQuery.data?.cache}</dd>
              </div>
            </dl>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Radio className="h-5 w-5 text-crimson-400" />
            Live Channels WebSocket (/ws/system/ping/)
          </CardTitle>
          <span
            data-testid="ws-status"
            className={`rounded-full px-2.5 py-1 text-xs font-medium ${
              wsStatus === "connected"
                ? "bg-emerald-950 text-emerald-300 ring-1 ring-emerald-700/50"
                : wsStatus === "connecting"
                  ? "bg-amber-950 text-amber-300 ring-1 ring-amber-700/50"
                  : "bg-red-950 text-red-300 ring-1 ring-red-700/50"
            }`}
          >
            {wsStatus}
          </span>
        </CardHeader>

        <form onSubmit={handleSendPing} className="no-print flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={pingInput}
            onChange={(e) => setPingInput(e.target.value)}
            placeholder="Type a message to round-trip through Valkey..."
            className="h-11 flex-1 rounded-lg border border-stone-700 bg-stone-950 px-3.5 text-sm text-stone-100 placeholder:text-stone-500 focus:border-crimson-500 focus:outline-none"
          />
          <Button type="submit" disabled={wsStatus !== "connected"}>
            <Send className="h-4 w-4" />
            Send Ping
          </Button>
        </form>

        <div className="mt-4 space-y-2">
          {pongLog.length === 0 ? (
            <p className="text-xs text-stone-500">
              Send a ping to verify Django session cookie authentication and Valkey channel-layer
              round-trip delivery.
            </p>
          ) : (
            pongLog.map((entry, idx) => (
              <div
                key={`${entry.at}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-800 bg-stone-950/80 px-3 py-2 text-xs"
              >
                <span className="font-medium text-stone-200">{entry.payload}</span>
                <span className="font-mono text-stone-500">
                  pong @ {entry.at} · {entry.user_id.slice(0, 8)}
                </span>
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
