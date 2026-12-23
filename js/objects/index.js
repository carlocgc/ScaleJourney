// Stages, in route order. Each module exports build(ctx) and registers its actors.
const stage = f => async () => await import(f);
export const STAGES = {
  back: stage('./back.js'),
  quantum: stage('./quantum.js'),
  molecules: stage('./molecules.js'),
  skin: stage('./skin.js'),
  life: stage('./life.js'),
  giza: stage('./giza.js'),
  worlds: stage('./worlds.js'),
  holes: stage('./holes.js'),
  deep: stage('./deep.js'),
};
