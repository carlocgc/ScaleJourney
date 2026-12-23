# How the assets were made

Nothing here is needed to play the film. The scripts in `tools/prep/` turn downloaded open data into the small files in `assets/`. Sources and licences are in `js/credits.js`; download each file from there into a raw folder.

| Script | Makes | Needs |
|---|---|---|
| `textures.py <raw> assets/tex [name …]` | planets, sky, nebulae, satellite tiles | Python with numpy, scipy, pillow, tifffile, imagecodecs |
| `catalogs.py <raw> assets/data [name …]` | stars, galaxies, survey map, flow lines, generated cosmic web, Everest heights | numpy, scipy |
| `atoms.py <raw/pdb> assets/mol` | molecules, and the DNA's path through the nucleus | numpy, scipy |
| `models.py -- <glb folder> assets/models [name …]` | animals, rocket, towers, comet | Blender 5.2 (`blender -b --python …`) |
| `person.py -- <human base meshes .blend> assets/models` | the person, clothes, hand and stone block | Blender 5.2 |
| `lite_models.py -- assets/models assets/lite/models [name …]` | lighter models for phones | Blender 5.2 |
| `lite_data.py assets assets/lite` | smaller pictures and a thinned survey for phones | numpy, pillow |

Notes

- Nebula photographs are split in two: a starless picture (`*.webp`) and a list of stars (`*_stars.bin`), so the stars can sit at different depths.
- The Andromeda photograph is unfolded to face-on, then laid back in the galaxy's measured plane.
- The elephant scan is an open shell. `solidify()` fills it on a voxel grid and snaps the result back to the scan. The openvdb grid's background value must be 1.0, not 0, or the result is a box.
- The cosmic web beyond the survey comes from a small particle-mesh gravity simulation. Laniakea's flow lines are integrated from the pull of 2MRS galaxies. Both are illustrative.
- Atoms are 8 bytes each: position in 0.001 nm, occlusion, element and group.
- Lighter models: Blender's edge collapse suits smooth, closed shapes. It twisted the Saturn V and speckled the ant, which are made of touching shells, so their corners are snapped to a fine grid instead. The bee's 63,000 hairs are separate parts, so one in five is kept whole and thickened, the wings are kept as they are, and only the body is simplified. Compare a still of each with the full one after any change.
