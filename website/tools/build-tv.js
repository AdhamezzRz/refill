// REFILL · records the in-store menu screens as video, for TVs too weak to run the animated page smoothly.
//
//   node website/tools/build-tv.js count   --site https://therefillcafe.com
//       prints {"v": "...", "loops": N}: the live menu version and how many 72-s loops show every item once
//   node website/tools/build-tv.js segment --site https://therefillcafe.com --screen 1 --loop 0 --loops N --out dir
//       records loop 0 of /screen/1 (render(t) for t in [0, 72)) and writes dir/seg-1-0-r90.mp4 and -r270.mp4
//       (1920 × 1080, the picture already turned for a TV mounted upright: r90 = a quarter turn clockwise, like
//       /screen?rotate=90, r270 the other way) plus dir/seg-1-0.json {v, loops}
//   node website/tools/build-tv.js join --in dir --out dir
//       joins the segments into tv-<screen>-<r90|r270>-<v>.mp4 and writes tv.json, what /tv/1 and /tv/2 play
//
//   node website/tools/build-tv.js plan    --site https://therefillcafe.com --repo owner/name [--all]
//       for the workflow: which branches need a new recording, as GitHub job lists (see tv-screens.yml)
//   --branch fifth-settlement (count, segment): that branch's screens, with its name and its own sold-out list. Every
//       branch that has TVs gets its own recording; the first one is "main"
//
// The page is the live one (?capture=1 makes render(t) a pure function of t); only the films inside it come from
// website/public/assets/screens/*.mp4, frame by frame, so every frame is exact. Needs Playwright and ffmpeg.
// .github/workflows/tv-screens.yml runs this on GitHub whenever the live menu changes.
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');

const args = process.argv.slice(2), cmd = args[0];
const opt = k => { const i = args.indexOf('--' + k); return i > -1 ? args[i + 1] : undefined; };
const SITE = (opt('site') || 'https://therefillcafe.com').replace(/\/+$/, '');
const AT = /^[a-z0-9-]{1,24}$/.test(opt('branch') || '') ? opt('branch') : '';
const FPS = 60, LOOP = 72, MAX_LOOPS = 8;   // 60 frames a second: TVs refresh 60 times a second, so every frame shows for the same time (no judder)
const CLIPS = path.join(__dirname, '..', 'public', 'assets', 'screens');
const ff = a => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { stdio: 'inherit' });

async function open(browser, screen) {
  const p = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  return p;
}
/* how many loops show every item once: a page with films shows one film and three photos a loop, one without shows four photos */
const loopsFor = pages => Math.min(MAX_LOOPS, Math.max(2, ...pages.map(g => g.films ? Math.max(g.films, Math.ceil(g.photos / 3)) : Math.ceil(g.photos / 4))));

/* The site answers on more than one address. Now and then a GitHub machine cannot reach one of them at all (its
   connection times out every time), so before the browser opens, each address is tried and the browser is pointed at
   one that answers. When the usual way answers, nothing changes. */
async function route() {
  const https = require('https'), dns = require('dns').promises, host = new URL(SITE).hostname;
  const tryIt = ip => new Promise(ok => {
    const req = https.get({ host, path: '/api/time', timeout: 15000, ...(ip ? { lookup: (h, o, cb) => (o && o.all ? cb(null, [{ address: ip, family: 4 }]) : cb(null, ip, 4)) } : {}) },
      res => { res.resume(); ok(res.statusCode < 500); });
    req.on('timeout', () => { req.destroy(); ok(false); }); req.on('error', () => ok(false));
  });
  if (await tryIt(null)) return {};
  let ips = []; try { ips = await dns.resolve4(host); } catch (e) { /* no answer: the browser tries anyway */ }
  for (const ip of ips) if (await tryIt(ip)) { console.log(`${host} did not answer the usual way; using its address ${ip}`); return { args: [`--host-resolver-rules=MAP ${host} ${ip}`] }; }
  console.log(`${host} did not answer on any of its addresses (${ips.join(', ') || 'none found'}) from this machine`);
  return {};
}

async function load(page, screen, at = AT) {
  // 'load', not 'networkidle': with ten recorders opening the page at once the network was sometimes never quiet for
  // long enough. The page then says itself when it is ready (__ready), and every frame waits for its pictures.
  for (let i = 1; ; i++) {
    try { await page.goto(`${SITE}/screen/${screen}?capture=1${at ? '&branch=' + at : ''}`, { waitUntil: 'load', timeout: 90000 }); break; }
    catch (e) { if (i >= 5) throw e; console.log(`the page did not open (${e.message.split('\n')[0]}); trying again`); await new Promise(r => setTimeout(r, 10000 * i)); }
  }
  await page.waitForFunction(() => window.__ready && window.__pages, null, { timeout: 60000 });
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(() => ({ v: window.MENU && window.MENU.v, at: window.MENU && window.MENU.branch, pages: window.__pages }));
}

async function measure(b, at) {
  const info = [];
  for (const s of [1, 2]) { const p = await open(b, s); info.push(await load(p, s, at)); await p.close(); }
  if (info[0].v !== info[1].v) throw new Error('the menu changed while it was being read');
  if (at && at !== 'main' && info[0].at !== at) throw new Error(`the site did not show the branch ${at}`);   // never record one branch under another's name
  return { v: info[0].v, loops: loopsFor(info[0].pages.concat(info[1].pages)) };
}
async function count() {
  const { chromium } = require('playwright'); const b = await chromium.launch(await route());
  try { console.log(JSON.stringify(await measure(b, AT))); } finally { await b.close(); }
}

/* the release a branch's recording lives in: "screens" for the first branch, "screens-<branch>" for the others */
const releaseOf = at => at === 'main' ? 'screens' : 'screens-' + at;
async function plan() {
  const repo = opt('repo'), all = args.includes('--all');
  const { chromium } = require('playwright'); const b = await chromium.launch(await route()), p = await b.newPage();
  const out = { record: [], publish: [] };
  try {
    // through the browser, which already found an address that answers; the page's own origin keeps it a plain request
    for (let i = 1; ; i++) { try { await p.goto(SITE + '/api/time', { timeout: 60000 }); break; } catch (e) { if (i >= 5) throw e; await new Promise(r => setTimeout(r, 10000 * i)); } }
    const places = (await p.evaluate(() => fetch('/api/tv/places', { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error('places: ' + r.status); return r.json(); }))).places;
    for (const { id, v } of places) {
      if (!/^[a-z0-9-]{1,24}$/.test(id)) continue;
      let have = ''; try { const r = await fetch(`https://github.com/${repo}/releases/download/${releaseOf(id)}/tv.json`); if (r.ok) have = (await r.json()).v; } catch (e) { /* none yet */ }
      console.error(`${id} · live ${v} · recorded ${have || 'none'}`);
      if (v === have && !all) continue;
      const { loops } = await measure(b, id);
      for (const screen of [1, 2]) for (let loop = 0; loop < loops; loop++) out.record.push({ branch: id, screen, loop, loops });
      out.publish.push({ branch: id, release: releaseOf(id) });
    }
  } finally { await b.close(); }
  console.log(JSON.stringify(out));
}

async function segment() {
  const screen = Number(opt('screen')), loop = Number(opt('loop')), out = opt('out');
  if (![1, 2].includes(screen) || !(loop >= 0) || !out) throw new Error('segment needs --screen 1|2 --loop n --out dir');
  fs.mkdirSync(out, { recursive: true });
  const work = path.join(out, `work-${screen}-${loop}`), frames = path.join(work, 'films'), cap = path.join(work, 'cap');
  fs.mkdirSync(cap, { recursive: true });
  // every frame of every film, as the capture page asks for them: /screens/frames/<name>/<001…>.jpg
  for (const f of fs.readdirSync(CLIPS).filter(f => f.endsWith('.mp4'))) {
    const d = path.join(frames, f.slice(0, -4)); fs.mkdirSync(d, { recursive: true });
    ff(['-i', path.join(CLIPS, f), '-vf', `fps=${FPS}`, '-q:v', '2', path.join(d, '%03d.jpg')]);
  }
  const { chromium } = require('playwright'); const b = await chromium.launch(await route()), page = await open(b, screen);
  await page.route('**/screens/frames/**', r => {
    const [n, f] = r.request().url().split('/frames/')[1].split('?')[0].split('/'), d = path.join(frames, n);
    let file = path.join(d, f);
    if (!fs.existsSync(file)) { const all = fs.existsSync(d) ? fs.readdirSync(d).sort() : []; if (!all.length) return r.fulfill({ status: 404 }); file = path.join(d, all[all.length - 1]); }
    r.fulfill({ path: file, contentType: 'image/jpeg' });
  });
  const info = await load(page, screen), loops = Number(opt('loops')) || loopsFor(info.pages);
  if (AT && AT !== 'main' && info.at !== AT) throw new Error(`the site did not show the branch ${AT}`);
  const meta = { v: info.v, loops, screen, loop };
  if (loop >= loops) { console.log(`loop ${loop} is not needed (${loops} loops)`); fs.writeFileSync(path.join(out, `seg-${screen}-${loop}.json`), JSON.stringify({ ...meta, skip: true })); await b.close(); return; }
  const N = LOOP * FPS, t0 = Date.now();
  for (let i = 0; i < N; i++) {
    await page.evaluate(t => window.__render(t), loop * LOOP + i / FPS);
    await page.evaluate(() => Promise.all([...document.images].filter(im => !im.complete).map(im => new Promise(r => { im.onload = im.onerror = r; }))));
    await page.screenshot({ path: path.join(cap, String(i).padStart(5, '0') + '.jpg'), type: 'jpeg', quality: 93 });
    if (i % 300 === 0) console.log(`screen ${screen} loop ${loop}: ${i}/${N} (${Math.round((Date.now() - t0) / 1000)} s)`);
  }
  const again = await page.evaluate(at => fetch('/api/time' + (at ? '?branch=' + at : ''), { cache: 'no-store' }).then(r => r.json()).then(j => j.v).catch(() => ''), AT);
  await b.close();
  if (again && again !== info.v) console.log(`note: the menu changed while recording (${info.v} → ${again}); the TVs will wait for the next recording`);
  // H.264 High 4.2, 1920 × 1080 at 60 fps (what every TV decodes in hardware), sharp enough that moving photos and text
  // stay clean, a keyframe every 2 s, the same settings for every segment so they join without re-encoding
  for (const [r, tr] of [['r90', 'transpose=1'], ['r270', 'transpose=2']]) {
    ff(['-framerate', String(FPS), '-i', path.join(cap, '%05d.jpg'), '-vf', `${tr},format=yuv420p`, '-c:v', 'libx264', '-preset', 'slow', '-tune', 'animation',
      '-crf', '21', '-maxrate', '5000k', '-bufsize', '10000k', '-profile:v', 'high', '-level', '4.2', '-g', String(FPS * 2), '-keyint_min', String(FPS * 2), '-sc_threshold', '0',
      '-r', String(FPS), '-an', path.join(out, `seg-${screen}-${loop}-${r}.mp4`)]);
  }
  fs.writeFileSync(path.join(out, `seg-${screen}-${loop}.json`), JSON.stringify(meta));
  fs.rmSync(work, { recursive: true, force: true });
  console.log(`screen ${screen} loop ${loop} done in ${Math.round((Date.now() - t0) / 1000)} s`);
}

function join() {
  const dir = opt('in'), out = opt('out'), base = opt('base') || '';
  fs.mkdirSync(out, { recursive: true });
  const metas = fs.readdirSync(dir).filter(f => /^seg-\d-\d+\.json$/.test(f)).map(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
  const vs = [...new Set(metas.map(m => m.v))], loops = [...new Set(metas.map(m => m.loops))];
  if (vs.length !== 1 || loops.length !== 1) throw new Error('the segments were recorded from different menus: ' + JSON.stringify({ vs, loops }));
  const v = vs[0], L = loops[0], tag = String(v).replace(/[^a-z0-9]+/gi, '-') + '-' + Date.now().toString(36);
  // the time stamp gives every recording its own file names, so a TV that saved an older recording of the same menu fetches the new one
  const files = {};
  for (const s of [1, 2]) for (const r of ['r90', 'r270']) {
    const parts = []; for (let i = 0; i < L; i++) { const f = path.join(dir, `seg-${s}-${i}-${r}.mp4`); if (!fs.existsSync(f)) throw new Error('missing ' + f); parts.push(f); }
    const list = path.join(out, `list-${s}-${r}.txt`); fs.writeFileSync(list, parts.map(f => `file '${path.resolve(f)}'`).join('\n'));
    const name = `tv-${s}-${r}-${tag}.mp4`;
    ff(['-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', path.join(out, name)]);
    fs.unlinkSync(list);
    files[`${s}-${r}`] = base + name;
  }
  const manifest = { v, at: new Date().toISOString(), loops: L, duration: L * LOOP, fps: FPS, width: 1920, height: 1080, files };
  fs.writeFileSync(path.join(out, 'tv.json'), JSON.stringify(manifest, null, 1));
  console.log(JSON.stringify(manifest));
}

({ count, plan, segment, join: async () => join() })[cmd] ? ({ count, plan, segment, join: async () => join() })[cmd]().catch(e => { console.error(e.stack || e.message); process.exit(1); })
  : (console.error('use: plan | count | segment | join (see the top of this file)'), process.exit(2));
