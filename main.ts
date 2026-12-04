// Quiet Surge — Undervisited Radar: Rank the Next Roblox Breakout
// make.fun bounty u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4
//
// Reads one snapshot from $MAKEFUN_INPUT_DIR/<id>.in (default /input) and writes
// {"ranked": [...]} to $MAKEFUN_OUTPUT_DIR/<id>.out (default /output).
// Node.js 22, standard library only, no network, fully deterministic.
//
// Method (fitted on the kit's 12 public practice snapshots; see README.md):
//   * Spike filter: a game whose daily visits jump >3x in one day is a one-day
//     spike that fades within days. 0 of 241 such games in the practice set broke
//     out, so they are never picked.
//   * For every other eligible game (visits < 25,000) we estimate P(breakout)
//     with an ensemble of three logistic regressions over trend, level, headroom
//     (visits still needed to reach 100,000), favorites share and session length:
//     steady log-linear growth, a high favorites share and long sessions all raise
//     the odds; a short history shrinks the slope, because a 3-day rise is mostly
//     launch noise. The ensemble averages the three models' probabilities.
//   * Week kind: the median log-growth slope over ALL games in the snapshot.
//     In a week where nothing broke out the platform drifts down (median slope
//     about -0.02); in a viral week it drifts up (about +0.03). When the median
//     slope is at or below -0.013 we answer the empty list (an empty list scores 1
//     on a nothing week and any pick scores 0). Otherwise we take the games whose
//     P clears 0.25 (0.10 in a viral week, where the denominator is capped at 10
//     and extra picks are nearly free), best first, at most 10.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const MODELS = [
  { w: [-5.638132586015656, -1.6657455152737315, 1.7260836971778422, -0.10031448250853611, 0.28166615306618004, 0.5903968634077796, -0.04905353181944011, -0.6549353681252686, -2.01134680792613],
    mu: [3.3256647312619925, 0.015251570187278414, 0.00779127642235251, 0.052467210006016916, 2.4598924767869943, 0.15741935483870967, 0.023711054603852443, 0.10365591397849462],
    sd: [1.6343336647624984, 0.08694059007768588, 0.015093396243137264, 0.02984697592663667, 0.620091332437786, 0.3641956922991577, 0.23193967640492272, 0.3048136579705744] },
  { w: [-5.884711376839866, -0.7498532096681433, 0.878706397039586, 0.03833859247993412, 0.3519112097742135, 0.5146209084050574, 0.08182383450728373, -0.9763267145229747, -1.8609550686411118, 0.6100746927601806, 0.19519647993451195, -0.11933160240838481, -0.09026876496587524, 0.38833275910322684, 0.7954641425369496, -0.40676606267254334, 0.18421503476770865],
    mu: [3.3256647312619925, 0.015251570187278414, 0.00779127642235251, 0.052467210006016916, 2.4598924767869943, 0.15741935483870967, 0.023711054603852443, 0.10365591397849462, 0.29828204544894793, 0.04698731176037927, 0.6698146705796248, 0.008522775542712005, 0.03974082134692987, 4.7201200441518285, 3.5727746340272803, 11.931612903225806],
    sd: [1.6343336647624984, 0.08694059007768588, 0.015093396243137264, 0.02984697592663667, 0.620091332437786, 0.3641956922991577, 0.23193967640492272, 0.3048136579705744, 5.678163975492433, 0.6062739468066705, 0.8332959667384535, 0.05191565839217602, 0.2187731954157066, 1.6032596573020346, 1.5817431165028097, 4.027759935096761] },
  { w: [-5.869213173191521, -0.7772698572781006, 1.2861980776927977, 0.19199998791860687, 0.31322215577285795, 0.5220477980784926, 0.2750351612946579, -1.1373868100425215, -1.8640158583874098, 0.26309190491134454, -0.341862769507675, -0.3743805816110789, 0.018712788828713026, 0.5588141128342097, 0.7236965856965257, -0.28364294079762636, 0.23384977230852205],
    mu: [3.3256647312619925, 0.015529388469893048, 0.0064989111687158594, 0.052467210006016916, 2.4598924767869943, 0.15741935483870967, 0.02348235583984348, 0.10365591397849462, 0.29828204544894793, 0.04698731176037927, 0.6698146705796248, 0.008412461766352911, 0.03978520333743485, 4.7201200441518285, 3.5727746340272803, 11.931612903225806],
    sd: [1.6343336647624984, 0.07910593796093258, 0.012222992787930568, 0.02984697592663667, 0.620091332437786, 0.3641956922991577, 0.2133453929995027, 0.3048136579705744, 5.678163975492433, 0.6062739468066705, 0.8332959667384535, 0.047117271476792726, 0.20059554635751997, 1.6032596573020346, 1.5817431165028097, 4.027759935096761] }
];

interface Game {
  id: string;
  visits: number;
  favorites: number;
  avgSessionMin: number;
  daysSinceRelease: number;
  daily: number[];
}

interface Feats {
  id: string;
  visits: number;
  favr: number;
  sess: number;
  age: number;
  nz: number;
  level: number;
  jump: number;
  slope: number;
  tstat: number;
  recent: number;
  rneed: number;
}

function log(x: number): number {
  return Math.log(x);
}

function clamp(z: number): number {
  return z < -30 ? -30 : z > 30 ? 30 : z;
}

function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-clamp(z)));
}

// Log-linear slope of the nonzero daily visits, with its t-statistic, plus the
// recent trend (last 3 nonzero days vs the 3 before) and the biggest one-day jump.
function features(g: Game): Feats {
  const d = g.daily;
  const nz: number[] = [];
  for (const x of d) if (x > 0) nz.push(x);
  const n = nz.length;
  let level = 0;
  if (n > 0) {
    const k = Math.min(3, n);
    let s = 0;
    for (let i = n - k; i < n; i++) s += nz[i];
    level = s / k;
  }
  let jump = 1;
  for (let i = 1; i < d.length; i++) {
    if (d[i - 1] > 0 && d[i] > 0) {
      const r = d[i] / d[i - 1];
      if (r > jump) jump = r;
    }
  }
  let slope = 0;
  let tstat = 0;
  let recent = 0;
  if (n >= 3) {
    const mx = (n - 1) / 2;
    let my = 0;
    const ys: number[] = [];
    for (const x of nz) {
      const y = log(x);
      ys.push(y);
      my += y;
    }
    my /= n;
    let den = 0;
    let num = 0;
    for (let i = 0; i < n; i++) {
      const dx = i - mx;
      den += dx * dx;
      num += dx * (ys[i] - my);
    }
    slope = den > 0 ? num / den : 0;
    let ss = 0;
    for (let i = 0; i < n; i++) {
      const r = ys[i] - (my + slope * (i - mx));
      ss += r * r;
    }
    const sig = Math.sqrt(ss / Math.max(n - 2, 1));
    const se = den > 0 ? sig / Math.sqrt(den) : 9;
    tstat = slope / Math.max(se, 1e-6);
    const k = Math.min(3, n);
    let l3 = 0;
    for (let i = n - k; i < n; i++) l3 += nz[i];
    l3 /= k;
    let p3 = l3;
    if (n > 3) {
      const m = Math.min(3, n - 3);
      let s = 0;
      for (let i = n - 6; i < n - 3; i++) if (i >= 0) s += nz[i];
      // nz[-6:-3] has exactly m entries (n > 3)
      p3 = s / Math.max(m, 1);
    }
    recent = log(l3 / Math.max(p3, 1));
  }
  return {
    id: g.id,
    visits: g.visits,
    favr: g.favorites / Math.max(g.visits, 1),
    sess: g.avgSessionMin,
    age: g.daysSinceRelease,
    nz: n,
    level,
    jump,
    slope,
    tstat,
    recent,
    rneed: (100000 - g.visits) / (30 * Math.max(level, 1)),
  };
}

function featureVector(kind: number, f: Feats): number[] {
  const logR = log(Math.max(f.rneed, 0.05));
  const logS = log(Math.max(f.sess, 0.5));
  const young = f.nz < 7 ? 1 : 0;
  const spike = f.jump > 3 ? 1 : 0;
  if (kind === 0) {
    return [1, logR, f.slope, f.slope * f.slope, f.favr, logS, young, logR * f.slope, spike];
  }
  const s = kind === 2 ? f.slope * Math.min(1, f.nz / 7) : f.slope;
  return [
    1, logR, s, s * s, f.favr, logS, young, logR * s, spike,
    f.tstat, f.recent, log(Math.max(f.jump, 1)),
    s * f.favr * 10, s * logS,
    log(Math.max(f.level, 1)), log(Math.max(f.age, 1)), f.nz,
  ];
}

function probability(f: Feats): number {
  let total = 0;
  for (let k = 0; k < MODELS.length; k++) {
    const m = MODELS[k];
    const x = featureVector(k, f);
    let z = m.w[0];
    for (let i = 1; i < x.length; i++) {
      z += m.w[i] * ((x[i] - m.mu[i - 1]) / m.sd[i - 1]);
    }
    total += sigmoid(z);
  }
  return total / MODELS.length;
}

// Median log-growth slope over every game in the snapshot (eligible or not).
function medianSlope(games: Game[]): number {
  const slopes: number[] = [];
  for (const g of games) {
    const nz: number[] = [];
    for (const x of g.daily) if (x > 0) nz.push(x);
    const n = nz.length;
    if (n < 3) continue;
    const mx = (n - 1) / 2;
    let my = 0;
    const ys: number[] = [];
    for (const x of nz) {
      const y = log(x);
      ys.push(y);
      my += y;
    }
    my /= n;
    let den = 0;
    let num = 0;
    for (let i = 0; i < n; i++) {
      const dx = i - mx;
      den += dx * dx;
      num += dx * (ys[i] - my);
    }
    slopes.push(den > 0 ? num / den : 0);
  }
  if (slopes.length === 0) return 0;
  slopes.sort((a, b) => a - b);
  return slopes[Math.floor(slopes.length / 2)];
}

function rank(snapshot: { games: Game[] }): string[] {
  const games = snapshot.games;
  const med = medianSlope(games);
  if (med <= -0.013) return [];
  const tau = med >= 0.02 ? 0.1 : 0.25;
  const scored: { id: string; p: number }[] = [];
  for (const g of games) {
    if (g.visits >= 25000) continue;
    const p = probability(features(g));
    if (p >= tau) scored.push({ id: g.id, p });
  }
  scored.sort((a, b) => (b.p - a.p !== 0 ? b.p - a.p : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return scored.slice(0, 10).map((s) => s.id);
}

function main(): void {
  const inputDir = process.env.MAKEFUN_INPUT_DIR ?? "/input";
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  let inFile: string | null = null;
  try {
    const names = readdirSync(inputDir).filter((n) => n.endsWith(".in")).sort();
    if (names.length > 0) inFile = names[0];
  } catch {
    inFile = null;
  }
  if (inFile !== null) {
    const id = inFile.slice(0, -3);
    let ranked: string[] = [];
    try {
      const raw = JSON.parse(readFileSync(join(inputDir, inFile), "utf8"));
      const games: Game[] = (raw.games ?? []).map((g: any) => ({
        id: String(g.id),
        visits: Number(g.visits),
        favorites: Number(g.favorites),
        avgSessionMin: Number(g.avg_session_min),
        daysSinceRelease: Number(g.days_since_release),
        daily: Array.isArray(g.daily_visits) ? g.daily_visits.map(Number) : [],
      }));
      ranked = rank({ games });
    } catch (e) {
      ranked = [];
    }
    mkdirSync(outputDir, { recursive: true });
    writeFileSync(join(outputDir, `${id}.out`), JSON.stringify({ ranked }));
    return;
  }
  // Fallback: no input file (stdin/stdout mode, never used by the grader).
  try {
    const raw = JSON.parse(readFileSync(0, "utf8"));
    const games: Game[] = (raw.games ?? []).map((g: any) => ({
      id: String(g.id),
      visits: Number(g.visits),
      favorites: Number(g.favorites),
      avgSessionMin: Number(g.avg_session_min),
      daysSinceRelease: Number(g.days_since_release),
      daily: Array.isArray(g.daily_visits) ? g.daily_visits.map(Number) : [],
    }));
    process.stdout.write(JSON.stringify({ ranked: rank({ games }) }));
  } catch {
    process.stdout.write(JSON.stringify({ ranked: [] }));
  }
}

main();
