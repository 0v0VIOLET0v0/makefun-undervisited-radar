[![make.fun · u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)
[![rank](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/0v0VIOLET0v0/makefun-undervisited-radar/rank.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)
[![reward](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/0v0VIOLET0v0/makefun-undervisited-radar/reward.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)

# Quiet Surge

Entry for the make.fun bounty
[“Undervisited Radar: Rank the Next Roblox Breakout”](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)
($500, 15 places, ends 2026-12-07 04:00 Beijing time).

## What it is

`main.ts` reads one snapshot of Roblox game records and writes the up-to-10
games under 25,000 total visits most likely to pass 100,000 visits within the
30 days after the snapshot, likeliest first.

- Node.js 22, standard library only — no third-party packages, no network.
- Reads `$MAKEFUN_INPUT_DIR/<id>.in` (default `/input`), writes
  `{"ranked": [...]}` to `$MAKEFUN_OUTPUT_DIR/<id>.out` (default `/output`).
- Runs in ~0.4 s per snapshot, deterministic: two runs write byte-identical
  output (verified on all 13 public examples).

## How it works

The program was built and fitted on the kit's 12 public practice snapshots
(2,325 eligible games, 68 breakouts) plus the brief's example. Three findings
drive it:

1. **One-day spikes never break out.** A game whose daily visits jump more
   than 3× in a single day is a spike that fades within days: 0 of 241 such
   games in the practice set broke out. They are never picked.
2. **Steady growth + staying power.** For every other eligible game we
   estimate P(breakout) with an ensemble of three logistic regressions over
   the log-linear growth slope of the 14 daily counts, the recent trend, the
   level (mean of the last 3 nonzero days), the headroom still needed to reach
   100,000 visits, the favorites share and the average session length. A
   short history shrinks the slope, because a 3-day rise is mostly launch
   noise. The three models are averaged. (Weights fitted on the 12 practice
   snapshots; leave-one-case-out validation: 88/96 practice points, mean
   checker score 0.725.)
3. **Week kind.** The median log-growth slope over *all* games in the snapshot
   tells a nothing week from the rest: in nothing weeks the platform drifts
   down (median slope about −0.02), in viral weeks it drifts up (about
   +0.03). At a median slope of −0.013 or below the answer is the empty list —
   an empty list scores 1 on a nothing week and any pick scores 0. Otherwise
   the program takes the games whose P clears 0.25 (0.10 in a viral week,
   where the score denominator is capped at 10 and extra picks are nearly
   free), best first, at most 10.

What it deliberately does *not* chase: flat games that start rising only
after the snapshot (nothing in the snapshot shows that), and brand-new
one-day launches, which are mostly a lottery even at high favorites shares.

## Practice scores (kit checker, bar 0.4)

| case | score | | case | score |
| ---- | ----- | --- | ---- | ----- |
| ex1  | 1.000 | | p07  | 0.698 |
| p01  | 0.235 | | p08  | 0.936 |
| p02  | 0.765 | | p09  | 0.676 |
| p03  | 0.765 | | p10  | 1.000 |
| p04  | 0.485 | | p11  | 1.000 |
| p05  | 0.586 | | p12  | 1.000 |
| p06  | 0.684 | | | |

11 of 12 practice snapshots pass (88/96 points); the brief's example scores
1.000 (4 points). Dev total: 92/100. The one miss, p01, is a quiet week
whose two breakouts are a declining 3-day-old launch and a near-flat game
just under the visit cap — both nearly invisible in the snapshot.

## How to run

```sh
MAKEFUN_INPUT_DIR=/input MAKEFUN_OUTPUT_DIR=/output node main.ts
```

## Files

- `main.ts` — the whole program (features, fitted ensemble, week-kind rule).
- `LICENSE` — MIT.
- `.makefun/owner.json` — the payout wallet.
