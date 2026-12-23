// Writes assets/LICENSES.md from js/credits.js. node tools/credits.mjs
import { writeFileSync } from 'node:fs';
import { creditsMarkdown } from '../js/credits.js';
writeFileSync(new URL('../assets/LICENSES.md', import.meta.url), creditsMarkdown());
