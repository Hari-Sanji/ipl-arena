// End-to-end test of the auction engine over real HTTP and Socket.IO connections.
// Run with: npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ipl-arena-test-'));
process.env.DATA_DIR = tmp;
process.env.MONGODB_URI = '';
process.env.ADMIN_USERNAME = 'boss';
process.env.ADMIN_PASSWORD = 'test-admin-pass';
process.env.JWT_SECRET = 'test-secret';
process.env.NEXT_PLAYER_DELAY_MS = '60000'; // keep auto-picks out of the way; the test brings players out itself

const { createServer } = await import('../src/index.js');
const { io: ioc } = await import('socket.io-client');

let srv;
let base;
const sockets = [];

before(async () => {
  srv = await createServer();
  await new Promise((r) => srv.server.listen(0, r));
  base = `http://localhost:${srv.server.address().port}`;
});
after(() => {
  sockets.forEach((s) => s.close());
  srv.io.close();
  srv.server.close();
});

const post = async (url, body, token) => {
  const r = await fetch(base + url, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};
const connect = (token) =>
  new Promise((resolve, reject) => {
    const s = ioc(base, { auth: { token }, transports: ['websocket'] });
    sockets.push(s);
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
const emit = (s, ev, payload) => new Promise((r) => s.emit(ev, payload, r));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('full auction flow with server-side validation', { timeout: 60000 }, async () => {
  // accounts
  const a = await post('/api/auth/register', { username: 'alice', password: 'secret1', displayName: 'Alice' });
  const b = await post('/api/auth/register', { username: 'bob', password: 'secret2', displayName: 'Bob' });
  assert.equal(a.status, 200);
  const dup = await post('/api/auth/register', { username: 'ALICE', password: 'secret1' });
  assert.equal(dup.status, 409, 'usernames are unique regardless of case');
  const fakeAdmin = await post('/api/auth/register', { username: 'boss', password: 'whatever1' });
  assert.equal(fakeAdmin.status, 400, 'nobody can register the admin username');
  const badAdmin = await post('/api/auth/admin/login', { username: 'boss', password: 'nope' });
  assert.equal(badAdmin.status, 401);
  const adm = await post('/api/auth/admin/login', { username: 'boss', password: 'test-admin-pass' });
  assert.equal(adm.status, 200);

  // managers cannot use admin endpoints
  const forbidden = await post('/api/admin/rooms', { name: 'x' }, a.body.token);
  assert.equal(forbidden.status, 403);

  const room = await post('/api/admin/rooms', { name: 'Test Auction', config: { timerSeconds: 6, minSquad: 1, maxSquad: 3, maxOverseas: 1 } }, adm.body.token);
  const code = room.body.code;
  assert.match(code, /^[A-Z0-9]{6}$/);

  const sa = await connect(a.body.token);
  const sb = await connect(b.body.token);
  const sadm = await connect(adm.body.token);
  assert.equal((await emit(sa, 'room:join', { code })).ok, true);
  assert.equal((await emit(sb, 'room:join', { code })).ok, true);
  assert.equal((await emit(sadm, 'room:join', { code })).ok, true);

  // manager cannot run admin actions
  const sneaky = await emit(sa, 'admin:action', { type: 'start' });
  assert.equal(sneaky.ok, false);

  assert.equal((await emit(sa, 'team:select', { team: 'CSK' })).ok, true);
  const taken = await emit(sb, 'team:select', { team: 'CSK' });
  assert.equal(taken.ok, false, 'two people cannot own one team');
  assert.equal((await emit(sb, 'team:select', { team: 'MI' })).ok, true);

  assert.equal((await emit(sadm, 'admin:action', { type: 'start' })).ok, true);
  assert.equal((await emit(sa, 'team:select', { team: 'RCB' })).ok, false, 'teams lock after start');
  const r = srv.manager.rooms.get(code);
  const poolIds = Object.keys(r.s.pool);
  assert.equal(new Set(poolIds).size, poolIds.length, 'each player appears once');

  assert.equal((await emit(sadm, 'admin:action', { type: 'startSet', setId: 'batsmen' })).ok, true);
  const kohli = [...srv.manager.players.values()].find((p) => p.name === 'Virat Kohli');
  assert.equal((await emit(sadm, 'admin:action', { type: 'present', playerId: kohli.id })).ok, true);
  assert.equal(r.s.lot.playerId, kohli.id);

  // Both teams bid the same amount at the same moment: exactly one is accepted.
  const amount = kohli.basePrice;
  const [ra, rb] = await Promise.all([emit(sa, 'bid', { amount }), emit(sb, 'bid', { amount })]);
  assert.equal([ra.ok, rb.ok].filter(Boolean).length, 1, 'only one simultaneous bid wins');
  const leader = ra.ok ? 'CSK' : 'MI';
  const other = ra.ok ? sb : sa;
  assert.equal(r.s.lot.leader, leader);

  // The same team cannot raise itself.
  const self = await emit(ra.ok ? sa : sb, 'bid', { amount: r.s.lot.currentBid + 10 });
  assert.equal(self.ok, false);

  // Wrong amount is rejected as stale; the correct next amount is accepted and resets the timer.
  assert.equal((await emit(other, 'bid', { amount: amount + 1 })).ok, false);
  await wait(2000);
  const before = r.s.lot.endsAt;
  const up = await emit(other, 'bid', { amount: r.publicState().nextBid });
  assert.equal(up.ok, true);
  assert.ok(r.s.lot.endsAt - Date.now() > 5500, 'timer reset to the full 6 seconds');
  assert.ok(r.s.lot.endsAt > before);

  // Purse cannot go negative.
  const big = await emit(ra.ok ? sa : sb, 'bid', { amount: 999999 });
  assert.equal(big.ok, false);

  // Let the timer run out: the server sells to the highest bidder automatically.
  const winner = r.s.lot.leader;
  const price = r.s.lot.currentBid;
  await new Promise((res) => sadm.once('lot:closed', res));
  await wait(50);
  assert.equal(r.s.lot, null, 'player decided without the admin');
  assert.equal((await emit(other, 'bid', { amount: amount + 20 })).ok, false, 'no bids after time is up');
  assert.ok(r.s.nextAt > Date.now(), 'next player is scheduled automatically');
  assert.equal(r.s.teams[winner].players.length, 1);
  assert.equal(r.s.teams[winner].purse, r.s.teams[winner].startPurse - price);
  assert.equal(r.s.pool[kohli.id].status, 'sold');

  // Overseas limit (1) is enforced.
  const overseas = [...srv.manager.players.values()].filter((p) => p.overseas && r.s.pool[p.id]?.setId === 'batsmen').slice(0, 2);
  for (const p of overseas) {
    await emit(sadm, 'admin:action', { type: 'present', playerId: p.id });
    await emit(sa, 'bid', { amount: p.basePrice });
    const sold = await emit(sadm, 'admin:action', { type: 'sell' });
    if (!sold.ok) await emit(sadm, 'admin:action', { type: 'unsold' });
  }
  assert.equal(r.s.lot, null);
  const csk = r.s.teams.CSK;
  assert.ok(csk.players.filter((x) => x.overseas).length <= 1, 'overseas limit holds');

  // Unsold flow and skip
  const pend = Object.entries(r.s.pool).filter(([, e]) => e.status === 'pending' && e.setId === 'batsmen').map(([id]) => id);
  await emit(sadm, 'admin:action', { type: 'present', playerId: pend[0] });
  assert.equal((await emit(sadm, 'admin:action', { type: 'unsold' })).ok, true);
  assert.equal(r.s.pool[pend[0]].status, 'unsold');

  // Pause freezes the clock
  await emit(sadm, 'admin:action', { type: 'present', playerId: pend[1] });
  await emit(sadm, 'admin:action', { type: 'pause' });
  assert.equal((await emit(sa, 'bid', { amount: 1 })).ok, false);
  await wait(300);
  await emit(sadm, 'admin:action', { type: 'resume' });
  assert.equal(r.s.lot.phase, 'bidding');
  await emit(sadm, 'admin:action', { type: 'skip' });

  // Cannot start another set before finishing this one
  assert.equal((await emit(sadm, 'admin:action', { type: 'startSet', setId: 'bowlers' })).ok, false);

  // Ensure both teams meet the 1-player minimum, then complete.
  if (!r.s.teams.MI.players.length || !r.s.teams.CSK.players.length) {
    for (const code2 of ['MI', 'CSK']) {
      if (r.s.teams[code2].players.length) continue;
      const pid = Object.entries(r.s.pool).find(([id, e]) => e.status === 'pending' && e.setId === 'batsmen' && !srv.manager.players.get(id).overseas)[0];
      await emit(sadm, 'admin:action', { type: 'present', playerId: pid });
      await emit(code2 === 'MI' ? sb : sa, 'bid', { amount: srv.manager.players.get(pid).basePrice });
      await emit(sadm, 'admin:action', { type: 'sell' });
    }
  }
  const done = await emit(sadm, 'admin:action', { type: 'complete' });
  assert.equal(done.ok, true, done.error);
  assert.equal(r.s.status, 'completed');
  assert.equal(r.s.analysis.teams.length, 2);
  for (const t of r.s.analysis.teams) assert.ok(t.overall >= 0 && t.overall <= 100);

  // History is stored and downloadable
  const hist = await fetch(`${base}/api/admin/history`, { headers: { authorization: `Bearer ${adm.body.token}` } }).then((x) => x.json());
  assert.equal(hist.auctions.length, 1);
  const x = await fetch(`${base}/api/rooms/${code}/export.xlsx`, { headers: { authorization: `Bearer ${a.body.token}` } });
  assert.equal(x.status, 200);
  assert.ok((await x.arrayBuffer()).byteLength > 1000);
});

test('auto-run: unsold on no bids, then a random player from the set comes out', { timeout: 30000 }, async () => {
  const adm = await post('/api/auth/admin/login', { username: 'boss', password: 'test-admin-pass' });
  const u1 = await post('/api/auth/register', { username: 'carol', password: 'secret3' });
  const u2 = await post('/api/auth/register', { username: 'dave', password: 'secret4' });
  const room = await post('/api/admin/rooms', { name: 'Auto', config: { timerSeconds: 6 } }, adm.body.token);
  const code = room.body.code;
  const s1 = await connect(u1.body.token);
  const s2 = await connect(u2.body.token);
  const sa = await connect(adm.body.token);
  for (const s of [s1, s2, sa]) await emit(s, 'room:join', { code });
  await emit(s1, 'team:select', { team: 'RR' });
  await emit(s2, 'team:select', { team: 'GT' });
  await emit(sa, 'admin:action', { type: 'start' });
  const r = srv.manager.rooms.get(code);
  // Shorten the pause between players for this test.
  r.scheduleNextOriginal = r.scheduleNext;
  r.scheduleNext = (d) => r.scheduleNextOriginal(Math.min(d ?? 300, 300));
  await emit(sa, 'admin:action', { type: 'startSet', setId: 'wicketkeepers' });
  await wait(600);
  assert.ok(r.s.lot, 'first player comes out by itself after the set opens');
  const first = r.s.lot.playerId;
  assert.equal(r.s.pool[first].setId, 'wicketkeepers');
  // nobody bids: unsold automatically, then the next player appears
  await new Promise((res) => sa.once('lot:closed', res));
  await wait(50);
  assert.equal(r.s.pool[first].status, 'unsold');
  await wait(600);
  assert.ok(r.s.lot && r.s.lot.playerId !== first, 'a new player is on stage');
  assert.equal(r.s.pool[r.s.lot.playerId].setId, 'wicketkeepers');
  // pause stops the auto-run
  await emit(sa, 'admin:action', { type: 'skip' });
  await emit(sa, 'admin:action', { type: 'pause' });
  await wait(600);
  assert.equal(r.s.lot, null, 'nothing comes out while paused');
});
