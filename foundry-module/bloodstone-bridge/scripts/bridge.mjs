/**
 * Bloodstone Companion Bridge — Foundry VTT v14 (Build 366) Entrypoint.
 * Maintains a single outbound WebSocket from `game.users.activeGM` to Bloodstone Questboard.
 */

import { executeBridgeCommand } from "./commands.mjs";
import {
  buildFullSyncPayload,
  serializeActor,
  serializeChatMessage,
  serializeMacro,
  serializeUser,
} from "./serializer.mjs";

const MODULE_ID = "bloodstone-bridge";
const BACKOFF_MS = [1500, 3000, 6000, 12000, 20000];

class BloodstoneBridgeClient {
  constructor() {
    this.ws = null;
    this.attempt = 0;
    this.reconnectTimer = null;
    this.heartbeatTimer = null;
    this.actorDebounceTimers = new Map();
    this.isReady = false;
  }

  isPrimaryGM() {
    if (!game.user?.isGM) return false;
    const activeGM = game.users.activeGM;
    return !activeGM || activeGM.id === game.user.id;
  }

  getConfig() {
    return {
      enabled: Boolean(game.settings.get(MODULE_ID, "enabled")),
      serverUrl: String(game.settings.get(MODULE_ID, "serverUrl") ?? "").trim().replace(/\/+$/, ""),
      worldSlug: String(game.settings.get(MODULE_ID, "worldSlug") ?? "").trim(),
      bridgeToken: String(game.settings.get(MODULE_ID, "bridgeToken") ?? "").trim(),
    };
  }

  buildWsUrl(serverUrl) {
    if (serverUrl.startsWith("https://")) {
      return `wss://${serverUrl.slice("https://".length)}/ws/foundry/bridge/`;
    }
    if (serverUrl.startsWith("http://")) {
      return `ws://${serverUrl.slice("http://".length)}/ws/foundry/bridge/`;
    }
    if (serverUrl.startsWith("ws://") || serverUrl.startsWith("wss://")) {
      return `${serverUrl}/ws/foundry/bridge/`;
    }
    return `wss://${serverUrl}/ws/foundry/bridge/`;
  }

  connect() {
    if (!this.isPrimaryGM()) return;
    const cfg = this.getConfig();
    if (!cfg.enabled || !cfg.serverUrl || !cfg.worldSlug || !cfg.bridgeToken) {
      return;
    }

    this.disconnect();
    const wsUrl = this.buildWsUrl(cfg.serverUrl);
    console.log(`[Bloodstone Bridge] Connecting to ${wsUrl} for world '${cfg.worldSlug}'...`);

    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.addEventListener("open", () => {
      this.attempt = 0;
      ws.send(
        JSON.stringify({
          type: "bridge.auth",
          world_slug: cfg.worldSlug,
          token: cfg.bridgeToken,
        })
      );
      this.startHeartbeat();
    });

    ws.addEventListener("message", (event) => {
      void this.handleMessage(event.data);
    });

    ws.addEventListener("close", (ev) => {
      this.isReady = false;
      this.stopHeartbeat();
      if (this.ws === ws) this.ws = null;
      if (ev.code === 4401) {
        ui.notifications?.error("Bloodstone Bridge: Authentication failed. Check your World Slug and Bridge Token.");
        return;
      }
      this.scheduleReconnect();
    });

    ws.addEventListener("error", (err) => {
      console.warn("[Bloodstone Bridge] WebSocket error:", err);
    });
  }

  disconnect() {
    this.isReady = false;
    this.stopHeartbeat();
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close(1000, "Bridge disconnect");
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }

  scheduleReconnect() {
    if (!this.isPrimaryGM()) return;
    const cfg = this.getConfig();
    if (!cfg.enabled) return;
    if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer);
    const delay = BACKOFF_MS[Math.min(this.attempt, BACKOFF_MS.length - 1)];
    this.attempt += 1;
    this.reconnectTimer = window.setTimeout(() => this.connect(), delay);
  }

  startHeartbeat() {
    this.stopHeartbeat();
    this.heartbeatTimer = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: "ping" }));
      }
    }, 25_000);
  }

  stopHeartbeat() {
    if (this.heartbeatTimer) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  sendJson(payload) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.isReady) return false;
    this.ws.send(JSON.stringify(payload));
    return true;
  }

  async handleMessage(raw) {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }

    if (msg.type === "bridge.ready") {
      this.isReady = true;
      console.log(`[Bloodstone Bridge] Connected & authenticated to '${msg.world_slug}'. Running full sync...`);
      await this.pushFullSync();
      return;
    }

    if (msg.type === "sync.ack") {
      console.log("[Bloodstone Bridge] Full sync acknowledged:", msg.counts);
      return;
    }

    if (msg.type === "cmd") {
      const requestId = msg.request_id;
      try {
        const data = await executeBridgeCommand(
          msg.command_type,
          msg.foundry_user_id,
          msg.payload ?? {}
        );
        this.sendJson({ type: "cmd.result", request_id: requestId, ok: true, data });
      } catch (err) {
        console.warn("[Bloodstone Bridge] Command failed:", err);
        this.sendJson({
          type: "cmd.result",
          request_id: requestId,
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  async pushFullSync() {
    if (!this.isPrimaryGM() || !this.isReady) return;
    const payload = await buildFullSyncPayload(50);
    this.sendJson({ type: "sync.full", data: payload });
  }

  scheduleActorSync(actor) {
    if (!actor || !this.isPrimaryGM() || !this.isReady) return;
    const prev = this.actorDebounceTimers.get(actor.id);
    if (prev) window.clearTimeout(prev);
    const timer = window.setTimeout(async () => {
      this.actorDebounceTimers.delete(actor.id);
      const liveActor = game.actors.get(actor.id);
      if (!liveActor) return;
      const serialized = await serializeActor(liveActor);
      this.sendJson({ type: "actor.upsert", data: serialized });
    }, 250);
    this.actorDebounceTimers.set(actor.id, timer);
  }
}

const bridge = new BloodstoneBridgeClient();

Hooks.once("init", () => {
  const onSettingChange = () => {
    bridge.disconnect();
    bridge.connect();
  };

  game.settings.register(MODULE_ID, "enabled", {
    name: "Enable Bloodstone Bridge",
    hint: "Connect this Foundry World to your Bloodstone Questboard server.",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
    onChange: onSettingChange,
  });

  game.settings.register(MODULE_ID, "serverUrl", {
    name: "Bloodstone Server URL",
    hint: "Base URL of your Bloodstone server (e.g. https://questboard.example.com or http://10.0.0.10:8000).",
    scope: "world",
    config: true,
    type: String,
    default: "",
    onChange: onSettingChange,
  });

  game.settings.register(MODULE_ID, "worldSlug", {
    name: "Bloodstone World Slug",
    hint: "The World slug shown in Bloodstone Questboard -> Bridge & Invites.",
    scope: "world",
    config: true,
    type: String,
    default: "",
    onChange: onSettingChange,
  });

  game.settings.register(MODULE_ID, "bridgeToken", {
    name: "Bloodstone Bridge Token",
    hint: "Secret bsb_... token generated in Bloodstone Questboard for this World.",
    scope: "world",
    config: true,
    type: String,
    default: "",
    onChange: onSettingChange,
  });
});

Hooks.once("ready", () => {
  const mod = game.modules.get(MODULE_ID);
  if (mod) {
    mod.api = {
      syncNow: () => bridge.pushFullSync(),
      reconnect: () => bridge.connect(),
      disconnect: () => bridge.disconnect(),
      isConnected: () => bridge.isReady,
    };
  }
  bridge.connect();
});

// Incremental live document hooks (Foundry v14)
Hooks.on("updateActor", (actor) => bridge.scheduleActorSync(actor));
Hooks.on("createActor", (actor) => bridge.scheduleActorSync(actor));
Hooks.on("deleteActor", (actor) => {
  if (bridge.isPrimaryGM() && bridge.isReady) {
    bridge.sendJson({ type: "actor.delete", foundry_actor_id: actor.id });
  }
});

Hooks.on("createItem", (item) => {
  if (item.parent?.documentName === "Actor") bridge.scheduleActorSync(item.parent);
});
Hooks.on("updateItem", (item) => {
  if (item.parent?.documentName === "Actor") bridge.scheduleActorSync(item.parent);
});
Hooks.on("deleteItem", (item) => {
  if (item.parent?.documentName === "Actor") bridge.scheduleActorSync(item.parent);
});

Hooks.on("createActiveEffect", (effect) => {
  if (effect.parent?.documentName === "Actor") bridge.scheduleActorSync(effect.parent);
});
Hooks.on("updateActiveEffect", (effect) => {
  if (effect.parent?.documentName === "Actor") bridge.scheduleActorSync(effect.parent);
});
Hooks.on("deleteActiveEffect", (effect) => {
  if (effect.parent?.documentName === "Actor") bridge.scheduleActorSync(effect.parent);
});

Hooks.on("createChatMessage", (msg) => {
  if (bridge.isPrimaryGM() && bridge.isReady) {
    bridge.sendJson({ type: "chat.upsert", data: serializeChatMessage(msg) });
  }
});
Hooks.on("deleteChatMessage", (msg) => {
  if (bridge.isPrimaryGM() && bridge.isReady) {
    bridge.sendJson({ type: "chat.delete", foundry_message_id: msg.id });
  }
});

Hooks.on("updateUser", (user) => {
  if (bridge.isPrimaryGM() && bridge.isReady) {
    bridge.sendJson({ type: "user.upsert", data: serializeUser(user) });
  }
});

Hooks.on("createMacro", (macro) => {
  if (bridge.isPrimaryGM() && bridge.isReady) {
    bridge.sendJson({ type: "macro.upsert", data: serializeMacro(macro) });
  }
});
Hooks.on("updateMacro", (macro) => {
  if (bridge.isPrimaryGM() && bridge.isReady) {
    bridge.sendJson({ type: "macro.upsert", data: serializeMacro(macro) });
  }
});
Hooks.on("deleteMacro", (macro) => {
  if (bridge.isPrimaryGM() && bridge.isReady) {
    bridge.sendJson({ type: "macro.delete", foundry_macro_id: macro.id });
  }
});
