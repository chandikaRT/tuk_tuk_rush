# Tools

The Defold game is in `game/`: open `game/game.project` in the Defold editor and press Ctrl+B.
The original web game stays in the top folder and is the source for the exported models.

| Task | Command |
|---|---|
| Quick compile check | `sh tools/bob.sh check` |
| Web build | `sh tools/bob.sh web` → `game/bundle/web/TukTukRush` (serve it over HTTP) |
| Windows build | `sh tools/bob.sh windows` |
| Test the race rules | from `game/`: `luajit tests/run.lua` (Defold's jar contains `libexec/x86_64-win32/luajit-64.exe`) |

`bob.sh` uses the Java and build tool inside the `Defold/` editor folder, which isn't in Git.

## Re-exporting models

Everything in `game/assets/gen`, `game/data/catalog.lua` and `game/data/street_*.lua` is generated. Don't edit it by hand.

1. `node tools/export/server.mjs`
2. Open <http://127.0.0.1:5174/?export> and wait a few seconds.
3. `node tools/export/gen-defold.mjs`

## How the Defold version is laid out

- `sim/`: the race rules in plain Lua with no engine calls. Fixed 60 steps a second, own random numbers: same start and
  same inputs give the same race. A multiplayer server can run it as it is.
- `data/tracks.lua`: the bends of each route.
- `render/`: the bending street, materials and render script.
- `main/`: the scene, input and on-screen display.

Add `?auto` to the web address, or press T, to let the autopilot drive.
