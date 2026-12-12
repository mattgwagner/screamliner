// Gate 1 (no browser): every job has a known answer that passes, and the lesson cases fail the way the game says they do.
import * as C from '../public/core.js';
export const SOLVE = {
  round: 'l l st l l',
  moon: 'liftx2 l l dnx4 l l st',
  fast: 'liftx3 l l dn2x3 st l l',
  hills: 'liftx2 st dn2x2 upx2 l l dnx2 stx6 l l',
  boo: 'liftx2 st dn2x2 tun l l stx7 l l',
  loop: 'liftx3 l l dn2x3 loop l l st',
  gentle: 'lift st dn2 stx3 l l lift st dn2 stx4 l l',
  flop: 'liftx3 st dn2x3 up',
  long: 'stx7 l st l lift st dn2 stx3 lift st dn2 stx3 l st l stx4',
  finale: 'liftx4 l l dn2x4 loop tun l l stx2',
  twist: 'liftx4 l l dn2x4 cork cork l l stx3',
  leap: 'liftx3 l l dn2x3 jump l l st',
  moonshot: 'stx3 boost up',
  gobble: 'boost liftx2 l l dn2x2 stx2 l l',
  gauntlet: 'boost upx4 l l dn2x2 boost loop cork l l st',
  deep: 'liftx4 l l dn2x4 loop tun l l stx2',
  exact: 'liftx4 l l dn2x4 tun tun l l boost',
  trio: 'liftx4 l st l dn2x4 loop jump l st l cork st',
  moonloop: 'st l l loop l l',
  moonjump: 'boost jump l l stx4 l l',
  moonwalk: 'stx7 l st l lift st dn2 stx3 lift st dn2 stx3 l st l stx4',
  seasprint: 'liftx2 l l dn2x2 boost l l',
  seahills: 'liftx3 stx2 l l dn2x3 upx2 dnx2 l l st',
  seawhirl: 'boost cork l l boost cork tun l l',
  sky: 'lift5x3 st l l dn5x3 stx3 l l st',
  hyper: 'lift5x3 l l dn5x3 stx2 l l st',
  megaloop: 'lift5 lift l l dn5 dn2 loop2 l l stx2',
  sleigh: 'lift st dn2 stx3 lift st dn2 stx1 l stx8 l lift st dn2 stx3 lift st dn2 stx11 l stx8 l stx9',
  snowball: 'lift5x3 st dn5x3 up',
  northstar: 'lift5x4 l l dn5x4 loop2 jump cork l l stx6',
};
// answers that also earn each job's bonus star
export const BONUS = {
  ...SOLVE,
  fast: 'liftx4 l l dn2x4 st l l',
  boo: 'liftx3 st l l st dn2x3 tun tun l l st',
  loop: 'liftx4 l l dn2x4 loop loop l l stx3',
  long: 'stx7 l st l lift st dn2 stx2 lift st dn2 stx1 lift st dn2 l st l stx4',
  leap: 'liftx4 l l dn2x4 jump jump l l stx3',
  moonshot: 'liftx3 boost dn2x3 up',
  gauntlet: 'boost upx4 l l dn2x2 boost loop cork l l tun',
  deep: 'liftx2 l l dn2 boost loop dn2 l l stx2',
  exact: 'liftx3 st l l dn2x3 loop boost l l boost',
  trio: 'boost cork l l boost loop jump l l st',
  moonloop: 'stx3 l l loop loop l l',
  moonjump: 'boost jump l l boost jump st l l',
  moonwalk: 'stx7 l stx3 l lift st dn2 stx3 lift st dn2 stx3 l stx3 l stx4',
  seasprint: 'liftx2 l l dn2x2 boost tun l l st',
  seahills: 'liftx3 st l l dn2x3 up dn st l l st',
  seawhirl: 'liftx3 st l l dn2x3 boost cork cork tun l l stx4',
  sky: 'lift5x4 l l dn5x4 stx2 l l st',
  hyper: 'lift5x4 l l dn5x4 stx2 l l st',
  megaloop: 'lift5x2 l l dn5x2 loop2 loop2 l l stx5',
  sleigh: 'lift st dn2 stx3 lift st dn2 stx3 l stx8 l lift st dn2 stx3 lift st dn2 stx13 l stx8 l stx9',
  snowball: 'lift5x3 boost2 dn5x3 up',
};
let bad = 0;
const say = (ok, msg) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + msg); };
const verbose = process.argv.includes('-v');
const sim = s => C.simulate(C.layout(C.parseSeq(s)));
if (import.meta.main ?? true) {
  for (const job of C.JOBS) {
    const want = C.parseSeq(SOLVE[job.id]), lay = C.layout(want, job.park);
    const res = C.simulate(lay, C.PARKS[job.park || 'haunt'], job.chase);
    const rules = C.checkRules(job.req, lay, res), bonus = C.checkRules(job.bonus, lay, res);
    const used = lay.seq.every(t => job.pieces.includes(t));
    say(C.allOk(rules) && used && lay.seq.length === want.length, `${job.id}: ${res.outcome} $${lay.cost} ${res.topMph}mph ${res.maxFt}ft ${res.time}s screams ${res.screams} hills ${res.hills} loops ${res.loops} flop ${res.flopFt}ft bonus:${C.allOk(bonus)} placed ${lay.seq.length}/${want.length}`);
    if (verbose || !C.allOk(rules)) console.log('     ', rules.filter(r => verbose || r.ok !== true).map(r => `${r.label}=${r.ok}(${r.now})`).join(' | '), res.stall || '');
  }
  for (const job of C.JOBS) {
    const want = C.parseSeq(BONUS[job.id]), lay = C.layout(want, job.park), res = C.simulate(lay, C.PARKS[job.park || 'haunt'], job.chase);
    say(C.allOk(C.checkRules(job.req, lay, res)) && C.allOk(C.checkRules(job.bonus, lay, res)) && lay.seq.every(t => job.pieces.includes(t)) && lay.seq.length === want.length, `${job.id} bonus star is reachable ($${lay.cost})`);
  }
  // the lessons the game teaches have to be true in the physics
  say(sim('lift st dn2 upx2 stx3').outcome === 'stuck', 'a coasting hill as tall as the drop gets stuck');
  say(sim('liftx2 st dn2x2 upx3 st').outcome === 'fly', 'a hill 10 ft lower than the drop makes it');
  say(sim('liftx2 dn2 stx2 dn2 st r r stx9 r r st').hills === 1, 'two drops with a flat between them are one hill, not two');
  say(!C.canPlace(C.layout(C.parseSeq('stx8')), 'l').ok && /Undo/.test(C.canPlace(C.layout(C.parseSeq('stx8')), 'l').why), 'a track run to the fence says to undo');
  say(sim('lift dn2 jump up up').fell && sim('lift dn2 jump up up').outcome === 'fly', 'a train that rolls back onto a Fire Jump goes in the pit');
  say(sim('lift up dn jump st').fell === false || sim('st jump st').fell, 'a slow train does not clear a Fire Jump');
  say(sim('st jump st').fell && sim('liftx2 dn2x2 jump st').jumps === 1, 'slow falls in, fast clears');
  say(C.decodeTrack('D') === null && C.decodeTrack('') === null && C.decodeTrack('S999K').dropped && C.decodeTrack(C.encodeTrack(C.parseSeq(SOLVE.finale), 'moon')).park === 'moon', 'share codes refuse junk and round-trip');
  { const pth = C.buildPath(C.layout(C.parseSeq(SOLVE.twist))); let low = 9; for (let i = 0; i < pth.M; i++) low = Math.min(low, pth.P[i].y + pth.N[i].y * 1.7); say(low > 0.6, 'a rider upside down in a ground-level Twister stays above the ground (' + low.toFixed(2) + ' m)'); }
  { const g = q => C.simulate(C.layout(C.parseSeq(q)), C.PARKS.haunt, C.GOBBLER);
    say(['liftx2 l l dnx4 l l st', 'liftx4 l l dn2x4 loop tun l l stx2', 'liftx2 dn2 l l stx3 dn2 l l', 'liftx2 l l dn2x2 stx2 l l st'].every(q => g(q).outcome === 'caught'), 'the Gobbler catches a train that starts on a slow Chain Lift');
    say(g('boost liftx2 l l dn2x2 stx2 l l').outcome === 'home' && g('l l st l l').outcome === 'home', 'a Rocket start gets the same coaster home ahead of it');
    say(C.simulate(C.layout(C.parseSeq('up lift dn2 up dn2 l l st cork tun tun tun l l')), C.PARKS.haunt, C.JOBS.find(j => j.id === 'gauntlet').chase).outcome === 'caught', 'the Gauntlet catches an 8-scream coaster with no Rocket');
    { const r = g('boost upx6 l l'); say(r.outcome === 'caught', 'a train that rolls back into the Gobbler is caught'); }
    say(sim(SOLVE.finale).gapFt === null && g(SOLVE.gobble).gapFt > 0, 'no Gobbler, no gap; a chase reports the closest it got'); }
  { const w = q => C.simulate(C.layout(C.parseSeq(q)), C.PARKS.sea), a = w('liftx3 st dn2x3 stx2'), b = w('stx3 boost up');
    say(a.topMph < 30 && sim('liftx3 st dn2x3 stx2').topMph > 38, 'under the sea a 60 ft drop makes much less speed (' + a.topMph + ' mph)');
    say(w('liftx3 l l dn2x3 loop l l st').outcome === 'stuck' && sim('liftx3 l l dn2x3 loop l l st').outcome === 'home', 'a 60 ft drop makes the loop in air and not in water');
    say(b.flopFt < 80 && C.decodeTrack(C.encodeTrack(['st', 'st'], 'sea')).park === 'sea', 'water stops flying riders fast (' + b.flopFt + ' ft), and a sea coaster keeps its park in the share code'); }
  { const m = q => C.simulate(C.layout(C.parseSeq(q)), C.PARKS.moon), w = q => C.simulate(C.layout(C.parseSeq(q)), C.PARKS.sea);
    say(m('st l l loop l l').outcome === 'home' && sim('st l l loop l l').outcome === 'stuck', 'on the Moon the station push gets around a loop, at the fairground it does not');
    say(m('liftx4 l l dn2x4 jump l l').fell && m('boost jump l l stx4 l l').jumps === 1, 'on the Moon an 80 ft drop is too slow for a Fire Jump and a Rocket is not');
    say(m('liftx4 l l dn2x4 st').topMph === 21 && m('lift st dn2 stx3').topMph === 15, 'the Moon speeds the tips quote: 80 ft is 21 mph, 20 ft is 15 mph');
    say(w('liftx4 l l dn2x4 st l l').topMph === 24 && w('liftx4 l l dn2x4 st l l').topMph < 30 && w('liftx2 l l dn2x2 boost l l').topMph >= 30, 'under the sea an 80 ft drop is 24 mph, so 30 mph takes a Rocket');
    say(w('liftx3 stx3 l l dn2x3 upx3 dnx3 l l st').outcome === 'stuck' && w(SOLVE.seahills).hills === 2, 'under the sea a 30 ft hill after a 60 ft drop gets stuck and a 20 ft one makes it');
    const ex = C.JOBS.find(j => j.id === 'exact'), over = C.layout(C.parseSeq('liftx4 l l dn2x4 loop tun l l stx2'));
    say(over.cost === 510 && !C.allOk(C.checkRules(ex.req, over, C.simulate(over))), 'Exact Change turns down a ride home that costs $510');
    say(C.jobNeeds(C.JOBS[0]) === null && C.jobNeeds(C.JOBS.find(j => j.id === 'moonshot')) === 'leap' && C.jobNeeds(C.JOBS.find(j => j.id === 'deep')) === 'gauntlet' && C.jobNeeds(ex) === 'gauntlet' && C.jobNeeds(C.JOBS.find(j => j.id === 'gobble')) === 'leap' && C.jobNeeds(C.JOBS.find(j => j.id === 'moonloop')) === 'moonshot', 'each job opens after the one before it in its own park');
    say(C.TABS.every(t => C.tabJobs(t.id).length && C.tabJobs(t.id).length <= 16) && C.JOBS.every(j => C.RIDERS.some(r => r.id === j.who)), 'no park tab holds more than 16 jobs, and every job is ordered by a real rider'); }
  { const n = q => C.simulate(C.layout(C.parseSeq(q), 'pole')), placed = (q, park) => C.layout(C.parseSeq(q), park).seq.length;
    say(Math.abs(n('lift5x2 l l dn5x2 stx2 l l st').topMph - 55) <= 1 && n('lift5x3 l l dn5x3 stx2 l l st').topMph >= 65 && n('lift5x3 l l dn5x3 stx2 l l st').topMph <= 67 && n('lift5x4 l l dn5x4 stx2 l l st').topMph === 75, 'the North Pole speeds the tips quote: 100 ft about 55 mph, 150 ft about 66, 200 ft 75');
    say(n('liftx3 l l dn2x3 loop2 l l stx2').outcome === 'stuck' && n(SOLVE.megaloop).outcome === 'home', 'a 60 ft drop cannot make the 60 ft Mega Loop and a 70 ft drop can');
    say(n('lift5x4 st dn5x4 stx3').time < 30, 'a Mega Lift pulls the train up its steep climb without stalling');
    say(placed('lift5x4 dn5x4', 'pole') === 8 && placed('lift5x5', 'pole') === 4 && placed('lift5x2', 'haunt') === 1, 'the North Pole goes up to 200 ft and the other parks stop at 90 ft');
    say(placed('stx13', 'pole') === 13 && placed('stx13', 'haunt') === 8, 'the North Pole plot is bigger than the fairground');
    const code = C.encodeTrack(C.parseSeq(SOLVE.northstar), 'pole'), back = C.decodeTrack(code);
    C.layout(['st'], 'sea'); C.decodeTrack(code);
    say(/^N-/.test(code) && back.park === 'pole' && back.seq.join() === C.parseSeq(SOLVE.northstar).join() && C.START === C.GRIDS.small.start, 'a North Pole code keeps its park and its mega pieces, and reading one leaves the grid as it was');
    say(C.JOBS.filter(j => j.park !== 'pole').every(j => !j.pieces.some(t => ['lift5', 'dn5', 'loop2', 'boost2'].includes(t))), 'the mega pieces stay out of the older jobs'); }
  say(sim('lift dn2 loop st').outcome === 'stuck', 'a 20 ft drop cannot make a 30 ft loop');
  say(sim('liftx2 dn2x2 loop st').outcome === 'fly', 'a 40 ft drop makes the loop');
  say(sim('st l l stx2 l l').outcome === 'home', 'a small flat circuit rolls home on the launch alone');
  say(sim('stx8').outcome === 'fly' && sim('stx8').flopFt < 40, 'a slow run off the end is a small flop');
  for (const [ft, s] of [[20, 'lift st dn2 stx3'], [40, 'liftx2 st dn2x2 stx3'], [60, 'liftx3 st dn2x3 stx2'], [80, 'liftx4 l l dn2x4 st']]) console.log(`      ${ft} ft drop -> top ${sim(s).topMph} mph`);
  if (bad) { console.error(bad + ' failed'); process.exit(1); }
  console.log('jobs gate ok');
}
