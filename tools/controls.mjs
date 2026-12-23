// Plays the film in real time in a headless browser, uses every control with real key and mouse events, and checks what happened.
// node tools/controls.mjs [--w 1920 --h 1080] [--seconds 20]
import { openBrowser } from './browser.mjs';

const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map(s => { const [k, ...v] = s.trim().split(' '); return [k, v.join(' ') || true]; }));
const W = +(args.w ?? 1920), H = +(args.h ?? 1080), { send, run, sleep, errors, close } = await openBrowser(W, H);
let failed = 0; const check = (name, ok, more = '') => { console.log(ok ? 'ok  ' : 'FAIL', name, more); if (!ok) failed++; };
const key = async (code, key = code) => { for (const type of ['rawKeyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: { Space: 32, ArrowLeft: 37, ArrowRight: 39, End: 35, Home: 36 }[code] }); };
const mouse = (type, x, y, o = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...o });
const film = () => run('({t:journey.film.t,playing:journey.film.playing,yaw:journey.film.yaw,idle:document.body.classList.contains("idle"),name:journey.ui.data[journey.J.stops[journey.ui.subject(journey.film.t)].id].name,step:journey.gov.step})');
const stops = () => run('journey.J.stops.map(s=>s.t)');
try {
  await send('Page.navigate', { url: `http://localhost:${args.port ?? 8080}/` });
  for (let i = 0; !(await run('!!window.journeyReady', false).catch(() => false)); i++) { if (i > 300) throw new Error('not ready'); await sleep(200); }
  const S = await stops(), n = +(args.seconds ?? 12); let a = await film(); await sleep(2000); let b = await film();
  check('plays by itself', b.playing && b.t - a.t > 1.7 && b.t - a.t < 2.4, `${(b.t - a.t).toFixed(2)} s of film in 2 s`);
  await key('Space', ' '); a = await film(); await sleep(500); b = await film(); check('Space pauses', !b.playing && Math.abs(b.t - a.t) < 0.05);
  await key('ArrowRight'); await key('ArrowRight'); await sleep(3500); b = await film(); check('right arrow moves two objects on', Math.abs(b.t - S.filter(t => t > a.t + 0.35)[1]) < 0.1, b.name);
  await key('ArrowLeft'); await sleep(3500); let c = await film(); check('left arrow moves back', c.t < b.t && S.some(t => Math.abs(t - c.t) < 0.1), c.name);
  for (let i = 0; i < 6; i++) await mouse('mouseWheel', W / 2, H / 2, { button: 'none', buttons: 0, deltaX: 0, deltaY: 120 }); await sleep(1500); a = await film(); check('scrolling down moves outward', a.t > c.t + 2, `${(a.t - c.t).toFixed(1)} s`);
  for (let i = 0; i < 6; i++) await mouse('mouseWheel', W / 2, H / 2, { button: 'none', buttons: 0, deltaX: 0, deltaY: -120 }); await sleep(1500); b = await film(); check('scrolling up moves inward', b.t < a.t - 2, `${(b.t - a.t).toFixed(1)} s`);
  const r = await run('(()=>{const r=document.getElementById("track").getBoundingClientRect();return [r.left,r.top+r.height/2,r.width]})()'), at = f => r[0] + r[2] * f, D = await run('journey.J.duration');
  await mouse('mousePressed', at(0.2), r[1]); await sleep(300); await mouse('mouseMoved', at(0.6), r[1]); await sleep(1500); a = await film(); await mouse('mouseMoved', at(0.35), r[1]); await sleep(1500); b = await film(); await mouse('mouseReleased', at(0.35), r[1]);
  check('dragging the timeline scrubs both ways', Math.abs(a.t / D - 0.6) < 0.01 && Math.abs(b.t / D - 0.35) < 0.01, `${(a.t / D).toFixed(3)}, ${(b.t / D).toFixed(3)}`);
  await mouse('mousePressed', W / 2, H / 3); await mouse('mouseMoved', W / 2 + 150, H / 3 + 30); await sleep(100); a = await film(); await mouse('mouseReleased', W / 2 + 150, H / 3 + 30); check('dragging the picture looks around', Math.abs(a.yaw) > 5, `${a.yaw.toFixed(0)}°`);
  await key('Space', ' '); await sleep(3400); a = await film(); check('controls fade when idle', a.idle && await run('getComputedStyle(document.getElementById("controls")).opacity') < 0.05); check('the look drifts back while playing', Math.abs(a.yaw) < 2, `${a.yaw.toFixed(1)}°`);
  await mouse('mouseMoved', 300, 300, { button: 'none', buttons: 0 }); await sleep(600); check('and return when the mouse moves', !(await film()).idle);
  const o = await run('(()=>{const r=document.getElementById("credits-open").getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()'); await mouse('mousePressed', ...o); await mouse('mouseReleased', ...o); await sleep(700);
  check('Sources opens', await run('document.getElementById("credits").open && document.querySelectorAll("#credits a").length') > 150); if (args.shot) (await import('node:fs')).writeFileSync(args.shot, Buffer.from((await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 })).data, 'base64'));
  await run('document.getElementById("credits").close()');
  await run('journey.setPlaying(true);journey.film.t=journey.J.duration-3'); await sleep(5000); a = await film(); await sleep(500); check('holds on the last shot', a.t === D && (await film()).t === D, a.name);
  // real-time pace: play spread-out stretches and time every frame
  const heavy = await run('journey.J.stops.find(s=>s.id==="ribosome").t/journey.J.duration');
  for (const f of [0.02, 0.14, heavy, 0.42, 0.55, 0.68, 0.8, 0.93]) {
    const q = await run(`(async()=>{journey.film.goal=null;journey.film.t=${f}*journey.J.duration;journey.setPlaying(true);await new Promise(r=>setTimeout(r,400));const d=[];let p=performance.now();await new Promise(r=>{const e=p+${n * 1000 / 8};const k=t=>{const m=performance.now();d.push(m-p);p=m;m<e?requestAnimationFrame(k):r()};requestAnimationFrame(k)});d.sort((a,b)=>a-b);return {fps:1000*d.length/d.reduce((a,b)=>a+b),p99:d[Math.floor(d.length*.99)],step:journey.gov.step,gpu:journey.gov.ms}})()`);
    check(`smooth at ${(f * 100).toFixed(0)}% of the film`, q.fps > 57, `${q.fps.toFixed(1)} fps, 99% of frames under ${q.p99.toFixed(1)} ms, GPU ${q.gpu?.toFixed(1)} ms a frame, resolution step ${q.step}`);
  }
  check('console clean', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'));
} catch (e) { failed++; console.log('FAIL', e.message, [...new Set(errors)].slice(0, 5).join('\n')); }
await close(); process.exit(failed ? 1 : 0);
