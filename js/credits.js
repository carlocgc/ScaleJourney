// The Sources panel. Object sources come from data.js; this file lists where pictures, shapes and catalogues came from.
export const LICENCES = {
  'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/', 'CC BY-SA 4.0': 'https://creativecommons.org/licenses/by-sa/4.0/', 'CC BY-SA 3.0 IGO': 'https://creativecommons.org/licenses/by-sa/3.0/igo/', CC0: 'https://creativecommons.org/publicdomain/zero/1.0/',
};
const CC = 'CC BY 4.0', SK = 'https://sketchfab.com/3d-models/';

export const CREDITS = [
  ['Photographs and maps', [
    ['Earth by day: Blue Marble Next Generation, and by night: Black Marble', 'NASA Earth Observatory', 'https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/', 'public domain'],
    ['Clouds and Saturn’s globe', 'Solar System Scope', 'https://www.solarsystemscope.com/textures/', CC],
    ['Nile Delta and Giza from orbit: Sentinel-2 cloudless 2016', 'EOxCloudless by EOX IT Services GmbH, contains modified Copernicus Sentinel data 2016', 'https://cloudless.eox.at', CC],
    ['The Moon: colour and height', 'NASA SVS, LRO LROC and LOLA teams', 'https://svs.gsfc.nasa.gov/4720', 'public domain'],
    ['Ceres: global mosaic and height model', 'NASA/JPL-Caltech/UCLA/MPS/DLR/IDA, Dawn', 'https://astrogeology.usgs.gov/search/map/ceres_dawn_fc_hamo_dtm_137m', 'public domain'],
    ['Jupiter: Cassini map PIA07782', 'NASA/JPL/Space Science Institute', 'https://photojournal.jpl.nasa.gov/catalog/PIA07782', 'public domain'],
    ['The sky behind the Solar System: Deep Star Maps 2020', 'NASA SVS, Gaia DR2: ESA/Gaia/DPAC', 'https://svs.gsfc.nasa.gov/4851', 'public domain'],
    ['Pillars of Creation, heic1501a', 'NASA, ESA and the Hubble Heritage Team (STScI/AURA)', 'https://esahubble.org/images/heic1501a/', CC],
    ['Crab Nebula, heic0515a', 'NASA, ESA and Allison Loll/Jeff Hester (Arizona State University); Davide De Martin (ESA/Hubble)', 'https://esahubble.org/images/heic0515a/', CC],
    ['Orion Nebula, eso1723a', 'ESO/G. Beccari', 'https://www.eso.org/public/images/eso1723a/', CC],
    ['Tarantula Nebula, eso0650a', 'ESO/R. Fosbury (ST-ECF)', 'https://www.eso.org/public/images/eso0650a/', CC],
    ['Large Magellanic Cloud, eso1914a', 'ESO/VMC Survey', 'https://www.eso.org/public/images/eso1914a/', CC],
    ['Andromeda, noao-m31lgs', 'Local Group Survey Team and T.A. Rector (University of Alaska Anchorage)/NOIRLab/NSF/AURA', 'https://noirlab.edu/public/images/noao-m31lgs_ubvIha/', CC],
    ['Cosmic microwave background', 'ESA and the Planck Collaboration', 'https://www.esa.int/ESA_Multimedia/Images/2013/03/Planck_CMB', 'CC BY-SA 3.0 IGO'],
    ['Heights of Everest and Giza: Terrain Tiles', 'Mapzen, on AWS Open Data; SRTM and GMTED2010 data courtesy of the U.S. Geological Survey', 'https://registry.opendata.aws/terrain-tiles/', 'public domain'],
  ], 'All were resized, cropped and re-coloured to fit the film’s light. The nebulae had their stars separated and were given depth. Andromeda was unfolded to face-on.'],
  ['Catalogues', [
    ['Stars within 10 parsecs and beyond: HYG v4.1', 'David Nash', 'https://codeberg.org/astronexus/hyg', 'CC BY-SA 4.0'],
    ['Local Group galaxies: Local Volume Database v1.1.3', 'Andrew B. Pace', 'https://github.com/apace7/local_volume_database', 'CC0'],
    ['Nearby galaxies, and the flow lines computed from them: 2MASS Redshift Survey', 'Huchra et al. 2012, via HEASARC', 'https://heasarc.gsfc.nasa.gov/w3browse/galaxy-catalog/twomassrsc.html', 'open data'],
    ['The cosmic web: SDSS Data Release 18', 'Sloan Digital Sky Survey', 'https://www.sdss.org/dr18/', 'public domain'],
    ['Asteroids and planets: Small-Body Database and approximate positions', 'NASA/JPL', 'https://ssd.jpl.nasa.gov', 'public domain'],
  ]],
  ['Molecules (Protein Data Bank, CC0)', [
    ['DNA 1BNA', 'Drew et al. 1981', 'https://www.rcsb.org/structure/1BNA'], ['Haemoglobin 1A3N', 'Tame and Vallone 2000', 'https://www.rcsb.org/structure/1A3N'],
    ['Nucleosome 1KX5', 'Davey et al. 2002', 'https://www.rcsb.org/structure/1KX5'], ['Human ribosome 4UG0', 'Khatter et al. 2015', 'https://www.rcsb.org/structure/4UG0'],
    ['Coronavirus spike 6VXX', 'Walls et al. 2020', 'https://www.rcsb.org/structure/6VXX'], ['Phage T4 capsid 5VF3', 'Chen et al. 2017', 'https://www.rcsb.org/structure/5VF3'],
  ]],
  ['Shapes', [
    ['Person: Human Base Meshes 1.4.1, posed and dressed for this film', 'Blender Studio', 'https://www.blender.org/download/demo-files/', 'CC0'],
    ['Tardigrade, SEM microphotogrammetry', 'ijdonnelly11', SK + '36b0b9e17f4e413c98af4145ef91b9d6', CC], ['Ant Textured High poly', 'Ret.ouchs', SK + 'd8d265db0cb74baa95cfb6f28252d5cb', CC],
    ['Bee', 'The Vaudeville Horror Show', SK + '4e95b018d61b4c788524d4aabe8c5f5c', CC], ['Elephant in the Rotunda', 'Abby Gancz', SK + '26ee59c981964681bf9f4e5eae2a3a26', CC],
    ['Blue Whale', 'Bohdan Lvov', SK + '1f4421bd151c49df87ff797c252c19d9', CC], ['Saturn V', 'Batu.cagan', SK + '81b814e26cdb437f8931856ddbb8da0f', CC],
    ['Eiffel Tower', 'Johnson Martin', SK + '6830e60d2c1048f2a33e92679664f652', CC], ['Burj Khalifa', 'SDC PERFORMANCE™️', SK + 'c1d6f5884c9c4a56b8d8f9c5555f1902', CC],
    ['Comet 67P, from Rosetta’s shape model', 'Bruno (Tortillon)', SK + '593cdd9d19c44c93ac774c13392969b9', CC],
  ], 'All were resized to real measurements, simplified and given new surfaces.'],
  ['Software and type', [
    ['three.js r188', 'three.js authors', 'https://threejs.org', 'MIT'], ['Marcellus', 'Astigmatic', 'https://fonts.google.com/specimen/Marcellus', 'OFL 1.1'], ['Alegreya Sans', 'Juan Pablo del Peral, Huerta Tipográfica', 'https://fonts.google.com/specimen/Alegreya+Sans', 'OFL 1.1'],
  ]],
];

export const ILLUSTRATIVE = [
  ['Below visible light', 'Nothing here has a colour. Electron clouds follow the real orbital densities and molecules use measured structures. The gluon field, the insides of nucleons, and every colour are invented.'],
  ['Inside the skin', 'A drawing of a stained slide, cut open so the camera can pass. The packing of DNA in the nucleus is one plausible arrangement. The virus’s spikes are a real structure placed at random. The phage’s tail, the bacterium, the blood cells, the hair and the egg are modelled from published dimensions.'],
  ['Animals, person, machines', 'Shapes are scans or models scaled to real sizes. Surfaces are painted for this film.'],
  ['Desert and mountain', 'Satellite photographs and real heights, with invented detail below what a satellite sees. Everest’s rock and snow are painted.'],
  ['Stars', 'Sizes and temperatures are measured. Surfaces are generated: only a few of these stars have ever been seen as more than a point.'],
  ['The Sun beside us', 'Turned 21° from its true direction so that it composes with the Moon’s orbit. Its size is true; its distance here is not.'],
  ['Neutron star and black holes', 'The bending of light is computed. The glowing gas, the field lines and the surface are invented.'],
  ['Heliosphere and Oort cloud', 'Shapes are models. The Oort cloud has never been observed directly.'],
  ['Nebulae', 'Real photographs in enhanced colour. Their depth, and the ragged edges beyond the picture, are invented.'],
  ['The Milky Way from outside', 'Nobody has seen it. This is painted from maps of its arms and bar.'],
  ['Andromeda', 'A real photograph, turned to the galaxy’s true tilt, with finer dust and stars added.'],
  ['The largest scales', 'Nearby galaxies and the survey map are real positions. Beyond them the web is generated to the statistics of standard cosmology. Laniakea’s flow lines were calculated for this film from a galaxy survey, not the published reconstruction.'],
];

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const licence = l => LICENCES[l] ? link(l, LICENCES[l]) : esc(l);
const link = (text, url) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>`;

export function creditsHTML(objects) {
  const list = rows => `<ul>${rows.join('')}</ul>`;
  return `<h2>Sources</h2>
<h3>What is real and what is drawn</h3>${list(ILLUSTRATIVE.map(([a, b]) => `<li><b>${esc(a)}.</b> ${esc(b)}</li>`))}
${CREDITS.map(([title, rows, note]) => `<h3>${esc(title)}</h3>${note ? `<p>${esc(note)}</p>` : ''}${list(rows.map(([what, who, url, lic]) => `<li>${link(what, url)}, ${esc(who)}${lic ? `, ${licence(lic)}` : ''}</li>`))}`).join('')}
<h3>Sizes and facts</h3>${list(objects.map(o => `<li><b>${esc(o.name)}</b>: ${[o.src, ...(o.more ?? [])].map(([t, u]) => link(t, u)).join('; ')}</li>`))}`;
}

/** The same credits as a file, for the repository: node tools/credits.mjs */
export function creditsMarkdown() {
  const a = (t, u) => `[${t}](${u})`;
  return `# Licences of the files in this folder

The MIT licence in the root of the repository covers the code, not these files. Each keeps the licence of its source, listed here. This list is made from \`js/credits.js\`.

- **Share-alike:** \`data/stars.bin.gz\` and \`data/nearstars.json\` come from HYG and stay ${a('CC BY-SA 4.0', LICENCES['CC BY-SA 4.0'])}. \`tex/cmb.webp\` comes from Planck and stays ${a('CC BY-SA 3.0 IGO', LICENCES['CC BY-SA 3.0 IGO'])}.
- **Made for this film:** \`data/web.bin.gz\` and \`data/flow.bin.gz\` were computed here and are MIT.
- **Lighter copies:** the files in \`lite/\` are smaller versions of the ones with the same name, made for phones: pictures resized, models simplified, the galaxy survey thinned. They keep the same licences.
- **Fonts:** the licence texts are in \`fonts/\`.
${CREDITS.map(([title, rows, note]) => `
## ${title}

${note ? note + '\n\n' : ''}${rows.map(([what, who, url, lic]) => `- ${a(what, url)}, ${who}${lic ? `, ${LICENCES[lic] ? a(lic, LICENCES[lic]) : lic}` : ''}`).join('\n')}
`).join('')}`;
}
