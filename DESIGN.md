# Blackout Mile — municipal blackout

An evacuation convoy has gone silent in a flooded industrial city. Dispatch has eight minutes of reserve power. Two to five responders leave Central Dispatch, restore the radio exchange, freight works and ferry terminal, and return for the last extraction. The existing solo chapters uncover the last transmission, recover the freight ledger and bring the ferry winch online.

Players see their responder over the shoulder. A short establishing shot introduces the district and yields immediately to player movement or aim. Street grids give long sightlines, while alleys and flood channels offer cover from Hollows and displaced wildlife. Building footprints govern camera obstruction, movement and gunfire. Weather, revive rules, weapon handling and the three-relay holdout retain their existing timing.

Humanoid actors use a local Babylon-format skeletal asset with independent facial poses. Architecture repeats facade modules in instanced draws. The server owns movement and objectives. Active rooms broadcast at 20 Hz and idle lobbies at 2 Hz, with immediate updates for room actions. Narrative beats use authoritative match elapsed time so clients can enter an ongoing scene at the correct point.

## Release mechanics

F5 toggles the local camera during play. A held key must switch once. The shoulder boom eases to zero or 3.1 metres with exponential response 1 − exp(−12 dt), then clamps to the first blocking surface minus 18 cm. Aim yaw, movement and the server firing origin remain continuous. The settings selector offers the same choice on touch devices.

Weather follows simulation time. Rain begins at 65 seconds and snow at 125. On paved surfaces the horizontal velocity response coefficient falls to 85% in rain and 70% in snow. Airborne momentum and the existing creek slowdown stay independent. These are game-feel coefficients.

At Freight Works, the responder can try the main gate or use the service override outside the east wall. The main gate burns 15 seconds of reserve and sends passengers to the footbridge. The override preserves reserve but requires the player to hold the loading bay for eight seconds. Only the active story room owns the decision. Restart clears it.
