const $ = id => document.getElementById(id);
let picks = [], tab = "yes", ai = {}, mine = [], rooms = {}, searchId = 0;

const HINTS = {
  yes: "Things the crowd thinks WILL happen.",
  no: "Things the crowd thinks WON'T happen. You'd bet on “No”.",
  match: "Games and matchups. You'd bet on the named team, player or option.",
  combo: "The surest picks from different events, together.",
  mine: "",
};

const store = {
  get: keys => chrome.storage.local.get(keys),
  set: obj => chrome.storage.local.set(obj),
};

async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Polymarket said ${r.status}`);
  return r.json();
}

async function search() {
  const my = ++searchId; // a newer search wins over a slower older one
  const hours = +$("hours").value, sure = +$("sure").value, topic = $("topic").value;
  store.set({ prefs: { hours, sure, topic, sort: $("sort").value } });
  $("footer-odds").textContent = `${Math.round(sure * 100)}% likely still loses ${Math.round((1 - sure) * 100)} times in 100.`;
  $("status").textContent = "Looking through Polymarket...";
  const now = new Date(), end = new Date(now.getTime() + hours * 3600e3);
  const all = [];
  let capped = false;
  try {
    for (let page = 0; page < 10; page++) {
      const q = new URLSearchParams({
        active: "true", closed: "false", limit: "100", offset: String(page * 100),
        end_date_min: now.toISOString(), end_date_max: end.toISOString(),
        order: "volumeNum", ascending: "false",
      });
      if (topic) q.set("tag_id", topic);
      const batch = await getJSON(`${GAMMA}/markets?${q}`);
      all.push(...batch);
      if (batch.length < 100) break;
      capped = page === 9;
    }
  } catch (e) {
    if (my === searchId) $("status").textContent = "Couldn't reach Polymarket: " + e.message;
    return;
  }
  if (my !== searchId) return;
  const raw = all.map(m => toPick(m)).filter(p => p && p.chance >= sure);
  picks = sortPicks(raw.filter(p => keep(p, sure)), $("sort").value);
  const decided = raw.filter(p => p.buy > MAX_BUY).length;
  const late = raw.filter(p => p.buy <= MAX_BUY && p.endsMs <= MIN_LEFT_MS).length;
  $("status").textContent = [
    `${picks.length} picks found`,
    decided && `hid ${decided} already basically decided`,
    late && `hid ${late} ending in under 15 min`,
    capped && "only checked the 1,000 busiest markets",
  ].filter(Boolean).join(" · ");
  rooms = {};
  render();
}

function shown() {
  if (tab === "yes") return picks.filter(p => p.kind === "yes").slice(0, 20);
  if (tab === "no") return picks.filter(p => p.kind === "no").slice(0, 20);
  if (tab === "match") return picks.filter(p => p.kind === "named").slice(0, 20);
  if (tab === "combo") return combo(picks, +$("legs").value, ai, rooms).legs;
  return [];
}

function stake() { return Math.max(1, +$("stake").value || 10); }

function roomText(p) {
  const r = rooms[p.id];
  if (r === undefined) return "checking how much you can bet...";
  if (r === null) return "couldn't check how much you can bet";
  if (r < 1) return "nobody is selling at this price right now";
  return `you can bet up to about ${money(r)} at this price`;
}

function card(p, saved) {
  const div = document.createElement("div");
  div.className = "card";
  const a = ai[p.id] && { ...ai[p.id], verdict: ["safe", "careful", "skip"].includes(ai[p.id].verdict) ? ai[p.id].verdict : "careful" };
  const s = stake(), win = payout(s, p.buy) - s;
  div.innerHTML = `
    <div class="q"></div>
    <div class="big">${pct(p.chance)} likely: <span class="side"></span></div>
    <div class="line">Bet ${money(s)} to win ${money(win)}. If wrong, you lose the ${money(s)}.</div>
    <div class="line">Ends in ${endsIn(p.endsMs)} · ${roomText(p)}</div>
    ${a ? `<div class="row"><span class="tag ${a.verdict}">Claude: ${{ safe: "looks safe", careful: "be careful", skip: "skip it" }[a.verdict]}</span><span class="why"></span></div>` : ""}
    <div class="row"><a target="_blank" rel="noopener">Open on Polymarket</a>
      <button class="save">${saved ? "Saved ✓" : "Save pick"}</button></div>`;
  // Market text comes from the internet: set it as text, never as HTML.
  div.querySelector(".q").textContent = p.q;
  div.querySelector(".side").textContent = p.side.toUpperCase();
  if (a) div.querySelector(".why").textContent = a.why;
  div.querySelector("a").href = p.url;
  div.querySelector(".save").onclick = () => savePick(p);
  return div;
}

async function loadRooms(list) {
  const my = searchId;
  for (const p of list) {
    if (rooms[p.id] !== undefined) continue;
    let r = null;
    if (p.token) {
      try { r = room(await getJSON(`https://clob.polymarket.com/book?token_id=${encodeURIComponent(p.token)}`)); } catch {}
    }
    if (my !== searchId) return; // a new search started; these rooms are stale
    rooms[p.id] = r;
  }
  render(false);
}

function render(fetchRooms = true) {
  $("combo-controls").hidden = tab !== "combo";
  $("ai-bar").hidden = tab === "mine";
  $("hint").textContent = HINTS[tab];
  const list = $("list");
  list.textContent = "";
  if (tab === "mine") return renderMine(list);
  const items = shown();
  const savedIds = new Set(mine.map(m => m.id));
  if (tab === "combo" && items.length) {
    const s = stake(), n = items.length;
    const allWin = items.reduce((x, p) => x * p.chance, 1);
    const back = items.reduce((t, p) => t + payout(s, p.buy), 0);
    const box = document.createElement("div");
    box.className = "summary";
    box.innerHTML = `<div class="big">All ${n} win: ${pct(allWin)} likely</div>
      <div class="line">Bet ${money(s)} on each (${money(s * n)} total) to win ${money(back - s * n)} if all ${n} win.</div>
      <div class="line">Polymarket has no parlay slip for these, so you place each pick yourself.
        Picks come from different events. Ones Claude said to skip, or that nobody is selling, are left out.</div>`;
    list.append(box);
  }
  if (!items.length) {
    list.insertAdjacentHTML("beforeend", `<p class="line">${picks.length ? "Nothing on this tab." : "Hit “Find picks” to start."}</p>`);
    return;
  }
  items.forEach(p => list.append(card(p, savedIds.has(p.id))));
  // Combo: check the top candidates so legs nobody is selling get swapped out.
  if (fetchRooms) loadRooms(tab === "combo" ? sortPicks(picks, "sure").slice(0, 25) : items);
}

async function savePick(p) {
  if (mine.some(m => m.id === p.id)) return;
  mine.push({ id: p.id, q: p.q, side: p.side, sideIndex: p.sideIndex, buy: p.buy, chance: p.chance, url: p.url, savedAt: Date.now(), result: "waiting" });
  await store.set({ mine });
  render(false);
}

async function refreshMine() {
  for (const m of mine.filter(m => m.result === "waiting")) {
    try { m.result = result(await getJSON(`${GAMMA}/markets/${encodeURIComponent(m.id)}`), m.sideIndex); } catch {}
  }
  await store.set({ mine });
}

function renderMine(list) {
  const done = mine.filter(m => m.result === "won" || m.result === "lost"), won = done.filter(m => m.result === "won").length;
  const waiting = mine.filter(m => m.result === "waiting").length;
  const head = document.createElement("div");
  head.className = "summary";
  head.innerHTML = mine.length
    ? `<div class="big">${done.length ? `Won ${won} of ${done.length} finished picks` : "No finished picks yet"}</div>
       <div class="line">${waiting} still waiting · <button id="clear">Clear list</button></div>`
    : `<div class="line">Hit “Save pick” on anything to track whether it wins.</div>`;
  list.append(head);
  const clear = head.querySelector("#clear");
  if (clear) clear.onclick = async () => { if (confirm("Clear all saved picks?")) { mine = []; await store.set({ mine }); render(); } };
  for (const m of [...mine].reverse()) {
    const d = document.createElement("div");
    d.className = "card";
    d.innerHTML = `<div class="q"></div><div class="line"><span class="side"></span> at ${pct(m.chance)} likely ·
      <span class="${m.result}">${{ won: "Won", lost: "Lost", refunded: "Called off (refunded)", waiting: "Waiting" }[m.result]}</span></div>
      <div class="row"><a target="_blank" rel="noopener">Open</a></div>`;
    d.querySelector(".q").textContent = m.q;
    d.querySelector(".side").textContent = m.side.toUpperCase();
    d.querySelector("a").href = m.url;
    list.append(d);
  }
}

function askClaude() {
  const list = (tab === "combo" ? sortPicks(picks, "sure") : shown()).slice(0, 15); // combo always uses the surest
  if (!list.length) return;
  $("ask").disabled = true;
  chrome.runtime.sendMessage({
    type: "ask-claude",
    markets: list.map(p => ({ id: p.id, question: p.q, side: p.side, chance: pct(p.chance), ends_in: endsIn(p.endsMs), rules: p.rules })),
  });
}

chrome.storage.onChanged.addListener(ch => {
  if (ch.ai) { ai = ch.ai.newValue || {}; render(false); }
  if (ch.aiStatus) $("ai-status").textContent = ch.aiStatus.newValue || "";
  if (ch.aiBusy) $("ask").disabled = !!ch.aiBusy.newValue;
});

document.querySelectorAll(".tabs button").forEach(b => b.onclick = async () => {
  document.querySelectorAll(".tabs button").forEach(x => x.classList.toggle("on", x === b));
  tab = b.dataset.tab;
  render();
  if (tab === "mine") { await refreshMine(); render(); }
});
$("search").onclick = search;
$("ask").onclick = askClaude;
$("legs").onchange = $("stake").oninput = () => render(false);
$("sort").onchange = async () => {
  picks = sortPicks(picks, $("sort").value);
  const { prefs = {} } = await store.get("prefs");
  store.set({ prefs: { ...prefs, sort: $("sort").value } });
  render();
};

(async () => {
  const s = await store.get(["prefs", "ai", "mine", "aiStatus", "aiBusy"]);
  ai = s.ai || {}; mine = s.mine || [];
  $("ai-status").textContent = s.aiStatus || "";
  $("ask").disabled = !!s.aiBusy;
  if (s.prefs) { $("hours").value = s.prefs.hours; $("sure").value = s.prefs.sure; $("topic").value = s.prefs.topic; $("sort").value = s.prefs.sort || "sure"; }
  search();
})();
