// Tries every gesture of the phone build with real touch events in headless Edge or Chrome. node tools/touch.mjs [port]
import { openBrowser } from './browser.mjs';

const port = +(process.argv[2] ?? 8080), W = 390, H = 844, { send, run, sleep, errors, close } = await openBrowser(W, H); let bad = 0;
const check = (name, ok, note = '') => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${note !== '' ? ` (${note})` : ''}`); };
const fingers = (type, ...p) => send('Input.dispatchTouchEvent', { type, touchPoints: p.map(([x, y], id) => ({ x, y, id })) });
const drag = async (from, to, steps = 12, hold = 0) => { await fingers('touchStart', from); for (let i = 1; i <= steps; i++) { await fingers('touchMove', from.map((v, k) => v + (to[k] - v) * i / steps)); await sleep(16); } await sleep(hold); await fingers('touchEnd'); };
const tap = async (x, y) => { await fingers('touchStart', [x, y]); await sleep(60); await fingers('touchEnd'); await sleep(120); };
const centre = async s => JSON.parse(await run(`(() => { const r = document.querySelector('${s}').getBoundingClientRect(); return JSON.stringify([r.x + r.width / 2, r.y + r.height / 2]); })()`));
const film = k => run(`journey.film.${k}`), t = () => film('t'), ready = async () => { for (let i = 0; !(await run('!!window.journeyReady', false).catch(() => false)); i++) { if (i > 200) throw Error('never ready'); await sleep(200); } };
try {
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 3, mobile: true }); await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.navigate', { url: `http://localhost:${port}/` }); await ready();
  check('a touch screen gets the light build', await run(`document.documentElement.classList.contains('lite')`) && await run(`performance.getEntriesByType('resource').some(e => /assets.lite.models/.test(e.name)) && !performance.getEntriesByType('resource').some(e => /assets.models/.test(e.name))`));
  let a = await t(); await sleep(1500); check('plays by itself', await t() - a > 0.8, (await t() - a).toFixed(2) + ' s');
  await tap(200, 250); check('a tap pauses', !(await film('playing'))); a = await t(); await sleep(4500); check('and it stays paused, with the controls in sight', Math.abs(await t() - a) < 0.01 && +(await run(`getComputedStyle(document.getElementById('controls')).opacity`)) > 0.9);
  await run('journey.film.goal = 150'); await sleep(2500);
  a = await t(); await drag([200, 420], [200, 220], 12, 300); await sleep(900); let d = await t() - a; check('swiping up travels outwards', d > 4 && d < 7, d.toFixed(2) + ' s');
  a = await t(); await drag([200, 220], [200, 420], 12, 300); await sleep(900); d = await t() - a; check('swiping down travels back', d < -4 && d > -7, d.toFixed(2) + ' s');
  a = await t(); await drag([200, 420], [200, 320], 5); await sleep(1500); d = await t() - a; check('a flick carries on', d > 3.2, d.toFixed(2) + ' s');
  a = await t(); await drag([120, 260], [240, 264]); d = await film('yaw'); check('a sideways drag looks around and stays in place', Math.abs(d) > 5 && Math.abs(await t() - a) < 0.05, d.toFixed(1) + ' degrees');
  a = await run('journey.J.pose(journey.film.t).L'); await fingers('touchStart', [170, 300], [230, 300]); for (let i = 1; i <= 12; i++) { await fingers('touchMove', [170 - i * 5, 300], [230 + i * 5, 300]); await sleep(16); } await sleep(900); d = await run('journey.J.pose(journey.film.t).L') - a; await fingers('touchEnd'); check('spreading two fingers three times apart zooms in three times', Math.abs(d + Math.log10(3)) < 0.03, (10 ** -d).toFixed(2) + ' times');
  check('the page itself neither scrolled nor zoomed', await run('scrollY === 0 && visualViewport.scale === 1'));
  a = await t(); await tap(...await centre('#next')); await sleep(1800); check('the next button works', await t() > a + 0.5); a = await t(); await tap(...await centre('#prev')); await sleep(1800); check('the previous button works', await t() < a - 0.5);
  const r = JSON.parse(await run(`(() => { const r = document.getElementById('track').getBoundingClientRect(); return JSON.stringify([r.left, r.width, r.top + r.height / 2]); })()`)); await drag([r[0] + r[1] * .2, r[2]], [r[0] + r[1] * .75, r[2]], 14, 200); await sleep(1200); d = await t() / await run('journey.J.duration'); check('dragging the timeline scrubs', Math.abs(d - .75) < 0.02, d.toFixed(3));
  await tap(...await centre('#play')); check('the play button resumes', await film('playing'));
  await tap(...await centre('#credits-open')); await sleep(900); check('the sources open and pause the film', await run(`document.getElementById('credits').open`) && !(await film('playing'))); await run(`document.getElementById('credits').close()`);
  await run('journey.film.goal = 200'); await sleep(2500); a = await t(); errors.length && console.log(errors.slice(0, 3)); const clean = !errors.length;
  await run(`window.old = 1; journey.pipe.renderer.getContext().getExtension('WEBGL_lose_context').loseContext()`); await sleep(1500); await ready(); check('when the phone takes the GPU away, it returns to the same moment', !(await run('window.old')) && Math.abs(await t() - a) < 4, `${a.toFixed(1)} s then ${(await t()).toFixed(1)} s`);
  await send('Emulation.setDeviceMetricsOverride', { width: H, height: W, deviceScaleFactor: 3, mobile: true }); await sleep(700); check('turning the phone redraws for the new shape', Math.abs(await run('journey.pipe.w / journey.pipe.h') - H / W) < 0.02);
  check('the console stayed clean', clean, clean ? '' : 'see above');
} finally { await close(); }
console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad ? 1 : 0);
