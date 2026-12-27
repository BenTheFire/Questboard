import {
  ArrowRight,
  Check,
  Copy,
  Globe,
  Plus,
  Shield,
  Users,
  Wifi,
  WifiOff,
} from "lucide-react";
import { type FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader, CardTitle } from "@/components/ui/Card";
import { useCurrentUser } from "@/features/auth/useAuth";
import { type WorldCreated, useCreateWorld, useMyWorlds } from "@/features/worlds/useWorlds";

export function DashboardPage() {
  const { data: user } = useCurrentUser();
  const worldsQuery = useMyWorlds();
  const createWorldMutation = useCreateWorld();

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [foundryUrl, setFoundryUrl] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [newlyCreated, setNewlyCreated] = useState<WorldCreated | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  const handleCreateWorld = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!title.trim()) return;
    try {
      const created = await createWorldMutation.mutateAsync({
        title: title.trim(),
        description: description.trim(),
        foundry_base_url: foundryUrl.trim(),
      });
      setNewlyCreated(created);
      setTitle("");
      setDescription("");
      setFoundryUrl("");
      setShowCreateForm(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to register Foundry World");
    }
  };

  const handleCopyToken = async (token: string) => {
    try {
      await navigator.clipboard.writeText(token);
      setCopiedToken(true);
      window.setTimeout(() => setCopiedToken(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-100">Foundry Worlds Hub</h1>
          <p className="mt-1 text-sm text-stone-400">
            Access your Foundry VTT v14 characters, live rolls &amp; chat, and session schedule on
            phone or desktop.
          </p>
        </div>

        <Button size="sm" onClick={() => setShowCreateForm((v) => !v)}>
          <Plus className="h-4 w-4" />
          Connect Foundry World
        </Button>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-red-800/70 bg-red-950/60 px-4 py-2.5 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      {/* One-time Bridge Token Banner right after creating a World */}
      {newlyCreated && (
        <Card className="border-emerald-700/70 bg-emerald-950/20 p-5" data-testid="new-world-token-banner">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-emerald-200">
                World Registered: {newlyCreated.title}
              </h2>
              <p className="text-xs text-stone-300">
                Copy this Bridge Token now — it will not be shown again (you can rotate it later in{" "}
                <strong>Bridge &amp; Invites</strong>).
              </p>
            </div>
            <Button asChild size="sm">
              <Link to={`/w/${newlyCreated.slug}`}>
                Open World
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-stone-700 bg-stone-950 px-3 py-2">
            <code className="min-w-0 flex-1 break-all font-mono text-xs text-emerald-300">
              {newlyCreated.bridge_token}
            </code>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void handleCopyToken(newlyCreated.bridge_token)}
            >
              {copiedToken ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedToken ? "Copied" : "Copy Token"}
            </Button>
          </div>
          <p className="mt-2 font-mono text-[11px] text-stone-400">
            World Slug: <strong className="text-stone-200">{newlyCreated.slug}</strong>
          </p>
        </Card>
      )}

      {/* Create / Register World Form */}
      {showCreateForm && (
        <Card className="border-crimson-800/60 p-5">
          <form onSubmit={handleCreateWorld} className="space-y-4">
            <h2 className="text-base font-bold text-stone-100">Register a Foundry VTT World</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-xs font-medium text-stone-300">
                World Title
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Curse of Bloodstone"
                  className="mt-1 h-10 w-full rounded-lg border border-stone-700 bg-stone-950 px-3 text-sm text-stone-100 placeholder:text-stone-500 focus:border-crimson-500 focus:outline-none"
                />
              </label>
              <label className="text-xs font-medium text-stone-300">
                Foundry VM Base URL (for Portrait &amp; Icon Proxy)
                <input
                  value={foundryUrl}
                  onChange={(e) => setFoundryUrl(e.target.value)}
                  placeholder="e.g. http://10.0.0.50:30000"
                  className="mt-1 h-10 w-full rounded-lg border border-stone-700 bg-stone-950 px-3 font-mono text-sm text-stone-100 placeholder:text-stone-500 focus:border-crimson-500 focus:outline-none"
                />
              </label>
            </div>
            <label className="block text-xs font-medium text-stone-300">
              Description (optional)
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Friday night D&D 5e campaign"
                className="mt-1 h-10 w-full rounded-lg border border-stone-700 bg-stone-950 px-3 text-sm text-stone-100 placeholder:text-stone-500 focus:border-crimson-500 focus:outline-none"
              />
            </label>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowCreateForm(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={createWorldMutation.isPending}>
                {createWorldMutation.isPending ? "Creating..." : "Create World & Generate Token"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* World List */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Globe className="h-5 w-5 text-crimson-400" />
            Your Foundry Worlds
          </CardTitle>
          <span className="text-xs text-stone-400">
            {worldsQuery.data ? `${worldsQuery.data.length} linked` : ""}
          </span>
        </CardHeader>

        {worldsQuery.isLoading ? (
          <p className="text-sm text-stone-400">Loading your Foundry worlds...</p>
        ) : worldsQuery.isError ? (
          <p className="text-sm text-red-400">Unable to load your Foundry worlds right now.</p>
        ) : !worldsQuery.data || worldsQuery.data.length === 0 ? (
          <div className="flex flex-col items-start justify-between gap-4 rounded-xl border border-dashed border-stone-800 bg-stone-950/60 p-5 sm:flex-row sm:items-center">
            <div>
              <p className="text-sm font-medium text-stone-200">No Foundry Worlds linked yet.</p>
              <p className="mt-1 text-xs text-stone-400">
                DMs can connect a Foundry VTT v14 World here, or players can open a World invite
                link from their DM.
              </p>
            </div>
            <Button size="sm" onClick={() => setShowCreateForm(true)}>
              <Plus className="h-4 w-4" />
              Connect World
            </Button>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {worldsQuery.data.map((world) => (
              <Link
                key={world.id}
                to={`/w/${world.slug}`}
                data-testid={`world-card-${world.slug}`}
                className="group flex flex-col justify-between rounded-xl border border-stone-800 bg-stone-950/80 p-4 transition-colors hover:border-crimson-700/60 hover:bg-stone-900/90"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="truncate text-base font-semibold text-stone-100 group-hover:text-crimson-200">
                      {world.title}
                    </h2>
                    <ArrowRight className="h-4 w-4 shrink-0 text-stone-500 transition-transform group-hover:translate-x-0.5 group-hover:text-crimson-400" />
                  </div>
                  <p className="mt-0.5 truncate font-mono text-xs text-stone-500">
                    /w/{world.slug}
                  </p>
                  {world.description && (
                    <p className="mt-2 line-clamp-2 text-xs text-stone-400">{world.description}</p>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-stone-800/80 pt-3 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {world.is_online ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-950 px-2 py-0.5 font-semibold text-emerald-300 ring-1 ring-emerald-700/60">
                        <Wifi className="h-3 w-3" />
                        Online
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-stone-800 px-2 py-0.5 font-medium text-stone-400">
                        <WifiOff className="h-3 w-3" />
                        Cached
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 rounded-full bg-crimson-950 px-2 py-0.5 font-medium uppercase text-crimson-300 ring-1 ring-crimson-800/60">
                      {world.my_role === "dm" && <Shield className="h-2.5 w-2.5" />}
                      {world.my_role}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-stone-400">
                    <Users className="h-3.5 w-3.5" />
                    {world.member_count} · {world.actor_count} PCs
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </Card>

      {user && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-900 bg-stone-950/60 px-4 py-3 text-xs text-stone-400">
          <span>
            Signed in as <strong className="text-stone-200">{user.username}</strong> ({user.email})
          </span>
          <span className="font-mono text-stone-500">
            Providers:{" "}
            {user.connected_providers.length > 0
              ? user.connected_providers.join(", ")
              : "Password (Discord OAuth ready)"}
          </span>
        </div>
      )}
    </div>
  );
}
