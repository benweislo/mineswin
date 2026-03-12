// MINESWIN — Game Logic (pure, no DOM)
// 3 cell types: diamond, empty, mine
// Tiers unlock progressively based on credits earned

var BASE_TIERS = {
  bronze:  { name: 'Bronze',  cost: 10,  gridSize: 4, mines: 2,  diamonds: 3, penaltyRate: 0,    label: 'SAFE',    labelColor: '#39ff14', hintMode: 'cascade' },
  silver:  { name: 'Silver',  cost: 25,  gridSize: 5, mines: 3,  diamonds: 4, penaltyRate: 0.10, label: 'MODERATE', labelColor: '#ffdd57', hintMode: 'full' },
  gold:    { name: 'Gold',    cost: 50,  gridSize: 6, mines: 7,  diamonds: 5, penaltyRate: 0.25, label: 'RISKY',    labelColor: '#ff9f43', hintMode: 'partial' },
  diamond: { name: 'Diamond', cost: 100, gridSize: 7, mines: 14, diamonds: 5, penaltyRate: 0.35, label: 'EXTREME',  labelColor: '#ff1744', hintMode: 'none' },
};

// Tier unlock thresholds (total credits needed)
var TIER_UNLOCKS = {
  bronze:  0,
  silver:  200,
  gold:    300,
  diamond: 500,
};

var TIER_KEYS = ['bronze', 'silver', 'gold', 'diamond'];

var HOUSE_EDGE = 0.01;
var STARTING_CREDITS = 150;
var MIN_BET = 10;
var MAX_LEVEL = 10;
var STATS_KEY = 'mineswin_stats';
var UNLOCK_KEY = 'mineswin_unlocks';
var LEVEL_KEY = 'mineswin_level';

function loadLevel() {
  try {
    var raw = localStorage.getItem(LEVEL_KEY);
    if (raw) return Math.max(1, Math.min(MAX_LEVEL, parseInt(raw) || 1));
  } catch (e) {}
  return 1;
}

function saveLevel(level) {
  try { localStorage.setItem(LEVEL_KEY, level.toString()); } catch (e) {}
}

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
  this.level = loadLevel();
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
  var L = this.level;
  var gridBonus = Math.floor((L - 1) / 2);
  var newSize = base.gridSize + gridBonus;
  var baseTotal = base.gridSize * base.gridSize;
  var newTotal = newSize * newSize;
  var extraMines = Math.ceil((L - 1) * 0.5);
  var newMines = Math.round(base.mines * (newTotal / baseTotal)) + extraMines;
  var diamondBonus = Math.floor((L - 1) / 3);
  var newDiamonds = base.diamonds + diamondBonus;
  if (newMines + newDiamonds >= newTotal) {
    newMines = newTotal - newDiamonds - 1;
  }
  return {
    name: base.name,
    gridSize: newSize,
    cost: base.cost,
    mines: newMines,
    diamonds: newDiamonds,
    penaltyRate: base.penaltyRate,
    label: base.label,
    labelColor: base.labelColor,
    hintMode: base.hintMode,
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

/** First-click survival for tier display (level-aware) */
Game.prototype.firstClickSurvival = function (tierKey) {
  var config = this.getTierConfig(tierKey);
  var total = config.gridSize * config.gridSize;
  return Math.round(((total - config.mines) / total) * 100);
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
      this.grid[r][c] = { type: cells[r * size + c], revealed: false, adjacentMines: 0 };
    }
  }

  // Precompute adjacent mine counts
  for (var r2 = 0; r2 < size; r2++) {
    for (var c2 = 0; c2 < size; c2++) {
      this.grid[r2][c2].adjacentMines = this._countAdjacentMines(r2, c2);
    }
  }
};

// ── Adjacent Mine Count (8-neighbor) ──

Game.prototype._countAdjacentMines = function (row, col) {
  var size = this.currentTier.gridSize;
  var count = 0;
  for (var dr = -1; dr <= 1; dr++) {
    for (var dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      var nr = row + dr, nc = col + dc;
      if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
        if (this.grid[nr][nc].type === 'mine') count++;
      }
    }
  }
  return count;
};

/** Returns hint count for a cell based on tier hintMode, or null if hidden.
 *  Levels 1-4: always show full hints (including 0) on all tiers. */
Game.prototype.getHintForCell = function (row, col) {
  if (!this.currentTier) return null;
  // Levels 1-4: full hints on every tier
  if (this.level <= 4) return this.grid[row][col].adjacentMines;
  var mode = BASE_TIERS[this.currentTierKey].hintMode;
  if (mode === 'none') return null;
  var count = this.grid[row][col].adjacentMines;
  if (mode === 'partial' && count < 2) return null;
  return count;
};

/** Flood-fill cascade for Bronze: reveal empty cells with 0 adjacent mines */
Game.prototype._cascadeRevealEmpty = function (row, col) {
  var size = this.currentTier.gridSize;
  var cascaded = [];
  var queue = [[row, col]];
  var visited = {};
  visited[row + ',' + col] = true;

  while (queue.length > 0) {
    var pos = queue.shift();
    var r = pos[0], c = pos[1];

    for (var dr = -1; dr <= 1; dr++) {
      for (var dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        var nr = r + dr, nc = c + dc;
        var key = nr + ',' + nc;
        if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
        if (visited[key]) continue;
        visited[key] = true;

        var cell = this.grid[nr][nc];
        if (cell.revealed || cell.type === 'mine' || cell.type === 'diamond') continue;

        cell.revealed = true;
        this.clicksThisRound++;
        var hint = cell.adjacentMines;
        cascaded.push({ row: nr, col: nc, type: 'empty', hintCount: hint });

        // Continue cascading through 0-count empty cells
        if (hint === 0) {
          queue.push([nr, nc]);
        }
      }
    }
  }
  return cascaded;
};

/** First click on Bronze is always safe: swap mine away */
Game.prototype._protectFirstClick = function (row, col) {
  var size = this.currentTier.gridSize;
  var empties = [];
  for (var r = 0; r < size; r++) {
    for (var c = 0; c < size; c++) {
      if (this.grid[r][c].type === 'empty') empties.push([r, c]);
    }
  }
  if (empties.length === 0) return;
  var target = empties[Math.floor(Math.random() * empties.length)];
  this.grid[row][col].type = 'empty';
  this.grid[target[0]][target[1]].type = 'mine';
  // Recompute all adjacent mine counts
  for (var r2 = 0; r2 < size; r2++) {
    for (var c2 = 0; c2 < size; c2++) {
      this.grid[r2][c2].adjacentMines = this._countAdjacentMines(r2, c2);
    }
  }
};

Game.prototype.revealCell = function (row, col) {
  if (this.phase !== 'playing') return null;
  var cell = this.grid[row][col];
  if (cell.revealed) return null;

  // First click protection: Bronze always, all tiers on levels 1-4
  if (this.clicksThisRound === 0 && cell.type === 'mine' && (this.currentTierKey === 'bronze' || this.level <= 4)) {
    this._protectFirstClick(row, col);
    cell = this.grid[row][col];
  }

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
      hintCount: this.getHintForCell(row, col),
    };
  }

  // ── EMPTY ──
  var hintCount = this.getHintForCell(row, col);
  var cascadedCells = [];
  var doCascade = (this.level <= 4) || (BASE_TIERS[this.currentTierKey].hintMode === 'cascade');
  if (doCascade && this.grid[row][col].adjacentMines === 0) {
    cascadedCells = this._cascadeRevealEmpty(row, col);
  }
  this._clickLog.push({ row: row, col: col, type: 'empty' });
  return {
    type: 'empty',
    survival: this.getSurvivalOdds(),
    diamondsFound: this.diamondsFoundThisRound,
    totalDiamonds: this.currentTier.diamonds,
    hintCount: hintCount,
    cascadedCells: cascadedCells,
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
  this.level = 1;
  saveLevel(this.level);
  this.phase = 'betting';
  this.stats = { games: 0, wins: 0, bestWin: 0, totalWon: 0, totalLost: 0 };
  this.unlocks = { maxCreditsEver: STARTING_CREDITS };
  saveStats(this.stats);
  saveUnlocks(this.unlocks);
  this._reset();
};

Game.prototype.canAdvanceLevel = function () {
  return this.level < MAX_LEVEL && this.isTierUnlocked('diamond');
};

Game.prototype.advanceLevel = function () {
  if (!this.canAdvanceLevel()) return false;
  this.level++;
  saveLevel(this.level);
  this.credits = STARTING_CREDITS;
  this.unlocks = { maxCreditsEver: STARTING_CREDITS };
  saveUnlocks(this.unlocks);
  this.phase = 'betting';
  this._reset();
  return true;
};

Game.prototype.hasWonGame = function () {
  return this.level >= MAX_LEVEL && this.isTierUnlocked('diamond');
};

Game.prototype.getClickLog = function () {
  return this._clickLog.slice();
};
