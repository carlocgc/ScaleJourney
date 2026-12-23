// Drives headless Edge or Chrome over the DevTools protocol to take stills of the film.
// node tools/shoot.mjs --out dir [--ids a,b | --all | --mid | --t 1,2] [--w 1920 --h 1080] [--q "fast=1"] [--perf] [--run file.js] [--eval expr]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openBrowser } from './browser.mjs';

const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map(s => { const [k, ...v] = s.trim().split(' '); return [k, v.join(' ') || true]; }));
const W = +(args.w ?? 1920), H = +(args.h ?? 1080), port = +(args.port ?? 8080);
const { send, run, sleep, errors, close } = await openBrowser(W, H);
try {
  const t0 = Date.now(); await send('Page.navigate', { url: `http://localhost:${port}/?still=1&${args.q ?? 'fast=1'}` });
  for (let i = 0; ; i++) { await sleep(200); if (await run('!!window.journeyReady', false).catch(() => false)) break; if (i > 600 || await run(`!document.getElementById('fatal')?.hidden`, false).catch(() => false)) throw new Error('page did not become ready'); }
  console.log(`ready in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  await sleep(2400); // let the title fade
  const stops = await run('journey.J.stops.map(s=>({id:s.id,t:s.t}))'), out = args.out ?? 'shots'; mkdirSync(out, { recursive: true });
  let list = [];
  if (args.ids) list = args.ids.split(',').map(x => { const [n, off] = x.split('@'); return { name: x.replace('@', '_'), t: stops.find(s => s.id === n).t + (+off || 0) }; });
  if (args.t) list = args.t.split(',').map(t => ({ name: `t${t}`, t: +t }));
  if (args.all) list.push(...stops.map((s, i) => ({ name: `${String(i).padStart(2, '0')}_${s.id}`, t: s.t })));
  if (args.mid) list.push(...stops.slice(1).map((s, i) => ({ name: `${String(i).padStart(2, '0')}m_${stops[i].id}-${s.id}`, t: (s.t + stops[i].t) / 2 })));
  if (args.run) console.log(JSON.stringify(await run(readFileSync(args.run, 'utf8'))).replaceAll('],[', '],\n['));
  if (args.eval) console.log(JSON.stringify(await run(args.eval), null, 1));
  if (args.perf) { // GPU-complete frame time: draw, then force the queue to finish by reading one pixel
    const r = await run(`(async()=>{const g=journey.pipe.renderer.getContext(),p=new Uint8Array(4),out=[];const S=journey.J.stops;const pts=[];S.forEach((s,i)=>{pts.push([s.id,s.t]);if(S[i+1])pts.push([s.id+' > '+S[i+1].id,(s.t+S[i+1].t)/2])});
      for(const [n,t] of pts){for(let k=0;k<3;k++)journey.still(t+k/60);g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,p);const a=performance.now();for(let k=0;k<12;k++)journey.still(t+k/60);g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,p);out.push([n,(performance.now()-a)/12]);}return out})()`);
    r.sort((a, b) => b[1] - a[1]); console.log('mean', (r.reduce((s, x) => s + x[1], 0) / r.length).toFixed(2), 'ms; slowest:'); for (const [n, ms] of r.slice(0, 14)) console.log(ms.toFixed(1).padStart(6), n);
  }
  for (const s of list) {
    await run(`journey.still(${s.t}-0.6);journey.still(${s.t})`); await sleep(+(args.wait ?? 650));
    const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 }); writeFileSync(join(out, `${s.name}.jpg`), Buffer.from(data, 'base64'));
  }
  console.log(`${list.length} stills in ${out}`); console.log(errors.length ? 'CONSOLE:\n' + [...new Set(errors)].slice(0, 12).join('\n---\n') : 'console clean');
} catch (e) { console.log('FAILED', e.message, '\n' + [...new Set(errors)].slice(0, 6).join('\n---\n')); process.exitCode = 1;
} finally { await close(); process.exit(); }
