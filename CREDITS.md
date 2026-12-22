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

## Sounds
- Built-in sounds are synthesised in code.
- Add any downloaded sound credits here and in `assets/sounds/sounds.json` → `_credits`.

## Defold version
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
