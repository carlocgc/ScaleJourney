# What was learned building the renderer

**Precision.** All positions are JavaScript doubles in metres. Each frame, position = (object − camera) / view width, so the GPU only sees numbers near 1. A test proves the rounding is under 1/50 of a pixel at every scale.

**Speed (measured on ANGLE / Direct3D 11)**
- In ray-marching loops, `break` and `continue` cost far more than they save. The Pillars went from 6.7 ms with a plain loop to 26 ms with an early exit. Change the number of steps with a uniform instead.
- A volume with zero brightness still costs a full-screen march. Set `visible = false`.
- Soft gas is drawn at half size, photographs at full size. They have separate scenes (`vol`, `volSharp`) because one sharp nebula used to force the whole Milky Way to full size.
- Atoms write `gl_FragDepth`, which turns off early depth rejection. `EXT_conservative_depth` brings it back if each card touches the front of its sphere. This needs a raw GLSL 3 shader, because the `#extension` line must come first.
- `render/governor.js` reads the GPU timer and lowers the resolution when a frame needs more than 13.5 ms.

**Traps**
- The noise texture repeats every 1 unit. On flat surfaces use the slanted lookups `tq` and `tql`, or the repeat shows as a grid. On rings, low noise frequencies only, or the edge looks like a cog.
- One NaN pixel becomes a black rectangle after bloom. Clamp the inputs of `pow` and `dot`.
- Transparent objects draw after solid ones. Anything that belongs behind a solid object goes in the `back` scene.
- Multisampling reads shading inputs a little outside a triangle's edge, where a 0 to 1 value can be negative. Thin hairs then give negative light, which the blur spreads into dark dots. `surface()` clamps its inputs.
- When the camera is inside a volume, its card must fill the screen, or its edge sweeps across the picture.
- An early `return` in a GLSL function gives a D3D "uninitialized variable" warning.

**Finding faults.** Stills at every stop and midpoint missed three faults: the pyramid appearing at once, an electron cloud jumping in brightness, and a hard edge crossing the proton. `tools/pops.js` found all three by comparing neighbouring frames in small blocks. What it still lists are real objects entering quickly.

**Phones**
- The full film needs about 1.5 GB of GPU memory and draws up to 8.6 million triangles a frame. A phone closes the tab. The light build peaks at about 0.38 GB and 2.2 million.
- `js/quality.js` decides once, at start. `pick(full, lite)` sits beside each value that differs, so the desktop values can be read, and stay, where they were.
- Many phones cannot filter 32-bit float textures or read back 32-bit float targets, and few have a GPU timer. The light build uses half floats, packs one height into two 8-bit channels, and judges speed by the time between frames.
- `getInternalformatParameter(…, SAMPLES)` lists sample counts from high to low, and returns null until `EXT_color_buffer_float` or `EXT_color_buffer_half_float` is on. Taking the last one gives 1 sample: no smoothing, and anything using `alphaToCoverage` breaks. Without multisampling, `material()` dithers instead.
- The first frame counts. Drawn at full size before the guard steps in, it set the memory peak.
- Sub-pixel atoms cost as much as visible ones. Clouds are shuffled once, then only the first part is drawn, each atom enlarged to cover the same area (`share()` in `render/atoms.js`). Distant DNA grows in from nothing as the view widens; switching it on by distance popped. Run `tools/pops.js` with `--q "quality=lite"` after changing either.
- Held upright, the picture is raised by drawing a taller one and letting its top run off the screen, behind a scissor. The width of the view is untouched, so sizes stay true.
- Phones take the GPU away from background tabs. `survive()` in `js/touch.js` reloads at the same moment, and gives up after three tries.
