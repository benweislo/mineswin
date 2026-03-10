// MINESWIN — Dev Log (browser-side analytics)
// Access from console: window.devLog.summary(), .getAll(), .export(), .clear()

var DevLog = (function () {
  'use strict';

  var STORAGE_KEY = 'mineswin_devlog';
  var MAX_ENTRIES = 500;
  var entries = [];

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) entries = JSON.parse(raw);
    } catch (e) { entries = []; }
  }

  function save() {
    try {
      // Keep only last MAX_ENTRIES
      if (entries.length > MAX_ENTRIES) entries = entries.slice(-MAX_ENTRIES);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
    } catch (e) {}
  }

  function logGame(data) {
    entries.push({
      id: 'g_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      ts: new Date().toISOString(),
      tier: data.tier,
      level: data.level,
      cost: data.cost,
      mines: data.mines,
      grid: data.gridSize + 'x' + data.gridSize,
      clicks: data.clicks || [],
      outcome: data.outcome, // 'cashout' | 'mine' | 'cleared'
      safeClicks: data.safeClicks || 0,
      finalMult: data.finalMult || 1,
      potentialWin: data.potentialWin || 0,
      penalty: data.penalty || 0,
      creditsChange: data.creditsChange || 0,
      creditsAfter: data.creditsAfter || 0,
    });
    save();
  }

  function getAll() {
    return entries.slice();
  }

  function clear() {
    entries = [];
    save();
    console.log('[DevLog] Cleared.');
  }

  function exportJSON() {
    var blob = new Blob([JSON.stringify(entries, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'mineswin_devlog_' + Date.now() + '.json';
    a.click();
    URL.revokeObjectURL(url);
    console.log('[DevLog] Exported ' + entries.length + ' entries.');
  }

  function summary() {
    if (entries.length === 0) {
      console.log('[DevLog] No entries.');
      return {};
    }

    var tiers = {};
    var levels = {};
    var totalGames = entries.length;
    var totalWins = 0;
    var totalLosses = 0;
    var totalPenalty = 0;
    var totalCreditsChange = 0;
    var clickCounts = [];
    var multAtDeath = [];
    var multAtCashout = [];

    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      var tk = e.tier || 'unknown';
      var lv = 'L' + (e.level || 1);

      if (!tiers[tk]) tiers[tk] = { games: 0, wins: 0, losses: 0, penalty: 0, avgClicks: 0, totalClicks: 0 };
      if (!levels[lv]) levels[lv] = { games: 0, wins: 0, losses: 0 };

      tiers[tk].games++;
      levels[lv].games++;
      tiers[tk].totalClicks += (e.safeClicks || 0);
      clickCounts.push(e.safeClicks || 0);
      totalCreditsChange += (e.creditsChange || 0);

      if (e.outcome === 'cashout' || e.outcome === 'cleared') {
        totalWins++;
        tiers[tk].wins++;
        levels[lv].wins++;
        multAtCashout.push(e.finalMult || 1);
      } else {
        totalLosses++;
        tiers[tk].losses++;
        levels[lv].losses++;
        tiers[tk].penalty += (e.penalty || 0);
        totalPenalty += (e.penalty || 0);
        multAtDeath.push(e.finalMult || 1);
      }
    }

    // Compute averages
    for (var t in tiers) {
      tiers[t].avgClicks = tiers[t].games > 0 ? (tiers[t].totalClicks / tiers[t].games).toFixed(1) : 0;
      tiers[t].winRate = tiers[t].games > 0 ? (tiers[t].wins / tiers[t].games * 100).toFixed(1) + '%' : '0%';
      delete tiers[t].totalClicks;
    }

    var avgClicksAll = clickCounts.length > 0 ? (clickCounts.reduce(function (a, b) { return a + b; }, 0) / clickCounts.length).toFixed(1) : 0;
    var avgMultDeath = multAtDeath.length > 0 ? (multAtDeath.reduce(function (a, b) { return a + b; }, 0) / multAtDeath.length).toFixed(2) : 0;
    var avgMultCashout = multAtCashout.length > 0 ? (multAtCashout.reduce(function (a, b) { return a + b; }, 0) / multAtCashout.length).toFixed(2) : 0;

    var result = {
      totalGames: totalGames,
      totalWins: totalWins,
      totalLosses: totalLosses,
      winRate: (totalWins / totalGames * 100).toFixed(1) + '%',
      totalPenalty: totalPenalty,
      netCredits: totalCreditsChange,
      avgClicks: avgClicksAll,
      avgMultAtDeath: 'x' + avgMultDeath,
      avgMultAtCashout: 'x' + avgMultCashout,
      perTier: tiers,
      perLevel: levels,
    };

    console.table(tiers);
    console.log('[DevLog] Summary:', result);
    return result;
  }

  // Init
  load();

  var api = {
    log: logGame,
    getAll: getAll,
    clear: clear,
    export: exportJSON,
    summary: summary,
  };

  // Expose globally for console access
  if (typeof window !== 'undefined') {
    window.devLog = api;
  }

  return api;
})();
