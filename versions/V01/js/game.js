// MINESWIN — Game Logic (pure, no DOM)
// 3 cell types: diamond, empty, mine
// Multiplier based on diamonds found (diamond-vs-mine probability)

var BASE_TIERS = {
  bronze:  { name: 'Bronze',  baseCost: 10,  gridSize: 4, baseMines: 2,  baseDiamonds: 3, basePenalty: 0,    label: 'SAFE',    labelColor: '#39ff14' },
  silver:  { name: 'Silver',  baseCost: 25,  gridSize: 5, baseMines: 4,  baseDiamonds: 4, basePenalty: 0.15, label: 'MODERATE', labelColor: '#ffdd57' },
  gold:    { name: 'Gold',    baseCost: 50,  gridSize: 6, baseMines: 7,  baseDiamonds: 5, basePenalty: 0.25, label: 'RISKY',    labelColor: '#ff9f43' },
  diamond: { name: 'Diamond', baseCost: 100, gridSize: 7, baseMines: 14, baseDiamonds: 5, basePenalty: 0.35, label: 'EXTREME',  labelColor: '#ff1744' },
};

var LEVELS = [
  { threshold: 0,    costMult: 1, extraMines: 0, penaltyAdd: 0,    name: 'LVL 1' },
  { threshold: 750,  costMult: 2, extraMines: 1, penaltyAdd: 0.10, name: 'LVL 2' },
  { threshold: 5000, costMult: 4, extraMines: 2, penaltyAdd: 0.20, name: 'LVL 3' },
];

var HOUSE_EDGE = 0.01;
var STARTING_CREDITS = 300;
var MIN_BET = 10;
var STATS_KEY = 'mineswin_stats';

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

// ══════════ Game Class ══════════

function Game() {
  this.credits = STARTING_CREDITS;
  this.phase = 'betting';
  this.stats = loadStats();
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

// ── Level System ──

Game.prototype.getLevel = function () {
  for (var i = LEVELS.length - 1; i >= 0; i--) {
    if (this.credits >= LEVELS[i].threshold) return i;
  }
  return 0;
};

Game.prototype.getLevelConfig = function () {
  return LEVELS[this.getLevel()];
};

Game.prototype.getTierConfig = function (tierKey) {
  var base = BASE_TIERS[tierKey];
  if (!base) return null;
  var level = this.getLevelConfig();
  return {
    name: base.name,
    gridSize: base.gridSize,
    cost: Math.round(base.baseCost * level.costMult),
    mines: base.baseMines + level.extraMines,
    diamonds: base.baseDiamonds,
    penaltyRate: base.basePenalty + level.penaltyAdd,
    levelIndex: this.getLevel(),
    label: base.label,
    labelColor: base.labelColor,
  };
};

// ── Diamond Multiplier Math ──

/**
 * Multiplier based on diamonds found.
 * For Nth diamond: mult_step = (D_remaining + M) / D_remaining
 * where D_remaining = total_diamonds - (N-1), M = total_mines
 * This is the inverse probability of finding diamond before mine.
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
Game.firstClickSurvival = function (tierKey, levelIndex) {
  var base = BASE_TIERS[tierKey];
  var level = LEVELS[levelIndex || 0];
  var total = base.gridSize * base.gridSize;
  var mines = base.baseMines + level.extraMines;
  return Math.round(((total - mines) / total) * 100);
};

/** Current potential win */
Game.prototype.getPotentialWin = function () {
  if (this.diamondsFoundThisRound <= 0) return 0;
  return Math.round(this.currentTier.cost * this.calcMultiplier(this.diamondsFoundThisRound));
};

// ── Game Flow ──

Game.prototype.startGame = function (tierKey) {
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
  saveStats(this.stats);
  this._reset();
};

Game.prototype.getClickLog = function () {
  return this._clickLog.slice();
};
