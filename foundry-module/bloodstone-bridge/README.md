# Bloodstone Companion Bridge (Foundry VTT v14 Build 366)

Lightweight Foundry VTT v14 module that pairs a Foundry World with **Bloodstone Questboard** for 24/7 cached mobile/desktop character viewing and live two-way play (HP/slot edits, chat, native rolls, and macros).

## Installation via Manifest URL (Recommended)
1. In Foundry VTT Setup, open **Add-on Modules → Install Module**.
2. Paste this **Manifest URL** into the bottom input box and click **Install**:
   ```text
   https://github.com/BenTheFire/Questboard/releases/latest/download/module.json
   ```
3. Launch your World, open **Game Settings → Manage Modules**, and enable **Bloodstone Companion Bridge**.
4. In **Bloodstone Questboard**, create a World and copy its **World Slug** and **`bsb_...` Bridge Token** from **Bridge & Invites**.
5. Open **Game Settings → Configure Settings → Bloodstone Companion Bridge**, enter:
   - **Bloodstone Server URL** (e.g. `https://questboard.yourdomain.com` or `http://<bloodstone-ip>:8000`)
   - **Bloodstone World Slug**
   - **Bloodstone Bridge Token**
   - Check **Enable Bloodstone Bridge** and click **Save Changes**.

## Manual Installation (Local / Offline VM)
1. Copy the `foundry-module/bloodstone-bridge/` folder into your Foundry Data directory:
   ```text
   <FoundryData>/Data/modules/bloodstone-bridge/
   ```
2. Restart Foundry VTT (or return to Setup), launch your World, and follow steps 3–5 above.

## Manual Resync
Only the active primary GM (`game.users.activeGM`) opens the bridge WebSocket. To force a manual resync from the browser console or a GM macro, run:

```js
await game.modules.get("bloodstone-bridge").api.syncNow();
```

## Cutting a New GitHub Release
Push a version tag (`vX.Y.Z`) to `https://github.com/BenTheFire/Questboard` (or create a release with a `vX.Y.Z` tag in the GitHub UI). The `.github/workflows/release-foundry-module.yml` workflow will automatically:
1. Syntax-check all `.mjs` files.
2. Stamp `version`, `manifest`, and `download` URLs into `module.json`.
3. Package `bloodstone-bridge.zip` with `module.json` at the archive root.
4. Attach both `module.json` and `bloodstone-bridge.zip` to the GitHub Release.
