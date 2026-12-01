// Run: node extension/logic.test.js
const assert = require("assert");
const L = require("./logic.js");
const now = Date.parse("2026-01-01T00:00:00Z");
const mk = (id, prices, extra = {}) => ({
  id, question: "q" + id, outcomes: '["Yes","No"]', outcomePrices: JSON.stringify(prices),
  clobTokenIds: '["t0","t1"]', endDate: "2026-01-01T03:00:00Z", events: [{ id: "e" + id, slug: "s" + id }], ...extra,
});

const no = L.toPick(mk(1, ["0.07", "0.93"], { bestBid: "0.06" }), now);
assert.equal(no.side, "No"); assert.equal(no.kind, "no");
assert.equal(L.toPick(mk(7, ["0.9", "0.1"], { outcomes: '["Lakers","Celtics"]' }), now).kind, "named"); assert.equal(no.token, "t1");
assert.ok(Math.abs(no.buy - 0.94) < 1e-9, "NO costs 1 - best bid");
assert.equal(L.endsIn(no.endsMs), "3 hrs");
assert.equal(L.toPick({ outcomes: "bad" }), null);

const decided = L.toPick(mk(2, ["0.999", "0.001"], { bestAsk: "0.999" }), now);
assert.ok(!L.keep(decided, 0.9), "basically decided markets are hidden");
assert.ok(L.keep(no, 0.9) && !L.keep(no, 0.95));

const picks = [no, L.toPick(mk(3, ["0.95", "0.05"]), now), L.toPick(mk(4, ["0.9", "0.1"]), now),
  { ...L.toPick(mk(5, ["0.97", "0.03"]), now), eventId: "e3" }];
const c = L.combo(picks, 2, { 3: { verdict: "skip" } });
assert.deepEqual(c.legs.map(p => p.id), ["5", "1"], "skips Claude 'skip' and same-event repeats");
assert.deepEqual(L.combo(picks, 2, {}, { 5: 0 }).legs.map(p => p.id), ["3", "1"], "skips picks nobody is selling");
assert.equal(L.toPick(mk(6, ["0.995", "0.005"], { bestAsk: "0.84" }), now).buy, 0.995, "ignores a silly ask");
assert.ok(!L.keep({ ...no, endsMs: 5 * 60e3 }, 0.9), "too late to get in");
assert.ok(Math.abs(c.allWin - 0.97 * 0.93) < 1e-9);

assert.equal(L.room({ asks: [{ price: "0.95", size: "100" }, { price: "0.955", size: "100" }, { price: "0.99", size: "1000" }] }), 190.5);
assert.equal(L.result({ closed: true, outcomePrices: '["0","1"]' }, 1), "won");
assert.equal(L.result({ closed: true, outcomePrices: '["0","1"]' }, 0), "lost");
assert.equal(L.result({ closed: false }, 0), "waiting");
assert.equal(L.result({ closed: true, outcomePrices: '["0.5","0.5"]' }, 0), "refunded");
assert.deepEqual(L.combo(picks, 2, {}, { 5: null }).legs.map(p => p.id), ["5", "1"], "unknown room is not 'nobody selling'");
const s = [{ id: "a", chance: 0.99, buy: 0.99, endsMs: 1 }, { id: "b", chance: 0.91, buy: 0.92, endsMs: 1 }];
assert.deepEqual(L.sortPicks(s, "sure").map(p => p.id), ["a", "b"]);
assert.deepEqual(L.sortPicks(s, "pay").map(p => p.id), ["b", "a"], "best payout = cheapest price first");
console.log("logic ok");
