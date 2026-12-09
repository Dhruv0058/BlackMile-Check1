# Blackout Mile

A third-person Three.js survival horror game for two to five players connected to the same authoritative Socket.IO server. The game includes both the original co-op extraction loop and a separate Last Survivor mode.

See [the urban campaign design](DESIGN.md) for the district, camera, character assets and network cadence. Select **Story Mode** to play the three solo chapters.

## Setup

Use Node.js 22 or newer and a desktop browser with WebGL 2. Open a terminal in the extracted project and run:

```sh
npm ci
npm start
```

1. Open http://localhost:3000 on the host computer, choose the match mode, and select **Host Game**.
2. Share the six-character room code. Friends on the same LAN open http://HOST_LAN_IP:3000 using the host computer's LAN address. They choose **Join Game** and enter the code. To test on one computer, open two tabs or windows.
3. **Start Match** appears for the room host when at least two players join. Guests choose **Enter the Mile** to take control. Hosting or joining enables browser audio.

For phones and tablets, open the same URL in Safari/Chrome. A virtual joystick and touch action buttons appear automatically on coarse-pointer devices; desktop keyboard/mouse controls remain unchanged.

Rooms share the server listener but have independent match state. The `PORT` and `BIND` environment variables override `0.0.0.0:3000`. If Windows asks about incoming connections, allow Node on your private network so LAN guests can connect.

## Match modes

### Drift Chamber physics sandbox

Choose **Physics Sandbox** on the home screen or visit `/sandbox`. Roll a core into the cyan receiver within three launches. Broken gate sections persist between attempts. Restart resets the entire arena immediately. Drag to orbit, use A/D for aim and W/S for speed, Space to launch, and R to restart. Sliders and buttons also work with touch.

The sandbox runs locally in the browser. The server serves Three.js, the Rapier WebAssembly module and the game files. Physics advances in fixed 1/120-second steps with continuous collision detection. The renderer interpolates rigid-body poses, uses up to five dynamic gate sections and shares a 220-particle pool across impacts and crosswind tracers. High adds bloom, Medium uses direct rendering with shadows, and Low reduces resolution and disables shadow maps.

### Solo Story Mode

Select **Story Mode**, choose **Dead Air**, then **Begin chapter** and **Enter chapter**. Solo uses the same Node server as multiplayer and needs one connected player. Follow the floating diamond or tactical map. Use E or Interact for pickups and switches. Timed holds advance automatically inside a five-metre radius and restart when you step outside.

| Chapter | Route and encounter |
|---|---|
| Dead Air | Restore the radio tower at dusk. Find the spare fuse and hold the receiver for eight seconds. |
| The Quiet Yard | Cross the sawmill, open the records shed and recover the ledger. A hidden Stalker patrol encounter rewards a quiet exit. |
| Last Ferry | Retrieve the battery on the lakeshore. Connecting the winch brings a pack to the dock during the final fifteen-second hold. |

Completing a chapter unlocks the next. Earn extra stars for using less than 70% of the time limit and finishing with at least 65 HP. The browser stores each chapter's best rank. Reloading during a mission restarts from level select or the title screen. Opening the solo menu or map freezes the server simulation.

The chapter definitions live in `shared/campaign.js`. `server/StoryDirector.js` owns timers, ordered objectives, failure and scoring. `MatchRoom` runs the chapter encounters alongside the existing combat simulation. Scene and map markers read the same objective from the room snapshot.

### Campaign testing checklist

1. Run `npm ci`, `npm test`, then `npm start`. Enter Dead Air from an empty browser profile. Later chapters should be locked.
2. Check the start, objective changes, final timer seconds, and result screen with sound enabled. The clock and transitions have no audio cues.
3. Pause with M during a hold, wait, and resume. The timer and hold progress should freeze. Walk out of the ring to reset the hold.
4. Finish a chapter, refresh, and confirm its best rank and next unlock. Fail by timeout or incapacitation and retry through Level select.
5. Host Co-op Extraction or Last Survivor in two tabs. A second player is still required to start multiplayer.

### Multiplayer

| Mode | Objective |
|---|---|
| **Co-op Extraction** | Activate the Radio Exchange, Freight Works, and Ferry Terminal relays. Return to Central Dispatch when extraction begins at 7:00 elapsed and keep a standing teammate within 22 m when the match ends at 8:00. Late relay activation shortens the holdout. Friendly fire is disabled. Teammates can revive each other and the creek washes away blood trails. |
| **Last Survivor** | Use loot and stealth against rivals and PvE to remain the final survivor. Operators are eliminated at zero HP. Current and next safe circles appear on the map. Advancing darkness damages operators once per second outside the safe circle and makes Hollows faster and more aggressive there. The clock reaches zero during the final shrink, and the match continues until a survivor or a draw is resolved. |

The golden-hour lighting starts fading to night at 2:00 elapsed in both modes. Hollow packs appear from early in Last Survivor and after blackout in Co-op. They hunt by sight, investigate gunfire and sprinting, and share recent sightings with their pack. A hidden Apex Stalker location is chosen per round. Approaching within range while looking away can trigger its roar, lunge, and camera effect. White flashlight beams expose operators and can stun ordinary Hollows or enrage a bear. Red light reduces the detection range. Wind, distant calls, creaks, and a danger-responsive heartbeat are synthesized in the browser.

## Controls

| Input | Action |
|---|---|
| WASD / mouse | Move / aim. Right-drag or use the arrow keys if mouse capture is unavailable. |
| W + Shift / C | Sprint forward / crouch. Low health slows movement and changes the gait. |
| Space / R | Jump / reload the pistol. An empty trigger pull starts a reload if reserve ammo remains. |
| 1–5 / left click | Select pistol, flashlight, tool, medicine, or knife / use selected equipment |
| V | Quick knife strike. A rear attack can eliminate a human or Hollow. Knife attacks have no acoustic cue or map blip. |
| F | Cycle flashlight off, white beam, and red filter |
| E / hold E | Pick up loot or activate a co-op relay / revive a nearby ally in Co-op |
| B / H / J | Start a Bandage / First Aid / Adrenaline cast |
| Q / G | Cycle the medicine assigned to slot 4 / throw a red ground flare |
| M / Esc | Open or close the tactical map / close the map or open the match menu |

The tactical map shows terrain, riverside features, points of interest, current and upcoming circles, and your world coordinates. Drag to pan, scroll or use the buttons to zoom, and click to place a private marker. Co-op teammates appear on the map. Rival operators in Last Survivor are shown through temporary sound rings from audible footsteps and shots. A thermal scan shows nearby PvE threats while active.

## Starting equipment and medicine

Every operator spawns with a semi-automatic 9mm pistol, a knife, a flashlight, and these medical supplies:

| Supply | Starting stock | Cast time | Effect |
|---|---:|---:|---|
| Bandage | 5 | 1.75 s | Restores 5 HP up to 75 HP |
| First Aid | 1 | 3.5 s | Restores HP to 100 |
| Adrenaline | 1 | 5.5 s | Fills boost to 100%. It decays over 100 s, restores 1.25 HP/s while active, increases sprint speed by 18%, and reduces recoil and weapon sway. |

Sprinting, firing, a knife attack, or taking damage interrupts a medical cast. Supplies are consumed only on completion.

## Graphics

**Ultra** is the default. It uses dynamic soft sun shadows, a shadowed local white flashlight after dark, screen-space ambient occlusion, and depth-aware volumetric flashlight and darkness scattering. **High** reduces sample intensity and shadow resolution. **Balanced** renders at 1× and uses analytic fog, fewer sprites, and no shadow maps or full-screen ambient-occlusion pass.

The visuals use procedural PBR materials, textured forest geometry, a 1K skin material with pores and dirt, a reflective eye probe, approximate skin scattering, and blend-driven animation. The package uses procedural meshes and poses. AAA photorealism would require production-quality character scans or sculpts, rigged facial assets, and authored animation.

## Architecture

| Module | Responsibility |
|---|---|
| `server/index.js` | HTTP assets, room-code admission, host permissions, and the 40 Hz server tick |
| `server/MatchRoom.js` | Per-room simulation, horde spawning, world movement and room-scoped snapshots |
| `server/MatchDirector.js` | Match clock, lighting phase, extraction and shrinking circles, result resolution |
| `server/PlayerCombatAndTools.js` | Movement, loadout, firearm and knife combat, stamina, medicines, revives and scent |
| `server/ZombieJumpscareTrigger.js` | Hollow doorway triggers, roaming packs, sight, hearing and feral behavior |
| `server/BearAIController.js` | Hidden ambushes, patrol, scent and noise tracking, light and flare reactions |
| `shared/world.js` and `shared/survival.js` | World geometry, sight tests, zone rules and item constants |
| `client/game.js` and `client/horrorAudio.js` | Controls, lobby, spatial audio, match feedback |
| `client/environment.js`, `client/faces.js`, `client/scene.js`, `client/renderEffects.js` | Assets, animation and graphics pipeline |
| `client/ui.js` and `client/tacticalMap.js` | Inventory, health, cast/boost HUD, minimap and interactive tactical map |

The server validates movement, weapon actions, medicine and win conditions. Volatile snapshots at 20 Hz carry transforms, mode, phase and zone data. Per-operator payloads carry medicine counts, health, boost and cast times. Shots, footsteps and scare cues are sent only within their applicable room, with acoustic direction and audible radius decoded on the client. Knife strikes update animation and health through snapshots without generating a sound event.

Run `npm test` for checks covering match timing and extraction, revive logic, room isolation, five-client replication, medicine and boost, melee silence, shrinking zones, PvE reactions, and shared Last Survivor results.

## Production deployment

The included `render.yaml` targets a single Render Node web service (free plan) so the frontend and Socket.IO server share one HTTPS origin. In Render, connect a GitHub repository containing this folder, create the service from the blueprint, and leave `PORT` unset so Render supplies it. Optionally set `PUBLIC_ORIGIN` to the final HTTPS URL when using a separate frontend. Render's free service may sleep after inactivity, so the first connection after idle can take a short moment.

From the lobby, choose **Copy invite** to share a URL that pre-fills the room code for your friends. They still select **Join Game** to enter the room. **Copy code** remains available for manual entry.

The co-op field guide lists unpowered relays and changes to return and defense instructions as the squad progresses. Night starts at 06:00 remaining. Creature attacks can cause a six-second wound and brief vision fade. A knocked player blacks out briefly and has 20 seconds to receive a revive.

[Socket.IO event delivery](https://socket.io/docs/v4/emitting-events/) · [Three.js materials](https://threejs.org/manual/pages/materials.html)

