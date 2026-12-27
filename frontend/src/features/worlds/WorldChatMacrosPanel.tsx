import {
  ChevronDown,
  ChevronUp,
  EyeOff,
  Lock,
  MessageSquare,
  Send,
  Terminal,
  WifiOff,
} from "lucide-react";
import { type FormEvent, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  type FoundryActorSummary,
  type FoundryChatMessage,
  foundryAssetUrl,
  useExecuteWorldMacro,
  useSendWorldChat,
  useWorldChat,
  useWorldMacros,
} from "@/features/worlds/useWorlds";

interface WorldChatMacrosPanelProps {
  worldSlug: string;
  isOnline: boolean;
  actors: FoundryActorSummary[];
  defaultActorId?: string;
}

type FeedFilter = "all" | "rolls" | "messages";
type WhisperMode = "public" | "gm" | "blind";

interface RollSummaryView {
  formula?: string;
  total?: number | null;
  dice?: Array<{
    faces?: number | null;
    number?: number | null;
    results?: Array<{ result: number; active?: boolean; discarded?: boolean }>;
  }>;
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function ChatMessageCard({ msg }: { msg: FoundryChatMessage }) {
  const [expanded, setExpanded] = useState(false);
  const rolls = (msg.rolls_summary ?? []) as unknown as RollSummaryView[];
  const isWhisper = (msg.whisper_user_ids ?? []).length > 0;

  return (
    <div
      data-testid={`foundry-chat-${msg.foundry_message_id}`}
      className={`rounded-xl border px-3.5 py-2.5 ${
        msg.is_blind
          ? "border-purple-800/60 bg-purple-950/20"
          : isWhisper
            ? "border-amber-800/60 bg-amber-950/20"
            : "border-stone-800 bg-stone-950/75"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-bold text-stone-100">
            {msg.speaker_alias || "Foundry"}
          </span>
          {msg.flavor && (
            <span className="text-xs font-medium text-crimson-300">{msg.flavor}</span>
          )}
          {msg.is_blind && (
            <span className="inline-flex items-center gap-1 rounded bg-purple-950 px-1.5 py-0.5 text-[10px] font-semibold text-purple-200 ring-1 ring-purple-700/60">
              <EyeOff className="h-2.5 w-2.5" />
              Blind GM
            </span>
          )}
          {!msg.is_blind && isWhisper && (
            <span className="inline-flex items-center gap-1 rounded bg-amber-950 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200 ring-1 ring-amber-700/60">
              <Lock className="h-2.5 w-2.5" />
              Whisper
            </span>
          )}
        </div>
        <span className="font-mono text-[10px] text-stone-500">{formatTime(msg.timestamp)}</span>
      </div>

      {msg.content_html && (
        <div
          className="foundry-prose mt-1 text-xs text-stone-200"
          dangerouslySetInnerHTML={{ __html: msg.content_html }}
        />
      )}

      {rolls.length > 0 && (
        <div className="mt-2 space-y-1.5 border-t border-stone-800/80 pt-2">
          {rolls.map((roll, idx) => (
            <div
              key={`${msg.foundry_message_id}-r-${idx}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-800 bg-stone-900/80 px-2.5 py-1.5"
            >
              <div className="min-w-0">
                <span className="font-mono text-xs text-stone-300">{roll.formula || "Roll"}</span>
                {roll.dice && roll.dice.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setExpanded((v) => !v)}
                    className="ml-2 inline-flex items-center gap-0.5 text-[11px] text-stone-400 hover:text-stone-200"
                  >
                    {expanded ? (
                      <ChevronUp className="h-3 w-3" />
                    ) : (
                      <ChevronDown className="h-3 w-3" />
                    )}
                    {expanded ? "Hide dice" : "Dice"}
                  </button>
                )}
              </div>
              {roll.total !== undefined && roll.total !== null && (
                <span
                  data-testid={`foundry-roll-total-${msg.foundry_message_id}`}
                  className="rounded-md bg-stone-950 px-2 py-0.5 font-mono text-base font-extrabold text-stone-50 ring-1 ring-stone-700"
                >
                  {roll.total}
                </span>
              )}

              {expanded && roll.dice && roll.dice.length > 0 && (
                <div className="flex w-full flex-wrap gap-1.5 border-t border-stone-800 pt-1.5">
                  {roll.dice.map((d, dIdx) => (
                    <span
                      key={`${msg.foundry_message_id}-d-${idx}-${dIdx}`}
                      className="inline-flex items-center gap-1 rounded bg-stone-950 px-2 py-0.5 font-mono text-[11px] text-stone-300"
                    >
                      <span className="text-stone-500">
                        {d.number ?? 1}d{d.faces ?? "?"}:
                      </span>
                      {(d.results ?? []).map((face, fIdx) => (
                        <span
                          key={`${msg.foundry_message_id}-f-${idx}-${dIdx}-${fIdx}`}
                          className={
                            face.discarded || face.active === false
                              ? "text-stone-600 line-through"
                              : d.faces === 20 && face.result === 20
                                ? "font-bold text-emerald-300"
                                : "font-semibold text-stone-100"
                          }
                        >
                          {face.result}
                        </span>
                      ))}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function WorldChatMacrosPanel({
  worldSlug,
  isOnline,
  actors,
  defaultActorId,
}: WorldChatMacrosPanelProps) {
  const chatQuery = useWorldChat(worldSlug);
  const macrosQuery = useWorldMacros(worldSlug);
  const sendChatMutation = useSendWorldChat(worldSlug);
  const execMacroMutation = useExecuteWorldMacro(worldSlug);

  const [filter, setFilter] = useState<FeedFilter>("all");
  const [speakerActorId, setSpeakerActorId] = useState<string>(defaultActorId ?? "");
  const [whisperMode, setWhisperMode] = useState<WhisperMode>("public");
  const [messageText, setMessageText] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeActorId = defaultActorId ?? speakerActorId;
  const macros = macrosQuery.data ?? [];

  const filteredMessages = useMemo(() => {
    const list = chatQuery.data ?? [];
    if (filter === "rolls") {
      return list.filter((m) => (m.rolls_summary ?? []).length > 0);
    }
    if (filter === "messages") {
      return list.filter((m) => (m.rolls_summary ?? []).length === 0);
    }
    return list;
  }, [chatQuery.data, filter]);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    const clean = messageText.trim();
    if (!clean) return;
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await sendChatMutation.mutateAsync({
        content: clean,
        actor_id: activeActorId || null,
        whisper_mode: whisperMode,
      });
      setMessageText("");
      if (res.is_blind) {
        setFeedback("Blind GM roll sent privately to the DM.");
      } else if (res.total !== null && res.total !== undefined) {
        setFeedback(`Rolled ${res.formula ?? ""}: ${res.total}`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to send to Foundry chat");
    }
  };

  const handleQuickRoll = async (formula: string) => {
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await sendChatMutation.mutateAsync({
        formula,
        actor_id: activeActorId || null,
        whisper_mode: whisperMode,
      });
      if (res.is_blind) {
        setFeedback("Blind GM roll sent privately to the DM.");
      } else if (res.total !== null && res.total !== undefined) {
        setFeedback(`Rolled ${formula}: ${res.total}`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to execute roll");
    }
  };

  const handleRunMacro = async (macroId: string, macroName: string) => {
    setErrorMsg(null);
    setFeedback(null);
    try {
      await execMacroMutation.mutateAsync({
        macroId,
        actorId: activeActorId || null,
      });
      setFeedback(`Executed Foundry macro: ${macroName}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `Macro '${macroName}' failed`);
    }
  };

  return (
    <div className="space-y-4" data-testid="world-chat-macros-panel">
      {/* Authorized Foundry Macro Bar */}
      <Card className="space-y-2.5 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-stone-300">
            <Terminal className="h-3.5 w-3.5 text-crimson-400" />
            Foundry Macro Bar
          </h2>
          {!isOnline && (
            <span className="inline-flex items-center gap-1 text-[11px] text-stone-500">
              <WifiOff className="h-3 w-3" />
              Offline
            </span>
          )}
        </div>

        {macrosQuery.isLoading ? (
          <p className="text-xs text-stone-500">Loading Foundry macros...</p>
        ) : macros.length === 0 ? (
          <p className="text-xs text-stone-500">
            No accessible Foundry macros synced for your Foundry User in this World.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {macros.map((macro) => {
              const iconUrl = foundryAssetUrl(worldSlug, macro.img_path);
              return (
                <button
                  key={macro.foundry_macro_id}
                  type="button"
                  disabled={!isOnline || execMacroMutation.isPending}
                  data-testid={`macro-btn-${macro.foundry_macro_id}`}
                  onClick={() => void handleRunMacro(macro.foundry_macro_id, macro.name)}
                  className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-stone-700 bg-stone-900 px-3 py-1.5 text-xs font-semibold text-stone-100 transition-colors hover:border-crimson-600 hover:bg-crimson-950/50 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {iconUrl && (
                    <img
                      src={iconUrl}
                      alt=""
                      className="h-4 w-4 shrink-0 rounded object-cover"
                    />
                  )}
                  <span>{macro.name}</span>
                </button>
              );
            })}
          </div>
        )}
      </Card>

      {/* Live Foundry Chat Feed & Composer */}
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-800 pb-2.5">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-crimson-400" />
            <h2 className="text-sm font-bold text-stone-100">Foundry Chat Log</h2>
          </div>

          <div className="flex gap-1">
            {(["all", "rolls", "messages"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold capitalize ${
                  filter === tab
                    ? "bg-crimson-900/60 text-crimson-100 ring-1 ring-crimson-700/60"
                    : "bg-stone-900 text-stone-400 hover:text-stone-200"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {feedback && (
          <div
            data-testid="chat-macros-feedback"
            className="rounded-lg border border-emerald-800/70 bg-emerald-950/50 px-3 py-2 text-xs text-emerald-200"
          >
            {feedback}
          </div>
        )}
        {errorMsg && (
          <div
            role="alert"
            className="rounded-lg border border-red-800/70 bg-red-950/60 px-3 py-2 text-xs text-red-200"
          >
            {errorMsg}
          </div>
        )}

        {/* Chat Timeline */}
        <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
          {chatQuery.isLoading ? (
            <p className="py-6 text-center text-xs text-stone-500">Loading Foundry chat...</p>
          ) : filteredMessages.length === 0 ? (
            <p className="rounded-lg border border-dashed border-stone-800 py-6 text-center text-xs text-stone-500">
              No chat messages synced yet. Send a message or type{" "}
              <code className="font-mono text-stone-300">/r 1d20+5</code> below.
            </p>
          ) : (
            filteredMessages.map((m) => <ChatMessageCard key={m.foundry_message_id} msg={m} />)
          )}
        </div>

        {/* Composer */}
        <form onSubmit={handleSend} className="space-y-2.5 border-t border-stone-800 pt-3">
          {!isOnline && (
            <p className="text-xs text-amber-300">
              World is currently offline in Foundry — viewing cached chat history (sending disabled).
            </p>
          )}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {!defaultActorId && (
              <label className="text-[11px] font-medium text-stone-400">
                Speak As Character
                <select
                  aria-label="Speak As Character"
                  value={speakerActorId}
                  onChange={(e) => setSpeakerActorId(e.target.value)}
                  className="mt-0.5 h-9 w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 text-xs text-stone-100"
                >
                  <option value="">Foundry User (OOC)</option>
                  {actors.map((a) => (
                    <option key={a.foundry_actor_id} value={a.foundry_actor_id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="text-[11px] font-medium text-stone-400">
              Chat Visibility
              <select
                aria-label="Chat Visibility"
                value={whisperMode}
                onChange={(e) => setWhisperMode(e.target.value as WhisperMode)}
                className="mt-0.5 h-9 w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 text-xs text-stone-100"
              >
                <option value="public">Public Chat</option>
                <option value="gm">Whisper GM</option>
                <option value="blind">Blind GM Roll</option>
              </select>
            </label>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              aria-label="Foundry chat message or roll"
              disabled={!isOnline || sendChatMutation.isPending}
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              placeholder="Send to Foundry chat or /r 1d20+5..."
              className="h-10 min-w-0 flex-1 rounded-lg border border-stone-700 bg-stone-950 px-3 text-sm text-stone-100 placeholder:text-stone-500 focus:border-crimson-500 focus:outline-none disabled:opacity-50"
            />
            <Button
              size="sm"
              type="submit"
              disabled={!isOnline || sendChatMutation.isPending || !messageText.trim()}
            >
              <Send className="h-3.5 w-3.5" />
              Send
            </Button>
          </div>

          {/* Icon-free quick dice formula chips */}
          <div className="flex flex-wrap items-center gap-1.5">
            {["1d20", "2d6", "1d8", "1d100"].map((formula) => (
              <button
                key={formula}
                type="button"
                disabled={!isOnline || sendChatMutation.isPending}
                onClick={() => void handleQuickRoll(formula)}
                className="rounded-md border border-stone-700 bg-stone-900 px-2.5 py-1 font-mono text-[11px] font-semibold text-crimson-200 transition-colors hover:border-crimson-600 hover:bg-crimson-950/60 disabled:opacity-45"
              >
                {formula}
              </button>
            ))}
          </div>
        </form>
      </Card>
    </div>
  );
}
