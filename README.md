# Five Lanterns

A stick-man kung fu game in a rainy temple at night. Pick one of five fighters and climb ten levels. Each level has five enemies, and every fight is harder than the last: 50 fights in all.

Created by John Michael Escarlan.

## Run it

```
node server.mjs
```

Then open http://localhost:5190. It needs a browser with WebGL 2. There is nothing to install or build. To put it on a website, upload the folder without `server.mjs` and `README.md`. The page must come from a web server, so opening `index.html` directly will not work.

## Fighters

| Fighter | Kung fu | Weapon | Strength | Secret art |
| --- | --- | --- | --- | --- |
| Kai | Shaolin long fist | Straight sword | Balanced | Dragon palm |
| Mei | White crane | Twin iron fans | Double jump, longer air combos | Phoenix dance |
| Bolo | Hung Gar tiger | Crescent halberd | Slow and strong, light hits do not stop him | Falling mountain |
| Jin | Snake and Wing Chun | Rope dart | Fastest hands | Hundred fangs |
| Old Po | Drunken fist | Long staff | Easier perfect blocks | Eight-wind typhoon |

Each fighter has their own punches, kicks, launcher, air moves and moves from block. Each weapon has its own set too, with its own secret art.

## Weapons

Pick **Weapons** or **No weapons** under the fighters before you start:

- **Weapons:** you and every enemy carry one. You can still press E to put yours away or draw it again, even in the middle of a combo.
- **No weapons:** nobody carries one, bosses included. Fists and feet only.

Each choice has its own saved climb and its own best time.

- **Weapon:** longer reach and more damage. A miss costs more stamina, and hits fill Focus about half as fast.
- **Fists:** faster, and they fill Focus quickly. Blocking a weapon with bare hands hurts more.
- **Clash:** when two weapons meet, both fighters are thrown back.
- **Spin guard:** attack while blocking. The spinning weapon turns blows aside.
- **Disarm:** a perfect block with bare hands knocks the enemy's weapon away for a few seconds.
- **Rope dart:** strong from far away, weak up close. Its long throw pulls the enemy to you.

Later bosses change weapons during the fight.
Beat a boss and the finish plays again in slow motion. Any key, tap or button skips it.

## Training room

Open it from the title screen. You can pick the fighter, the weapon (or none, for both of you), how the partner behaves (stands still, blocks, attacks slowly or fights for real), the partner's level, and endless or normal stamina and Focus. It shows the damage of each hit and combo, and ticks off every move you land. Nothing there changes your saved climb.

## Controls

| Action | Keyboard | Touch | Gamepad |
| --- | --- | --- | --- |
| Move | W A S D or arrows | Stick | Left stick |
| Jump | Space | Jump | A |
| Punch, kick | J, K (or left and right mouse) | Buttons | X, Y |
| Block | Hold L | Hold Block | Either bumper |
| Dodge | Shift | Dodge | B |
| Secret art (Focus full) | I | Art | Right trigger |
| Draw or put away weapon | E | Weapon | Left trigger |
| Training panel | T | Training | Back |
| Pause, mute | Esc, M | Pause button | Start (pause) |

A gamepad also works in the menus: d-pad to choose, A to press, left and right to change a setting.

## Moves

- **Flying kick:** kick from far away.
- **Launch:** punch, punch, kick. Then keep hitting to hold them in the air.
- **Air combo:** jump, then kick, kick, kick. The last one slams them into the ground.
- **Jump out of a hit:** jump right after a blow lands to chase.
- **Moving back:** hold away and punch or kick. With bare hands most of these throw the enemy up.
- **From block:** punch or kick while blocking. With bare hands the kick goes low and cannot be blocked.
- **Finishers:** punch four times, or kick three times.
- **Breakfall:** when you are being beaten, jump or dodge to flip out. Costs some Focus.
- **Perfect dodge:** dodge right before a hit lands. It costs 30 Focus. Time slows, and your next punch or kick is a counter the enemy cannot block. The timing gets tighter at higher levels, and enemies start to delay their hits to trick you.
- **Stamina:** attacks that land are free. Missed or blocked attacks, jumps, dodges and blocking hits use stamina. A perfect block gives some back. It refills when you stop for a moment. If it runs out, you cannot attack, jump or dodge until some comes back. Secret arts and slow-motion counters use none.
- **Damage shows:** bodies dent, swell and bruise where they are hit, and badly hurt fighters hunch over. You straighten out partly when you heal between fights, and fully at each new level.
- **Do not spam:** attack without a pause and the enemy loses patience, glows red and walks through your hits with a blow you cannot block. Stop and dodge it. Blocking, dodging or stepping back calms them. A perfect-dodge counter or a secret art breaks through. A move you repeat too often also does less damage.
- **Perfect block:** block just before a hit lands to knock the enemy open.
- An enemy glowing red cannot be blocked. Dodge, or jump.

Your place is saved after every win. You heal fully at each new level and grow a little stronger. Later enemies hit harder, attack faster, slip your attacks and hit back, escape your combos, juggle you in the air and learn the moves you repeat.

Settings has picture quality, sound, and a switch to turn blood off.

## How it is made

Plain JavaScript modules and three.js (in `vendor/`). All models, textures and sounds are made by code when the game loads. The only thing fetched from outside is the lettering, from Google Fonts. The game falls back to normal fonts without it.

| File | Job |
| --- | --- |
| `js/main.js` | Game flow, input, hits, camera, drawing |
| `js/fighter.js`, `moves.js`, `ai.js` | Fighting, poses and moves, how masters think |
| `js/styles.js`, `weapons.js` | The kung fu styles and weapon moves, weapon models |
| `js/roster.js` | The fighters, the ten levels and how hard they get |
| `js/body.js`, `rig.js`, `mesher.js`, `cloth.js` | Stick-man shapes, bones, ribbons |
| `js/temple.js`, `materials.js`, `textures.js` | Temple, wet stone, reflections |
| `js/effects.js`, `film.js` | Blood, rain, camera effects |
| `js/replay.js` | The slow-motion replay of a boss finish |
| `js/audio.js` | Sound and music |

For testing, `window.__game` in the browser console can hold the loop, step it and let the computer play (`__game.auto = .9`).
