#!/usr/bin/env node
/**
 * MINESWIN — Terminal Game Simulator (v3: diamond / empty / mine)
 * Usage: node tools/simulate.js [numSessions]
 *
 * Multiplier based on diamonds found (not total clicks).
 * 3 cell types: diamond, empty, mine.
 */

const fs = require('fs');
const path = require('path');

// ══════════ Game Constants ══════════
const HOUSE_EDGE = 0.01;
const STARTING_CREDITS = 300;
const MIN_BET = 10;

const BASE_TIERS = {
  bronze:  { name: 'Bronze',  baseCost: 10,  gridSize: 4, baseMines: 2,  baseDiamonds: 3, basePenalty: 0    },
  silver:  { name: 'Silver',  baseCost: 25,  gridSize: 5, baseMines: 4,  baseDiamonds: 4, basePenalty: 0.15 },
  gold:    { name: 'Gold',    baseCost: 50,  gridSize: 6, baseMines: 7,  baseDiamonds: 5, basePenalty: 0.25 },
  diamond: { name: 'Diamond', baseCost: 100, gridSize: 7, baseMines: 14, baseDiamonds: 5, basePenalty: 0.35 },
};

const LEVELS = [
  { threshold: 0,    costMult: 1, extraMines: 0, penaltyAdd: 0,    name: 'Lvl1' },
  { threshold: 750,  costMult: 2, extraMines: 1, penaltyAdd: 0.10, name: 'Lvl2' },
  { threshold: 5000, costMult: 4, extraMines: 2, penaltyAdd: 0.20, name: 'Lvl3' },
];

// ══════════ Core Math ══════════
function getLevel(credits) {
  for (let i = LEVELS.length - 1; i >= 0; i--) {
    if (credits >= LEVELS[i].threshold) return i;
  }
  return 0;
}

function getTierConfig(tierKey, credits) {
  const base = BASE_TIERS[tierKey];
  const level = LEVELS[getLevel(credits)];
  return {
    ...base,
    cost: Math.round(base.baseCost * level.costMult),
    mines: base.baseMines + level.extraMines,
    diamonds: base.baseDiamonds,
    penaltyRate: base.basePenalty + level.penaltyAdd,
    levelIndex: getLevel(credits),
  };
}

/**
 * Diamond-based multiplier: for each diamond found,
 * mult *= (D_remaining + M) / D_remaining
 */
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

/** Survival: probability next click is NOT a mine */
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
  const config = getTierConfig(tierKey, credits);
  const total = config.gridSize * config.gridSize;

  if (credits < config.cost) return null;

  // Build grid: mines, then diamonds, rest empty
  const cells = new Array(total).fill('empty');
  const positions = Array.from({ length: total }, (_, i) => i);
  for (let i = positions.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [positions[i], positions[j]] = [positions[j], positions[i]];
  }
  let idx = 0;
  for (let m = 0; m < config.mines; m++, idx++) cells[positions[idx]] = 'mine';
  for (let d = 0; d < config.diamonds; d++, idx++) cells[positions[idx]] = 'diamond';

  // Shuffle click order
  const clickOrder = Array.from({ length: total }, (_, i) => i);
  for (let i = clickOrder.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [clickOrder[i], clickOrder[j]] = [clickOrder[j], clickOrder[i]];
  }

  let clicks = 0;
  let diamondsFound = 0;
  let hitMine = false;
  let cashedOut = false;

  for (let i = 0; i < clickOrder.length; i++) {
    const tile = clickOrder[i];
    const type = cells[tile];
    clicks++;

    if (type === 'mine') {
      hitMine = true;
      break;
    }

    if (type === 'diamond') {
      diamondsFound++;
      // All diamonds found = auto-clear
      if (diamondsFound >= config.diamonds) {
        cashedOut = true;
        break;
      }
    }
    // type === 'empty' → continue, no multiplier change

    // Strategy decision
    const currentMult = calcMultiplier(config.diamonds, config.mines, diamondsFound);
    const nextSurvival = survivalOdds(total, config.mines, clicks);

    if (diamondsFound > 0 && shouldCashOut(strategy, currentMult, diamondsFound, config.diamonds, nextSurvival, clicks, total)) {
      cashedOut = true;
      break;
    }
  }

  const mult = calcMultiplier(config.diamonds, config.mines, diamondsFound);
  let creditsChange = -config.cost;
  let penalty = 0;

  if (cashedOut) {
    const winnings = Math.round(config.cost * mult);
    creditsChange = winnings - config.cost;
  } else if (hitMine) {
    penalty = calcPenalty(mult, config.penaltyRate, config.cost, diamondsFound);
    penalty = Math.min(penalty, credits - config.cost);
    if (penalty < 0) penalty = 0;
    creditsChange = -(config.cost + penalty);
  }

  return {
    tier: tierKey,
    level: config.levelIndex + 1,
    cost: config.cost,
    mines: config.mines,
    diamonds: config.diamonds,
    gridTotal: total,
    clicks,
    diamondsFound,
    hitMine,
    cashedOut,
    multiplier: mult,
    penalty,
    creditsChange,
    newCredits: credits + creditsChange,
  };
}

// ══════════ Strategies ══════════
function shouldCashOut(strategy, currentMult, diamondsFound, totalDiamonds, nextSurvival, clicks, gridTotal) {
  switch (strategy) {
    case 'target_1.5x': return currentMult >= 1.5;
    case 'target_2x': return currentMult >= 2;
    case 'target_3x': return currentMult >= 3;
    case 'target_5x': return currentMult >= 5;
    case 'target_10x': return currentMult >= 10;
    case 'half_diamonds': return diamondsFound >= Math.ceil(totalDiamonds / 2);
    case 'one_diamond': return diamondsFound >= 1;
    case 'two_diamonds': return diamondsFound >= 2;
    case 'clear': return false;
    case 'random_40': return Math.random() < 0.4;
    case 'survival_70': return nextSurvival < 0.70;
    case 'survival_50': return nextSurvival < 0.50;
    default: return currentMult >= 2;
  }
}

const STRATEGIES = [
  'one_diamond', 'two_diamonds', 'half_diamonds',
  'target_1.5x', 'target_2x', 'target_3x', 'target_5x',
  'clear', 'survival_70', 'survival_50'
];

// ══════════ Session Simulation ══════════
function simulateSession(tierKey, strategy, startCredits) {
  let credits = startCredits;
  let games = 0, wins = 0, losses = 0;
  let maxCredits = credits;
  let reachedLevel2 = false, reachedLevel3 = false;
  let totalPenalty = 0;
  let totalDiamondsFound = 0;
  let totalClicks = 0;

  while (credits >= MIN_BET && games < 5000) {
    const config = getTierConfig(tierKey, credits);
    if (credits < config.cost) break;

    const result = simulateGame(tierKey, credits, strategy);
    if (!result) break;

    games++;
    credits = result.newCredits;
    if (credits < 0) credits = 0;

    if (result.cashedOut) wins++;
    else losses++;

    totalPenalty += result.penalty;
    totalDiamondsFound += result.diamondsFound;
    totalClicks += result.clicks;

    if (credits > maxCredits) maxCredits = credits;
    if (credits >= 750) reachedLevel2 = true;
    if (credits >= 5000) reachedLevel3 = true;
  }

  return {
    tier: tierKey, strategy, games, wins, losses,
    winRate: games > 0 ? (wins / games * 100).toFixed(1) : '0.0',
    finalCredits: credits, maxCredits,
    avgClicks: games > 0 ? (totalClicks / games).toFixed(1) : '0',
    avgDiamonds: games > 0 ? (totalDiamondsFound / games).toFixed(1) : '0',
    totalPenalty, reachedLevel2, reachedLevel3,
    bankrupt: credits < MIN_BET,
  };
}

// ══════════ Batch Simulation ══════════
function runBatchSimulation(numSessions) {
  const tierKeys = Object.keys(BASE_TIERS);
  const detailedLog = [];

  console.log('╔══════════════════════════════════════════════════════════════════╗');
  console.log('║        MINESWIN v3 — SIMULATION (diamond/empty/mine)           ║');
  console.log('║        ' + numSessions + ' sessions per combo                              ║');
  console.log('╚══════════════════════════════════════════════════════════════════╝\n');

  // ── Tier base stats ──
  console.log('── TIER CONFIGURATION (Level 1) ──\n');
  for (const tk of tierKeys) {
    const t = BASE_TIERS[tk];
    const total = t.gridSize * t.gridSize;
    const surv1 = Math.round((total - t.baseMines) / total * 100);
    const mult1d = calcMultiplier(t.baseDiamonds, t.baseMines, 1);
    const mult2d = calcMultiplier(t.baseDiamonds, t.baseMines, 2);
    const multAll = calcMultiplier(t.baseDiamonds, t.baseMines, t.baseDiamonds);
    console.log(`  ${t.name.padEnd(8)} ${t.gridSize}x${t.gridSize} (${total}) | ${t.baseMines}💣 ${t.baseDiamonds}💎 ${total - t.baseMines - t.baseDiamonds}· | ${surv1}% safe | x${mult1d} @1💎 | x${mult2d} @2💎 | x${multAll.toFixed(0)} all💎 | ${t.baseCost}cr | pen ${(t.basePenalty * 100).toFixed(0)}%`);
  }
  console.log('');

  // ── Level progression ──
  console.log('── LEVEL PROGRESSION ──\n');
  for (let li = 0; li < LEVELS.length; li++) {
    const lv = LEVELS[li];
    console.log(`  ${lv.name}: ${lv.threshold}+ cr | cost x${lv.costMult} | +${lv.extraMines} mines | +${(lv.penaltyAdd * 100).toFixed(0)}% penalty`);
    for (const tk of tierKeys) {
      const t = BASE_TIERS[tk];
      const mines = t.baseMines + lv.extraMines;
      const total = t.gridSize * t.gridSize;
      const cost = Math.round(t.baseCost * lv.costMult);
      const surv = Math.round((total - mines) / total * 100);
      const multAll = calcMultiplier(t.baseDiamonds, mines, t.baseDiamonds);
      console.log(`    ${t.name.padEnd(8)}: ${mines}💣 ${t.baseDiamonds}💎 | ${surv}% safe | x${multAll.toFixed(0)} all💎 | ${cost}cr`);
    }
    console.log('');
  }

  // ── Session simulations ──
  console.log('── SESSION SIMULATIONS (start: 300cr, play until bankrupt or 5000 games) ──\n');

  console.log('  ' + 'Tier'.padEnd(9) + 'Strategy'.padEnd(16) + 'WinRate'.padEnd(9) +
    'AvgGames'.padEnd(10) + 'AvgClk'.padEnd(8) + 'Avg💎'.padEnd(8) +
    'Final$'.padEnd(9) + 'Max$'.padEnd(9) + 'Pen'.padEnd(8) + 'Lvl2%'.padEnd(8) + 'Bust%');
  console.log('  ' + '─'.repeat(100));

  for (const tk of tierKeys) {
    for (const strat of STRATEGIES) {
      let totalGames = 0, totalWins = 0, totalFinal = 0, totalMax = 0;
      let totalPen = 0, lvl2Count = 0, bustCount = 0;
      let totalClicks = 0, totalDiamonds = 0;

      for (let s = 0; s < numSessions; s++) {
        const res = simulateSession(tk, strat, STARTING_CREDITS);
        totalGames += res.games;
        totalWins += res.wins;
        totalFinal += res.finalCredits;
        totalMax += res.maxCredits;
        totalPen += res.totalPenalty;
        totalClicks += parseFloat(res.avgClicks) * res.games;
        totalDiamonds += parseFloat(res.avgDiamonds) * res.games;
        if (res.reachedLevel2) lvl2Count++;
        if (res.bankrupt) bustCount++;
        detailedLog.push(res);
      }

      const avgGames = (totalGames / numSessions).toFixed(0);
      const winRate = totalGames > 0 ? (totalWins / totalGames * 100).toFixed(1) : '0.0';
      const avgFinal = (totalFinal / numSessions).toFixed(0);
      const avgMax = (totalMax / numSessions).toFixed(0);
      const avgPen = (totalPen / numSessions).toFixed(0);
      const avgClicks = totalGames > 0 ? (totalClicks / totalGames).toFixed(1) : '0';
      const avgDiam = totalGames > 0 ? (totalDiamonds / totalGames).toFixed(1) : '0';
      const lvl2Pct = (lvl2Count / numSessions * 100).toFixed(0);
      const bustPct = (bustCount / numSessions * 100).toFixed(0);

      console.log('  ' +
        BASE_TIERS[tk].name.padEnd(9) +
        strat.padEnd(16) +
        (winRate + '%').padEnd(9) +
        avgGames.padEnd(10) +
        avgClicks.padEnd(8) +
        avgDiam.padEnd(8) +
        avgFinal.padEnd(9) +
        avgMax.padEnd(9) +
        avgPen.padEnd(8) +
        (lvl2Pct + '%').padEnd(8) +
        bustPct + '%'
      );
    }
    console.log('');
  }

  // ── Penalty analysis ──
  console.log('\n── PENALTY IMPACT (10000 games, always push to clear) ──\n');
  console.log('  ' + 'Tier'.padEnd(9) + 'HitRate'.padEnd(9) + 'AvgPen'.padEnd(10) +
    'AvgLoss'.padEnd(10) + 'MaxPen'.padEnd(10) + 'AvgMultDeath'.padEnd(14) + 'Avg💎@Death');
  console.log('  ' + '─'.repeat(70));

  for (const tk of tierKeys) {
    let hits = 0, totalPen = 0, totalLoss = 0, maxPen = 0;
    let totalMultDeath = 0, totalDiamondsAtDeath = 0, deathCount = 0;
    const N = 10000;

    for (let i = 0; i < N; i++) {
      const result = simulateGame(tk, 300, 'clear');
      if (!result) continue;
      if (result.hitMine) {
        hits++;
        totalPen += result.penalty;
        totalLoss += Math.abs(result.creditsChange);
        if (result.penalty > maxPen) maxPen = result.penalty;
        totalMultDeath += result.multiplier;
        totalDiamondsAtDeath += result.diamondsFound;
        deathCount++;
      }
    }

    const hitRate = (hits / N * 100).toFixed(1);
    const avgPen = deathCount > 0 ? (totalPen / deathCount).toFixed(1) : '0';
    const avgLoss = deathCount > 0 ? (totalLoss / deathCount).toFixed(1) : '0';
    const avgMultDeath = deathCount > 0 ? (totalMultDeath / deathCount).toFixed(2) : '0';
    const avgDiamDeath = deathCount > 0 ? (totalDiamondsAtDeath / deathCount).toFixed(1) : '0';

    console.log('  ' +
      BASE_TIERS[tk].name.padEnd(9) +
      (hitRate + '%').padEnd(9) +
      avgPen.padEnd(10) +
      avgLoss.padEnd(10) +
      ('' + maxPen).padEnd(10) +
      ('x' + avgMultDeath).padEnd(14) +
      avgDiamDeath
    );
  }

  // ── EV analysis ──
  console.log('\n\n── EXPECTED VALUE PER GAME (Level 1, 10000 games) ──\n');
  console.log('  ' + 'Tier'.padEnd(9) + 'Strategy'.padEnd(16) + 'AvgReturn'.padEnd(12) +
    'EV/Bet'.padEnd(10) + 'WinRate'.padEnd(9) + 'AvgWin'.padEnd(10) + 'AvgLoss');
  console.log('  ' + '─'.repeat(75));

  const evStrategies = ['one_diamond', 'two_diamonds', 'target_2x', 'target_3x', 'survival_70', 'clear'];

  for (const tk of tierKeys) {
    for (const strat of evStrategies) {
      let totalReturn = 0, wins = 0, totalWin = 0, totalLoss = 0, games = 0;

      for (let i = 0; i < 10000; i++) {
        const result = simulateGame(tk, 300, strat);
        if (!result) continue;
        games++;
        totalReturn += result.creditsChange;
        if (result.cashedOut) {
          wins++;
          totalWin += result.creditsChange;
        } else {
          totalLoss += Math.abs(result.creditsChange);
        }
      }

      const avgReturn = (totalReturn / games).toFixed(2);
      const evPerBet = (totalReturn / games / getTierConfig(tk, 300).cost * 100).toFixed(1);
      const winRate = (wins / games * 100).toFixed(1);
      const avgWin = wins > 0 ? (totalWin / wins).toFixed(1) : '0';
      const avgLoss2 = (games - wins) > 0 ? (totalLoss / (games - wins)).toFixed(1) : '0';

      console.log('  ' +
        BASE_TIERS[tk].name.padEnd(9) +
        strat.padEnd(16) +
        avgReturn.padEnd(12) +
        (evPerBet + '%').padEnd(10) +
        (winRate + '%').padEnd(9) +
        avgWin.padEnd(10) +
        avgLoss2
      );
    }
    console.log('');
  }

  // Write log
  const logPath = path.join(__dirname, 'sim_log.json');
  const summary = {
    timestamp: new Date().toISOString(),
    version: 'v3 (diamond/empty/mine)',
    numSessions,
    tiers: BASE_TIERS,
    levels: LEVELS,
    houseEdge: HOUSE_EDGE,
    sessionResults: detailedLog.slice(0, 500),
  };
  fs.writeFileSync(logPath, JSON.stringify(summary, null, 2));
  console.log('\n  Log saved to: ' + logPath);
  console.log('  Total records: ' + detailedLog.length);
}

// ══════════ Run ══════════
const numSessions = parseInt(process.argv[2]) || 200;
runBatchSimulation(numSessions);
