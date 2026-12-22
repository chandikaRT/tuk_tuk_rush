# Tools

The Defold game is in `game/`: open `game/game.project` in the Defold editor and press Ctrl+B.
The original web game stays in the top folder and is the source for the exported models.

| Task | Command |
|---|---|
| Quick compile check | `sh tools/bob.sh check` |
| Web build | `sh tools/bob.sh web` → `game/bundle/web/TukTukRush` (serve it over HTTP) |
| Windows build | `sh tools/bob.sh windows` |
| Play the web build | `node tools/serve.mjs` → <http://localhost:5175> |
| Race server for playing with friends | `npm start` in `server/` (see `server/README.md`) |
| Test the race rules | from `game/`: `luajit tests/run.lua` (Defold's jar contains `libexec/x86_64-win32/luajit-64.exe`) |

`bob.sh` uses the Java and build tool inside the `Defold/` editor folder, which isn't in Git.

## Re-exporting models

Everything in `game/assets/gen`, `game/data/catalog.lua` and `game/data/street_*.lua` is generated. Don't edit it by hand.

1. `node tools/export/server.mjs`
2. Open <http://127.0.0.1:5174/?export> and wait a few seconds.
3. For the traffic, open <http://127.0.0.1:5174/tools/export/vehicles.html>. It reads the downloaded vehicles in
   `assets/vehicles`; sizes, colours, plates and riders are set in `tools/export/vehicles.js`. Add `?sheet` to also
   save a picture of them all (`zz_sheet.png`; delete it afterwards).
4. `node tools/export/gen-defold.mjs`

## Menu shapes, upgrades you can see and drivers

Open <http://127.0.0.1:5174/?export=garage> with the export server running, then `node tools/export/gen-defold.mjs`.

## Cover picture

`promo/cover.png` is staged in `tools/export/cover.js` from the game's models. With the export server running, open
<http://127.0.0.1:5174/tools/export/cover.html>; it saves `game/assets/gen/zz_cover.png`, to be moved to `promo/`.

## Sound

`node tools/sounds.mjs` makes every sound and the components that play them (`game/render/audio.go`). Our own sounds go
in `game/assets/sfx` (in Git); ones cut from the downloaded packs go in `game/assets/packs` (not in Git), with sounds
made in code as stand-ins if the packs aren't there. `game/render/audio.lua` decides when they play and how loud:
the `SOUNDS` table at its top holds the volumes.

## Downloaded prop pack

`node tools/packs.mjs` turns the pack in `third_party/` into `game/assets/packs` (neither is in Git: the licence
doesn't allow sharing the files). `bob.sh` runs it before every build. On a fresh clone run it and
`node tools/sounds.mjs` once before opening the Defold editor. Without the download it makes plain boxes instead; see `CREDITS.md` for where to get the pack, and
unzip it into `third_party/indian-street-sampler/`.

## How the Defold version is laid out

- `sim/`: the race in plain Lua with no engine calls. Fixed 60 steps a second, own random numbers: same start and
  same inputs give the same race. A multiplayer server can run it as it is.
  - `rules.lua`: all the numbers (grip, damage, kicks, vehicles, rivals, prizes). Tune here.
  - `sim.lua`: driving, collisions, damage, kicks, traffic, standings, payouts. `ai.lua`: how rivals drive and fight.
  - `layout.lua`: where hazards and kerbside things go. `road.lua`: the bending road.
- `data/tracks.lua`: each route's bends and difficulty. What stands beside them: `sim/layout.lua` (kerbside), `render/street.lua` (buildings, sea).
- `net/`: races with friends. `online.lua` keeps our race in step with the server's, `link.lua` is the connection; `sim/wire.lua` is what's sent.
- `render/`: the street, materials, effects and render script.
- Shadows: `render/tuk.render_script` draws the street from the sun first, `render/materials/shadow.glsl` uses that picture. The sun's
  direction is in both `materials/light.glsl` and the render script. `game.script` steps them down when the frame rate stays under 42; `?noshadows` turns them off.
- Phones: the thumb controls and tap letters are in `hud.gui_script`; `main/page.html` is the web page around the game.
- `main/`: `game.script` runs the race and draws it, `hud.gui_script` is everything on screen, `shared.lua` links them.

## Testing

- `luajit tests/run.lua 1 20 marine` checks the rules and runs races with seeds 1 to 20 on a route (Pettah if left out); `tests/causes.lua 1 20` shows where damage comes from.
- On the web: `?auto` (autopilot), `?start=2500` (metres down the road), `?seed=5` (repeat the same race), `?route=marine`.
  Only on this computer: `?wallet=5000`, and `?count` makes autopilot and part-way races pay out and unlock. In a race, T toggles the autopilot.
- On Windows the same are `--config=tuk.autopilot=1`, `--config=tuk.start=2500`, `--config=tuk.seed=5` and `--config=tuk.route=marine`.
- Races driven by the autopilot or started part-way don't pay into the wallet.
