#!/usr/bin/env node
/**
 * MINESWIN — Terminal Game Simulator (v4: progressive tier unlocks)
 * Usage: node tools/simulate.js [numSessions]
 *
 * Tiers have fixed stats (no level scaling).
 * Tiers unlock progressively based on max credits reached.
 */

const fs = require('fs');
const path = require('path');

// ══════════ Game Constants ══════════
const HOUSE_EDGE = 0.01;
const STARTING_CREDITS = 300;
const MIN_BET = 10;

const BASE_TIERS = {
  bronze:  { name: 'Bronze',  cost: 10,  gridSize: 4, mines: 2,  diamonds: 3, penaltyRate: 0    },
  silver:  { name: 'Silver',  cost: 25,  gridSize: 5, mines: 4,  diamonds: 4, penaltyRate: 0.15 },
  gold:    { name: 'Gold',    cost: 50,  gridSize: 6, mines: 7,  diamonds: 5, penaltyRate: 0.25 },
  diamond: { name: 'Diamond', cost: 100, gridSize: 7, mines: 14, diamonds: 5, penaltyRate: 0.35 },
};

const TIER_UNLOCKS = { bronze: 0, silver: 400, gold: 700, diamond: 1200 };
const TIER_KEYS = ['bronze', 'silver', 'gold', 'diamond'];

// ══════════ Core Math ══════════
function calcMultiplier(totalDiamonds, totalMines, diamondsFound) {
  if (diamondsFound <= 0) return 1;
  let mult = 1;
  for (let i = 0; i < diamondsFound; i++) {
    const dRem = totalDiamonds - i;
    if (dRem <= 0) break;
    mult *= (dRem + totalMines) / dRem;
  }
  return Math.floor(mult * (1 - HOUSE_EDGE) * 100) / 100;
}

function survivalOdds(gridTotal, mines, clicksSoFar) {
  const remaining = gridTotal - clicksSoFar;
  if (remaining <= 0) return 0;
  return (remaining - mines) / remaining;
}

function calcPenalty(multiplier, penaltyRate, cost, diamondsFound) {
  if (diamondsFound <= 0) return 0;
  return Math.floor(multiplier * penaltyRate * cost);
}

// ══════════ Single Game Simulation ══════════
function simulateGame(tierKey, credits, strategy) {
  const t = BASE_TIERS[tierKey];
  const total = t.gridSize * t.gridSize;
  if (credits < t.cost) return null;

  // Build grid
  const cells = new Array(total).fill('empty');
  const positions = Array.from({ length: total }, (_, i) => i);
  for (let i = positions.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [positions[i], positions[j]] = [positions[j], positions[i]];
  }
  let idx = 0;
  for (let m = 0; m < t.mines; m++, idx++) cells[positions[idx]] = 'mine';
  for (let d = 0; d < t.diamonds; d++, idx++) cells[positions[idx]] = 'diamond';

  // Shuffle click order
  const clickOrder = Array.from({ length: total }, (_, i) => i);
  for (let i = clickOrder.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [clickOrder[i], clickOrder[j]] = [clickOrder[j], clickOrder[i]];
  }

  let clicks = 0, diamondsFound = 0, hitMine = false, cashedOut = false;

  for (let i = 0; i < clickOrder.length; i++) {
    const type = cells[clickOrder[i]];
    clicks++;
    if (type === 'mine') { hitMine = true; break; }
    if (type === 'diamond') {
      diamondsFound++;
      if (diamondsFound >= t.diamonds) { cashedOut = true; break; }
    }
    const currentMult = calcMultiplier(t.diamonds, t.mines, diamondsFound);
    const nextSurvival = survivalOdds(total, t.mines, clicks);
    if (diamondsFound > 0 && shouldCashOut(strategy, currentMult, diamondsFound, t.diamonds, nextSurvival)) {
      cashedOut = true; break;
    }
  }

  const mult = calcMultiplier(t.diamonds, t.mines, diamondsFound);
  let creditsChange = -t.cost, penalty = 0;

  if (cashedOut) {
    creditsChange = Math.round(t.cost * mult) - t.cost;
  } else if (hitMine) {
    penalty = calcPenalty(mult, t.penaltyRate, t.cost, diamondsFound);
    penalty = Math.min(penalty, credits - t.cost);
    if (penalty < 0) penalty = 0;
    creditsChange = -(t.cost + penalty);
  }

  return { tier: tierKey, cost: t.cost, mines: t.mines, diamonds: t.diamonds,
    gridTotal: total, clicks, diamondsFound, hitMine, cashedOut,
    multiplier: mult, penalty, creditsChange, newCredits: credits + creditsChange };
}

// ══════════ Strategies ══════════
function shouldCashOut(strategy, currentMult, diamondsFound, totalDiamonds, nextSurvival) {
  switch (strategy) {
    case 'target_1.5x': return currentMult >= 1.5;
    case 'target_2x': return currentMult >= 2;
    case 'target_3x': return currentMult >= 3;
    case 'target_5x': return currentMult >= 5;
    case 'one_diamond': return diamondsFound >= 1;
    case 'two_diamonds': return diamondsFound >= 2;
    case 'half_diamonds': return diamondsFound >= Math.ceil(totalDiamonds / 2);
    case 'clear': return false;
    case 'survival_70': return nextSurvival < 0.70;
    case 'survival_50': return nextSurvival < 0.50;
    default: return currentMult >= 2;
  }
}

const STRATEGIES = [
  'one_diamond', 'two_diamonds', 'half_diamonds',
  'target_1.5x', 'target_2x', 'target_3x',
  'clear', 'survival_70', 'survival_50'
];

// ══════════ Session Simulation (with progressive unlock) ══════════
function simulateSession(strategy, startCredits) {
  let credits = startCredits;
  let maxCredits = credits;
  let games = 0, wins = 0, losses = 0;
  let totalPenalty = 0, totalClicks = 0, totalDiamonds = 0;
  let tiersReached = ['bronze'];

  while (credits >= MIN_BET && games < 5000) {
    // Pick highest unlocked tier the player can afford
    let tierKey = 'bronze';
    for (let i = TIER_KEYS.length - 1; i >= 0; i--) {
      const tk = TIER_KEYS[i];
      if (maxCredits >= TIER_UNLOCKS[tk] && credits >= BASE_TIERS[tk].cost) {
        tierKey = tk; break;
      }
    }

    const result = simulateGame(tierKey, credits, strategy);
    if (!result) break;

    games++;
    credits = result.newCredits;
    if (credits < 0) credits = 0;
    if (credits > maxCredits) maxCredits = credits;

    if (result.cashedOut) wins++; else losses++;
    totalPenalty += result.penalty;
    totalClicks += result.clicks;
    totalDiamonds += result.diamondsFound;

    // Track tier unlocks
    for (let i = 0; i < TIER_KEYS.length; i++) {
      if (maxCredits >= TIER_UNLOCKS[TIER_KEYS[i]] && tiersReached.indexOf(TIER_KEYS[i]) === -1) {
        tiersReached.push(TIER_KEYS[i]);
      }
    }
  }

  return {
    strategy, games, wins, losses,
    winRate: games > 0 ? (wins / games * 100).toFixed(1) : '0.0',
    finalCredits: credits, maxCredits,
    avgClicks: games > 0 ? (totalClicks / games).toFixed(1) : '0',
    avgDiamonds: games > 0 ? (totalDiamonds / games).toFixed(1) : '0',
    totalPenalty, tiersReached,
    bankrupt: credits < MIN_BET,
  };
}

// ══════════ Batch Simulation ══════════
function runBatchSimulation(numSessions) {
  const detailedLog = [];

  console.log('╔══════════════════════════════════════════════════════════════════╗');
  console.log('║   MINESWIN v4 — Progressive Unlock Simulation                  ║');
  console.log('║   ' + numSessions + ' sessions per strategy                                ║');
  console.log('╚══════════════════════════════════════════════════════════════════╝\n');

  // ── Tier config ──
  console.log('── TIER CONFIGURATION (fixed) ──\n');
  for (const tk of TIER_KEYS) {
    const t = BASE_TIERS[tk];
    const total = t.gridSize * t.gridSize;
    const surv = Math.round((total - t.mines) / total * 100);
    const mult1 = calcMultiplier(t.diamonds, t.mines, 1);
    const multAll = calcMultiplier(t.diamonds, t.mines, t.diamonds);
    console.log(`  ${t.name.padEnd(8)} ${t.gridSize}x${t.gridSize} (${total}) | ${t.mines}m ${t.diamonds}d | ${surv}% | x${mult1} @1d | x${multAll.toFixed(0)} all | ${t.cost}cr | pen ${(t.penaltyRate*100).toFixed(0)}% | unlock @${TIER_UNLOCKS[tk]}cr`);
  }
  console.log('');

  // ── Progressive sessions (player picks best available tier) ──
  console.log('── PROGRESSIVE SESSIONS (player uses highest unlocked tier) ──\n');
  console.log('  ' + 'Strategy'.padEnd(16) + 'WinRate'.padEnd(9) + 'Games'.padEnd(8) +
    'Final$'.padEnd(9) + 'Max$'.padEnd(9) + 'Pen'.padEnd(8) +
    'Silver%'.padEnd(9) + 'Gold%'.padEnd(9) + 'Diam%'.padEnd(9) + 'Bust%');
  console.log('  ' + '─'.repeat(90));

  for (const strat of STRATEGIES) {
    let totalGames = 0, totalWins = 0, totalFinal = 0, totalMax = 0, totalPen = 0;
    let silverCount = 0, goldCount = 0, diamondCount = 0, bustCount = 0;

    for (let s = 0; s < numSessions; s++) {
      const res = simulateSession(strat, STARTING_CREDITS);
      totalGames += res.games;
      totalWins += res.wins;
      totalFinal += res.finalCredits;
      totalMax += res.maxCredits;
      totalPen += res.totalPenalty;
      if (res.tiersReached.indexOf('silver') !== -1) silverCount++;
      if (res.tiersReached.indexOf('gold') !== -1) goldCount++;
      if (res.tiersReached.indexOf('diamond') !== -1) diamondCount++;
      if (res.bankrupt) bustCount++;
      detailedLog.push(res);
    }

    console.log('  ' +
      strat.padEnd(16) +
      ((totalWins / totalGames * 100).toFixed(1) + '%').padEnd(9) +
      (totalGames / numSessions).toFixed(0).padEnd(8) +
      (totalFinal / numSessions).toFixed(0).padEnd(9) +
      (totalMax / numSessions).toFixed(0).padEnd(9) +
      (totalPen / numSessions).toFixed(0).padEnd(8) +
      ((silverCount / numSessions * 100).toFixed(0) + '%').padEnd(9) +
      ((goldCount / numSessions * 100).toFixed(0) + '%').padEnd(9) +
      ((diamondCount / numSessions * 100).toFixed(0) + '%').padEnd(9) +
      (bustCount / numSessions * 100).toFixed(0) + '%'
    );
  }

  // ── Per-tier EV ──
  console.log('\n\n── EV PER GAME BY TIER (10000 games, fixed credits=500) ──\n');
  console.log('  ' + 'Tier'.padEnd(9) + 'Strategy'.padEnd(16) + 'AvgReturn'.padEnd(12) +
    'EV/Bet'.padEnd(10) + 'WinRate'.padEnd(9) + 'AvgWin'.padEnd(10) + 'AvgLoss');
  console.log('  ' + '─'.repeat(75));

  const evStrats = ['one_diamond', 'target_2x', 'target_3x', 'survival_70', 'clear'];
  for (const tk of TIER_KEYS) {
    for (const strat of evStrats) {
      let totalReturn = 0, wins = 0, totalWin = 0, totalLoss = 0, games = 0;
      for (let i = 0; i < 10000; i++) {
        const result = simulateGame(tk, 500, strat);
        if (!result) continue;
        games++;
        totalReturn += result.creditsChange;
        if (result.cashedOut) { wins++; totalWin += result.creditsChange; }
        else { totalLoss += Math.abs(result.creditsChange); }
      }
      console.log('  ' +
        BASE_TIERS[tk].name.padEnd(9) +
        strat.padEnd(16) +
        (totalReturn / games).toFixed(2).padEnd(12) +
        ((totalReturn / games / BASE_TIERS[tk].cost * 100).toFixed(1) + '%').padEnd(10) +
        ((wins / games * 100).toFixed(1) + '%').padEnd(9) +
        (wins > 0 ? (totalWin / wins).toFixed(1) : '0').padEnd(10) +
        ((games - wins) > 0 ? (totalLoss / (games - wins)).toFixed(1) : '0')
      );
    }
    console.log('');
  }

  // Write log
  const logPath = path.join(__dirname, 'sim_log.json');
  fs.writeFileSync(logPath, JSON.stringify({
    timestamp: new Date().toISOString(),
    version: 'v4 (progressive unlock)',
    numSessions, tiers: BASE_TIERS, unlocks: TIER_UNLOCKS,
    houseEdge: HOUSE_EDGE,
    sessionResults: detailedLog.slice(0, 500),
  }, null, 2));
  console.log('\n  Log: ' + logPath + ' (' + detailedLog.length + ' records)');
}

const numSessions = parseInt(process.argv[2]) || 200;
runBatchSimulation(numSessions);
