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
- When the camera is inside a volume, its card must fill the screen, or its edge sweeps across the picture.
- An early `return` in a GLSL function gives a D3D "uninitialized variable" warning.

**Finding faults.** Stills at every stop and midpoint missed three faults: the pyramid appearing at once, an electron cloud jumping in brightness, and a hard edge crossing the proton. `tools/pops.js` found all three by comparing neighbouring frames in small blocks. What it still lists are real objects entering quickly.
