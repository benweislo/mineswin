// MINESWIN — UI Controller (v4: levels + themes + animations)

(function () {
  'use strict';

  var game = new Game();
  var audio = new AudioManager();

  // DOM refs
  var $ = function (id) { return document.getElementById(id); };
  var creditsValue = $('credits-value');
  var creditsDisplay = $('credits-display');
  var levelBadge = $('level-badge');
  var bettingPanel = $('betting-panel');
  var gameHeader = $('game-header');
  var diamondCountEl = $('diamond-count');
  var currentMultEl = $('current-mult');
  var potentialWinEl = $('potential-win');
  var nextMultEl = $('next-mult');
  var riskMeter = $('risk-meter');
  var riskFill = $('risk-fill');
  var riskLabel = $('risk-label');
  var gridContainer = $('grid-container');
  var actionPanel = $('action-panel');
  var cashoutBtn = $('cashout-btn');
  var gameoverPanel = $('gameover-panel');
  var gameoverStats = $('gameover-stats');
  var restartBtn = $('restart-btn');
  var messageEl = $('message');
  var soundToggle = $('sound-toggle');
  var statsBar = $('stats-bar');
  var statGames = $('stat-games');
  var statWins = $('stat-wins');
  var statBest = $('stat-best');
  var unlockProgressEl = $('unlock-progress');

  var messageTimer = null;
  var displayedCredits = game.credits;
  var creditAnimFrame = null;
  var lastMilestone = 0;

  var MINE_MESSAGES = ['BOOM!', 'LOST!', 'MINE!', 'OUCH!', '\uD83D\uDCA5'];
  var MILESTONE_VALUES = [2, 5, 10, 25, 50, 100];
  var isResolving = false;
  var RESOLVE_MS = 350;
  var RESOLVE_MS_MINE = 500;
  var SPIN_CHARS = ['\u2726', '\u2727', '\u25C7', '\u25C6', '\u00D7', '\u2022', '?'];

  // ══════════ Level Themes ══════════
  var LEVEL_THEMES = [
    '#39ff14', // 1 - Neon Green
    '#4a9fff', // 2 - Blue
    '#b44dff', // 3 - Purple
    '#ff9f43', // 4 - Orange
    '#00e5ff', // 5 - Cyan
    '#ff4081', // 6 - Pink
    '#ffd700', // 7 - Gold
    '#ff1744', // 8 - Red
    '#e040fb', // 9 - Magenta
    '#ffffff', // 10 - White
  ];

  function applyLevelTheme() {
    var color = LEVEL_THEMES[game.level - 1] || LEVEL_THEMES[0];
    document.documentElement.style.setProperty('--gem', color);
  }

  // ══════════ Init ══════════
  function init() {
    applyLevelTheme();
    buildTierButtons();
    bindActions();
    updateCredits(false);
    updateLevel();
    updateStatsBar();
    showBetting();
  }

  // ══════════ Level Badge ══════════
  function updateLevel() {
    levelBadge.textContent = 'LEVEL ' + game.level;
    var color = LEVEL_THEMES[game.level - 1] || LEVEL_THEMES[0];
    levelBadge.style.color = color;
    levelBadge.style.borderColor = color;
    levelBadge.style.boxShadow = '0 0 6px ' + color + '44';
    updateUnlockProgress();
  }

  function updateUnlockProgress() {
    var next = game.getNextUnlock();
    if (!next) {
      var themeColor = LEVEL_THEMES[game.level - 1] || '#39ff14';
      unlockProgressEl.textContent = 'ALL UNLOCKED';
      unlockProgressEl.style.color = themeColor;
      unlockProgressEl.style.borderColor = themeColor;
    } else {
      var tierName = BASE_TIERS[next.tierKey].name;
      var labelColor = BASE_TIERS[next.tierKey].labelColor;
      unlockProgressEl.textContent = tierName + '\u2192' + next.threshold;
      unlockProgressEl.style.color = labelColor;
      unlockProgressEl.style.borderColor = labelColor;
    }
  }

  // ══════════ Tier Buttons ══════════
  function buildTierButtons() {
    var subtitle = bettingPanel.querySelector('.panel-subtitle');
    bettingPanel.innerHTML = '';
    if (subtitle) bettingPanel.appendChild(subtitle);

    for (var i = 0; i < TIER_KEYS.length; i++) {
      var key = TIER_KEYS[i];
      var config = game.getTierConfig(key);
      var unlocked = game.isTierUnlocked(key);
      var survival = game.firstClickSurvival(key);

      var btn = document.createElement('button');
      btn.className = 'tier-btn';
      btn.dataset.tier = key;

      if (unlocked) {
        btn.innerHTML =
          '<div class="tier-left">' +
            '<div class="tier-top">' +
              '<span class="tier-name">' + config.name + '</span>' +
              '<span class="tier-badge" style="background:' + config.labelColor + '">' + config.label + '</span>' +
            '</div>' +
            '<div class="tier-info">' +
              '<span>' + config.gridSize + '\u00d7' + config.gridSize + '</span>' +
              '<span>' + config.mines + '\uD83D\uDCA3</span>' +
              '<span>' + config.diamonds + '\uD83D\uDC8E</span>' +
              '<span class="tier-survival">' + survival + '%</span>' +
            '</div>' +
          '</div>' +
          '<div class="tier-cost">' + config.cost + ' cr</div>';

        if (game.credits < config.cost) {
          btn.classList.add('disabled');
        }

        btn.addEventListener('click', (function (k) {
          return function () {
            audio.init();
            selectTier(k);
          };
        })(key));
      } else {
        btn.classList.add('locked');
        btn.innerHTML =
          '<div class="tier-left">' +
            '<div class="tier-top">' +
              '<span class="tier-name">' + config.name + '</span>' +
              '<span class="tier-badge" style="background:#555">\uD83D\uDD12</span>' +
            '</div>' +
          '</div>' +
          '<div class="tier-locked-info">' + TIER_UNLOCKS[key] + ' cr to unlock</div>';
      }

      bettingPanel.appendChild(btn);
    }
  }

  function updateTierButtons() {
    buildTierButtons();
  }

  // ══════════ Actions ══════════
  function bindActions() {
    cashoutBtn.addEventListener('click', handleCashOut);
    restartBtn.addEventListener('click', handleRestart);
    $('header-restart-btn').addEventListener('click', function () {
      if (game.phase === 'playing') return;
      handleRestart();
    });
    soundToggle.addEventListener('click', toggleSound);

    var rulesBtn = $('rules-btn');
    var rulesOverlay = $('rules-overlay');
    var rulesClose = $('rules-close');
    rulesBtn.addEventListener('click', function () {
      rulesOverlay.classList.add('active');
    });
    rulesClose.addEventListener('click', function () {
      rulesOverlay.classList.remove('active');
    });
    rulesOverlay.addEventListener('click', function (e) {
      if (e.target === rulesOverlay) rulesOverlay.classList.remove('active');
    });
  }

  function toggleSound() {
    audio.enabled = !audio.enabled;
    soundToggle.textContent = audio.enabled ? '\uD83D\uDD0A' : '\uD83D\uDD07';
    soundToggle.classList.toggle('muted', !audio.enabled);
  }

  var lastUnlockedCount = game.getUnlockedTiers().length;
  var levelUpPending = false;

  function checkNewUnlocks() {
    var current = game.getUnlockedTiers().length;
    if (current > lastUnlockedCount) {
      var newTier = TIER_KEYS[current - 1];
      var name = BASE_TIERS[newTier].name.toUpperCase();
      lastUnlockedCount = current;

      setTimeout(function () {
        showMessage(name + ' UNLOCKED!', 'milestone-msg');
        audio.milestone();

        if (newTier === 'silver') {
          // Small celebration
          spawnCenterBurst(LEVEL_THEMES[game.level - 1], 15);
        } else if (newTier === 'gold') {
          // Medium celebration
          spawnCenterBurst('#ffd700', 30);
          spawnGoldRain();
          flashScreenColor('rgba(255, 215, 0, 0.12)');
        } else if (newTier === 'diamond') {
          // Epic celebration
          spawnCenterBurst('#00e5ff', 50);
          spawnGoldRain();
          spawnGoldRain();
          shakeScreen();
          flashScreenColor('rgba(0, 229, 255, 0.15)');
          levelUpPending = true;
        }
      }, 1200);
    }
  }

  function checkLevelUp() {
    if (!levelUpPending) return;
    levelUpPending = false;

    if (game.hasWonGame()) {
      setTimeout(function () { showVictoryScreen(); }, 800);
    } else if (game.canAdvanceLevel()) {
      setTimeout(function () {
        var nextLevel = game.level + 1;
        showLevelUpAnimation(nextLevel, function () {
          game.advanceLevel();
          lastUnlockedCount = 1;
          displayedCredits = game.credits;
          applyLevelTheme();
          updateCredits(false);
          updateLevel();
          updateStatsBar();
          showBetting();
        });
      }, 800);
    }
  }

  function selectTier(tierKey) {
    audio.tierSelect();
    if (!game.startGame(tierKey)) return;
    updateCredits(true);
    updateLevel();
    updateStatsBar();
    showPlaying();
  }

  function handleCellClick(row, col) {
    if (isResolving) return;

    var cellEl = gridContainer.querySelector('[data-row="' + row + '"][data-col="' + col + '"]');
    if (cellEl.classList.contains('revealed') || cellEl.classList.contains('resolving')) return;

    audio.click();
    var result = game.revealCell(row, col);
    if (!result) return;

    // ── Suspense phase: spin symbols inside the cell ──
    isResolving = true;
    cellEl.classList.add('resolving');
    audio.suspense();

    var spinIdx = 0;
    var spinInterval = setInterval(function () {
      cellEl.textContent = SPIN_CHARS[spinIdx % SPIN_CHARS.length];
      spinIdx++;
    }, 50);

    var delay = result.type === 'mine' ? RESOLVE_MS_MINE : RESOLVE_MS;

    setTimeout(function () {
      clearInterval(spinInterval);
      cellEl.classList.remove('resolving');
      cellEl.textContent = '';
      isResolving = false;
      resolveCell(cellEl, result);
    }, delay);
  }

  function resolveCell(cellEl, result) {
    // ── DIAMOND ──
    if (result.type === 'diamond') {
      revealCellEl(cellEl, 'diamond', result.hintCount);
      spawnParticles(cellEl, LEVEL_THEMES[game.level - 1], 8 + result.diamondsFound * 3);
      audio.diamond(result.diamondsFound);
      updateGameHeader(result);
      updateDiamondCount(result.diamondsFound, result.totalDiamonds);
      updateRiskMeter(result.survival);

      if (result.cleared) {
        showMessage('CLEARED! +' + result.potentialWin + ' cr', 'cash-msg');
        spawnGoldRain();
        logGame('cleared', result);
        hideCashOut();
        updateCredits(true);
        updateLevel();
        updateStatsBar();
        checkNewUnlocks();
        setTimeout(function () {
          if (game.isGameOver()) showGameOver();
          else {
            showBetting();
            checkLevelUp();
          }
        }, 2200);
      } else {
        showCashOut(result.potentialWin);
        checkMilestone(result.multiplier);
      }

    // ── EMPTY ──
    } else if (result.type === 'empty') {
      revealCellEl(cellEl, 'empty', result.hintCount);
      audio.empty();
      updateRiskMeter(result.survival);
      updateDiamondCount(result.diamondsFound, result.totalDiamonds);

      // Cascade animation for Bronze tier
      if (result.cascadedCells && result.cascadedCells.length > 0) {
        animateCascade(result.cascadedCells);
      }

    // ── MINE ──
    } else if (result.type === 'mine') {
      revealCellEl(cellEl, 'mine');
      cellEl.classList.add('triggered');
      audio.mine();
      shakeScreen();
      flashScreen();

      var msg = MINE_MESSAGES[Math.floor(Math.random() * MINE_MESSAGES.length)];
      showMessage(msg, 'mine-msg');
      spawnParticles(cellEl, '#ff1744', 16);
      hideCashOut();

      if (result.penalty > 0) {
        setTimeout(function () {
          showMessage('-' + result.penalty + ' cr PENALTY!', 'penalty-msg');
        }, 900);
      } else if (game.diamondsFoundThisRound > 0) {
        setTimeout(function () {
          showMessage('x' + result.multiplierAtDeath.toFixed(2) + ' lost...', 'mine-msg');
        }, 900);
      }

      logGame('mine', result);
      cascadeReveal(parseInt(cellEl.dataset.row), parseInt(cellEl.dataset.col));
      updateCredits(true);
      updateLevel();
      updateStatsBar();
      setTimeout(function () {
        if (game.isGameOver()) showGameOver();
        else showBetting();
      }, 2400);
    }
  }

  function handleCashOut() {
    var gains = game.cashOut();
    if (gains <= 0) return;
    audio.cashOut();
    showMessage('+' + gains + ' CREDITS!', 'cash-msg');
    spawnGoldRain();
    logGame('cashout', { potentialWin: gains, multiplier: game.calcMultiplier(game.diamondsFoundThisRound) });
    revealAllCells();
    hideCashOut();
    updateCredits(true);
    updateLevel();
    updateStatsBar();
    checkNewUnlocks();
    setTimeout(function () {
      if (game.isGameOver()) showGameOver();
      else {
        showBetting();
        checkLevelUp();
      }
    }, 2000);
  }

  function handleRestart() {
    game.fullRestart();
    lastUnlockedCount = 1;
    levelUpPending = false;
    audio.tierSelect();
    displayedCredits = game.credits;
    applyLevelTheme();
    updateCredits(false);
    updateLevel();
    updateStatsBar();
    showBetting();
  }

  // ══════════ DevLog ══════════
  function logGame(outcome, result) {
    if (typeof DevLog === 'undefined') return;
    DevLog.log({
      tier: game.currentTierKey,
      cost: game.currentTier.cost,
      mines: game.currentTier.mines,
      diamonds: game.currentTier.diamonds,
      gridSize: game.currentTier.gridSize,
      clicks: game.getClickLog(),
      outcome: outcome,
      totalClicks: game.clicksThisRound,
      diamondsFound: game.diamondsFoundThisRound,
      finalMult: result.multiplier || result.multiplierAtDeath || 1,
      potentialWin: result.potentialWin || 0,
      penalty: result.penalty || 0,
      creditsChange: outcome === 'mine'
        ? -(game.currentTier.cost + (result.penalty || 0))
        : (result.potentialWin || 0) - game.currentTier.cost,
      creditsAfter: game.credits,
    });
  }

  // ══════════ Milestone Check ══════════
  function checkMilestone(mult) {
    for (var i = MILESTONE_VALUES.length - 1; i >= 0; i--) {
      if (mult >= MILESTONE_VALUES[i] && MILESTONE_VALUES[i] > lastMilestone) {
        lastMilestone = MILESTONE_VALUES[i];
        audio.milestone();
        showMessage('x' + MILESTONE_VALUES[i] + ' MILESTONE!', 'milestone-msg');
        break;
      }
    }
  }

  // ══════════ UI State ══════════
  function showBetting() {
    lastMilestone = 0;
    bettingPanel.style.display = 'flex';
    gameHeader.classList.remove('active');
    riskMeter.classList.remove('active');
    gridContainer.classList.remove('active');
    actionPanel.classList.remove('active');
    gameoverPanel.classList.remove('active');
    statsBar.classList.add('active');
    updateTierButtons();
  }

  function showPlaying() {
    bettingPanel.style.display = 'none';
    gameHeader.classList.add('active');
    riskMeter.classList.add('active');
    gridContainer.classList.add('active');
    actionPanel.classList.remove('active');
    gameoverPanel.classList.remove('active');
    statsBar.classList.remove('active');

    currentMultEl.textContent = 'x1.00';
    potentialWinEl.textContent = '0';
    diamondCountEl.textContent = '0/' + game.currentTier.diamonds;
    var firstSurvival = game.getSurvivalOdds();
    nextMultEl.textContent = 'x' + game.calcMultiplier(1).toFixed(2);
    updateRiskMeter(firstSurvival);
    buildGrid();
  }

  function showCashOut(amount) {
    actionPanel.classList.add('active');
    cashoutBtn.textContent = 'CASH OUT +' + amount + ' cr';
  }

  function hideCashOut() {
    actionPanel.classList.remove('active');
  }

  function showGameOver() {
    bettingPanel.style.display = 'none';
    gameHeader.classList.remove('active');
    riskMeter.classList.remove('active');
    gridContainer.classList.remove('active');
    actionPanel.classList.remove('active');
    gameoverPanel.classList.add('active');
    audio.gameOver();

    var s = game.stats;
    var winRate = s.games > 0 ? Math.round((s.wins / s.games) * 100) : 0;
    gameoverStats.innerHTML =
      '<div class="go-stat">LEVEL: ' + game.level + '</div>' +
      '<div class="go-stat">GAMES: ' + s.games + '</div>' +
      '<div class="go-stat">WIN RATE: ' + winRate + '%</div>' +
      '<div class="go-stat">BEST WIN: ' + s.bestWin + '</div>';
  }

  // ══════════ Game Header ══════════
  function updateGameHeader(result) {
    currentMultEl.textContent = 'x' + result.multiplier.toFixed(2);
    potentialWinEl.textContent = result.potentialWin;
    potentialWinEl.classList.add('glow');

    if (result.nextMult) {
      nextMultEl.textContent = 'x' + result.nextMult.toFixed(2);
    } else {
      nextMultEl.textContent = 'MAX';
    }
  }

  function updateDiamondCount(found, total) {
    diamondCountEl.textContent = found + '/' + total;
    if (found > 0) {
      diamondCountEl.classList.add('glow');
    }
  }

  // ══════════ Risk Meter ══════════
  function updateRiskMeter(survival) {
    riskFill.style.width = survival + '%';

    var color;
    if (survival >= 80) color = '#39ff14';
    else if (survival >= 65) color = '#a8e600';
    else if (survival >= 50) color = '#ffdd57';
    else if (survival >= 35) color = '#ff9f43';
    else color = '#ff1744';

    riskFill.style.background = 'linear-gradient(90deg, ' + color + ', ' + color + 'aa)';
    riskFill.style.boxShadow = '0 0 8px ' + color + '66';
    riskLabel.textContent = survival + '% SAFE';
    riskLabel.style.color = color;
  }

  // ══════════ Grid Rendering ══════════
  function buildGrid() {
    var size = game.currentTier.gridSize;
    gridContainer.innerHTML = '';
    gridContainer.style.gridTemplateColumns = 'repeat(' + size + ', 1fr)';

    for (var r = 0; r < size; r++) {
      for (var c = 0; c < size; c++) {
        var cell = document.createElement('div');
        cell.className = 'cell';
        cell.dataset.row = r;
        cell.dataset.col = c;

        var delay = (r + c) * 30;
        cell.style.animationDelay = delay + 'ms';
        cell.classList.add('enter');

        cell.addEventListener('click', (function (row, col) {
          return function () { handleCellClick(row, col); };
        })(r, c));
        cell.addEventListener('mouseenter', (function (cellRef) {
          return function () {
            if (!cellRef.classList.contains('revealed') && !cellRef.classList.contains('disabled')) {
              audio.hover();
            }
          };
        })(cell));
        gridContainer.appendChild(cell);
      }
    }
  }

  function revealCellEl(cellEl, type, hintCount) {
    cellEl.classList.add('revealed', type);
    if (type === 'diamond') {
      cellEl.textContent = '\uD83D\uDC8E';
      if (hintCount !== null && hintCount !== undefined) {
        var badge = document.createElement('span');
        badge.className = 'diamond-hint';
        badge.textContent = hintCount;
        if (hintCount > 0) badge.classList.add('hint-' + Math.min(hintCount, 8));
        cellEl.appendChild(badge);
      }
    } else if (type === 'empty') {
      if (hintCount !== null && hintCount !== undefined && hintCount > 0) {
        cellEl.textContent = hintCount;
        cellEl.classList.add('has-hint', 'hint-' + Math.min(hintCount, 8));
      } else if (hintCount === 0) {
        cellEl.textContent = '';
        cellEl.classList.add('hint-0');
      } else {
        cellEl.textContent = '\u00B7';
      }
    } else if (type === 'mine') {
      cellEl.textContent = '\uD83D\uDCA3';
    }
  }

  function revealAllCells() {
    var size = game.currentTier.gridSize;
    for (var r = 0; r < size; r++) {
      for (var c = 0; c < size; c++) {
        var cellEl = gridContainer.querySelector('[data-row="' + r + '"][data-col="' + c + '"]');
        if (cellEl.classList.contains('revealed')) continue;
        var cellData = game.grid[r][c];
        var hint = game.getHintForCell(r, c);
        var delay = (r + c) * 40;
        cellEl.style.setProperty('--delay', delay + 'ms');
        cellEl.classList.add('cascade');
        (function (el, data, h, d) {
          setTimeout(function () {
            revealCellEl(el, data.type, h);
          }, d);
        })(cellEl, cellData, hint, delay);
      }
    }
  }

  function cascadeReveal(mineRow, mineCol) {
    var size = game.currentTier.gridSize;
    for (var r = 0; r < size; r++) {
      for (var c = 0; c < size; c++) {
        if (r === mineRow && c === mineCol) continue;
        var cellEl = gridContainer.querySelector('[data-row="' + r + '"][data-col="' + c + '"]');
        if (cellEl.classList.contains('revealed')) continue;
        var dist = Math.abs(r - mineRow) + Math.abs(c - mineCol);
        var delay = dist * 60 + 200;
        cellEl.style.setProperty('--delay', delay + 'ms');
        cellEl.classList.add('cascade');
        (function (el, row, col, d) {
          setTimeout(function () {
            var data = game.grid[row][col];
            var hint = game.getHintForCell(row, col);
            revealCellEl(el, data.type, hint);
          }, d);
        })(cellEl, r, c, delay);
      }
    }
  }

  function animateCascade(cells) {
    for (var i = 0; i < cells.length; i++) {
      (function (cell, delay) {
        setTimeout(function () {
          var el = gridContainer.querySelector('[data-row="' + cell.row + '"][data-col="' + cell.col + '"]');
          if (el && !el.classList.contains('revealed')) {
            el.classList.add('cascade');
            revealCellEl(el, cell.type, cell.hintCount);
          }
        }, delay);
      })(cells[i], (i + 1) * 40);
    }

    // Update survival after all cascades complete
    if (cells.length > 0) {
      setTimeout(function () {
        updateRiskMeter(game.getSurvivalOdds());
      }, cells.length * 40 + 50);
    }
  }

  // ══════════ Info Updates ══════════
  function updateCredits(animate) {
    var target = game.credits;
    if (!animate || displayedCredits === target) {
      displayedCredits = target;
      creditsValue.textContent = target;
      creditsDisplay.classList.remove('bump');
      void creditsDisplay.offsetWidth;
      creditsDisplay.classList.add('bump');
      return;
    }
    cancelAnimationFrame(creditAnimFrame);
    var start = displayedCredits;
    var diff = target - start;
    var duration = Math.min(400, Math.abs(diff) * 15);
    var startTime = performance.now();
    function tick(now) {
      var elapsed = now - startTime;
      var progress = Math.min(elapsed / duration, 1);
      var eased = 1 - Math.pow(1 - progress, 3);
      displayedCredits = Math.round(start + diff * eased);
      creditsValue.textContent = displayedCredits;
      if (progress < 1) {
        creditAnimFrame = requestAnimationFrame(tick);
      } else {
        displayedCredits = target;
        creditsValue.textContent = target;
      }
    }
    creditAnimFrame = requestAnimationFrame(tick);
    creditsDisplay.classList.remove('bump');
    void creditsDisplay.offsetWidth;
    creditsDisplay.classList.add('bump');
  }

  function updateStatsBar() {
    var s = game.stats;
    statGames.textContent = 'GAMES: ' + s.games;
    statWins.textContent = 'WINS: ' + s.wins;
    statBest.textContent = 'BEST: ' + s.bestWin;
  }

  // ══════════ Messages ══════════
  function showMessage(text, cssClass) {
    clearTimeout(messageTimer);
    messageEl.className = '';
    messageEl.textContent = text;
    void messageEl.offsetWidth;
    messageEl.classList.add('show', cssClass);
    messageTimer = setTimeout(function () {
      messageEl.className = '';
    }, 1400);
  }

  // ══════════ Particles ══════════
  function spawnParticles(sourceEl, color, count) {
    var rect = sourceEl.getBoundingClientRect();
    var cx = rect.left + rect.width / 2;
    var cy = rect.top + rect.height / 2;
    for (var i = 0; i < count; i++) {
      var p = document.createElement('div');
      p.className = 'particle';
      var angle = (Math.PI * 2 * i) / count;
      var dist = 40 + Math.random() * 60;
      p.style.left = cx + 'px';
      p.style.top = cy + 'px';
      p.style.background = color;
      p.style.boxShadow = '0 0 4px ' + color;
      p.style.setProperty('--dx', Math.cos(angle) * dist + 'px');
      p.style.setProperty('--dy', Math.sin(angle) * dist + 'px');
      p.style.setProperty('--duration', (0.4 + Math.random() * 0.4) + 's');
      document.body.appendChild(p);
      (function (el) {
        setTimeout(function () { el.remove(); }, 1000);
      })(p);
    }
  }

  function spawnCenterBurst(color, count) {
    var cx = window.innerWidth / 2;
    var cy = window.innerHeight / 2;
    for (var i = 0; i < count; i++) {
      var p = document.createElement('div');
      p.className = 'particle';
      var angle = (Math.PI * 2 * i) / count;
      var dist = 60 + Math.random() * 120;
      p.style.left = cx + 'px';
      p.style.top = cy + 'px';
      p.style.background = color;
      p.style.boxShadow = '0 0 6px ' + color;
      p.style.setProperty('--dx', Math.cos(angle) * dist + 'px');
      p.style.setProperty('--dy', Math.sin(angle) * dist + 'px');
      p.style.setProperty('--duration', (0.6 + Math.random() * 0.6) + 's');
      document.body.appendChild(p);
      (function (el) {
        setTimeout(function () { el.remove(); }, 1500);
      })(p);
    }
  }

  function spawnGoldRain() {
    for (var i = 0; i < 40; i++) {
      var p = document.createElement('div');
      p.className = 'particle';
      p.style.left = Math.random() * window.innerWidth + 'px';
      p.style.top = '-10px';
      p.style.width = '3px';
      p.style.height = '6px';
      p.style.background = '#ffd700';
      p.style.boxShadow = '0 0 4px #ffd700';
      p.style.animation = 'goldRain ' + (1 + Math.random() * 1.5) + 's linear forwards';
      p.style.animationDelay = Math.random() * 0.5 + 's';
      document.body.appendChild(p);
      (function (el) {
        setTimeout(function () { el.remove(); }, 3000);
      })(p);
    }
  }

  // ══════════ Screen Effects ══════════
  function shakeScreen() {
    var app = $('app');
    app.classList.add('shake');
    setTimeout(function () { app.classList.remove('shake'); }, 400);
  }

  function flashScreen() {
    var flash = document.createElement('div');
    flash.className = 'screen-flash';
    document.body.appendChild(flash);
    setTimeout(function () { flash.remove(); }, 300);
  }

  function flashScreenColor(color) {
    var flash = document.createElement('div');
    flash.className = 'screen-flash';
    flash.style.background = color;
    document.body.appendChild(flash);
    setTimeout(function () { flash.remove(); }, 300);
  }

  // ══════════ Level Up Animation ══════════
  function showLevelUpAnimation(newLevel, callback) {
    var color = LEVEL_THEMES[newLevel - 1] || '#ffffff';
    var overlay = document.createElement('div');
    overlay.className = 'level-up-overlay';
    overlay.innerHTML =
      '<div class="level-up-text">' +
        '<div class="level-up-label">LEVEL COMPLETE</div>' +
        '<div class="level-up-number" style="color:' + color + ';text-shadow:0 0 20px ' + color + ',0 0 40px ' + color + '">' + newLevel + '</div>' +
        '<div class="level-up-sub">GET READY</div>' +
      '</div>';
    document.body.appendChild(overlay);

    setTimeout(function () {
      spawnCenterBurst(color, 40);
      shakeScreen();
    }, 400);

    setTimeout(function () {
      spawnGoldRain();
    }, 800);

    setTimeout(function () {
      spawnCenterBurst(color, 30);
    }, 1400);

    setTimeout(function () {
      overlay.classList.add('fade-out');
      setTimeout(function () {
        overlay.remove();
        if (callback) callback();
      }, 600);
    }, 2800);
  }

  // ══════════ Victory Screen ══════════
  function showVictoryScreen() {
    var overlay = document.createElement('div');
    overlay.className = 'level-up-overlay victory-overlay';
    overlay.innerHTML =
      '<div class="level-up-text">' +
        '<div class="level-up-label">CONGRATULATIONS</div>' +
        '<div class="level-up-number victory-title">YOU WIN!</div>' +
        '<div class="level-up-sub">ALL 10 LEVELS COMPLETE</div>' +
        '<button class="victory-btn" id="victory-restart">PLAY AGAIN</button>' +
      '</div>';
    document.body.appendChild(overlay);

    spawnGoldRain();
    spawnGoldRain();
    spawnCenterBurst('#ffd700', 60);
    shakeScreen();

    setTimeout(function () {
      spawnGoldRain();
      spawnCenterBurst('#ffffff', 40);
    }, 1000);

    setTimeout(function () {
      var btn = document.getElementById('victory-restart');
      if (btn) {
        btn.addEventListener('click', function () {
          overlay.classList.add('fade-out');
          setTimeout(function () {
            overlay.remove();
            handleRestart();
          }, 500);
        });
      }
    }, 100);
  }

  // ══════════ Start ══════════
  init();
})();
