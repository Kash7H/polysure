# Polysure

A free, open-source Chrome extension that finds the surest Polymarket picks ending soon and explains them in plain words.

- **Likely YES / Likely NO / Games**: markets where one side is 80–95%+ likely, ending within 3 hours to a month.
- **Plain numbers**: "93% likely: NO · Bet $10 to win $0.75. If wrong, you lose the $10 · Ends in 3 hrs · You can bet up to about $2,400 at this price".
- **Combo**: picks the best 2–6 from different events and shows the chance they *all* win, plus what you'd win betting on each.
- **Ask Claude**: Claude reads each market's rules and says *looks safe*, *be careful* or *skip it*, with one plain sentence on why. It runs on **your own Claude subscription** through the `claude` command, so there's no API key and no extra cost.
- **My picks**: save picks and see later how many actually won.
- **Show first**: *Surest* (likeliest first) or *Best payout* (biggest win for your bet, still above your odds pick).
- Topic filter: sports, crypto, politics, and more.

Polysure only reads public Polymarket data. It never places bets and never touches your wallet.

## Install

1. Download this repo (green **Code** button → Download ZIP, then unzip it), or `git clone` it.
2. In Chrome, open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and pick the `extension` folder.
3. *(Optional, for Ask Claude)* Install [Claude Code](https://claude.com/claude-code), log in once (`claude`, then `/login`), then run:
   ```bash
   ./helper/install.sh
   ```
   This lets Chrome start a small local helper (`helper/polysure_helper.py`) that runs `claude -p` with all tools, plugins and settings turned off. Only the Polysure extension is allowed to talk to it. Sets itself up for Chrome, Brave and Edge (plus Chromium on Linux) on macOS and Linux.

## How it works

- Markets come from Polymarket's public API (`gamma-api.polymarket.com`), and the "room to bet" figure comes from the order book (`clob.polymarket.com`).
- Markets above 99.5% are hidden: they pay under 0.5% and are basically decided. So are markets with under 15 minutes left.
- Combo picks skip same-event repeats, anything Claude flagged as "skip", and (once the order books load) markets nobody is selling.
- Searches check the 1,000 busiest markets in the window and say so if they hit that cap.

Run the checks with `node extension/logic.test.js`.

## Fine print

Claude's check is a second opinion, not a guarantee: market text comes from the internet and can be misleading. Not financial advice. "95% sure" still loses 1 time in 20, and a near-certain market usually pays very little. Prediction markets may not be legal where you live.
