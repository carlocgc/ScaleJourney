// One film, two builds. Phones and tablets get lighter files and cheaper settings; the choice is made once, at start.
// ?quality=lite or ?quality=full overrides it.
const asked = new URLSearchParams(globalThis.location?.search).get('quality');
export const LITE = asked ? asked === 'lite' : !!globalThis.matchMedia?.('(pointer: coarse)').matches; // the main pointer is a finger

/** The value for this build. Sits beside every setting that differs, so both can be read in one place. */
export const pick = (full, lite) => LITE ? lite : full;

/** Files with a lighter copy in assets/lite, made by tools/prep/lite_models.py and lite_data.py. */
export const LIGHTER = /^(models\/\w+\.mesh\.gz|tex\/(?!saturn_ring)\w+\.webp|data\/survey\.bin\.gz)$/;
export const asset = path => new URL(`../assets/${LITE && LIGHTER.test(path) ? 'lite/' : ''}${path}`, import.meta.url).href;

/** Pixels per CSS pixel. Phones have far more screen than they can shade, so the lite build is held to about a million in all. */
export const density = (w, h, dpr) => LITE ? Math.min(dpr, 2, Math.sqrt(1.1e6 / (w * h))) : Math.min(dpr, 1.5);

/** How far, in CSS pixels, to raise the picture above the middle. A phone held upright has its words below the subject. */
export const lift = (w, h) => LITE && h > w && w < 600 ? Math.min(145, h * 0.24) : 0;
