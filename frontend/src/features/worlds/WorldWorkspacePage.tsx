import {
  ArrowLeft,
  Check,
  Copy,
  Heart,
  KeyRound,
  Link2,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  UserCheck,
  Users,
  Wifi,
  WifiOff,
} from "lucide-react";
import { type FormEvent, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { WorldSchedulerPanel } from "@/features/scheduler/WorldSchedulerPanel";
import { WorldChatMacrosPanel } from "@/features/worlds/WorldChatMacrosPanel";
import {
  foundryAssetUrl,
  type WorldMember,
  useCreateWorldInvite,
  useFoundryUsers,
  useRemoveWorldMember,
  useRevokeWorldInvite,
  useRotateBridgeToken,
  useUpdateWorld,
  useUpdateWorldMember,
  useWorldActors,
  useWorldDetail,
  useWorldInvites,
  useWorldLiveSocket,
  useWorldMembers,
} from "@/features/worlds/useWorlds";

type WorldTab = "characters" | "chat" | "scheduler" | "members" | "bridge";

export function WorldWorkspacePage() {
  const { worldSlug = "" } = useParams<{ worldSlug: string }>();

  const worldQuery = useWorldDetail(worldSlug);
  const isDm = worldQuery.data?.my_role === "dm";

  const actorsQuery = useWorldActors(worldSlug);
  const membersQuery = useWorldMembers(worldSlug);
  const foundryUsersQuery = useFoundryUsers(worldSlug, Boolean(isDm));
  const invitesQuery = useWorldInvites(worldSlug, Boolean(isDm));
  useWorldLiveSocket(worldSlug, Boolean(worldQuery.data));

  const updateWorldMutation = useUpdateWorld(worldSlug);
  const rotateTokenMutation = useRotateBridgeToken(worldSlug);
  const updateMemberMutation = useUpdateWorldMember(worldSlug);
  const removeMemberMutation = useRemoveWorldMember(worldSlug);
  const createInviteMutation = useCreateWorldInvite(worldSlug);
  const revokeInviteMutation = useRevokeWorldInvite(worldSlug);

  const [activeTab, setActiveTab] = useState<WorldTab>("characters");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Member link editing state
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [draftRole, setDraftRole] = useState<"dm" | "player">("player");
  const [draftFoundryUserId, setDraftFoundryUserId] = useState("");
  const [draftColor, setDraftColor] = useState("#3b82f6");
  const [draftActorIds, setDraftActorIds] = useState<string[]>([]);

  // Bridge settings & token reveal
  const [draftBaseUrl, setDraftBaseUrl] = useState<string | null>(null);
  const [rotatedToken, setRotatedToken] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Invite creation state
  const [inviteLabel, setInviteLabel] = useState("");
  const [inviteRole, setInviteRole] = useState<"player" | "dm">("player");
  const [inviteFoundryUserId, setInviteFoundryUserId] = useState("");
  const [inviteMaxUses, setInviteMaxUses] = useState("1");

  if (worldQuery.isLoading) {
    return <div className="py-10 text-center text-sm text-stone-400">Loading Foundry World...</div>;
  }

  if (worldQuery.isError || !worldQuery.data) {
    return (
      <Card className="mx-auto max-w-lg text-center">
        <h2 className="text-lg font-bold text-stone-100">World Not Found</h2>
        <p className="mt-2 text-xs text-stone-400">
          You do not have membership access to this Foundry World or it does not exist.
        </p>
        <div className="mt-4">
          <Button asChild variant="secondary" size="sm">
            <Link to="/">Back to Worlds Hub</Link>
          </Button>
        </div>
      </Card>
    );
  }

  const world = worldQuery.data;
  const actors = actorsQuery.data ?? [];
  const members = membersQuery.data ?? [];
  const foundryUsers = foundryUsersQuery.data ?? [];
  const invites = invitesQuery.data ?? [];

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const startEditMember = (member: WorldMember) => {
    setEditingMemberId(member.id);
    setDraftRole(member.role === "dm" ? "dm" : "player");
    setDraftFoundryUserId(member.foundry_user_id || "");
    setDraftColor(member.color || "#3b82f6");
    setDraftActorIds(member.assigned_actor_ids ?? []);
    setErrorMsg(null);
    setFeedback(null);
  };

  const toggleDraftActor = (actorId: string) => {
    setDraftActorIds((prev) =>
      prev.includes(actorId) ? prev.filter((id) => id !== actorId) : [...prev, actorId],
    );
  };

  const saveMemberLink = async (memberId: string) => {
    setErrorMsg(null);
    setFeedback(null);
    try {
      await updateMemberMutation.mutateAsync({
        memberId,
        body: {
          role: draftRole,
          foundry_user_id: draftFoundryUserId,
          assigned_actor_ids: draftActorIds,
          color: draftColor,
        },
      });
      setEditingMemberId(null);
      setFeedback("Member Foundry User & Actor link saved.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save member link");
    }
  };

  const handleSaveBridgeSettings = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    try {
      await updateWorldMutation.mutateAsync({
        foundry_base_url: (draftBaseUrl ?? world.foundry_base_url ?? "").trim(),
      });
      setFeedback("Foundry server settings saved.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save settings");
    }
  };

  const handleRotateToken = async () => {
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await rotateTokenMutation.mutateAsync();
      setRotatedToken(res.bridge_token);
      setFeedback("Bridge token rotated. Update the token in Foundry Module Settings.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to rotate token");
    }
  };

  const handleCreateInvite = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    try {
      const maxNum = inviteMaxUses.trim() ? Number.parseInt(inviteMaxUses, 10) : null;
      await createInviteMutation.mutateAsync({
        label: inviteLabel.trim(),
        default_role: inviteRole,
        prebound_foundry_user_id: inviteFoundryUserId,
        max_uses: maxNum && maxNum > 0 ? maxNum : null,
        expires_in_hours: 168,
      });
      setInviteLabel("");
      setInviteFoundryUserId("");
      setFeedback("World invite link generated.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to create invite");
    }
  };

  const tabBtn = (tab: WorldTab, label: string, count?: number) => (
    <button
      type="button"
      onClick={() => setActiveTab(tab)}
      className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
        activeTab === tab
          ? "bg-crimson-900/60 text-crimson-100 ring-1 ring-crimson-700/60"
          : "bg-stone-900 text-stone-300 hover:bg-stone-800"
      }`}
    >
      {label}
      {count !== undefined && (
        <span className="rounded-full bg-stone-800 px-1.5 py-0.5 text-[10px] font-bold text-stone-200">
          {count}
        </span>
      )}
    </button>
  );

  return (
    <div className="space-y-5">
      <div>
        <Button asChild variant="ghost" size="sm">
          <Link to="/">
            <ArrowLeft className="h-4 w-4" />
            All Worlds
          </Link>
        </Button>
      </div>

      {/* World Header */}
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-stone-100">{world.title}</h1>
              {world.is_online ? (
                <span
                  data-testid="world-online-badge"
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-950 px-2.5 py-0.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-700/60"
                >
                  <Wifi className="h-3 w-3" />
                  Online in Foundry
                </span>
              ) : (
                <span
                  data-testid="world-offline-badge"
                  className="inline-flex items-center gap-1 rounded-full bg-stone-800 px-2.5 py-0.5 text-xs font-medium text-stone-300"
                >
                  <WifiOff className="h-3 w-3" />
                  Offline — Cached Snapshot
                </span>
              )}
              {isDm && (
                <span className="inline-flex items-center gap-1 rounded-full bg-crimson-950 px-2.5 py-0.5 text-xs font-semibold text-crimson-200 ring-1 ring-crimson-700/60">
                  <Shield className="h-3 w-3" />
                  World DM
                </span>
              )}
            </div>
            <p className="mt-1 font-mono text-xs text-stone-400">
              {world.system_id.toUpperCase()}
              {world.system_version ? ` ${world.system_version}` : ""}
              {world.core_version ? ` • Foundry v${world.core_version}` : ""}
              {world.last_synced_at
                ? ` • Synced ${new Date(world.last_synced_at).toLocaleString()}`
                : " • Waiting for first Foundry bridge sync"}
            </p>
          </div>
        </div>
      </Card>

      {feedback && (
        <div className="rounded-lg border border-emerald-800/70 bg-emerald-950/50 px-3.5 py-2 text-xs text-emerald-200">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-red-800/70 bg-red-950/60 px-3.5 py-2 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {tabBtn("characters", "Characters", actors.length)}
        {tabBtn("chat", "Live Chat & Macros")}
        {tabBtn("scheduler", "Scheduler")}
        {tabBtn("members", "Members & Linking", members.length)}
        {isDm && tabBtn("bridge", "Bridge & Invites")}
      </div>

      {/* TAB 1B: LIVE FOUNDRY CHAT & MACROS */}
      {activeTab === "chat" && (
        <WorldChatMacrosPanel
          worldSlug={world.slug}
          isOnline={world.is_online}
          actors={actors}
        />
      )}

      {/* TAB 1C: WORLD AVAILABILITY SCHEDULER & .ICS EXPORT */}
      {activeTab === "scheduler" && <WorldSchedulerPanel worldSlug={world.slug} />}

      {/* TAB 1: LINKED FOUNDRY ACTORS */}
      {activeTab === "characters" && (
        <div className="space-y-3">
          {actorsQuery.isLoading ? (
            <p className="text-sm text-stone-400">Loading synced Foundry characters...</p>
          ) : actors.length === 0 ? (
            <Card className="border-dashed p-6 text-center text-sm text-stone-400">
              {isDm
                ? "No Foundry Actors synced yet. Connect the bloodstone-bridge module in Foundry VTT v14 (see the Bridge & Invites tab)."
                : "No characters linked to your account yet. Ask your DM to link your Bloodstone account to your Foundry User or Actor in Members & Linking."}
            </Card>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {actors.map((actor) => {
                const imgSrc = foundryAssetUrl(world.slug, actor.img_path);
                const hpPct =
                  actor.hp_max && actor.hp_max > 0 && actor.hp_value !== null && actor.hp_value !== undefined
                    ? Math.max(0, Math.min(100, Math.round((actor.hp_value / actor.hp_max) * 100)))
                    : null;

                return (
                  <Link
                    key={actor.foundry_actor_id}
                    to={`/w/${world.slug}/actors/${actor.foundry_actor_id}`}
                    data-testid={`actor-card-${actor.foundry_actor_id}`}
                    className="group block rounded-2xl border border-stone-800 bg-stone-900/70 p-4 transition-colors hover:border-crimson-700/70 hover:bg-stone-900"
                  >
                    <div className="flex flex-col justify-between gap-3">
                      <div className="flex items-start gap-3">
                        {imgSrc ? (
                          <img
                            src={imgSrc}
                            alt={actor.name}
                            className="h-12 w-12 shrink-0 rounded-lg border border-stone-700 bg-stone-900 object-cover"
                          />
                        ) : (
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-stone-700 bg-stone-900 font-bold text-crimson-300">
                            {actor.name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <h3 className="truncate text-base font-bold text-stone-100 group-hover:text-crimson-200">
                            {actor.name}
                          </h3>
                          <p className="truncate text-xs text-stone-400">
                            {actor.class_summary || actor.actor_type}
                          </p>
                          <p className="mt-0.5 font-mono text-[10px] text-stone-500">
                            ID: {actor.foundry_actor_id}
                          </p>
                        </div>
                      </div>

                      <div className="space-y-2 border-t border-stone-800/80 pt-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 font-mono text-stone-200">
                            <Heart className="h-3.5 w-3.5 text-crimson-400" />
                            {actor.hp_value ?? "—"} / {actor.hp_max ?? "—"} HP
                            {actor.hp_temp ? ` (+${actor.hp_temp})` : ""}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded bg-stone-900 px-2 py-0.5 font-mono text-stone-200 ring-1 ring-stone-700">
                            <Shield className="h-3 w-3 text-sky-400" />
                            AC {actor.ac ?? "—"}
                          </span>
                        </div>

                        {hpPct !== null && (
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-800">
                            <div
                              className="h-full rounded-full bg-crimson-500 transition-all"
                              style={{ width: `${hpPct}%` }}
                            />
                          </div>
                        )}

                        <div className="flex items-center justify-between text-[11px] text-stone-500">
                          <span>{actor.can_edit ? "Owner / Editable" : "Observer"}</span>
                          <span className="font-semibold text-crimson-300 group-hover:underline">
                            Open Sheet →
                          </span>
                        </div>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MEMBERS & ACCOUNT <-> FOUNDRY USER/ACTOR LINKING */}
      {activeTab === "members" && (
        <Card className="space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-stone-100">
                <Users className="h-4 w-4 text-crimson-400" />
                World Roster &amp; Foundry Account Links
              </h2>
              <p className="mt-0.5 text-xs text-stone-400">
                Link each Bloodstone account to their Foundry User document ID (for chat, rolls &amp;
                macros) and optional assigned Actors.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {members.map((member) => {
              const isEditing = editingMemberId === member.id;
              return (
                <div
                  key={member.id}
                  data-testid={`member-row-${member.username}`}
                  className="rounded-xl border border-stone-800 bg-stone-950/70 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-3.5 w-3.5 shrink-0 rounded-full ring-1 ring-white/20"
                        style={{ backgroundColor: member.color || "#c82d42" }}
                      />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-stone-100">
                            {member.username}
                          </span>
                          <span className="rounded-full bg-stone-800 px-2 py-0.5 text-[10px] font-semibold uppercase text-stone-300">
                            {member.role}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-stone-400">
                          Foundry User:{" "}
                          {member.foundry_user_id ? (
                            <span className="font-mono text-emerald-300">
                              {member.foundry_user_name
                                ? `${member.foundry_user_name} (${member.foundry_user_id})`
                                : member.foundry_user_id}
                            </span>
                          ) : (
                            <span className="text-amber-300">Not linked yet</span>
                          )}
                        </p>
                      </div>
                    </div>

                    {isDm && !isEditing && (
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => startEditMember(member)}
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          Link Foundry User
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Remove ${member.username}`}
                          onClick={() => void removeMemberMutation.mutateAsync(member.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-stone-400 hover:text-red-400" />
                        </Button>
                      </div>
                    )}
                  </div>

                  {isDm && isEditing && (
                    <div className="mt-4 space-y-3 border-t border-stone-800 pt-3">
                      <div className="grid gap-3 sm:grid-cols-3">
                        <label className="text-xs text-stone-300">
                          Role
                          <select
                            aria-label="Member Role"
                            value={draftRole}
                            onChange={(e) => setDraftRole(e.target.value as "dm" | "player")}
                            className="mt-1 h-9 w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 text-xs text-stone-100"
                          >
                            <option value="player">Player</option>
                            <option value="dm">Dungeon Master</option>
                          </select>
                        </label>

                        <label className="text-xs text-stone-300">
                          Linked Foundry User
                          {foundryUsers.length > 0 ? (
                            <select
                              aria-label="Linked Foundry User"
                              value={draftFoundryUserId}
                              onChange={(e) => setDraftFoundryUserId(e.target.value)}
                              className="mt-1 h-9 w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 text-xs text-stone-100"
                            >
                              <option value="">-- Unlinked --</option>
                              {foundryUsers.map((fu) => (
                                <option key={fu.foundry_user_id} value={fu.foundry_user_id}>
                                  {fu.name} ({fu.foundry_user_id})
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              aria-label="Linked Foundry User"
                              value={draftFoundryUserId}
                              onChange={(e) => setDraftFoundryUserId(e.target.value)}
                              placeholder="Foundry User._id"
                              className="mt-1 h-9 w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 font-mono text-xs text-stone-100"
                            />
                          )}
                        </label>

                        <label className="text-xs text-stone-300">
                          Scheduler Bar Color
                          <input
                            type="color"
                            value={draftColor}
                            onChange={(e) => setDraftColor(e.target.value)}
                            className="mt-1 h-9 w-full cursor-pointer rounded-lg border border-stone-700 bg-stone-900 p-1"
                          />
                        </label>
                      </div>

                      {actors.length > 0 && (
                        <div>
                          <p className="mb-1.5 text-xs font-medium text-stone-300">
                            Explicitly Assigned Actors (in addition to Foundry ownership)
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {actors.map((act) => {
                              const checked = draftActorIds.includes(act.foundry_actor_id);
                              return (
                                <label
                                  key={act.foundry_actor_id}
                                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs ${
                                    checked
                                      ? "border-crimson-600 bg-crimson-950/60 text-crimson-100"
                                      : "border-stone-700 bg-stone-900 text-stone-300"
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleDraftActor(act.foundry_actor_id)}
                                    className="h-3.5 w-3.5 accent-crimson-600"
                                  />
                                  {act.name}
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div className="flex justify-end gap-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setEditingMemberId(null)}
                        >
                          Cancel
                        </Button>
                        <Button
                          size="sm"
                          disabled={updateMemberMutation.isPending}
                          onClick={() => void saveMemberLink(member.id)}
                        >
                          Save Link
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* TAB 3: BRIDGE SETTINGS & INVITE LINKS (DM ONLY) */}
      {isDm && activeTab === "bridge" && (
        <div className="grid gap-5 lg:grid-cols-2">
          {/* Foundry Bridge Configuration */}
          <Card className="space-y-4 p-5">
            <h2 className="flex items-center gap-2 text-base font-bold text-stone-100">
              <KeyRound className="h-4 w-4 text-crimson-400" />
              Foundry v14.366 Bridge Setup
            </h2>

            <div className="space-y-2 rounded-xl border border-stone-800 bg-stone-950/80 p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-stone-400">World Slug</span>
                <div className="flex items-center gap-1.5">
                  <code className="font-mono text-stone-100">{world.slug}</code>
                  <button
                    type="button"
                    onClick={() => void copyText("slug", world.slug)}
                    className="rounded p-1 text-stone-400 hover:bg-stone-800 hover:text-white"
                    aria-label="Copy World Slug"
                  >
                    {copiedId === "slug" ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-stone-400">Active Token Prefix</span>
                <code className="font-mono text-stone-200">
                  {world.bridge_token_prefix || "bsb_"}••••••••
                </code>
              </div>
            </div>

            {rotatedToken && (
              <div
                data-testid="rotated-token-box"
                className="space-y-2 rounded-xl border border-emerald-700/70 bg-emerald-950/25 p-3.5"
              >
                <p className="text-xs font-semibold text-emerald-300">
                  New Bridge Token (copy now — shown once):
                </p>
                <div className="flex items-center gap-2">
                  <code className="min-w-0 flex-1 break-all font-mono text-xs text-emerald-200">
                    {rotatedToken}
                  </code>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void copyText("rotated", rotatedToken)}
                  >
                    {copiedId === "rotated" ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    Copy
                  </Button>
                </div>
              </div>
            )}

            <Button
              size="sm"
              variant="secondary"
              disabled={rotateTokenMutation.isPending}
              onClick={() => void handleRotateToken()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Rotate Bridge Token
            </Button>

            <form
              onSubmit={handleSaveBridgeSettings}
              className="space-y-3 border-t border-stone-800 pt-4"
            >
              <label className="block text-xs font-medium text-stone-300">
                Foundry VM Base URL (for Portrait &amp; Item Icon Proxy)
                <input
                  value={draftBaseUrl ?? world.foundry_base_url ?? ""}
                  onChange={(e) => setDraftBaseUrl(e.target.value)}
                  placeholder="http://10.0.0.50:30000"
                  className="mt-1 h-9 w-full rounded-lg border border-stone-700 bg-stone-950 px-3 font-mono text-xs text-stone-100 focus:border-crimson-500 focus:outline-none"
                />
              </label>
              <Button size="sm" type="submit" disabled={updateWorldMutation.isPending}>
                Save Foundry URL
              </Button>
            </form>
          </Card>

          {/* Invite Links */}
          <Card className="space-y-4 p-5">
            <h2 className="flex items-center gap-2 text-base font-bold text-stone-100">
              <Link2 className="h-4 w-4 text-crimson-400" />
              Player Invite Links
            </h2>

            <form onSubmit={handleCreateInvite} className="space-y-3 rounded-xl border border-stone-800 bg-stone-950/70 p-3.5">
              <div className="grid gap-2.5 sm:grid-cols-2">
                <label className="text-xs text-stone-300">
                  Label (optional)
                  <input
                    value={inviteLabel}
                    onChange={(e) => setInviteLabel(e.target.value)}
                    placeholder="e.g. Alice's Invite"
                    className="mt-1 h-9 w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 text-xs text-stone-100"
                  />
                </label>
                <label className="text-xs text-stone-300">
                  Role
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as "player" | "dm")}
                    className="mt-1 h-9 w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 text-xs text-stone-100"
                  >
                    <option value="player">Player</option>
                    <option value="dm">Dungeon Master</option>
                  </select>
                </label>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <label className="text-xs text-stone-300">
                  Pre-Bind Foundry User (optional)
                  <select
                    value={inviteFoundryUserId}
                    onChange={(e) => setInviteFoundryUserId(e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 text-xs text-stone-100"
                  >
                    <option value="">Link manually later</option>
                    {foundryUsers.map((fu) => (
                      <option key={fu.foundry_user_id} value={fu.foundry_user_id}>
                        {fu.name} ({fu.foundry_user_id})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs text-stone-300">
                  Max Uses
                  <input
                    type="number"
                    min="1"
                    value={inviteMaxUses}
                    onChange={(e) => setInviteMaxUses(e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 font-mono text-xs text-stone-100"
                  />
                </label>
              </div>

              <Button size="sm" type="submit" disabled={createInviteMutation.isPending}>
                <Plus className="h-3.5 w-3.5" />
                Generate Invite Link
              </Button>
            </form>

            <div className="space-y-2">
              {invites.length === 0 ? (
                <p className="text-xs text-stone-500">No invite links created yet.</p>
              ) : (
                invites.map((inv) => {
                  const fullUrl = `${window.location.origin}/invite/${inv.token}`;
                  return (
                    <div
                      key={inv.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-800 bg-stone-950/70 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-stone-200">
                            {inv.label || "World Invite"}
                          </span>
                          <span className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] uppercase text-stone-300">
                            {inv.default_role}
                          </span>
                          {!inv.is_usable && (
                            <span className="rounded bg-red-950 px-1.5 py-0.5 text-[10px] text-red-300">
                              Inactive
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 font-mono text-[11px] text-stone-500">
                          Uses: {inv.use_count}
                          {inv.max_uses ? `/${inv.max_uses}` : ""}
                          {inv.prebound_foundry_user_id
                            ? ` • Pre-bound: ${inv.prebound_foundry_user_id}`
                            : ""}
                        </p>
                      </div>

                      <div className="flex items-center gap-1">
                        {inv.is_usable && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => void copyText(inv.id, fullUrl)}
                          >
                            {copiedId === inv.id ? (
                              <Check className="h-3.5 w-3.5" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            Copy Link
                          </Button>
                        )}
                        {inv.is_usable && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => void revokeInviteMutation.mutateAsync(inv.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-stone-400 hover:text-red-400" />
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
