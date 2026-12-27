# Bloodstone Companion Bridge (Foundry VTT v14 Build 366)

Lightweight Foundry VTT v14 module that pairs a Foundry World with **Bloodstone Questboard** for 24/7 cached mobile/desktop character viewing and live two-way play (HP/slot edits, chat, native rolls, and macros).

## Installation on the Foundry VM
1. Copy the `bloodstone-bridge/` folder into your Foundry Data directory:
   ```text
   <FoundryData>/Data/modules/bloodstone-bridge/
   ```
2. Restart Foundry VTT (or return to Setup) and launch your World.
3. Open **Game Settings → Manage Modules** and enable **Bloodstone Companion Bridge**.
4. In **Bloodstone Questboard**, create a World and copy its **World Slug** and **`bsb_...` Bridge Token** from **Bridge & Invites**.
5. Open **Game Settings → Configure Settings → Bloodstone Companion Bridge**, enter:
   - **Bloodstone Server URL** (e.g. `https://questboard.yourdomain.com` or `http://<bloodstone-ip>:8000`)
   - **Bloodstone World Slug**
   - **Bloodstone Bridge Token**
   - Check **Enable Bloodstone Bridge** and click **Save Changes**.

Only the active primary GM (`game.users.activeGM`) opens the bridge WebSocket. To force a manual resync from the browser console or a GM macro, run:

```js
await game.modules.get("bloodstone-bridge").api.syncNow();
```
