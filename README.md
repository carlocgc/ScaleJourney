# The Scale of Everything

One unbroken zoom from a quark to the observable universe, at true scale. A six-minute film you can pause and explore, running live in your browser.

**[Watch it here](https://carlocgc.github.io/ScaleJourney/)** (about 65 MB to download on a computer, 30 MB on a phone or tablet)

[![A person leaning on a block of the Great Pyramid](docs/images/person.jpg)](https://carlocgc.github.io/ScaleJourney/)

The view starts smaller than a proton and widens by about 45 powers of ten without a cut. On the way it passes 77 objects. Each one is drawn at its real size, so you see it arrive, fill the view and shrink to a speck beside something larger.

| | |
|---|---|
| ![Haemoglobin beside a strand of DNA](docs/images/haemoglobin.jpg) | ![A skin cell and red blood cells](docs/images/skincell.jpg) |
| ![A honeybee and an ant on the back of a hand](docs/images/honeybee.jpg) | ![Saturn's rings above Jupiter and Proxima Centauri](docs/images/saturnrings.jpg) |
| ![Betelgeuse with the orbits it would swallow](docs/images/betelgeuse.jpg) | ![The Pillars of Creation beside the Oort cloud](docs/images/pillars.jpg) |
| ![The Milky Way and the Large Magellanic Cloud](docs/images/milkyway.jpg) | ![The observable universe](docs/images/universe.jpg) |

## Controls

| Input | Does |
|---|---|
| Space | pause and play |
| Left, right | previous and next object |
| Scroll, or drag the timeline | move through the film in both directions |
| Drag the picture | look around |
| Sources | every source, credit and licence, and what is real or invented |

On a phone or tablet: tap to pause, swipe up or down to travel, pinch to zoom, and drag sideways to look around.

## Phones and tablets

Touch devices get a lighter build of the same film: smaller pictures, simpler models, fewer particles and cheaper lighting. Sizes, text and timing are the same. It starts at a modest resolution, then raises or lowers it to suit the device.

The choice is automatic. Add `?quality=lite` or `?quality=full` to the address to override it, for example on a laptop with weak graphics.

## How honest is it?

- **Scale is never cheated.** On screen, an object is always its real size divided by the width of the view. A test checks this through the real camera.
- **Every size has a source.** Comparisons such as "109 Earths across" are calculated from the data, not typed. Each object is tagged measured, estimated, upper limit or disputed.
- **Real data where it exists.** That includes NASA maps, Hubble and ESO photographs, protein structures, star catalogues and galaxy surveys.
- **Invented parts are labelled.** Nothing smaller than a wave of light has a colour, nobody has seen the Milky Way from outside, and nebula photographs have no depth. The Sources panel says what was made up.

## Run it yourself

    git clone https://github.com/carlocgc/ScaleJourney.git
    cd ScaleJourney
    node serve.mjs

Then open the address it prints, normally http://localhost:8080. It needs Node 18 or newer, or any static file server, and a browser with WebGL 2. There is no build step and nothing to install. Once downloaded, it works offline.

It has only been tested in Chromium browsers, and the phone build only in Chromium's phone emulation. On slower graphics cards it lowers its resolution to stay smooth.

## Tests

    node --test                    # data, units, sources, scale, precision, smoothness

These need the server running, and Edge or Chrome (set `BROWSER_EXE` if yours is somewhere unusual):

    node tools/controls.mjs                                    # plays it and uses every control
    node tools/touch.mjs                                       # the phone build: every gesture, and recovery from a lost GPU
    node tools/shoot.mjs --all --out shots --q ""              # a still of every object; --mid for halfway points
    node tools/shoot.mjs --run tools/pops.js --w 960 --h 540   # finds anything that appears too suddenly
    node tools/shoot.mjs --perf --w 1920 --h 1080 --q ""       # slowest moments

`node tools/overlap.mjs` lists visitors that share the same space. It needs no server.

## How it works

It is plain JavaScript and [three.js](https://threejs.org), which is included. The camera's position is the logarithm of the view width. Positions are kept in metres in double precision and divided by that width every frame, so the graphics card only sees numbers near 1.

- [PLAN.md](PLAN.md): architecture, data format and shot list
- [docs/rendering.md](docs/rendering.md): what was learned building the renderer
- [docs/assets.md](docs/assets.md): how the data files were made

## Licence

The code is [MIT](LICENSE). three.js is MIT too, under [its own notice](vendor/three.LICENSE).

**The images, models and data in `assets/` are not MIT.** They keep the licences of the people who made them, mostly CC BY 4.0, listed in [assets/LICENSES.md](assets/LICENSES.md). If you reuse them, keep the credits. The star catalogue and the map of the oldest light are share-alike.
