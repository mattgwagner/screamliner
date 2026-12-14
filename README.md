# Screamliner

A haunted fairground at night. Lay roller-coaster track one piece at a time, fill the train with friends from the other games, then ride it yourself from the second car. Sixteen jobs, each from a rider who wants a different ride, in four parks: the fairground, the Moon, the bottom of the sea and the North Pole. Leave the track unfinished and the train shoots off the end, and the game measures how far everybody flew.

## Run it

- `bun server.ts` (or `npm start`) serves it on http://127.0.0.1:4871. It has to be served: the page loads ES modules, so opening the file directly doesn't work.
- `npm run check` runs both gates. If Chromium closes itself on launch, run `TMPDIR=$HOME/.cache/pw-tmp npm run check`.
- Deploy: `npx -y wrangler@4 deploy`, then compare `sha256sum public/game.js` with `curl -s https://screamliner.mattgwagner.workers.dev/game.js | sha256sum`.

## How it's built

Three files in `public/`, plus a vendored three.js. No image or audio files, and the page makes no requests after it loads.

- `core.js`: the rules. Track layout on the park's grid (14×10 and 90 ft, or 24×18 and 200 ft at the North Pole), the path the train follows, the ride physics, the jobs and their checks. It has no DOM in it, so the tests run it directly.
- `game.js`: everything you see and hear. The park, the track mesh, the train and riders, the builder, the ride cameras, the screens, saves and synth sound.
- `index.html`: markup and CSS. Sizes are in `rem`, and the root font size follows the window, so 1920×1080 and 1366×768 both fit.
- `three.min.js`: three.js 0.186.1, bundled and minified once with esbuild from `three/build/three.module.js`. MIT, licence in `three.LICENSE`.

### The track

A track is a list of piece names after the station (`save.drafts[jobId]`, `save.tracks[n].seq`). One grid square is 8 m and one level is 3 m, which every screen calls 10 ft.

| Piece | Cost | What it does |
| --- | --- | --- |
| Straight, Left, Right | $10, $15, $15 | Flat |
| Chain Lift | $40 | Up 20 ft, powered |
| Hill Up | $20 | Up 10 ft, no chain: the train has to coast over it |
| Drop, Big Drop | $20, $30 | Down 10 ft, down 20 ft |
| Loop | $100 | 30 ft tall, two squares long |
| Boo Tunnel | $50 | A scare |
| Rocket | $60 | Pushes the train to 35 mph |
| Twister | $80 | Two squares. Rolls the train all the way over |
| Fire Jump | $70 | Two squares with the rails missing in the middle. Needs 22 mph, or the train goes in the pit |
| Mega Lift | $90 | Up 50 ft, powered (the chain pulls harder on the steep climb) |
| Mega Drop | $60 | Down 50 ft |
| Mega Loop | $180 | 60 ft tall, three squares long |
| Mega Rocket | $120 | Pushes the train to 60 mph |

The four Mega pieces are in Free Build everywhere and in the North Pole jobs; the older jobs keep the first twelve (`CLASSIC`).

`layout()` walks the list and stops at the first piece that doesn't fit. A track that arrives back at the station entry, level and heading is closed. Two pieces can share a square if they are 20 ft apart in height.

`buildPath()` runs one centripetal Catmull-Rom curve through the joints, then samples it with a tangent, an up vector and a right vector. Curves bank. Inside a loop the up vector points at the loop's centre.

### The ride

`stepRide()` advances one fixed step of 1/120 s, and the live ride and the tests both call it, so they agree. The train is three cars on the path. Gravity acts along the slope averaged over the cars, with rolling friction and drag. The station launches at 13 mph, a Chain Lift holds 8 mph, and a Rocket pushes to 35 mph. A ride ends one of four ways:

- `home`: a closed track, back in the station.
- `stuck`: the train stopped and rolled back.
- `caught`: the Gobbler reached the train (see below).
- `fly`: an open track. Cars and riders leave the end as simple bouncing bodies, and the flop distance is the farthest rider from the end of the track.

What that teaches, without a label on screen: speed comes from height (20 ft is about 26 mph, 40 ft about 35, 60 ft about 42, 80 ft about 47), and a hill with no chain has to be lower than the drop before it. When a train sticks, Boss Bones says how high it started rolling and how high it got.

Screams are the excitement score: drops of 20 ft or more, loops, tunnels, rockets, tummy-flip hills and top speed.

### Parks

`PARKS` in `core.js`: the haunted fairground, the same plot on the Moon with one-sixth gravity and no air drag, the same plot under the sea, where water drags hard on the train and on flying riders, and the North Pole: a 24×18 plot that goes up to 200 ft, with ice that drags less than the fairground's wheels (`roll`). `useGrid(park)` switches the plot size; the station sits on the same spot in both sizes. A Free Build coaster that doesn't fit a smaller park is refused rather than cut. North Pole speeds: 100 ft is about 55 mph, 150 about 66, 200 about 75. Free Build picks a park per coaster, and a job can name one (`park: 'moon'`). `LOOK` in `game.js` holds each park's colours. On the Moon a drop makes much less speed, so flops from a drop go about as far as on Earth; a Rocket's 35 mph doesn't depend on gravity and sends riders about 900 ft. Under the sea drag grows with the square of speed, so taller drops stop paying off (20 ft is about 16 mph, 40 about 20, 60 about 23, 80 about 24), a 60 ft drop no longer makes the loop, and a flop stops within about 40 ft.

### The Gobbler

A chase is `{ head, mph }`: after `head` seconds a monster leaves the station and runs the track at a steady `mph`. `createRide(path, park, chase)` carries it, and `stepRide` ends the ride as `caught` when it reaches the last car. The station is safe. Two jobs have one (`chase` on the job), and Free Build can switch it on per coaster (`GOBBLER`, 3.5 seconds and 20 mph). A Chain Lift holds 8 mph, so a 40 ft coaster that starts on a lift gets caught and the same coaster behind a Rocket gets home. The head start is what decides that: at 6 seconds a quarter of lift-only circuits got home.

### Photo, codes, hands up

- A second camera in front of the train takes one picture partway down the biggest drop (`photoSpot`, `takePhoto`), and the result card shows it.
- **Share code**: `encodeTrack` / `decodeTrack` turn a coaster into letters and counts a friend can type (`C4L2B4OT`, `M-` in front for the Moon, `A-` for the sea, `N-` for the North Pole). A loaded code goes into a new coaster spot.
- During the ride, Space or 🙌 raises everyone's hands and H or 📯 honks. V cycles four views: seat, chase, far, and looking back over the riders.
- The ride tune's beat follows the train's speed. The first moment of a flop plays in slow motion. Lightning strikes over the fairground.
- **Badges**: `BADGES` in `game.js`, sixteen of them, checked against each ride's result and kept in `save.badges`.
- **Decorations**: in Free Build, pick one and click the ground; click one (with or without a pick) to take it away. Up to 100 per coaster (`MAX_PROPS`), saved with it (`save.tracks[n].props`), scenery only. Seven Christmas ones (`pole: true` in `PROPS`) show in the tray only at the North Pole. 100 mixed decorations add roughly 1,100 draw calls.
- **Names**: each Free Build coaster can have a name of up to 12 letters (`save.tracks[n].name`). It shows on the coaster's button and the result card, and stays out of share codes.
- **Take out**: click a track piece and it lights up; ✖ Take out (or Delete) removes just that piece and lays the rest again. If the rest would then crash or hit the fence, nothing changes and a toast says why. Escape or a click on empty ground lets go.

### Jobs

`JOBS` in `core.js`. Each has a rider, a budget, rules (`req`) and a bonus rule. Stars: one for the job, one for the bonus, one for guessing right before the ride that it would work. Stars unlock riders and paint (`RIDERS`, `PAINTS`). Free Build has every piece and no budget, and keeps up to eight coasters (`save.tracks`, `save.slot`); each saves by itself as it's built.

### Saves and hooks

- **Who am I?** Each player has their own save in `localStorage` (`screamliner.players`, `screamliner.v1.<id>`), and every read and write is in try/catch. `?test` uses `screamliner.test.*`.
- `?debug` or `?test` exposes `window.__sl` (`setSeq('liftx2 st dn2x2')`, `pump(ms)`, the current screen, build and ride). `?test` also runs rides at 6× speed. `&freeze` stops the frame loop.

## Tests

- `e2e/jobs.mjs` (no browser): every job has a known answer that passes, every bonus star is reachable, and the lessons are true in the physics (a coasting hill as tall as the drop gets stuck, a 20 ft drop can't make the loop, a slow train doesn't clear a Fire Jump, a lift start gets caught by the Gobbler, a 60 ft drop makes the loop in air and not in water). It also checks share codes and that an upside-down rider in a Twister stays above the ground.
- `e2e/play.mjs`: clicks through the whole game at 1920×1080 and the first job at 1366×768. Adds a player, builds job 1 by clicking and job 2 by keyboard, rides every job, checks a stuck train explains itself, flops in Free Build, switches camera views, reloads, deletes the player. It fails on any console error or any button outside the window. Screenshots land in `shots/`.
