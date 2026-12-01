// Runs the Claude check in the background so it keeps going if the popup closes.
// Results land in chrome.storage.local under "ai" and the popup redraws from there.
const HOST = "com.polysure.helper";
const WEEK = 7 * 864e5;

// A worker that restarted mid-check never gets the answer: clear its stuck status.
chrome.storage.local.set({ aiStatus: "", aiBusy: false });

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg.type !== "ask-claude") return;
  chrome.storage.local.set({ aiBusy: true, aiStatus: "Claude is checking these picks (about a minute)..." });
  // An open native port keeps this service worker alive until Claude answers.
  const port = chrome.runtime.connectNative(HOST);
  let answered = false;
  port.onMessage.addListener(async res => {
    answered = true;
    port.disconnect();
    let status = "";
    if (res.error) status = "Claude check failed: " + res.error;
    else if (!res.results || !res.results.length) status = "Claude gave no usable answer. Try again.";
    else {
      const { ai = {} } = await chrome.storage.local.get("ai");
      for (const id in ai) if (Date.now() - ai[id].at > WEEK) delete ai[id];
      for (const r of res.results) ai[r.id] = { verdict: r.verdict, why: r.why, at: Date.now() };
      await chrome.storage.local.set({ ai });
    }
    chrome.storage.local.set({ aiBusy: false, aiStatus: status });
  });
  port.onDisconnect.addListener(() => {
    if (answered) return;
    const err = chrome.runtime.lastError && chrome.runtime.lastError.message;
    chrome.storage.local.set({
      aiBusy: false,
      aiStatus: /not found|forbidden/i.test(err || "")
        ? "Claude helper isn't set up yet. Run helper/install.sh once (see README)."
        : "Claude helper stopped: " + (err || "no answer"),
    });
  });
  port.postMessage({ type: "analyze", markets: msg.markets });
  reply({ ok: true });
});
