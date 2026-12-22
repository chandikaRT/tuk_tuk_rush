# Race server

Runs the races with friends. It uses the game's own rules (`game/sim`), so the server and the game must be updated together.

- On this computer: `npm install`, then `npm start` in this folder. The game at <http://localhost:5175> finds it by itself.
- `npm test` races three fake players over slow, uneven connections, including a dropped one (about a minute).
  `node test.mjs --full` also runs the race to the end (about four minutes).

## Putting it online for free (Render)

Facts checked on 22 December 2026: <https://render.com/docs/free>.

1. Make an account at <https://render.com> and connect GitHub.
2. New > Blueprint, choose this repo and the branch with `render.yaml`. It asks for the **free** plan in Singapore.
3. When it says Live, note the address, such as `https://tuk-tuk-rush.onrender.com`. Opening it shows "Tuk Tuk Rush race server".
4. Put it in `game/game.project`, starting with `wss://`, then make a new web build:

       [tuk]
       server = wss://tuk-tuk-rush.onrender.com

5. `sh tools/bob.sh itch` makes `game/bundle/tuk-tuk-rush-web.zip`. On itch.io: Create new project, kind of project
   **HTML**, upload the zip, tick "This file will be played in the browser", size 1280 x 720, tick the fullscreen button.
   (The server's free data is better spent on races than on sending out the game.)
6. Optional: in Render's settings set `ORIGINS` to the game's web address, so only your game can connect.

What the free plan means: it sleeps after 15 quiet minutes and takes about a minute to wake (the game keeps trying and says so);
5 GB of data a month, enough for roughly 550 hours of play added up over all players; and a tenth of a processor, so
`MAX_RACES` is 5 at a time. Don't add a payment method unless you want to pay for going over.

## How it works

- `index.mjs`: rooms with four-letter codes, who's in them, and the clock. `race.lua`: runs each race.
- Players send what they press, up to 30 times a second. The server sends the whole race back 10 times a second as a
  compact line (`game/sim/wire.lua`), and only what changed (`squeeze.lua`): about 2.4 KB a second per player.
- `game/net/online.lua` in the game runs the same rules slightly ahead, so your own controls feel instant, and corrects
  itself from the server's lines. The server alone decides hits, wrecks and results.
- Someone who drops out is driven by the autopilot and gets their tuk back when they reconnect.
