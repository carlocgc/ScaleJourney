# How the assets were made

Nothing here is needed to play the film. The scripts in `tools/prep/` turn downloaded open data into the small files in `assets/`. Sources and licences are in `js/credits.js`; download each file from there into a raw folder.

| Script | Makes | Needs |
|---|---|---|
| `textures.py <raw> assets/tex [name …]` | planets, sky, nebulae, satellite tiles | Python with numpy, scipy, pillow, tifffile, imagecodecs |
| `catalogs.py <raw> assets/data [name …]` | stars, galaxies, survey map, flow lines, generated cosmic web, Everest heights | numpy, scipy |
| `atoms.py <raw/pdb> assets/mol` | molecules, and the DNA's path through the nucleus | numpy, scipy |
| `models.py -- <glb folder> assets/models [name …]` | animals, rocket, towers, comet | Blender 5.2 (`blender -b --python …`) |
| `person.py -- <human base meshes .blend> assets/models` | the person, clothes, hand and stone block | Blender 5.2 |

Notes

- Nebula photographs are split in two: a starless picture (`*.webp`) and a list of stars (`*_stars.bin`), so the stars can sit at different depths.
- The Andromeda photograph is unfolded to face-on, then laid back in the galaxy's measured plane.
- The elephant scan is an open shell. `solidify()` fills it on a voxel grid and snaps the result back to the scan. The openvdb grid's background value must be 1.0, not 0, or the result is a box.
- The cosmic web beyond the survey comes from a small particle-mesh gravity simulation. Laniakea's flow lines are integrated from the pull of 2MRS galaxies. Both are illustrative.
- Atoms are 8 bytes each: position in 0.001 nm, occlusion, element and group.
