// Pure math and formatting. No browser APIs, so `node logic.test.js` can check it.
const GAMMA = "https://gamma-api.polymarket.com";
const MAX_BUY = 0.995; // pricier than this pays under 0.5%: basically already decided
const MIN_LEFT_MS = 15 * 60e3; // under 15 min left: too late to get in

function num(x) { const n = parseFloat(x); return Number.isFinite(n) ? n : null; }

// Turn one Polymarket market into a "pick" on its likelier side, or null.
function toPick(m, now = Date.now()) {
  let outcomes, prices, tokens;
  try {
    outcomes = JSON.parse(m.outcomes);
    prices = JSON.parse(m.outcomePrices).map(Number);
    tokens = JSON.parse(m.clobTokenIds || "[]");
  } catch { return null; }
  if (outcomes.length !== 2 || prices.length !== 2 || prices.some(isNaN)) return null;
  const i = prices[0] >= prices[1] ? 0 : 1;
  // What you'd actually pay right now: YES costs the best ask, NO costs 1 - best bid.
  const ask = i === 0 ? num(m.bestAsk) : (num(m.bestBid) !== null ? 1 - num(m.bestBid) : null);
  // Stale or empty books can show a silly ask; only trust it near the market price.
  const buy = ask && Math.abs(ask - prices[i]) <= 0.03 ? Math.max(ask, prices[i]) : prices[i];
  const ev = (m.events && m.events[0]) || {};
  return {
    id: String(m.id),
    q: m.question,
    side: outcomes[i],
    sideIndex: i,
    // yes / no for plain questions, "named" for matchups (Lakers vs Celtics, Over/Under).
    kind: /^yes$/i.test(outcomes[i]) ? "yes" : /^no$/i.test(outcomes[i]) ? "no" : "named",
    chance: prices[i],
    buy,
    endsMs: Date.parse(m.endDate) - now,
    eventId: String(ev.id || m.id),
    url: `https://polymarket.com/event/${ev.slug || m.slug}`,
    token: tokens[i] || null,
    rules: String(m.description || "").slice(0, 1500),
  };
}

function keep(p, sure) {
  return p && p.chance >= sure && p.buy <= MAX_BUY && p.endsMs > MIN_LEFT_MS;
}

function payout(stake, buy) { return stake / buy; }

// "sure": likeliest first. "pay": biggest win for the money first (within the chosen odds).
function sortPicks(picks, mode) {
  const by = mode === "pay" ? (a, b) => a.buy - b.buy : (a, b) => b.chance - a.chance;
  return [...picks].sort((a, b) => by(a, b) || a.endsMs - b.endsMs);
}

// Best N picks from different events (same-event picks win or lose together).
function combo(picks, n, ai = {}, rooms = {}) {
  const seen = new Set(), legs = [];
  for (const p of [...picks].sort((a, b) => b.chance - a.chance)) {
    if (seen.has(p.eventId) || (ai[p.id] && ai[p.id].verdict === "skip") || (typeof rooms[p.id] === "number" && rooms[p.id] < 1)) continue;
    seen.add(p.eventId); legs.push(p);
    if (legs.length === n) break;
  }
  const allWin = legs.reduce((x, p) => x * p.chance, 1);
  return { legs, allWin };
}

// Dollars you can buy near the best price (within 1 cent), from a CLOB order book.
function room(book) {
  const asks = (book.asks || []).map(a => ({ p: +a.price, s: +a.size })).filter(a => a.p > 0);
  if (!asks.length) return 0;
  const best = Math.min(...asks.map(a => a.p));
  return asks.filter(a => a.p <= best + 0.01).reduce((t, a) => t + a.p * a.s, 0);
}

function result(market, sideIndex) {
  if (!market.closed) return "waiting";
  try {
    const p = JSON.parse(market.outcomePrices).map(Number);
    if (p[sideIndex] === 1) return "won";
    if (p[sideIndex] === 0) return "lost";
    if (p.every(x => x > 0 && x < 1)) return "refunded"; // called off, paid out 50/50
  } catch {}
  return "waiting";
}

function endsIn(ms) {
  const min = Math.round(ms / 60000);
  if (min < 60) return `${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} hr${h === 1 ? "" : "s"}`;
  return `${Math.round(h / 24)} days`;
}

const money = x => "$" + (x >= 100 ? Math.round(x).toLocaleString("en-US") : x.toFixed(2));
const pct = x => (x * 100).toFixed(x > 0.99 ? 1 : 0) + "%";

if (typeof module !== "undefined") module.exports = { toPick, keep, payout, sortPicks, combo, room, result, endsIn, money, pct, MAX_BUY, MIN_LEFT_MS };
