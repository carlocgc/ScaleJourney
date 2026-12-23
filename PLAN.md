# Scale Journey: plan

A 6-minute real-time zoom from a quark (1e-18 m) to the observable universe (1e27 m).
Static folder, Three.js r188 vendored, no build step. Start: `node serve.mjs`.

## Architecture

| File | Role |
|---|---|
| `js/engine.js` | Pure maths, no Three.js, runs in Node. Timeline `t <-> L`, camera pose, object placement, projection. |
| `js/data.js` | Every object: size, range, mass, tag, facts, sources. SI units only. |
| `js/shots.js` | Direction: framing, placement, dwell, camera orientation, light mood per object. |
| `js/astro.js` | Sky frame at Giza on the film's date: Sun, planets, RA/Dec to world. |
| `js/main.js` | Boot, frame loop, input. |
| `js/ui.js` | Info panel, HUD, markers, timeline. |
| `js/render/` | HDR pipeline (gas at half resolution, depth of field, bloom, tone map), shader library, noise, resolution guard. |
| `js/credits.js` | Credits, licences, and what is real or invented. Shown by the Sources button. |
| `js/objects/*.js` | One module per regime. Each exports `build(ctx)` returning actors. |
| `assets/` | Processed open data. `tools/` holds the scripts that made it. |
| `test/` | `node --test` |

### The zoom
- `L = log10(view width in metres)`. `dt/dL` is a sum of a cruise term and one smooth bump per
  object, so the camera eases near each object and its speed never reaches zero.
- World origin is the quark. World axes are local to Giza: x east, y up, z south. All positions are doubles in metres.
- Each frame, for every actor near the current scale: `position = (P - C) / W`, `scale = unit / W`.
  The GPU only ever sees numbers near 1.
- The subject's centre sits on the focal plane, where screen fraction = size / view width.
- Visitors with a real address (planets, stars, nebulae, Andromeda) drift from "side by side"
  to their true position after their shot.

### Data format (`data.js`)
`{ id, name, kind: 'spine'|'visitor'|'place', size, dim, unit, range, mass, tag, look, figs, fact, cmp, src, more }`
- `size`, `range` in metres, `mass` in kg. Display strings and comparisons are computed.
- `tag`: measured, estimated, upper limit, disputed. `look`: real, illustrative, visualisation, enhanced.
- `src: [label, url]` is required on every entry.

## Shot list
Quantum (indigo): quark, proton, carbon nucleus, gold nucleus, *the void*, hydrogen, water, **carbon atom**.
Molecules (teal): C60, DNA, haemoglobin, nucleosome, ribosome, SARS-CoV-2, T4, green light (added: where colour begins).
Life (amber): E. coli, red cell, cell nucleus, skin cell, hair, egg, tardigrade, ant, honeybee, golf ball, hand.
Giza (late sun): **person**, elephant, whale, Saturn V, Great Pyramid, Eiffel, Burj, 67P, Everest, neutron star, Nile Delta.
Worlds (black, one Sun): Ceres, Moon, Sirius B, **Earth**, Neptune, Jupiter, Proxima, Saturn's rings (added), Moon's orbit, Sun.
Giants: Sirius A, Sgr A*, Arcturus, Rigel, Earth's orbit, **Betelgeuse**, VY CMa, Neptune's orbit, heliosphere, M87*, *the void*, Oort cloud.
Interstellar: Proxima's distance, Pillars, Crab, Orion, the 10-parsec stars (added), Omega Centauri, Tarantula, Radcliffe Wave (added), LMC.
Cosmic: **Milky Way**, Andromeda, Local Group, Virgo, Bootes Void (added), Laniakea, Sloan Wall, **cosmic web**, Hercules-Corona Borealis, observable universe (hold).

## Tasks (all done)
- [x] 1. Engine with placeholder shapes; tests prove smoothness and precision from 1e-18 to 1e27 m
- [x] 2. Verified data with sources
- [x] 3. Assets fetched and processed (`docs/assets.md`)
- [x] 4. Quantum, molecules, cells
- [x] 5. Human, Giza, Earth
- [x] 6. Planets, stars, black holes
- [x] 7. Nebulae, galaxies, cosmic web
- [x] 8. Screenshot review of 77 stops and 76 midpoints, and a frame-by-frame check for popping
- [x] 9. Performance, controls check, docs, credits

## Decisions worth knowing
- Film date is 21 December 2026, 12:40 UTC. Planets, Sun and stars are where they are then.
- The Sun beside us is turned 21 degrees from its true direction to clear the text. Its size is true.
- Added to the brief's route: green light, Saturn's rings, the nearest stars, Radcliffe Wave, Bootes Void.
- Where the brief's size differed from the source, the source won. Ranges are shown where sources disagree.

## Not verified
- Speed on a mid-range card. Only measured on a fast one; the resolution guard is there for the rest.
- Safari and Firefox. Only Edge (Chromium) was tested.
- Source pages that refuse automated checks (about 18) were not re-checked for being live.

## Publishing
- Public repository `carlocgc/ScaleJourney`. GitHub Pages serves the root of `main` as it is: https://carlocgc.github.io/ScaleJourney/
- `.nojekyll` stops Pages from processing the files. All paths are relative, so the site works in a sub-folder.
- Code is MIT. Assets keep their own licences: `assets/LICENSES.md`, made by `node tools/credits.mjs`. A test fails if it is out of date.
- Only the 2016 and 2017 EOX satellite layers are CC BY. Later years are non-commercial, so do not swap them in.

## Phone and tablet build
Why: the full film peaks at 1.5 GB of GPU memory and 300 MB of page memory, and draws up to 8.6 million triangles a frame. Phones close the tab.
How: the same page and code. `js/quality.js` decides once at start; `pick(full, lite)` sits beside each value that differs, so the desktop values stay as they were. `?quality=lite` or `?quality=full` overrides the choice.
- [x] 1. `tools/prep/lite_models.py`, `lite_data.py` make `assets/lite/`: maps at half size or less, models at about a fifth of the triangles (rocket and ant snapped to a grid, bee thinned by whole hairs), one survey galaxy in three
- [x] 2. `js/quality.js`: `LITE`, `pick()`, `asset()`. Test: every lite file has a full twin
- [x] 3. Renderer: smaller shadow map, bakes and targets, fewer samples and steps, bitmaps freed after upload
- [x] 4. No reliance on what phones lack: float texture filtering, 32-bit float targets, GPU timers
- [x] 5. Governor for phones: works from frame times, may go up as well as down, aims for 30 to 60 fps
- [x] 6. Touch: tap to pause, swipe to travel, pinch to zoom, screen kept awake, reload in place if the GPU context is lost
- [x] 7. Type and layout for portrait and landscape phones
- Target: under 350 MB of GPU memory, under 25 MB to download, under 1.5 million triangles, desktop stills unchanged
- Measured, in Chromium's phone emulation: 378 MB at the starting size (a little over target), 29 MB to download (from 69), at most 2.2 million triangles and 0.7 million on average (from 8.6 and 2.0). Desktop stills differ from the published ones by no more than two runs of the same version do.
- What is left over target: maps (173 MB), geometry (85 MB) and render targets (120 MB); the largest downloads are the cosmic web map, the bee and the Eiffel Tower. Next to try if real phones struggle: Earth's map at 2048 pixels wide, and compressed textures
- Not done: a run on a real iPhone or Android phone
