# Skyhook Express — a seaplane cargo run

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/Yalo-z/skyhook-express-flight/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/Yalo-z/skyhook-express-flight/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

One red seaplane, a harbour full of balloon crates, and ninety seconds
on the contract clock. Fly the chase view over a miniature
Mediterranean — white harbour towns, a lighthouse, thunderheads on the
horizon — and hook crates onto your tow chain. Every crate raises the
drop multiplier, so greed pays: a full chain whip-dropped dead-centre
into the harbour ring is worth a fortune, if a thunderhead doesn't
snap the chain first.

## How to play

- **Bank / climb**: arrow keys or A/D + W/S. The mouse steers too.
- **SHIFT** boost, **SPACE** (or click) whip-drops the whole chain
  along the gold preview arc into the drop ring.
- Thread a **gold gate** for +150 and a whip charge. Skim below
  60 ft or ride a glowing **air current** to charge the
  whip; a charged, well-aimed drop scores far more.
- **Thunderheads** snap two crates off the chain. Chain holds six.
- When the contract clock runs out you grease her onto **Runway 09**
  (PAPI lights and all) and get your stamped flight log.
- **R** restart, **M** mute. Synthesized WebAudio, a screen-reader
  status line, zero assets, zero network: open `game/index.html` in a
  desktop browser and fly. `?shot=play|title|whip|log&seed=7` shows
  deterministic showcase states of the real game.

## Design notes

The whole scene is one canvas painter: gradient sky and sun-glitter
sea, projected islands with terraces, pine dots, lit harbour towns and
a sweeping lighthouse, then the aircraft itself — high wing with
roundels and nav lights, twin fins, floats, spinning prop disc,
wingtip vortices, sunset rim light — towing its balloon-crate chain
on a swaying rope, through gold gates over a perspective-laned sea
with foreground headlands cropping the frame corners.
Instruments are flown, not decorative: heading tape, speed and
altitude tapes, attitude ball, compass card, RPM, hook load and
contract timer all read the same flight state the physics integrates,
and the drop arc previews where the chain will land. Screenshots are
deterministic states of the real game, rendered by its own drawing
code.

MIT licensed; see `LICENSE`.
