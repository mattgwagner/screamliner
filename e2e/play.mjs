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
  say(await page.locator("#jobGrid .card.locked").count() === Object.keys(SOLVE).length - 1, `${tag} only the first job starts unlocked`);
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
      await page.click("#resMenu"); await page.click(`.card[data-job="${id}"]`);
      if (id === "moon") for (const k of ["c", "c", "ArrowLeft", "ArrowLeft", "d", "d", "d", "d", "ArrowLeft", "ArrowLeft", "ArrowUp"]) await page.keyboard.press(k);
      else await page.evaluate(s => window.__sl.setSeq(s), SOLVE[id]);
      await page.waitForTimeout(300); await shot("10-build-" + id);
      r = await rideOut(true, ["loop", "boo", "finale", "flop", "twist", "leap", "moonshot", "gobble", "gauntlet", "deep"].includes(id) ? "11-ride-" + id : null);
      say(r.title === "JOB DONE!" && r.stars >= 2, `${tag} ${id}: ${r.title} ${r.stars} stars, ${r.res.topMph} mph ${r.res.maxFt} ft ${r.res.time}s`);
      if (["flop", "finale", "moonshot", "twist", "gauntlet"].includes(id)) await shot("12-result-" + id);
      if (id === "finale") say(await page.locator("#result .photo img").count() === 1, `${tag} a ride with a big drop gets a ride photo`);
    }
    // a wrong guess and a stuck train explain themselves
    await page.click("#resMenu"); await page.click('.card[data-job="hills"]'); await page.evaluate(() => window.__sl.setSeq("lift st dn2 upx2 stx3"));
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
    await page.click('[data-prop="balloons"]'); for (const [x, y] of [[1250, 420], [1350, 520], [1150, 600], [1450, 380]]) await page.mouse.click(x, y);
    await page.click("#parkSea"); await page.waitForTimeout(500); await shot("16c5-sea-build"); await inside("free build under the sea");
    await page.click("#rideBtn"); await page.waitForSelector("#result.on", { timeout: 180000 }); await shot("16c6-sea-flop");
    const seaFt = await page.evaluate(() => window.__sl.ride.result.flopFt);
    say(seaFt < 100, `${tag} water stops a flop short (${seaFt} ft)`);
    await page.click("#resFix");
    await page.click("#parkMoon"); await page.waitForTimeout(400); await shot("16d-moon-build");
    await page.click("#rideBtn"); await page.keyboard.press(" "); await page.waitForSelector("#result.on", { timeout: 180000 }); await shot("16e-moon-flop");
    const moonFt = await page.evaluate(() => window.__sl.ride.result.flopFt);
    say(moonFt > 150 && moonFt < 400, `${tag} the same coaster flops differently on the Moon (${moonFt} ft)`);
    await page.click("#resFix"); await page.click("#slotDel"); await page.click("#slotDel");
    await page.click("#buildBack");
    say(await page.locator("#jobGrid .card.locked").count() === 0, `${tag} every job is open after finishing them`);
    await shot("17-menu-done");
    say(await page.locator("#badges .bdg.on").count() >= 8, `${tag} badges earned along the way show in the office (${await page.locator("#badges .bdg.on").count()})`);
    await page.reload(); await page.waitForFunction(() => window.__sl && window.__sl.screen === "title"); await page.click("#playBtn");
    say(await page.evaluate(n => window.__sl.save && Object.keys(window.__sl.save.stars).length === n && window.__sl.save.tracks.length === 2 && window.__sl.save.tracks[1].seq.length === 3, Object.keys(SOLVE).length), `${tag} a reload keeps the stars and both free coasters`);
    await page.click("#menuBack"); await page.click("#whoBtn"); await page.click("#whoList .warn"); await page.waitForTimeout(200); await page.click("#whoList .warn");
    say(await page.locator("#whoList .row").count() === 0, `${tag} a player can be deleted`);
  }
  say(!errors.length, `${tag} no console errors ${errors.slice(0, 3).join(" | ")}`);
  await page.close();
}
await run(1920, 1080, "hd", true);
await run(1366, 768, "sm", false);
await browser.close(); srv.close();
if (bad) { console.error(bad + " failed"); process.exit(1); }
console.log("play gate ok");
