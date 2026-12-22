# Credits

The in-game Credits screen (press **C** on the title screen) lists these automatically from
`assets/models.json` and `assets/sounds/sounds.json`. Keep this file in step when you add assets.

## Code libraries
- three.js, MIT licence (loaded from the jsDelivr CDN)

## Map data
- Street layouts in `assets/routes/*.json` (building frontages, floor counts, temples, mosques, churches and
  the coast railway along Galle Road, Marine Drive and Main Street, Pettah) are derived from
  **OpenStreetMap data © OpenStreetMap contributors**, available under the Open Database Licence (ODbL) 1.0:
  https://www.openstreetmap.org/copyright. These derived files are also made available under the ODbL.
  The credit must stay on the in-game Credits screen. `tools/osm-profile.js` regenerates them.
- Street styling was tuned by looking at reference photos (Wikimedia Commons). No photos are used in the game.

## Models
- Built-in vehicles, buildings and props are made in code for this game.
- When enabled: "Low Poly Autorickshaw aka TukTuk" by Nirmal.Justin (Sketchfab), CC BY 4.0. Credit required.
- When enabled: Car Kit by Kenney (kenney.nl), CC0. No credit required, but appreciated.
- Traffic in the Defold version (`assets/vehicles/`), all from Sketchfab under CC BY 4.0
  (https://creativecommons.org/licenses/by/4.0/), credit required. Changed for this game: resized, repainted, number
  plates and brand names covered, wheels and a back added to the bus, riders added to the bikes.
  - "CTB bus" by HELAYA INTERACTIVE: https://sketchfab.com/3d-models/ctb-bus-046d9d6961654d55ac8d50df75ad20d5
  - "1990 Toyota Hiace (H100)" by ImperialBlue: https://sketchfab.com/3d-models/1990-toyota-hiace-h100-1764351001194f66b85c495dd8ce2d71
  - "Nissan Pulsar/Sunny N13 (PS 1 Low-poly)" by manul2317: https://sketchfab.com/3d-models/nissan-pulsarsunny-n13-ps-1-low-poly-bcc1e3520b7548b6bcbd84f9839f8c9e
  - "PS1-Style Maruti 800 - Game Ready" by PROJEKTSANSSTUDIOS: https://sketchfab.com/3d-models/ps1-style-maruti-800-game-ready-07af5bfb6f484e3d93d97743ef04dfd0
  - "TATA ACE" by rmihir560: https://sketchfab.com/3d-models/tata-ace-a7d929f5c0c74838984fcfb6641c4612
  - "Ashok Leyland Truck" by Meshmill: https://sketchfab.com/3d-models/ashok-leyland-truck-86953a02719f42f1bd2278b20c8807ac
  - "Vario PSX Style - Han66st" by Han66st: https://sketchfab.com/3d-models/vario-psx-style-han66st-6c67aa3f3c60455ba12780f442c65a81
  - "Red Boxer 150 Boda Boda Motorcycle" by KABURA KURIA: https://sketchfab.com/3d-models/red-boxer-150-boda-boda-motorcycle-d2b665f969ac4bb7acdc563937a6f20f

## Sounds
- Built-in sounds are synthesised in code.
- Add any downloaded sound credits here and in `assets/sounds/sounds.json` → `_credits`.

## Fonts
- Roboto Black and Bold (`game/assets/fonts/`) by Google, Apache License 2.0: https://www.apache.org/licenses/LICENSE-2.0

## Defold version
- Its credits screen (**C** on the title screen) comes from `game/data/credits.lua`.
- Made with the Defold engine (defold.com), Defold License 1.0. The licence notice must ship with the game.

## Downloaded packs (in `third_party/`, not in this repo)
Free to use in the game, but their licences don't allow sharing the raw files, so Git ignores the folder.
On a fresh clone, download them again from these pages.
The sound packs supply the hits, crashes, scrapes, skids, passing traffic, car and bus horns and the cash sound
(`tools/sounds.mjs`); the engine, tuk horns, countdown and street hum are made in code for this game. From the street sampler the game uses the chai stall, stools, gas
cylinder, water pot and cone; `tools/packs.mjs` converts them (or makes plain boxes if the pack isn't there).
- Drive & Destroy SFX Lite by Rasterloom: https://rasterloom.itch.io/drive-destroy-sfx-lite (no credit required)
- Cozy Vehicles & Garage SFX by Spaceyyy: https://hiimspaceyyy.itch.io/cozy-vehicles-sfx (credit appreciated)
- Indian Street Low Poly Free Sampler by raerae_007: https://raerae-007.itch.io/indian-street-low-poly-free-sampler
  (credit appreciated)
