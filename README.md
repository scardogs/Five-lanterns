# Five Lanterns

A stick-man kung fu game in a rainy temple at night. Beat five masters, one at a time. Each win lights a lantern. Light all five to win.

Created by John Michael Escarlan.

## Run it

```
node server.mjs
```

Then open http://localhost:5190. It needs a browser with WebGL 2. There is nothing to install or build. To put it on a website, upload the folder without `server.mjs` and `README.md`. The page must come from a web server, so opening `index.html` directly will not work.

## Controls

| Action | Keyboard | Touch | Gamepad |
| --- | --- | --- | --- |
| Move | W A S D or arrows | Stick | Left stick |
| Punch, kick | J, K (or left and right mouse) | Buttons | Face buttons |
| Block | Hold L or Shift | Hold Block | Shoulder button |
| Dodge | Space | Dodge | Face button |
| Dragon palm (Focus full) | I | Palm | Face button |
| Pause, mute | Esc, M | Pause button | |

- Press punch or kick again to chain moves.
- Block just before a hit lands to knock the master open.
- A master glowing red cannot be blocked. Dodge.
- If you lose, your lanterns stay lit and you face the same master again. That master starts a little weaker each time.

Settings has picture quality, sound, and a switch to turn blood off.

## How it is made

Plain JavaScript modules and three.js (in `vendor/`). All models, textures and sounds are made by code when the game loads. The only thing fetched from outside is the lettering, from Google Fonts. The game falls back to normal fonts without it.

| File | Job |
| --- | --- |
| `js/main.js` | Game flow, input, hits, camera, drawing |
| `js/fighter.js`, `moves.js`, `ai.js` | Fighting, poses and moves, how masters think |
| `js/roster.js` | The fighters. Change health and strength here |
| `js/body.js`, `rig.js`, `mesher.js`, `cloth.js` | Stick-man shapes, bones, ribbons |
| `js/temple.js`, `materials.js`, `textures.js` | Temple, wet stone, reflections |
| `js/effects.js`, `film.js` | Blood, rain, camera effects |
| `js/audio.js` | Sound and music |

For testing, `window.__game` in the browser console can hold the loop, step it and let the computer play (`__game.auto = .9`).
