// MINESWIN — Game Logic (pure, no DOM)
// 3 cell types: diamond, empty, mine
// Tiers unlock progressively based on credits earned

var BASE_TIERS = {
  bronze:  { name: 'Bronze',  cost: 10,  gridSize: 4, mines: 2,  diamonds: 3, penaltyRate: 0,    label: 'SAFE',    labelColor: '#39ff14' },
  silver:  { name: 'Silver',  cost: 25,  gridSize: 5, mines: 4,  diamonds: 4, penaltyRate: 0.15, label: 'MODERATE', labelColor: '#ffdd57' },
  gold:    { name: 'Gold',    cost: 50,  gridSize: 6, mines: 7,  diamonds: 5, penaltyRate: 0.25, label: 'RISKY',    labelColor: '#ff9f43' },
  diamond: { name: 'Diamond', cost: 100, gridSize: 7, mines: 14, diamonds: 5, penaltyRate: 0.35, label: 'EXTREME',  labelColor: '#ff1744' },
};

// Tier unlock thresholds (total credits needed)
var TIER_UNLOCKS = {
  bronze:  0,
  silver:  400,
  gold:    700,
  diamond: 1200,
};

var TIER_KEYS = ['bronze', 'silver', 'gold', 'diamond'];

var HOUSE_EDGE = 0.01;
var STARTING_CREDITS = 300;
var MIN_BET = 10;
var STATS_KEY = 'mineswin_stats';
var UNLOCK_KEY = 'mineswin_unlocks';

function loadStats() {
  try {
    var raw = localStorage.getItem(STATS_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  return { games: 0, wins: 0, bestWin: 0, totalWon: 0, totalLost: 0 };
}

function saveStats(stats) {
  try { localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch (e) {}
}

function loadUnlocks() {
  try {
    var raw = localStorage.getItem(UNLOCK_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  return { maxCreditsEver: STARTING_CREDITS };
}

function saveUnlocks(unlocks) {
  try { localStorage.setItem(UNLOCK_KEY, JSON.stringify(unlocks)); } catch (e) {}
}

// ══════════ Game Class ══════════

function Game() {
  this.credits = STARTING_CREDITS;
  this.phase = 'betting';
  this.stats = loadStats();
  this.unlocks = loadUnlocks();
  this._reset();
}

Game.prototype._reset = function () {
  this.grid = [];
  this.currentTierKey = null;
  this.currentTier = null;
  this.clicksThisRound = 0;
  this.diamondsFoundThisRound = 0;
  this._clickLog = [];
};

// ── Tier Unlock System ──

/** Check and persist high-water mark */
Game.prototype._updateMaxCredits = function () {
  if (this.credits > this.unlocks.maxCreditsEver) {
    this.unlocks.maxCreditsEver = this.credits;
    saveUnlocks(this.unlocks);
  }
};

/** Is a tier permanently unlocked? Based on max credits ever reached */
Game.prototype.isTierUnlocked = function (tierKey) {
  return this.unlocks.maxCreditsEver >= TIER_UNLOCKS[tierKey];
};

/** Get list of all unlocked tier keys */
Game.prototype.getUnlockedTiers = function () {
  var unlocked = [];
  for (var i = 0; i < TIER_KEYS.length; i++) {
    if (this.isTierUnlocked(TIER_KEYS[i])) unlocked.push(TIER_KEYS[i]);
  }
  return unlocked;
};

/** Next tier to unlock (or null if all unlocked) */
Game.prototype.getNextUnlock = function () {
  for (var i = 0; i < TIER_KEYS.length; i++) {
    if (!this.isTierUnlocked(TIER_KEYS[i])) {
      return { tierKey: TIER_KEYS[i], threshold: TIER_UNLOCKS[TIER_KEYS[i]] };
    }
  }
  return null;
};

/** Progress toward next unlock (0-1) */
Game.prototype.getUnlockProgress = function () {
  var next = this.getNextUnlock();
  if (!next) return 1;
  // Find previous threshold
  var idx = TIER_KEYS.indexOf(next.tierKey);
  var prev = idx > 0 ? TIER_UNLOCKS[TIER_KEYS[idx - 1]] : 0;
  var range = next.threshold - prev;
  if (range <= 0) return 1;
  return Math.min(1, Math.max(0, (this.unlocks.maxCreditsEver - prev) / range));
};

Game.prototype.getTierConfig = function (tierKey) {
  var base = BASE_TIERS[tierKey];
  if (!base) return null;
  return {
    name: base.name,
    gridSize: base.gridSize,
    cost: base.cost,
    mines: base.mines,
    diamonds: base.diamonds,
    penaltyRate: base.penaltyRate,
    label: base.label,
    labelColor: base.labelColor,
  };
};

// ── Diamond Multiplier Math ──

/**
 * Multiplier based on diamonds found.
 * For Nth diamond: mult_step = (D_remaining + M) / D_remaining
 */
Game.prototype.calcMultiplier = function (diamondsFound) {
  if (!this.currentTier || diamondsFound <= 0) return 1;
  var D = this.currentTier.diamonds;
  var M = this.currentTier.mines;
  var mult = 1;
  for (var i = 0; i < diamondsFound; i++) {
    var d_rem = D - i;
    if (d_rem <= 0) break;
    mult *= (d_rem + M) / d_rem;
  }
  return Math.floor(mult * (1 - HOUSE_EDGE) * 100) / 100;
};

/** Survival odds: probability next click is NOT a mine */
Game.prototype.getSurvivalOdds = function () {
  if (!this.currentTier) return 0;
  var total = this.currentTier.gridSize * this.currentTier.gridSize;
  var remaining = total - this.clicksThisRound;
  var mines = this.currentTier.mines;
  if (remaining <= 0) return 0;
  return Math.round(((remaining - mines) / remaining) * 100);
};

/** First-click survival for tier display */
Game.firstClickSurvival = function (tierKey) {
  var base = BASE_TIERS[tierKey];
  var total = base.gridSize * base.gridSize;
  return Math.round(((total - base.mines) / total) * 100);
};

/** Current potential win */
Game.prototype.getPotentialWin = function () {
  if (this.diamondsFoundThisRound <= 0) return 0;
  return Math.round(this.currentTier.cost * this.calcMultiplier(this.diamondsFoundThisRound));
};

// ── Game Flow ──

Game.prototype.startGame = function (tierKey) {
  if (!this.isTierUnlocked(tierKey)) return false;
  var config = this.getTierConfig(tierKey);
  if (!config || this.credits < config.cost) return false;
  this._reset();
  this.credits -= config.cost;
  this.currentTierKey = tierKey;
  this.currentTier = config;
  this.phase = 'playing';
  this.stats.games++;
  saveStats(this.stats);
  this._generateGrid();
  return true;
};

Game.prototype._generateGrid = function () {
  var size = this.currentTier.gridSize;
  var total = size * size;
  var cells = [];
  for (var k = 0; k < total; k++) cells[k] = 'empty';

  // Fisher-Yates shuffle
  var positions = [];
  for (var p = 0; p < total; p++) positions[p] = p;
  for (var i = positions.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var tmp = positions[i];
    positions[i] = positions[j];
    positions[j] = tmp;
  }

  // Place mines first, then diamonds; rest stays empty
  var idx = 0;
  for (var m = 0; m < this.currentTier.mines; m++, idx++) {
    cells[positions[idx]] = 'mine';
  }
  for (var d = 0; d < this.currentTier.diamonds; d++, idx++) {
    cells[positions[idx]] = 'diamond';
  }

  this.grid = [];
  for (var r = 0; r < size; r++) {
    this.grid[r] = [];
    for (var c = 0; c < size; c++) {
      this.grid[r][c] = { type: cells[r * size + c], revealed: false };
    }
  }
};

Game.prototype.revealCell = function (row, col) {
  if (this.phase !== 'playing') return null;
  var cell = this.grid[row][col];
  if (cell.revealed) return null;

  cell.revealed = true;
  this.clicksThisRound++;

  // ── MINE ──
  if (cell.type === 'mine') {
    var mult = this.calcMultiplier(this.diamondsFoundThisRound);
    var penalty = 0;
    if (this.diamondsFoundThisRound > 0) {
      penalty = Math.floor(mult * this.currentTier.penaltyRate * this.currentTier.cost);
      penalty = Math.min(penalty, this.credits);
      this.credits -= penalty;
    }
    var totalLost = this.currentTier.cost + penalty;
    this.stats.totalLost += totalLost;
    saveStats(this.stats);
    this.phase = 'reveal';
    this._clickLog.push({ row: row, col: col, type: 'mine' });
    return {
      type: 'mine',
      penalty: penalty,
      totalLost: totalLost,
      multiplierAtDeath: mult,
    };
  }

  // ── DIAMOND ──
  if (cell.type === 'diamond') {
    this.diamondsFoundThisRound++;
    var multiplier = this.calcMultiplier(this.diamondsFoundThisRound);
    var potentialWin = Math.round(this.currentTier.cost * multiplier);
    var nextMult = this.calcMultiplier(this.diamondsFoundThisRound + 1);
    var survival = this.getSurvivalOdds();

    this._clickLog.push({ row: row, col: col, type: 'diamond', mult: multiplier });

    // All diamonds found?
    var allFound = this.diamondsFoundThisRound >= this.currentTier.diamonds;
    if (allFound) {
      this.credits += potentialWin;
      this._updateMaxCredits();
      this.stats.wins++;
      this.stats.totalWon += potentialWin;
      if (potentialWin > this.stats.bestWin) this.stats.bestWin = potentialWin;
      saveStats(this.stats);
      this.revealAll();
      this.phase = 'betting';
    }

    return {
      type: 'diamond',
      cleared: allFound,
      multiplier: multiplier,
      potentialWin: potentialWin,
      nextMult: allFound ? null : nextMult,
      survival: allFound ? 100 : survival,
      diamondsFound: this.diamondsFoundThisRound,
      totalDiamonds: this.currentTier.diamonds,
    };
  }

  // ── EMPTY ──
  this._clickLog.push({ row: row, col: col, type: 'empty' });
  return {
    type: 'empty',
    survival: this.getSurvivalOdds(),
    diamondsFound: this.diamondsFoundThisRound,
    totalDiamonds: this.currentTier.diamonds,
  };
};

Game.prototype.cashOut = function () {
  if (this.phase !== 'playing' || this.diamondsFoundThisRound === 0) return 0;
  var mult = this.calcMultiplier(this.diamondsFoundThisRound);
  var gains = Math.round(this.currentTier.cost * mult);
  this.credits += gains;
  this._updateMaxCredits();
  this.stats.wins++;
  this.stats.totalWon += gains;
  if (gains > this.stats.bestWin) this.stats.bestWin = gains;
  saveStats(this.stats);
  this.phase = 'betting';
  this.revealAll();
  return gains;
};

Game.prototype.revealAll = function () {
  for (var r = 0; r < this.grid.length; r++) {
    for (var c = 0; c < this.grid[r].length; c++) {
      this.grid[r][c].revealed = true;
    }
  }
};

Game.prototype.isGameOver = function () {
  return this.credits < MIN_BET;
};

Game.prototype.fullRestart = function () {
  this.credits = STARTING_CREDITS;
  this.phase = 'betting';
  this.stats = { games: 0, wins: 0, bestWin: 0, totalWon: 0, totalLost: 0 };
  this.unlocks = { maxCreditsEver: STARTING_CREDITS };
  saveStats(this.stats);
  saveUnlocks(this.unlocks);
  this._reset();
};

Game.prototype.getClickLog = function () {
  return this._clickLog.slice();
};
