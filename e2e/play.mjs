// Gate 2 (browser): click through the whole game at two window sizes. Fails on any console error.
import { mkdirSync } from "node:fs";
import { launch, serve } from "./pw.mjs";
import { SOLVE } from "./jobs.mjs";
const shots = new URL("../shots/", import.meta.url).pathname; mkdirSync(shots, { recursive: true });
const srv = await serve(), browser = await launch();
let bad = 0; const say = (ok, msg) => { if (!ok) bad++; console.log((ok ? "ok   " : "FAIL ") + msg); };
const parse = s => s.trim().split(/\s+/).flatMap(t => { const m = t.match(/^(\w+?)(?:x(\d+))?$/); return Array(m[2] ? +m[2] : 1).fill(m[1]); });

async function run(w, h, tag, full) {
  const page = await browser.newPage({ viewport: { width: w, height: h } }), errors = [];
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", e => errors.push(String(e)));
  const shot = n => page.screenshot({ path: `${shots}${tag}-${n}.png` });
  const inside = async where => {
    const out = await page.evaluate(() => [...document.querySelectorAll("button")].filter(b => b.offsetParent && (() => { const r = b.getBoundingClientRect(); return r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight; })()).map(b => b.id || b.textContent.trim().slice(0, 20)));
    say(!out.length, `${tag} ${where}: every button is inside the window ${out.join(", ")}`);
  };
  await page.goto(srv.url + "?test"); await page.evaluate(() => localStorage.clear()); await page.reload();
  await page.waitForFunction(() => window.__sl && window.__sl.screen === "title");
  await page.waitForTimeout(1500); await shot("01-title"); await inside("title");
  await page.click("#playBtn"); await page.fill("#whoName", "Tester"); await shot("02-who"); await page.click("#whoAddBtn");
  await page.waitForFunction(() => window.__sl.screen === "menu"); await shot("03-menu"); await inside("menu");
  say(await page.locator("#jobGrid .card").count() === 16 && await page.locator("#jobGrid .card.locked").count() === 15, `${tag} the Fairground tab has 16 jobs and only the first starts unlocked`);
  const fits = async where => say(await page.evaluate(() => [...document.querySelectorAll("#badges .bdg, #jobGrid .card, #jobTabs button")].every(e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth; })), `${tag} ${where}: tabs, job cards and badges all fit in the window`);
  await fits("office");
  for (const [t, n] of [["moon", 4], ["sea", 4], ["pole", 6]]) {
    await page.click(`[data-tab="${t}"]`);
    say(await page.locator("#jobGrid .card").count() === n && await page.locator("#jobGrid .card.locked").count() === n && /Finish/.test(await page.textContent("#menuSub")) && /🔒/.test(await page.textContent(`[data-tab="${t}"]`)), `${tag} the ${t} tab shows ${n} locked jobs and says what opens it`);
  }
  await shot("03b-menu-locked-tab"); await page.click('[data-tab="haunt"]');
  const openJob = async id => { const tab = await page.evaluate(id => { const C = window.__sl.C; return C.jobTab(C.JOBS.find(j => j.id === id)); }, id); await page.click(`[data-tab="${tab}"]`); await page.click(`.card[data-job="${id}"]`); };
  await page.click("#crewCard"); await shot("04-crew"); await inside("crew"); await page.click("#crewDone");

  const rideOut = async (guess, name) => {
    await page.click("#rideBtn");
    if (guess !== null) await page.click(guess ? "#guessYes" : "#guessNo");
    await page.waitForTimeout(1200); if (name) await shot(name);
    await page.waitForSelector("#result.on", { timeout: 180000 });
    return page.evaluate(() => ({ title: document.querySelector("#result h2").textContent, stars: document.querySelectorAll("#result .bigstars b").length, res: window.__sl.ride.result }));
  };
  // job 1 by real clicks, with a mistake and an undo on the way
  await page.click('.card[data-job="round"]'); await page.waitForFunction(() => window.__sl.screen === "build");
  await page.click('[data-piece="st"]'); await page.click("#undoBtn");
  for (const t of parse(SOLVE.round)) await page.click(`[data-piece="${t}"]`);
  await page.waitForTimeout(600); await shot("05-build"); await inside("build");
  say(await page.evaluate(() => window.__sl.B.lay.closed), `${tag} job 1 track joins up by clicking`);
  let r = await rideOut(true, "06-ride-seat"); await shot("07-result"); await inside("result");
  say(r.title === "JOB DONE!" && r.stars === 3, `${tag} job 1 pays 3 stars (${r.title}, ${r.stars})`);

  if (full) {
    for (const id of Object.keys(SOLVE).slice(1)) {
      await page.click("#resMenu"); await openJob(id);
      if (id === "moon") for (const k of ["c", "c", "ArrowLeft", "ArrowLeft", "d", "d", "d", "d", "ArrowLeft", "ArrowLeft", "ArrowUp"]) await page.keyboard.press(k);
      else await page.evaluate(s => window.__sl.setSeq(s), SOLVE[id]);
      await page.waitForTimeout(300); await shot("10-build-" + id);
      r = await rideOut(true, ["loop", "boo", "finale", "flop", "twist", "leap", "moonshot", "gobble", "gauntlet", "deep", "exact", "trio", "moonloop", "moonjump", "seahills", "seawhirl", "sky", "megaloop", "snowball", "northstar"].includes(id) ? "11-ride-" + id : null);
      say(r.title === "JOB DONE!" && r.stars >= 2, `${tag} ${id}: ${r.title} ${r.stars} stars, ${r.res.topMph} mph ${r.res.maxFt} ft ${r.res.time}s`);
      if (["flop", "finale", "moonshot", "twist", "gauntlet"].includes(id)) await shot("12-result-" + id);
      if (id === "exact") { await shot("12-result-exact"); say(r.res.cost === 500, `${tag} Exact Change is paid at exactly $500`); }
      if (id === "finale") say(await page.locator("#result .photo img").count() === 1, `${tag} a ride with a big drop gets a ride photo`);
    }
    // a wrong guess and a stuck train explain themselves
    // Exact Change: $10 over is turned down, and Boss Bones says by how much
    await page.click("#resMenu"); await openJob("exact"); await page.evaluate(() => window.__sl.setSeq("liftx4 l l dn2x4 loop tun l l stx2"));
    r = await rideOut(true, null); await shot("13a-exact-over");
    say(r.title === "Not yet…" && /\$10<\/b> too much/.test(await page.innerHTML("#result .boss")), `${tag} a $510 ride fails Exact Change and is told it is $10 too much`);
    // under the sea a hill that works up top gets stuck, and the lesson is about water
    await page.click("#resMenu"); await openJob("seahills"); await page.evaluate(() => window.__sl.setSeq("liftx3 stx3 l l dn2x3 upx3 dnx3 l l st"));
    r = await rideOut(false, null); await shot("13b-sea-stuck");
    say(r.title === "Stuck!" && /water eats speed/.test(await page.textContent("#result .boss")), `${tag} a 30 ft hill under the sea gets stuck and Boss Bones blames the water`);
    await page.click("#resMenu"); await openJob("hills"); await page.evaluate(() => window.__sl.setSeq("lift st dn2 upx2 stx3"));
    r = await rideOut(false, null); await shot("13-stuck");
    const boss = await page.textContent("#result .boss");
    say(r.title === "Stuck!" && /lower/.test(boss) && /good eye/i.test(boss), `${tag} a stuck train gets the height lesson and credit for the guess`);
    await page.click("#resFix"); await page.waitForFunction(() => window.__sl.screen === "build");
    // free build: a flop, then the other camera views
    await page.click("#buildBack"); await page.click("#freeCard"); await page.evaluate(() => window.__sl.setSeq("liftx2 st dn2x2 up"));
    await page.click("#rideBtn"); await page.waitForTimeout(400); await page.click("#viewBtn"); await page.waitForTimeout(700); await shot("14-view-chase"); await page.click("#viewBtn"); await page.waitForTimeout(700); await shot("15-view-far");
    await page.waitForSelector("#result.on", { timeout: 180000 }); await shot("16-free-flop");
    say(/FLOP/.test(await page.textContent("#result h2")), `${tag} free build flop measures a distance`);
    // more than one free coaster: a new one starts empty, the first is still there, and a reload keeps both
    await page.click("#resFix"); await page.click("#slotNew"); await page.evaluate(() => window.__sl.setSeq("st l"));
    say(await page.evaluate(() => window.__sl.B.seq.length === 2 && window.__sl.save.tracks.length === 2 && window.__sl.save.tracks[0].seq.length === 6), `${tag} a new free coaster leaves the first one alone`);
    await shot("16b-free-slots"); await inside("free build");
    await page.click('[data-slot="0"]');
    say(await page.evaluate(() => window.__sl.B.seq.length === 6), `${tag} switching back loads the first coaster`);
    await page.click('[data-slot="1"]'); await page.click("#slotDel"); await page.click("#slotDel");
    say(await page.evaluate(() => window.__sl.save.tracks.length === 1 && window.__sl.B.seq.length === 6), `${tag} deleting a coaster keeps the other`);
    // a share code round-trips into a new coaster, and the Moon is a different park with its own gravity
    await page.click("#slotNew"); await page.evaluate(() => window.__sl.setSeq("st st st"));
    await page.click("#codeBtn"); const code = await page.textContent("#codeOut"); await page.fill("#codeIn", "c2 s b2 u"); await shot("16c-code"); await page.click("#codeLoad");
    say(code === "S3" && await page.evaluate(() => window.__sl.save.tracks.length === 3 && window.__sl.B.seq.join(" ") === "lift lift st dn2 dn2 up"), `${tag} a typed share code loads as a new coaster (${code})`);
    // the Gobbler in Free Build: a slow lift start gets eaten, and the back view shows it coming
    await page.click("#gobBtn"); await page.evaluate(() => window.__sl.setSeq("liftx2 l l dnx4 l l st")); await shot("16c2-gobbler-build"); await inside("free build with gobbler");
    await page.click("#rideBtn"); await page.click("#viewBtn"); await page.waitForTimeout(850); await shot("16c3-gobbler-back");
    await page.waitForSelector("#result.on", { timeout: 180000 }); await shot("16c4-gobbled");
    say(/GOBBLED/.test(await page.textContent("#result h2")) && /Rocket/.test(await page.textContent("#result .boss")), `${tag} a slow start gets gobbled and Boss Bones says why`);
    await page.click("#resFix"); await page.click("#gobBtn"); await page.evaluate(() => window.__sl.setSeq("lift lift st dn2 dn2 up"));
    // decorations: pick one, click the ground, it is saved with the coaster; clicking it again takes it away
    await page.click('[data-prop="pumpkin"]'); await page.mouse.click(1250, 420);
    say(await page.evaluate(() => (window.__sl.save.tracks[window.__sl.save.slot].props || []).length === 1), `${tag} a click on the ground puts a decoration down`);
    await page.mouse.click(1250, 420);
    say(await page.evaluate(() => window.__sl.save.tracks[window.__sl.save.slot].props.length === 0), `${tag} a second click takes it away`);
    // buildings: they go down on open ground, a click takes them away, and the track and the station are off limits
    const spot = (x, z) => page.evaluate(([x, z]) => { const v = window.__sl.C.cellCenter(0, 0, 0).set(x, 0, z).project(window.__sl.camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; }, [x, z]);
    const nProps = () => page.evaluate(() => (window.__sl.save.tracks[window.__sl.save.slot].props || []).length);
    const tip = await page.evaluate(() => { const c = window.__sl.B.lay.pieces.at(-1).cells[0], v = window.__sl.C.cellCenter(c[0], c[1], 0); return { x: v.x, z: v.z }; });
    const stn = await page.evaluate(() => { const v = window.__sl.C.cellCenter(window.__sl.C.START.x, window.__sl.C.START.z, 0); return { x: v.x, z: v.z + 8 }; });
    await page.waitForTimeout(2500);   // the camera eases toward the new track tip, and a click only lands where it was aimed once it stops
    for (const b of ["haunted", "booth", "snack", "clock", "trainstation", "fountain", "carousel"]) {
      await page.click(`[data-prop="${b}"]`);
      await page.evaluate(() => { document.querySelector('#toast').textContent = ''; }); const q = await spot(tip.x, tip.z); await page.mouse.click(q.x, q.y); await page.waitForTimeout(150);
      say(await nProps() === 0 && /on the track/.test(await page.textContent("#toast")), `${tag} a ${b} on the track is refused ("${(await page.textContent("#toast")).trim()}")`);
      say(await page.evaluate(([b, x, z]) => !!window.__sl.propBlocked(b, x, z), [b, stn.x, stn.z]) && await page.evaluate(([b, x, z]) => !window.__sl.propBlocked(b, x, z), [b, 30, -25]), `${tag} a ${b} next to the station is refused, open ground is not`);
    }
    for (const [b, x, z] of [["haunted", 30, -25], ["booth", 44, -25], ["snack", 18, -25], ["clock", 6, -25], ["trainstation", 52, -40], ["fountain", 64, -25], ["carousel", 30, -44]]) {
      await page.click(`[data-prop="${b}"]`); const q = await spot(x, z); await page.mouse.click(q.x, q.y);
      say(await page.evaluate(t => (window.__sl.save.tracks[window.__sl.save.slot].props || []).some(p => p.t === t), b), `${tag} a ${b} goes down on open ground`);
    }
    await shot("16b3-buildings"); await inside("free build with buildings");
    await page.waitForTimeout(1500); const q0 = await spot(30, -25); await page.mouse.click(q0.x, q0.y);
    say(await nProps() === 6, `${tag} clicking a building takes it away (${await nProps()} left)`);
    for (const t of ["booth", "snack", "clock", "trainstation", "fountain", "carousel"]) {   // aim again if the camera was still easing when the click landed
      const p = await page.evaluate(t => window.__sl.save.tracks[window.__sl.save.slot].props.find(p => p.t === t), t), had = await nProps();
      if (!p) continue;
      for (let k = 0; k < 3 && await nProps() === had; k++) { await page.waitForTimeout(400); const q = await spot(p.x, p.z); await page.mouse.click(q.x, q.y); await page.waitForTimeout(200); }
    }
    say(await nProps() === 0, `${tag} every building comes away again`);
    // robots that move: they go down like any small decoration, they move, and a click takes one away
    for (const [b, x, z] of [["ticketbot", 20, -22], ["sweepbot", 34, -22], ["lamp", 46, -22]]) { await page.click(`[data-prop="${b}"]`); const q = await spot(x, z); await page.mouse.click(q.x, q.y); }
    say(await nProps() === 3, `${tag} two robots and a lamp go down (${await nProps()})`);
    const pose = () => page.evaluate(() => window.__sl.propsG.children.map(g => g.userData.arm ? g.userData.arm.rotation.z : g.userData.b ? g.userData.b.position.x : 0));
    const p1 = await pose(); await page.waitForTimeout(700); const p2 = await pose();
    say(p1[0] !== p2[0] && p1[1] !== p2[1], `${tag} the ticket robot waves and the sweeper robot rolls`);
    await page.waitForTimeout(300); await shot("16b4-robots");
    { const q = await spot(20, -22); await page.mouse.click(q.x, q.y + -20); await page.waitForTimeout(150); if (await nProps() === 3) { await page.mouse.click(q.x, q.y); await page.waitForTimeout(150); } }
    say(await nProps() === 2, `${tag} clicking a robot takes it away (${await nProps()} left)`);
    await page.evaluate(() => { const sl = window.__sl; sl.save.tracks[sl.save.slot].props = []; sl.setSeq(sl.B.seq); });
    // taking one piece out of the middle: click it, it lights up, Take out closes the gap; a piece the rest can't do without is refused
    await page.evaluate(() => { const sl = window.__sl; sl.B.prop = null; sl.setSeq("liftx2 l l dnx4 l l st"); }); await page.waitForTimeout(2500);
    const cost0 = await page.evaluate(() => window.__sl.B.lay.cost);
    // aim at a spot where piece 4 is the first thing under the mouse (the lifts in front can hide part of it)
    const pq = await page.evaluate(() => { const sl = window.__sl, R = new sl.THREE_Raycaster();
      for (const [cx, cz, lo, hi] of sl.B.lay.pieces[4].cells) for (let lv = lo; lv <= hi + 0.6; lv += 0.3) for (const dx of [0, -2, 2]) {
        const w = sl.C.cellCenter(cx, cz, lv); w.x += dx; const v = w.clone().project(sl.camera); R.setFromCamera({ x: v.x, y: v.y }, sl.camera);
        const h = R.intersectObjects(sl.pickG.children)[0]; if (h && h.object.userData.pi === 4) return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; }
      return null; });
    await page.mouse.click(pq.x, pq.y); await page.waitForTimeout(200);
    say(await page.evaluate(() => window.__sl.B.pick === 4) && /Take out the Left/.test(await page.textContent("#takeBtn")), `${tag} clicking a track piece picks it ("${(await page.textContent("#takeBtn")).trim()}")`);
    await shot("16b5-pick-piece"); await inside("a picked track piece");
    await page.click("#takeBtn"); await page.waitForTimeout(200);
    say(await page.evaluate(([c]) => window.__sl.B.seq.join(" ") === "lift lift l dn dn dn dn l l st" && window.__sl.B.lay.cost === c - 15 && window.__sl.B.pick === null, [cost0]), `${tag} Take out removes just that piece and the cost goes down`);
    await page.evaluate(() => { const sl = window.__sl; sl.setSeq("l st st st r st st st"); sl.selectPiece(1); }); await page.click("#takeBtn"); await page.waitForTimeout(150);
    say(await page.evaluate(() => window.__sl.B.seq.length === 8) && /crash or hit the fence/.test(await page.textContent("#toast")), `${tag} a take-out that would wreck the rest is refused and nothing changes`);
    await page.evaluate(() => window.__sl.setSeq("lift lift st dn2 dn2 up")); await page.waitForTimeout(2500);
    // a decoration comes away with one click even when nothing is picked in the tray
    await page.evaluate(() => { const sl = window.__sl; sl.save.tracks[sl.save.slot].props = [{ t: "pumpkin", x: 30, z: -25 }]; sl.setSeq(sl.B.seq); });
    { const q = await spot(30, -25); for (let k = 0; k < 3 && await nProps() === 1; k++) { await page.mouse.click(q.x, q.y - 8); await page.waitForTimeout(300); } }
    say(await nProps() === 0, `${tag} with nothing picked in the tray, clicking a decoration takes it away`);
    await page.evaluate(() => { const sl = window.__sl; sl.save.tracks[sl.save.slot].props = Array.from({ length: 100 }, (_, i) => ({ t: "pumpkin", x: -150 + (i % 10) * 6, z: -120 + Math.floor(i / 10) * 6 })); sl.setSeq(sl.B.seq); });
    await page.click('[data-prop="pumpkin"]'); { const q = await spot(30, -25); await page.mouse.click(q.x, q.y); await page.waitForTimeout(150); }
    say(await nProps() === 100 && /all 100 decorations/.test(await page.textContent("#toast")), `${tag} a coaster holds 100 decorations, and the 101st says so`);
    await page.click('[data-prop="pumpkin"]'); await page.evaluate(() => { const sl = window.__sl; sl.save.tracks[sl.save.slot].props = []; sl.setSeq(sl.B.seq); });
    await page.click('[data-prop="balloons"]'); for (const [x, y] of [[1250, 420], [1350, 520], [1150, 600], [1450, 380]]) await page.mouse.click(x, y);
    await page.click("#parkSea"); await page.waitForTimeout(500); await shot("16c5-sea-build"); await inside("free build under the sea");
    await page.click("#rideBtn"); await page.waitForSelector("#result.on", { timeout: 180000 }); await shot("16c6-sea-flop");
    const seaFt = await page.evaluate(() => window.__sl.ride.result.flopFt);
    say(seaFt < 100, `${tag} water stops a flop short (${seaFt} ft)`);
    await page.click("#resFix");
    const before = await page.evaluate(() => window.__sl.B.seq.join(" "));
    await page.click("#parkPole"); await page.waitForTimeout(500); await shot("16c7-pole-build"); await inside("free build at the North Pole");
    say(await page.evaluate(() => window.__sl.C.GX === 24 && window.__sl.B.lay.park === 'pole'), `${tag} the North Pole has the bigger plot`);
    await page.evaluate(() => window.__sl.setSeq("lift5x4 st dn5x4 up")); await page.waitForTimeout(2500); await shot("16c8-pole-tall"); await inside("a 200 ft coaster at the North Pole");
    say(await page.locator("[data-prop]").count() === 24 && await page.locator('[data-prop="snowman"]').count() === 1, `${tag} the North Pole tray adds the Christmas decorations (${await page.locator("[data-prop]").count()})`);
    await page.click('[data-prop="snowman"]'); { const q = await spot(30, -60); await page.mouse.click(q.x, q.y); await page.waitForTimeout(150); }
    say(await page.evaluate(() => window.__sl.save.tracks[window.__sl.save.slot].props.some(p => p.t === "snowman")), `${tag} a snowman goes down at the North Pole`);
    await page.click('[data-prop="snowman"]');
    await page.fill("#slotName", "Ice Dragon"); await page.keyboard.press("Enter");
    say(await page.evaluate(() => window.__sl.save.tracks[window.__sl.save.slot].name === "Ice Dragon" && /Ice Dragon/.test(document.querySelector(".slots [data-slot].go").textContent) && /Ice Dragon/.test(JSON.stringify(localStorage))), `${tag} a coaster gets a name, on its button and saved`);
    say(await page.evaluate(() => window.__sl.B.seq.length === 10), `${tag} typing a name doesn't add track pieces`);
    await shot("16c8b-pole-xmas");
    say(await page.locator("#palette.many button:not(.hide)").count() === 16 && await page.evaluate(() => [...document.querySelectorAll("#palette button:not(.hide)")].every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })), `${tag} all 16 pieces fit on screen in Free Build`);
    await page.click("#parkHaunt"); await page.waitForTimeout(300);
    say(await page.evaluate(() => window.__sl.B.lay.park === 'pole' && window.__sl.B.seq.length === 10 && window.__sl.C.GX === 24), `${tag} a 200 ft coaster stays at the North Pole instead of losing pieces`);
    await page.click("#rideBtn"); await page.waitForSelector("#result.on", { timeout: 180000 }); await shot("16c9-pole-flop");
    const poleFt = await page.evaluate(() => window.__sl.ride.result.flopFt);
    say(poleFt > 450, `${tag} a 200 ft ski jump at the North Pole throws riders far (${poleFt} ft)`);
    say(/Ice Dragon/.test(await page.textContent("#resultBody")), `${tag} the result card shows the coaster's name`);
    await page.click("#resFix"); await page.evaluate(b => window.__sl.setSeq(b), before); await page.click("#parkSea"); await page.waitForTimeout(300);
    say(await page.locator("[data-prop]").count() === 17, `${tag} the Christmas decorations leave the tray outside the North Pole`);
    say(await page.evaluate(b => window.__sl.B.lay.park === 'sea' && window.__sl.C.GX === 14 && window.__sl.B.seq.join(" ") === b, before), `${tag} a coaster that fits moves back from the North Pole`);
    await page.click("#parkMoon"); await page.waitForTimeout(400); await shot("16d-moon-build");
    await page.click("#rideBtn"); await page.keyboard.press(" "); await page.waitForSelector("#result.on", { timeout: 180000 }); await shot("16e-moon-flop");
    const moonFt = await page.evaluate(() => window.__sl.ride.result.flopFt);
    say(moonFt > 150 && moonFt < 400, `${tag} the same coaster flops differently on the Moon (${moonFt} ft)`);
    await page.click("#resFix"); await page.click("#slotDel"); await page.click("#slotDel");
    await page.click("#buildBack");
    let lockedLeft = 0; for (const t of ["haunt", "moon", "sea", "pole"]) { await page.click(`[data-tab="${t}"]`); lockedLeft += await page.locator("#jobGrid .card.locked").count(); await fits("office, " + t + " tab"); await shot("17-menu-" + t); }
    say(lockedLeft === 0, `${tag} every job in every park is open after finishing them`);
    await shot("17-menu-done");
    say(await page.locator("#badges .bdg.on").count() >= 8, `${tag} badges earned along the way show in the office (${await page.locator("#badges .bdg.on").count()})`);
    await page.reload(); await page.waitForFunction(() => window.__sl && window.__sl.screen === "title"); await page.click("#playBtn");
    say(await page.evaluate(n => window.__sl.save && Object.keys(window.__sl.save.stars).length === n && window.__sl.save.tracks.length === 2 && window.__sl.save.tracks[1].seq.length === 3, Object.keys(SOLVE).length), `${tag} a reload keeps the stars and both free coasters`);
    await page.click("#menuBack"); await page.click("#whoBtn"); for (let k = 0; k < 3 && await page.locator("#whoList .row").count(); k++) { await page.click("#whoList .warn"); await page.waitForTimeout(250); if (await page.locator("#whoList .warn").count()) await page.click("#whoList .warn"); await page.waitForTimeout(250); }   // the "Sure?" label times out after 2.5 s, so a slow machine gets another go
    say(await page.locator("#whoList .row").count() === 0, `${tag} a player can be deleted`);
  }
  say(!errors.length, `${tag} no console errors ${errors.slice(0, 3).join(" | ")}`);
  await page.close();
}
// the last six riders unlock at 33 to 47 stars: the crew picker shows them locked, then open, and they sit in the train and ride
async function riders(w, h, tag) {
  const page = await browser.newPage({ viewport: { width: w, height: h } }), errors = [];
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); }); page.on("pageerror", e => errors.push(String(e)));
  const shot = n => page.screenshot({ path: `${shots}${tag}-${n}.png` });
  const inside = async where => { const out = await page.evaluate(() => [...document.querySelectorAll("button")].filter(b => b.offsetParent && (() => { const r = b.getBoundingClientRect(); return r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight; })()).map(b => b.id || b.textContent.trim().slice(0, 20))); say(!out.length, `${tag} ${where}: every button is inside the window ${out.join(", ")}`); };
  const seed = n => page.evaluate(n => { const sv = window.__sl.save, js = window.__sl.C.JOBS; sv.stars = {}; let left = n; for (const j of js) { const k = Math.min(3, left); left -= k; if (k) sv.stars[j.id] = { done: k > 0 ? 1 : 0, bonus: k > 1 ? 1 : 0, called: k > 2 ? 1 : 0 }; } }, n);
  await page.goto(srv.url + "?test"); await page.evaluate(() => localStorage.clear()); await page.reload();
  await page.waitForFunction(() => window.__sl && window.__sl.screen === "title");
  await page.click("#playBtn"); await page.fill("#whoName", "Tester"); await page.click("#whoAddBtn"); await page.waitForFunction(() => window.__sl.screen === "menu");
  await seed(32); await page.click("#crewCard");
  say(await page.locator("#crewGrid .card").count() === 16, `${tag} the crew picker lists 16 riders`);
  say(/33 stars/.test(await page.locator('#crewGrid .card:has-text("Squeak")').textContent()) && await page.locator('#crewGrid .card.locked').count() === 6, `${tag} at 32 stars the six new riders are locked`);
  await page.click("#crewDone"); await seed(33); await page.click("#crewCard");
  say(await page.locator('#crewGrid .card.locked').count() === 5, `${tag} 33 stars opens the first new rider`);
  await page.click("#crewDone"); await seed(48); await page.click("#crewCard"); await page.waitForTimeout(300);
  say(await page.locator('#crewGrid .card.locked').count() === 0, `${tag} 48 stars opens every rider on the first page`);
  await page.click("#crewNext");
  say(await page.locator("#crewGrid .card").count() === 6 && await page.locator('#crewGrid .card.locked').count() === 6 && /50 stars/.test(await page.locator('#crewGrid .card:has-text("Mitts")').textContent()), `${tag} page 2 lists the six newest riders, locked at 48 stars`);
  await page.click("#crewDone"); await seed(72); await page.click("#crewCard"); await page.click("#crewNext"); await page.waitForTimeout(200);
  say(await page.locator('#crewGrid .card.locked').count() === 0, `${tag} 72 stars opens the last five`);
  for (const n of ["Mitts", "Moxie", "Gizmo", "Sprocket", "Widget"]) await page.locator(`#crewGrid .card:has-text("${n}")`).click();
  await shot("20a-crew-page2"); await inside("crew page 2");
  say(await page.evaluate(() => ["mitts", "moxie", "gizmo", "sprocket", "widget"].every(i => window.__sl.save.crew.includes(i)) && window.__sl.train.riders.some(r => r.userData.id === "sprocket" && r.children.length > 8)), `${tag} the robots and the new heroes join the crew and sit in the train`);
  await page.click("#crewPrev");
  for (const n of ["Squeak", "Pounce", "Sprout", "Zip", "Rex", "Pip"]) { await page.locator(`#crewGrid .card:has-text("${n}")`).click(); }
  await page.locator('#crewGrid .card.sel').first().waitFor(); await shot("20-crew-new");
  const ids = await page.evaluate(() => window.__sl.save.crew.join(","));
  say(/squeak/.test(ids) && /pip/.test(ids) && ids.split(",").length === 6, `${tag} new riders join the crew (${ids})`);
  await page.click("#crewDone"); await page.click("#freeCard"); await page.evaluate(() => window.__sl.setSeq("liftx3 st dn2x3 up"));
  say(await page.evaluate(() => window.__sl.train.riders.length === 6 && window.__sl.train.riders.every(r => r.children.length > 3) && ["squeak", "pounce", "sprout", "zip", "rex", "pip"].every(i => window.__sl.train.riders.some(r => r.userData.id === i))), `${tag} the new riders sit in the train`);
  await page.waitForTimeout(600); await shot("20b-free-tray");
  const off = await page.evaluate(() => [...document.querySelectorAll("#sBuild button")].filter(b => b.offsetParent && (() => { const r = b.getBoundingClientRect(); return r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight; })()).map(b => b.id || b.dataset.prop));
  say(!off.length && await page.locator("[data-prop]").count() === 17, `${tag} free build tray: 17 decorations, every button inside the window ${off.join(", ")}`);
  await page.click("#rideBtn"); await page.waitForTimeout(900); await shot("21-ride-seat-new"); await page.click("#viewBtn"); await page.waitForTimeout(700); await shot("22-ride-chase-new");
  await page.waitForSelector("#result.on", { timeout: 180000 }); await shot("23-flop-new");
  say(/FLOP/.test(await page.textContent("#result h2")), `${tag} a ride with the new riders finishes`);
  say(!errors.length, `${tag} no console errors ${errors.slice(0, 3).join(" | ")}`);
  await page.close();
}
// the three trains: each one can be picked, is saved, rides, and rides exactly like the others
async function trains(w, h, tag) {
  const page = await browser.newPage({ viewport: { width: w, height: h } }), errors = [];
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); }); page.on("pageerror", e => errors.push(String(e)));
  const shot = n => page.screenshot({ path: `${shots}${tag}-${n}.png` });
  await page.goto(srv.url + "?test"); await page.evaluate(() => localStorage.clear()); await page.reload();
  await page.waitForFunction(() => window.__sl && window.__sl.screen === "title");
  await page.click("#playBtn"); await page.fill("#whoName", "Tester"); await page.click("#whoAddBtn"); await page.waitForFunction(() => window.__sl.screen === "menu");
  say(await page.evaluate(() => window.__sl.train.type === "coaster" && window.__sl.C.TRAINS.map(t => t.id).join() === "coaster,steam,xmas"), `${tag} a new player starts on the coaster car, with a steam engine and a Christmas train to pick`);
  await page.click("#crewCard");
  for (const id of ["steam", "xmas"]) {
    await page.click(`[data-train="${id}"]`); await page.waitForTimeout(400); await shot("30-pick-" + id);
    say(await page.evaluate(id => window.__sl.train.type === id && window.__sl.save.train === id && window.__sl.train.cars.length === 3 && window.__sl.train.riders.length === 6 && window.__sl.train.riders.every(r => r.parent), id) && await page.locator(`[data-train="${id}"].go`).count() === 1, `${tag} picking the ${id} train rebuilds it with all six riders seated`);
  }
  const offCrew = await page.evaluate(() => [...document.querySelectorAll("#sCrew button")].filter(b => { const r = b.getBoundingClientRect(); return r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight; }).length);
  say(offCrew === 0, `${tag} the train picker fits on the My Train screen`);
  await page.reload(); await page.waitForFunction(() => window.__sl && window.__sl.screen === "title");
  say(await page.evaluate(() => window.__sl.train.type === "xmas"), `${tag} the train choice is saved`);
  await page.click("#playBtn"); await page.click("#freeCard"); await page.evaluate(() => window.__sl.setSeq("liftx2 l l dn2x2 loop l l st")); await page.waitForTimeout(300);
  const results = {};
  for (const [id, hornTxt] of [["xmas", "Bell"], ["coaster", "Horn"], ["steam", "Whistle"]]) {
    say(await page.evaluate(id => window.__sl.train.type === id, id) && new RegExp(id === "xmas" ? "North Star Express" : id === "steam" ? "Steam Engine" : "Coaster").test(await page.textContent("#trainBtn")), `${tag} the build screen's train button shows the ${id} train`);
    await page.evaluate(() => { const o = window.__sl.orb; o.dist = 15; o.yaw = 2.2; o.pitch = 0.3; const c = window.__sl.C.cellCenter(5, 8, 0); o.want.set(c.x + 1, 2, c.z); o.target.copy(o.want); }); await page.waitForTimeout(900); await shot("31-train-" + id);
    await page.click("#rideBtn"); await page.waitForTimeout(500); await shot("32-seat-" + id);
    say(new RegExp(hornTxt).test(await page.textContent("#hornBtn")), `${tag} the ${id} train's horn button says ${hornTxt}`);
    await page.click("#hornBtn");
    if (id === "xmas") say(await page.evaluate(() => window.__sl.train.cars[1].g.userData.roof.visible === false && !window.__sl.train.cars[0].g.userData.roof), `${tag} the roof is off the car you sit in, and the front car has none`);
    if (id === "steam") say(await page.evaluate(() => window.__sl.puffs.some(p => p.life > 0)), `${tag} the steam engine puffs smoke`);
    await page.click("#viewBtn"); await page.waitForTimeout(500); await shot("33-chase-" + id); await page.click("#viewBtn"); await page.click("#viewBtn"); await page.click("#viewBtn");
    await page.waitForSelector("#result.on", { timeout: 180000 });
    results[id] = await page.evaluate(() => { const r = window.__sl.ride.result; return [r.outcome, r.topMph, r.maxFt, r.time, r.screams, r.cost].join("/"); });
    await page.click("#resFix"); await page.waitForFunction(() => window.__sl.screen === "build");
    say(id !== "xmas" || await page.evaluate(() => window.__sl.train.cars[1].g.userData.roof.visible === true), `${tag} after the ${id} ride the train is back in the station whole`);
    await page.click("#trainBtn"); await page.waitForTimeout(200);
  }
  say(results.coaster === results.steam && results.coaster === results.xmas && /^home\//.test(results.coaster), `${tag} all three trains ride the same coaster the same way (${results.coaster})`);
  say(await page.evaluate(() => window.__sl.C.encodeTrack(window.__sl.B.seq, "haunt")) === "C2L2B2OL2S", `${tag} the share code has no train in it`);
  say(!errors.length, `${tag} no console errors ${errors.slice(0, 3).join(" | ")}`);
  await page.close();
}
await run(1920, 1080, "hd", true);
await run(1366, 768, "sm", false);
await riders(1366, 768, "sm");
await trains(1366, 768, "sm");
await trains(1920, 1080, "hd");
await browser.close(); srv.close();
if (bad) { console.error(bad + " failed"); process.exit(1); }
console.log("play gate ok");
