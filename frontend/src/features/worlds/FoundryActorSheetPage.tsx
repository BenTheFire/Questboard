import {
  ArrowLeft,
  Backpack,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Coins,
  Flame,
  Footprints,
  Heart,
  Moon,
  Printer,
  Search,
  Shield,
  Sparkles,
  Sun,
  Swords,
  Wifi,
  WifiOff,
  Zap,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { WorldChatMacrosPanel } from "@/features/worlds/WorldChatMacrosPanel";
import {
  ABILITY_KEYS,
  ABILITY_LABELS,
  type FoundryItem,
  QUICK_CONDITIONS,
  SKILL_LABELS,
  formatSigned,
  parseNormalizedActor,
} from "@/features/worlds/foundryActorTypes";
import {
  type ActorActionPayload,
  foundryAssetUrl,
  useActorAction,
  useWorldActor,
  useWorldDetail,
  useWorldLiveSocket,
} from "@/features/worlds/useWorlds";

type SheetTab = "combat" | "skills" | "spells" | "inventory" | "features" | "chat";
type RollAdvMode = "normal" | "adv" | "dis";
type InventoryFilter = "all" | "weapon" | "equipment" | "consumable" | "tool" | "loot";

function slotLabel(slotKey: string): string {
  if (slotKey === "pact") return "Pact Magic";
  const match = slotKey.match(/^spell(\d+)$/);
  return match ? `Level ${match[1]}` : slotKey;
}

function spellLevelHeading(level: number): string {
  if (level <= 0) return "Cantrips";
  return `Level ${level} Spells`;
}

export function FoundryActorSheetPage() {
  const { worldSlug = "", foundryActorId = "" } = useParams<{
    worldSlug: string;
    foundryActorId: string;
  }>();

  const worldQuery = useWorldDetail(worldSlug);
  const actorQuery = useWorldActor(worldSlug, foundryActorId);
  useWorldLiveSocket(worldSlug, Boolean(worldQuery.data));

  const actionMutation = useActorAction(worldSlug, foundryActorId);

  const [activeTab, setActiveTab] = useState<SheetTab>("combat");
  const [rollAdv, setRollAdv] = useState<RollAdvMode>("normal");
  const [hpInput, setHpInput] = useState("");
  const [tempHpInput, setTempHpInput] = useState("");
  const [itemSearch, setItemSearch] = useState("");
  const [invFilter, setInvFilter] = useState<InventoryFilter>("all");
  const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>({});
  const [banner, setBanner] = useState<{ kind: "ok" | "roll" | "error"; text: string } | null>(
    null,
  );

  const actor = actorQuery.data;
  const world = worldQuery.data;
  const sheet = useMemo(
    () => parseNormalizedActor(actor?.normalized_data as Record<string, unknown> | undefined),
    [actor?.normalized_data],
  );

  const spellsByLevel = useMemo(() => {
    const groups = new Map<number, FoundryItem[]>();
    for (const item of sheet.items) {
      if (item.type !== "spell") continue;
      const lvl = item.spell_level ?? 0;
      const bucket = groups.get(lvl) ?? [];
      bucket.push(item);
      groups.set(lvl, bucket);
    }
    return Array.from(groups.entries()).sort((a, b) => a[0] - b[0]);
  }, [sheet.items]);

  const features = useMemo(
    () => sheet.items.filter((i) => i.type === "feat" || i.type === "class"),
    [sheet.items],
  );

  const inventoryItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    return sheet.items.filter((it) => {
      if (it.type === "spell" || it.type === "feat" || it.type === "class") return false;
      if (invFilter !== "all" && it.type !== invFilter) return false;
      if (q && !it.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [sheet.items, itemSearch, invFilter]);

  if (actorQuery.isLoading || worldQuery.isLoading) {
    return (
      <div className="py-12 text-center text-sm text-stone-400">
        Loading Foundry character sheet...
      </div>
    );
  }

  if (actorQuery.isError || !actor || !world) {
    return (
      <Card className="mx-auto max-w-lg text-center">
        <h2 className="text-lg font-bold text-stone-100">Character Not Found</h2>
        <p className="mt-2 text-xs text-stone-400">
          This Foundry Actor does not exist or you do not have ownership/observer access.
        </p>
        <div className="mt-4">
          <Button asChild variant="secondary" size="sm">
            <Link to={`/w/${worldSlug}`}>Back to World</Link>
          </Button>
        </div>
      </Card>
    );
  }

  const canActLive = Boolean(world.is_online && actor.can_edit);
  const busy = actionMutation.isPending;
  const portraitSrc = foundryAssetUrl(world.slug, actor.img_path);

  const runAction = async (payload: ActorActionPayload, label: string) => {
    setBanner(null);
    try {
      const res = await actionMutation.mutateAsync(payload);
      if (payload.action_type === "roll") {
        const total = res.data?.total;
        const formula = res.data?.formula;
        setBanner({
          kind: "roll",
          text:
            total !== undefined && total !== null
              ? `${label}: ${formula ? `${String(formula)} = ` : ""}${String(total)} (sent to Foundry chat)`
              : `${label} triggered in Foundry chat.`,
        });
      } else {
        setBanner({ kind: "ok", text: `${label} synced to Foundry.` });
      }
    } catch (err) {
      setBanner({
        kind: "error",
        text: err instanceof Error ? err.message : "Foundry action failed.",
      });
    }
  };

  const triggerRoll = (
    rollType: "skill" | "save" | "ability" | "initiative" | "death_save" | "item",
    label: string,
    opts?: { key?: string; itemId?: string },
  ) => {
    void runAction(
      {
        action_type: "roll",
        roll_type: rollType,
        key: opts?.key ?? null,
        item_id: opts?.itemId ?? null,
        advantage: rollAdv === "adv",
        disadvantage: rollAdv === "dis",
      },
      label,
    );
  };

  const adjustHp = (delta: number) => {
    const next = Math.max(0, Math.min(sheet.hp.max + 200, sheet.hp.value + delta));
    void runAction({ action_type: "update", hp_value: next }, `HP → ${next}/${sheet.hp.max}`);
  };

  const applyCustomHp = () => {
    const trimmed = hpInput.trim();
    if (!trimmed) return;
    let next = sheet.hp.value;
    if (trimmed.startsWith("+") || trimmed.startsWith("-")) {
      const delta = Number.parseInt(trimmed, 10);
      if (!Number.isNaN(delta)) next = Math.max(0, sheet.hp.value + delta);
    } else {
      const val = Number.parseInt(trimmed, 10);
      if (!Number.isNaN(val)) next = Math.max(0, val);
    }
    setHpInput("");
    void runAction({ action_type: "update", hp_value: next }, `HP → ${next}/${sheet.hp.max}`);
  };

  const applyTempHp = () => {
    const val = Number.parseInt(tempHpInput.trim(), 10);
    if (Number.isNaN(val)) return;
    setTempHpInput("");
    void runAction({ action_type: "update", hp_temp: Math.max(0, val) }, `Temp HP → ${Math.max(0, val)}`);
  };

  const toggleExpand = (itemId: string) => {
    setExpandedItems((prev) => ({ ...prev, [itemId]: !prev[itemId] }));
  };

  const hpPct =
    sheet.hp.max > 0 ? Math.max(0, Math.min(100, Math.round((sheet.hp.value / sheet.hp.max) * 100))) : 0;

  const activeStatuses = new Set(
    sheet.effects.filter((e) => !e.disabled).flatMap((e) => e.statuses),
  );

  const movementText =
    Object.entries(sheet.movement)
      .map(([k, v]) => (k === "walk" ? `${v} ft` : `${k} ${v} ft`))
      .join(", ") || "30 ft";

  const tabButton = (tab: SheetTab, label: string, count?: number) => (
    <button
      type="button"
      onClick={() => setActiveTab(tab)}
      className={`min-h-10 shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
        activeTab === tab
          ? "bg-crimson-900/70 text-crimson-100 ring-1 ring-crimson-700/70"
          : "bg-stone-900 text-stone-300 hover:bg-stone-800"
      }`}
    >
      {label}
      {count !== undefined && count > 0 ? ` (${count})` : ""}
    </button>
  );

  const renderItemCard = (item: FoundryItem, actionLabel: string) => {
    const isExpanded = Boolean(expandedItems[item.id]);
    const itemImg = foundryAssetUrl(world.slug, item.img);

    return (
      <div
        key={item.id}
        data-testid={`foundry-item-${item.id}`}
        className="rounded-xl border border-stone-800 bg-stone-950/75 p-3"
      >
        <div className="flex items-start justify-between gap-2.5">
          <button
            type="button"
            onClick={() => toggleExpand(item.id)}
            className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
          >
            {itemImg ? (
              <img
                src={itemImg}
                alt={item.name}
                className="h-9 w-9 shrink-0 rounded-lg border border-stone-700 bg-stone-900 object-cover"
              />
            ) : (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-stone-700 bg-stone-900 text-[11px] font-bold text-stone-400">
                {item.name.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="truncate text-sm font-semibold text-stone-100">{item.name}</span>
                {item.rarity && item.rarity !== "common" && (
                  <span className="rounded bg-amber-950/70 px-1.5 py-0.5 text-[10px] capitalize text-amber-300 ring-1 ring-amber-800/50">
                    {item.rarity}
                  </span>
                )}
                {item.equipped && (
                  <span className="rounded bg-emerald-950/70 px-1.5 py-0.5 text-[10px] text-emerald-300">
                    Equipped
                  </span>
                )}
                {item.attuned && (
                  <span className="rounded bg-purple-950/70 px-1.5 py-0.5 text-[10px] text-purple-200">
                    Attuned
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[11px] text-stone-400">
                <span className="capitalize">{item.type}</span>
                {item.activation_type ? ` · ${item.activation_type}` : ""}
                {item.range ? ` · ${item.range}` : ""}
                {item.quantity > 1 ? ` · Qty ${item.quantity}` : ""}
              </p>
            </div>
            {item.description_html && (
              <span className="mt-1 shrink-0 text-stone-500">
                {isExpanded ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </span>
            )}
          </button>

          <div className="flex shrink-0 items-center gap-1.5">
            {item.uses && item.uses.value !== null && (
              <div className="inline-flex items-center gap-1 rounded-lg border border-stone-700 bg-stone-900 px-1.5 py-0.5 font-mono text-[11px] text-stone-200">
                <button
                  type="button"
                  disabled={!canActLive || busy || item.uses.value <= 0}
                  aria-label={`Spend use of ${item.name}`}
                  onClick={() =>
                    void runAction(
                      {
                        action_type: "update",
                        item_id: item.id,
                        uses_value: Math.max(0, (item.uses?.value ?? 0) - 1),
                      },
                      `${item.name} uses`,
                    )
                  }
                  className="px-1 text-stone-300 hover:text-white disabled:opacity-40"
                >
                  -
                </button>
                <span>
                  {item.uses.value}/{item.uses.max}
                </span>
                <button
                  type="button"
                  disabled={!canActLive || busy}
                  aria-label={`Restore use of ${item.name}`}
                  onClick={() =>
                    void runAction(
                      {
                        action_type: "update",
                        item_id: item.id,
                        uses_value: (item.uses?.value ?? 0) + 1,
                      },
                      `${item.name} uses`,
                    )
                  }
                  className="px-1 text-stone-300 hover:text-white disabled:opacity-40"
                >
                  +
                </button>
              </div>
            )}

            <Button
              size="sm"
              variant="secondary"
              disabled={!canActLive || busy}
              onClick={() => triggerRoll("item", item.name, { itemId: item.id })}
            >
              {actionLabel}
            </Button>
          </div>
        </div>

        {/* Quick item toggles (Equip / Attune / Qty) for gear */}
        {item.type !== "spell" && item.type !== "feat" && item.type !== "class" && canActLive && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-stone-800/70 pt-2 text-[11px]">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction(
                  { action_type: "update", item_id: item.id, equipped: !item.equipped },
                  `${item.equipped ? "Unequip" : "Equip"} ${item.name}`,
                )
              }
              className="rounded border border-stone-700 bg-stone-900 px-2 py-0.5 text-stone-300 hover:border-stone-500 hover:text-white"
            >
              {item.equipped ? "Unequip" : "Equip"}
            </button>
            {item.attunement_required && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runAction(
                    { action_type: "update", item_id: item.id, attuned: !item.attuned },
                    `${item.attuned ? "End attunement" : "Attune"} ${item.name}`,
                  )
                }
                className="rounded border border-stone-700 bg-stone-900 px-2 py-0.5 text-stone-300 hover:border-stone-500 hover:text-white"
              >
                {item.attuned ? "Unattune" : "Attune"}
              </button>
            )}
            <div className="ml-auto inline-flex items-center gap-1 font-mono text-stone-400">
              <span>Qty:</span>
              <button
                type="button"
                disabled={busy || item.quantity <= 0}
                onClick={() =>
                  void runAction(
                    {
                      action_type: "update",
                      item_id: item.id,
                      quantity: Math.max(0, item.quantity - 1),
                    },
                    `${item.name} qty`,
                  )
                }
                className="rounded border border-stone-700 bg-stone-900 px-1.5 text-stone-200 hover:bg-stone-800"
              >
                -
              </button>
              <span className="min-w-4 text-center text-stone-100">{item.quantity}</span>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runAction(
                    { action_type: "update", item_id: item.id, quantity: item.quantity + 1 },
                    `${item.name} qty`,
                  )
                }
                className="rounded border border-stone-700 bg-stone-900 px-1.5 text-stone-200 hover:bg-stone-800"
              >
                +
              </button>
            </div>
          </div>
        )}

        {/* Enriched Foundry HTML Description (sanitized server-side via nh3) */}
        {isExpanded && item.description_html && (
          <div
            data-testid={`foundry-item-desc-${item.id}`}
            className="foundry-prose mt-2.5 border-t border-stone-800/80 pt-2.5"
            dangerouslySetInnerHTML={{ __html: item.description_html }}
          />
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4" data-testid="foundry-actor-sheet">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <Button asChild variant="ghost" size="sm">
          <Link to={`/w/${world.slug}`}>
            <ArrowLeft className="h-4 w-4" />
            {world.title}
          </Link>
        </Button>

        {/* Advantage / Disadvantage Roll Mode Pill */}
        <div className="inline-flex items-center rounded-lg border border-stone-800 bg-stone-900 p-0.5 text-xs">
          {(
            [
              ["normal", "Normal"],
              ["adv", "Advantage"],
              ["dis", "Disadvantage"],
            ] as const
          ).map(([mode, lbl]) => (
            <button
              key={mode}
              type="button"
              onClick={() => setRollAdv(mode)}
              className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                rollAdv === mode
                  ? mode === "adv"
                    ? "bg-emerald-900/80 text-emerald-100"
                    : mode === "dis"
                      ? "bg-crimson-900/80 text-crimson-100"
                      : "bg-stone-700 text-white"
                  : "text-stone-400 hover:text-stone-200"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {/* Top Character Identity Header */}
      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3.5">
            {portraitSrc ? (
              <img
                src={portraitSrc}
                alt={actor.name}
                className="h-16 w-16 shrink-0 rounded-xl border border-stone-700 bg-stone-900 object-cover"
              />
            ) : (
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-stone-700 bg-stone-900 text-xl font-bold text-crimson-300">
                {actor.name.slice(0, 2).toUpperCase()}
              </div>
            )}

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-xl font-bold tracking-tight text-stone-100 sm:text-2xl">
                  {actor.name}
                </h1>
                {world.is_online ? (
                  <span
                    data-testid="sheet-live-badge"
                    className="inline-flex items-center gap-1 rounded-full bg-emerald-950 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300 ring-1 ring-emerald-700/60"
                  >
                    <Wifi className="h-3 w-3" />
                    Live Two-Way
                  </span>
                ) : (
                  <span
                    data-testid="sheet-offline-badge"
                    className="inline-flex items-center gap-1 rounded-full bg-stone-800 px-2.5 py-0.5 text-[11px] font-medium text-stone-300"
                  >
                    <WifiOff className="h-3 w-3" />
                    Offline Snapshot (Read-Only)
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-stone-300">
                {sheet.class_summary || actor.actor_type}
                {sheet.species ? ` · ${sheet.species}` : ""}
                {sheet.background ? ` · ${sheet.background}` : ""}
                {sheet.alignment ? ` · ${sheet.alignment}` : ""}
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-stone-500">
                Foundry Document: {actor.foundry_uuid || actor.foundry_actor_id}
              </p>
            </div>
          </div>

          {/* Rests, Inspiration & Print */}
          <div className="no-print flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              variant={sheet.inspiration ? "primary" : "secondary"}
              disabled={!canActLive || busy}
              onClick={() =>
                void runAction(
                  { action_type: "update", inspiration: !sheet.inspiration },
                  sheet.inspiration ? "Spent Inspiration" : "Gained Inspiration",
                )
              }
            >
              <Sparkles className="h-3.5 w-3.5" />
              {sheet.inspiration ? "Inspired" : "Inspiration"}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={!canActLive || busy}
              onClick={() => void runAction({ action_type: "update", rest: "short" }, "Short Rest")}
            >
              <Sun className="h-3.5 w-3.5" />
              Short Rest
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={!canActLive || busy}
              onClick={() => void runAction({ action_type: "update", rest: "long" }, "Long Rest")}
            >
              <Moon className="h-3.5 w-3.5" />
              Long Rest
            </Button>
            <Button size="sm" variant="ghost" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" />
              Print
            </Button>
          </div>
        </div>
      </Card>

      {/* Action / Roll Feedback Banner */}
      {banner && (
        <div
          role={banner.kind === "error" ? "alert" : "status"}
          data-testid="actor-action-banner"
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
            banner.kind === "error"
              ? "border-red-800/80 bg-red-950/70 text-red-200"
              : banner.kind === "roll"
                ? "border-crimson-700/80 bg-crimson-950/60 text-crimson-100"
                : "border-emerald-800/70 bg-emerald-950/50 text-emerald-200"
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* Mobile Sticky Section Tabs */}
      <div className="no-print flex gap-1.5 overflow-x-auto pb-1 lg:hidden">
        {tabButton("combat", "Combat")}
        {tabButton("skills", "Skills")}
        {tabButton("spells", "Spells", spellsByLevel.reduce((s, [, list]) => s + list.length, 0))}
        {tabButton("inventory", "Inventory", inventoryItems.length)}
        {tabButton("features", "Features & Bio", features.length)}
        {tabButton("chat", "Chat & Macros")}
      </div>

      {/* Main Responsive Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* LEFT COLUMN (Combat Vitals, Abilities, Active Effects & Skills on Desktop) */}
        <div className="space-y-4 lg:col-span-5">
          {/* Combat & HP Card */}
          <div className={activeTab === "combat" ? "block space-y-4" : "hidden space-y-4 lg:block"}>
            <Card className="space-y-4 p-4">
              {/* HP Bar & Quick Touch Controls */}
              <div className="space-y-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-stone-400">
                    <Heart className="h-3.5 w-3.5 text-crimson-400" />
                    Hit Points
                  </span>
                  <div className="flex items-baseline gap-2 font-mono">
                    <span
                      data-testid="sheet-hp-readout"
                      className="text-2xl font-extrabold text-stone-50"
                    >
                      {sheet.hp.value} / {sheet.hp.max}
                    </span>
                    {sheet.hp.temp > 0 && (
                      <span className="rounded bg-sky-950 px-1.5 py-0.5 text-xs font-bold text-sky-300 ring-1 ring-sky-700/60">
                        +{sheet.hp.temp} Temp
                      </span>
                    )}
                  </div>
                </div>

                <div className="h-2.5 w-full overflow-hidden rounded-full bg-stone-800">
                  <div
                    className={`h-full rounded-full transition-all ${
                      hpPct > 50 ? "bg-emerald-500" : hpPct > 25 ? "bg-amber-500" : "bg-crimson-500"
                    }`}
                    style={{ width: `${hpPct}%` }}
                  />
                </div>

                {/* Live HP Steppers */}
                <div className="no-print flex flex-wrap items-center gap-1.5">
                  {[-5, -1, 1, 5].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      disabled={!canActLive || busy}
                      aria-label={`Adjust HP by ${delta > 0 ? `+${delta}` : delta}`}
                      onClick={() => adjustHp(delta)}
                      className="min-h-9 min-w-10 rounded-lg border border-stone-700 bg-stone-900 px-2.5 font-mono text-xs font-bold text-stone-100 hover:border-crimson-600 hover:bg-stone-800 disabled:opacity-40"
                    >
                      {delta > 0 ? `+${delta}` : delta}
                    </button>
                  ))}

                  <div className="ml-auto flex items-center gap-1">
                    <input
                      type="text"
                      aria-label="Custom HP value or delta"
                      value={hpInput}
                      disabled={!canActLive || busy}
                      onChange={(e) => setHpInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") applyCustomHp();
                      }}
                      placeholder="-12 or 30"
                      className="h-9 w-24 rounded-lg border border-stone-700 bg-stone-950 px-2 font-mono text-xs text-stone-100 placeholder:text-stone-500 disabled:opacity-40"
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!canActLive || busy || !hpInput.trim()}
                      onClick={applyCustomHp}
                    >
                      Set
                    </Button>
                  </div>
                </div>

                {/* Temp HP & Exhaustion Row */}
                <div className="no-print flex flex-wrap items-center justify-between gap-2 border-t border-stone-800/80 pt-2.5 text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="text-stone-400">Temp HP:</span>
                    <input
                      type="number"
                      min="0"
                      aria-label="Temp HP"
                      value={tempHpInput}
                      disabled={!canActLive || busy}
                      onChange={(e) => setTempHpInput(e.target.value)}
                      placeholder={String(sheet.hp.temp)}
                      className="h-8 w-16 rounded border border-stone-700 bg-stone-950 px-2 font-mono text-xs text-stone-100 disabled:opacity-40"
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={!canActLive || busy || !tempHpInput.trim()}
                      onClick={applyTempHp}
                    >
                      Apply
                    </Button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="text-stone-400">Exhaustion:</span>
                    <button
                      type="button"
                      disabled={!canActLive || busy || sheet.exhaustion <= 0}
                      onClick={() =>
                        void runAction(
                          { action_type: "update", exhaustion: Math.max(0, sheet.exhaustion - 1) },
                          "Exhaustion",
                        )
                      }
                      className="h-7 w-7 rounded border border-stone-700 bg-stone-900 font-mono font-bold text-stone-200 disabled:opacity-40"
                    >
                      -
                    </button>
                    <span className="w-4 text-center font-mono font-bold text-stone-100">
                      {sheet.exhaustion}
                    </span>
                    <button
                      type="button"
                      disabled={!canActLive || busy || sheet.exhaustion >= 6}
                      onClick={() =>
                        void runAction(
                          { action_type: "update", exhaustion: Math.min(6, sheet.exhaustion + 1) },
                          "Exhaustion",
                        )
                      }
                      className="h-7 w-7 rounded border border-stone-700 bg-stone-900 font-mono font-bold text-stone-200 disabled:opacity-40"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              {/* Vitals Strip */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-xl border border-stone-800 bg-stone-950/80 p-2.5 text-center">
                  <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-stone-400">
                    <Shield className="h-3 w-3 text-sky-400" />
                    AC
                  </div>
                  <div className="mt-0.5 font-mono text-xl font-extrabold text-stone-50">
                    {sheet.ac}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!canActLive || busy}
                  onClick={() => triggerRoll("initiative", "Initiative")}
                  className="rounded-xl border border-stone-800 bg-stone-950/80 p-2.5 text-center transition-colors hover:border-crimson-600 disabled:opacity-70"
                >
                  <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-stone-400">
                    <Zap className="h-3 w-3 text-amber-400" />
                    Init
                  </div>
                  <div className="mt-0.5 font-mono text-xl font-extrabold text-crimson-200">
                    {formatSigned(sheet.initiative)}
                  </div>
                </button>

                <div className="rounded-xl border border-stone-800 bg-stone-950/80 p-2.5 text-center">
                  <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-stone-400">
                    <Footprints className="h-3 w-3 text-emerald-400" />
                    Speed
                  </div>
                  <div className="mt-1 truncate font-mono text-xs font-bold text-stone-100">
                    {movementText}
                  </div>
                </div>

                <div className="rounded-xl border border-stone-800 bg-stone-950/80 p-2.5 text-center">
                  <div className="text-[10px] font-bold uppercase text-stone-400">
                    {sheet.spell_dc > 0 ? "PB / DC" : "Prof Bonus"}
                  </div>
                  <div className="mt-0.5 font-mono text-lg font-extrabold text-stone-100">
                    +{sheet.proficiency_bonus}
                    {sheet.spell_dc > 0 ? ` / ${sheet.spell_dc}` : ""}
                  </div>
                </div>
              </div>

              {/* Death Saves (shown when HP is 0 or any death save marked) */}
              {(sheet.hp.value === 0 || sheet.death.success > 0 || sheet.death.failure > 0) && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-crimson-900/60 bg-crimson-950/20 px-3 py-2 text-xs">
                  <span className="font-semibold text-crimson-200">Death Saves</span>
                  <div className="flex items-center gap-3 font-mono">
                    <span>
                      Pass: <strong>{sheet.death.success}/3</strong>
                    </span>
                    <span>
                      Fail: <strong>{sheet.death.failure}/3</strong>
                    </span>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!canActLive || busy}
                      onClick={() => triggerRoll("death_save", "Death Save")}
                    >
                      Roll Save
                    </Button>
                  </div>
                </div>
              )}
            </Card>

            {/* 6 Ability Scores & Saving Throws */}
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-3">
              {ABILITY_KEYS.map((key) => {
                const ab = sheet.abilities[key];
                return (
                  <Card key={key} className="flex flex-col items-center gap-1 p-2.5 text-center">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                      {key}
                    </span>
                    <button
                      type="button"
                      disabled={!canActLive || busy}
                      aria-label={`Roll ${ABILITY_LABELS[key]} check`}
                      onClick={() => triggerRoll("ability", `${ABILITY_LABELS[key]} Check`, { key })}
                      className="rounded-lg bg-stone-900 px-2.5 py-0.5 font-mono text-lg font-extrabold text-stone-50 ring-1 ring-stone-700 hover:ring-crimson-500 disabled:opacity-80"
                    >
                      {formatSigned(ab.mod)}
                    </button>
                    <span className="font-mono text-[11px] text-stone-400">{ab.value}</span>
                    <button
                      type="button"
                      disabled={!canActLive || busy}
                      aria-label={`Roll ${ABILITY_LABELS[key]} saving throw`}
                      onClick={() => triggerRoll("save", `${ABILITY_LABELS[key]} Save`, { key })}
                      className="mt-0.5 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-stone-300 hover:bg-stone-800 hover:text-white disabled:opacity-70"
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          ab.proficient > 0 ? "bg-crimson-400" : "bg-stone-700"
                        }`}
                      />
                      Save {formatSigned(ab.save)}
                    </button>
                  </Card>
                );
              })}
            </div>

            {/* Active Effects V2 & Quick Conditions */}
            <Card className="space-y-3 p-4">
              <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-stone-300">
                <Flame className="h-3.5 w-3.5 text-amber-400" />
                Active Effects &amp; Conditions
              </h2>

              {sheet.effects.length > 0 && (
                <div className="space-y-1.5">
                  {sheet.effects.map((eff) => (
                    <div
                      key={eff.id}
                      data-testid={`foundry-effect-${eff.id}`}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs ${
                        eff.disabled
                          ? "border-stone-800 bg-stone-950/40 text-stone-500"
                          : "border-amber-800/50 bg-amber-950/20 text-amber-100"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold">{eff.name}</span>
                        {eff.changes.length > 0 && (
                          <span className="font-mono text-[10px] text-amber-300">
                            {eff.changes.map((c) => c.value).filter(Boolean).join(", ")}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="no-print flex flex-wrap gap-1.5">
                {QUICK_CONDITIONS.map((cond) => {
                  const isOn = activeStatuses.has(cond.id);
                  return (
                    <button
                      key={cond.id}
                      type="button"
                      disabled={!canActLive || busy}
                      onClick={() =>
                        void runAction(
                          { action_type: "update", toggle_status: cond.id },
                          `${isOn ? "Removed" : "Applied"} ${cond.label}`,
                        )
                      }
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-45 ${
                        isOn
                          ? "bg-purple-900/80 text-purple-100 ring-1 ring-purple-500"
                          : "border border-stone-800 bg-stone-950 text-stone-400 hover:border-stone-600 hover:text-stone-200"
                      }`}
                    >
                      {cond.label}
                    </button>
                  );
                })}
              </div>
            </Card>
          </div>

          {/* Skills Card (Visible on `skills` mobile tab or always on Desktop) */}
          <div className={activeTab === "skills" ? "block" : "hidden lg:block"}>
            <Card className="p-4">
              <h2 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-stone-300">
                Skills
              </h2>
              <div className="divide-y divide-stone-800/70">
                {Object.entries(SKILL_LABELS).map(([key, label]) => {
                  const sk = sheet.skills[key];
                  if (!sk) return null;
                  return (
                    <div
                      key={key}
                      className="flex items-center justify-between gap-2 py-1.5 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          title={
                            sk.value >= 2
                              ? "Expertise"
                              : sk.value >= 1
                                ? "Proficient"
                                : sk.value > 0
                                  ? "Half Proficient"
                                  : "Not Proficient"
                          }
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            sk.value >= 2
                              ? "bg-amber-400 ring-2 ring-amber-400/30"
                              : sk.value >= 1
                                ? "bg-crimson-400"
                                : sk.value > 0
                                  ? "bg-stone-500"
                                  : "border border-stone-700 bg-transparent"
                          }`}
                        />
                        <span className="truncate font-medium text-stone-200">{label}</span>
                        <span className="font-mono text-[10px] uppercase text-stone-500">
                          {sk.ability}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-mono text-[10px] text-stone-500">
                          P{sk.passive}
                        </span>
                        <button
                          type="button"
                          disabled={!canActLive || busy}
                          aria-label={`Roll ${label}`}
                          onClick={() => triggerRoll("skill", label, { key })}
                          className="min-w-10 rounded-md border border-stone-700 bg-stone-900 px-2 py-0.5 font-mono text-xs font-bold text-crimson-200 hover:border-crimson-500 hover:bg-crimson-950/60 disabled:opacity-70"
                        >
                          {formatSigned(sk.total)}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>
        </div>

        {/* RIGHT COLUMN (Spells, Inventory & Features/Bio) */}
        <div className="space-y-4 lg:col-span-7">
          {/* Desktop Section Switcher for Right Column */}
          <div className="no-print hidden flex-wrap gap-2 lg:flex">
            {tabButton("inventory", "Inventory & Gear", inventoryItems.length)}
            {tabButton(
              "spells",
              "Spells & Slots",
              spellsByLevel.reduce((s, [, list]) => s + list.length, 0),
            )}
            {tabButton("features", "Features & Bio", features.length)}
            {tabButton("chat", "Chat & Macros")}
          </div>

          {/* SPELLS TAB */}
          <div className={activeTab === "spells" ? "block space-y-4" : "hidden"}>
            {Object.keys(sheet.spell_slots).length > 0 && (
              <Card className="space-y-3 p-4">
                <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-stone-300">
                  <Sparkles className="h-3.5 w-3.5 text-purple-400" />
                  Spell Slots
                </h2>
                <div className="grid gap-2 sm:grid-cols-2">
                  {Object.entries(sheet.spell_slots).map(([slotKey, slot]) => (
                    <div
                      key={slotKey}
                      data-testid={`spell-slot-${slotKey}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-stone-800 bg-stone-950/80 px-3 py-2 text-xs"
                    >
                      <span className="font-semibold text-stone-200">{slotLabel(slotKey)}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={!canActLive || busy || slot.value <= 0}
                          aria-label={`Spend ${slotLabel(slotKey)} slot`}
                          onClick={() =>
                            void runAction(
                              {
                                action_type: "update",
                                spell_slot: { key: slotKey, value: Math.max(0, slot.value - 1) },
                              },
                              `${slotLabel(slotKey)} slot`,
                            )
                          }
                          className="h-7 w-7 rounded border border-stone-700 bg-stone-900 font-mono font-bold text-stone-200 hover:bg-stone-800 disabled:opacity-40"
                        >
                          -
                        </button>
                        <span className="min-w-10 text-center font-mono font-bold text-purple-200">
                          {slot.value}/{slot.max}
                        </span>
                        <button
                          type="button"
                          disabled={!canActLive || busy || slot.value >= slot.max}
                          aria-label={`Restore ${slotLabel(slotKey)} slot`}
                          onClick={() =>
                            void runAction(
                              {
                                action_type: "update",
                                spell_slot: {
                                  key: slotKey,
                                  value: Math.min(slot.max, slot.value + 1),
                                },
                              },
                              `${slotLabel(slotKey)} slot`,
                            )
                          }
                          className="h-7 w-7 rounded border border-stone-700 bg-stone-900 font-mono font-bold text-stone-200 hover:bg-stone-800 disabled:opacity-40"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {spellsByLevel.length === 0 ? (
              <Card className="p-6 text-center text-xs text-stone-500">
                No spells on this Foundry Actor.
              </Card>
            ) : (
              spellsByLevel.map(([level, list]) => (
                <Card key={level} className="space-y-2.5 p-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-stone-400">
                    {spellLevelHeading(level)}
                  </h3>
                  <div className="space-y-2">
                    {list.map((sp) => renderItemCard(sp, "Cast"))}
                  </div>
                </Card>
              ))
            )}
          </div>

          {/* INVENTORY TAB (also default right-column view on Desktop when activeTab is combat/skills) */}
          <div
            className={
              activeTab === "inventory"
                ? "block space-y-4"
                : activeTab === "combat" || activeTab === "skills"
                  ? "hidden space-y-4 lg:block"
                  : "hidden"
            }
          >
            {/* Currency Strip */}
            <Card className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-stone-300">
                  <Coins className="h-3.5 w-3.5 text-amber-400" />
                  Currency
                </span>
                <div className="flex flex-wrap gap-2 font-mono text-xs">
                  {(["pp", "gp", "ep", "sp", "cp"] as const).map((coin) => (
                    <span
                      key={coin}
                      className="rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1 text-stone-200"
                    >
                      <strong className="text-amber-300">{sheet.currency[coin]}</strong>{" "}
                      <span className="uppercase text-stone-500">{coin}</span>
                    </span>
                  ))}
                </div>
              </div>
            </Card>

            {/* Inventory Search & Category Filter */}
            <Card className="space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-stone-300">
                  <Backpack className="h-3.5 w-3.5 text-crimson-400" />
                  Equipment &amp; Inventory
                </h2>
                <div className="relative flex-1 sm:max-w-56">
                  <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-stone-500" />
                  <input
                    type="text"
                    value={itemSearch}
                    onChange={(e) => setItemSearch(e.target.value)}
                    placeholder="Filter gear..."
                    className="h-8 w-full rounded-lg border border-stone-700 bg-stone-950 pr-2.5 pl-8 text-xs text-stone-100 placeholder:text-stone-500 focus:border-crimson-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-1">
                {(
                  [
                    ["all", "All"],
                    ["weapon", "Weapons"],
                    ["equipment", "Equipment"],
                    ["consumable", "Consumables"],
                    ["tool", "Tools"],
                    ["loot", "Loot"],
                  ] as const
                ).map(([fKey, fLabel]) => (
                  <button
                    key={fKey}
                    type="button"
                    onClick={() => setInvFilter(fKey)}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold ${
                      invFilter === fKey
                        ? "bg-crimson-900/60 text-crimson-100"
                        : "bg-stone-900 text-stone-400 hover:text-stone-200"
                    }`}
                  >
                    {fLabel}
                  </button>
                ))}
              </div>

              {inventoryItems.length === 0 ? (
                <p className="py-4 text-center text-xs text-stone-500">
                  No matching inventory items.
                </p>
              ) : (
                <div className="space-y-2">
                  {inventoryItems.map((it) =>
                    renderItemCard(it, it.type === "weapon" ? "Attack" : "Use"),
                  )}
                </div>
              )}
            </Card>
          </div>

          {/* FEATURES & BIO TAB */}
          <div className={activeTab === "features" ? "block space-y-4" : "hidden"}>
            <Card className="space-y-2.5 p-4">
              <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-stone-300">
                <Swords className="h-3.5 w-3.5 text-crimson-400" />
                Features &amp; Traits
              </h2>
              {features.length === 0 ? (
                <p className="text-xs text-stone-500">No features synced.</p>
              ) : (
                <div className="space-y-2">{features.map((ft) => renderItemCard(ft, "Use"))}</div>
              )}
            </Card>

            {(sheet.traits.dr.length > 0 ||
              sheet.traits.di.length > 0 ||
              sheet.traits.ci.length > 0 ||
              sheet.traits.languages.length > 0) && (
              <Card className="space-y-2 p-4 text-xs">
                <h3 className="font-bold uppercase tracking-wider text-stone-400">
                  Proficiencies &amp; Defenses
                </h3>
                {sheet.traits.dr.length > 0 && (
                  <p className="text-stone-300">
                    <strong className="text-stone-100">Resistances:</strong>{" "}
                    {sheet.traits.dr.join(", ")}
                  </p>
                )}
                {sheet.traits.di.length > 0 && (
                  <p className="text-stone-300">
                    <strong className="text-stone-100">Damage Immunities:</strong>{" "}
                    {sheet.traits.di.join(", ")}
                  </p>
                )}
                {sheet.traits.ci.length > 0 && (
                  <p className="text-stone-300">
                    <strong className="text-stone-100">Condition Immunities:</strong>{" "}
                    {sheet.traits.ci.join(", ")}
                  </p>
                )}
                {sheet.traits.languages.length > 0 && (
                  <p className="text-stone-300">
                    <strong className="text-stone-100">Languages:</strong>{" "}
                    {sheet.traits.languages.join(", ")}
                  </p>
                )}
              </Card>
            )}

            {sheet.biography_html && (
              <Card className="space-y-2 p-4">
                <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-stone-300">
                  <BookOpen className="h-3.5 w-3.5 text-crimson-400" />
                  Biography
                </h3>
                <div
                  className="foundry-prose"
                  dangerouslySetInnerHTML={{ __html: sheet.biography_html }}
                />
              </Card>
            )}
          </div>

          {/* LIVE FOUNDRY CHAT & MACROS TAB (Bound to Active Character) */}
          <div className={activeTab === "chat" ? "block" : "hidden"}>
            <WorldChatMacrosPanel
              worldSlug={world.slug}
              isOnline={world.is_online}
              actors={[actor]}
              defaultActorId={actor.foundry_actor_id}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
