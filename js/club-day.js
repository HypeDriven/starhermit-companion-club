/* Seasonal wishes, decor and a discoverable bonus for the clubhouse floor. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CCClubDay = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DECOR = {
    rug: { name: 'Sunbeam Rug', mood: 3, patienceEvery: 0 },
    lamp: { name: 'Glow Lamp', mood: 0, patienceEvery: 2 },
    cushion: { name: 'Cloud Cushion', mood: 1, patienceEvery: 3 }
  };
  var SEASONS = [
    {
      id: 'lantern', name: 'Lantern Night', seed: 614,
      intro: 'Set out the Glow Lamp and serve three wishes. A floorboard sounds hollow.',
      items: ['lamp', 'rug', 'cushion'], requiredItem: 'lamp',
      wishes: ['music', 'read', 'read'], nook: { x: 1, y: 2, wish: 'Read together in the nook' },
      fixedLayout: ['S..R', '.#..', '...M', '....'],
      friends: [
        { id: 'pip', x: 0, y: 2, wish: { activity: 'read', patience: 16 } },
        { id: 'momo', x: 2, y: 2, wish: { activity: 'music', patience: 14 } }
      ]
    },
    {
      id: 'bloom', name: 'Bloom Day', seed: 739,
      intro: 'Set out the Sunbeam Rug and serve three wishes. A floorboard sounds hollow.',
      items: ['rug', 'lamp', 'cushion'], requiredItem: 'rug',
      wishes: ['garden', 'garden', 'paint'], nook: { x: 2, y: 2, wish: 'Share a sketch in the nook' },
      fixedLayout: ['P..G', '....', '.#..', 'S...'],
      friends: [
        { id: 'pip', x: 2, y: 3, wish: { activity: 'garden', patience: 16 } },
        { id: 'momo', x: 3, y: 2, wish: { activity: 'paint', patience: 14 } }
      ]
    }
  ];
  var NEAR = [[0, 0], [0, -1], [1, 0], [0, 1], [-1, 0]];

  function config(base, id) {
    var day = SEASONS.find(function (entry) { return entry.id === id; });
    if (!day) throw new RangeError('Unrecognized club season: ' + id);
    return Object.assign({}, base, {
      id: 'season-' + day.id, name: day.name, intro: day.intro, seed: day.seed, kind: 'season',
      board: { cols: 4, rows: 4 }, fixedLayout: day.fixedLayout,
      activities: day.wishes.filter(function (entry, i, all) { return all.indexOf(entry) === i; }),
      fixedCompanions: day.friends, companions: day.friends.map(function (entry) { return entry.id; }),
      patience: [12, 16], goal: 3, dayLength: 32, missLimit: 5, endless: false,
      season: { items: day.items, requiredItem: day.requiredItem, wishes: day.wishes, nook: day.nook }
    });
  }

  function setup(state) {
    if (state.cfg.season) state.season = { decor: {}, nook: 'hidden' };
  }

  function activities(state, available) {
    if (!state.season) return available;
    var inSeason = state.cfg.season.wishes.filter(function (activity) { return available.indexOf(activity) >= 0; });
    return inSeason.length ? inSeason : available;
  }

  function distance(a, b) {
    return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  }

  function handles(type) { return type === 'decorate' || type === 'serve-nook'; }

  function check(state, cmd) {
    if (state.terminal) return 'game-ended';
    if (!state.season) return 'season-unavailable';
    var actor = state.companions.find(function (c) { return c.id === cmd.companion; });
    if (!actor) return 'unknown-companion';
    if (cmd.type === 'serve-nook') {
      var nook = state.cfg.season.nook;
      if (state.season.nook !== 'open') return 'nook-unavailable';
      if (distance(actor, nook) !== 0) return 'nook-not-here';
      if (!state.companions.some(function (other) { return distance(other, actor) === 1; })) return 'nook-needs-friend';
      return null;
    }
    if (state.cfg.season.items.indexOf(cmd.item) < 0) return 'unknown-decor';
    if (!Number.isInteger(cmd.x) || !Number.isInteger(cmd.y) || !state.grid[cmd.y] || state.grid[cmd.y][cmd.x] !== 0) return 'decor-needs-floor';
    if (distance(actor, cmd) > 1) return 'decor-not-nearby';
    if (Object.keys(state.season.decor).some(function (item) { return distance(state.season.decor[item], cmd) === 0; })) return 'decor-cell-used';
    return null;
  }

  function commands(state) {
    if (!state.season || state.terminal) return [];
    var output = [];
    state.companions.forEach(function (c) {
      var serve = { type: 'serve-nook', companion: c.id };
      if (check(state, serve) === null) output.push(serve);
      state.cfg.season.items.forEach(function (item) {
        NEAR.forEach(function (d) {
          var place = { type: 'decorate', companion: c.id, item: item, x: c.x + d[0], y: c.y + d[1] };
          if (check(state, place) === null) output.push(place);
        });
      });
    });
    return output;
  }

  function apply(state, cmd, actor) {
    if (cmd.type === 'decorate') {
      var cell = { x: cmd.x, y: cmd.y };
      state.season.decor[cmd.item] = cell;
      state.events.push({ type: 'decor-placed', item: cmd.item, companion: actor.id, cell: cell });
    } else {
      state.season.nook = 'served';
      state.score.togetherBonus += 80;
      state.companions.forEach(function (other) {
        if (distance(actor, other) <= 1) other.mood = Math.min(100, other.mood + 15);
      });
      state.events.push({ type: 'nook-served', companion: actor.id, cell: state.cfg.season.nook, points: 80 });
    }
  }

  function afterMove(state, actor) {
    if (!state.season || state.season.nook !== 'hidden') return;
    var nook = state.cfg.season.nook;
    if (distance(actor, nook) !== 0) return;
    state.season.nook = 'open';
    state.events.push({ type: 'nook-found', companion: actor.id, cell: nook, wish: nook.wish });
  }

  function beforePatience(state) {
    if (!state.season) return;
    var decor = state.season.decor;
    state.companions.forEach(function (c) {
      var mood = 0, soften = false;
      Object.keys(decor).forEach(function (item) {
        if (distance(c, decor[item]) > 1) return;
        var effect = DECOR[item];
        mood += effect.mood;
        soften = soften || (effect.patienceEvery > 0 && state.tick % effect.patienceEvery === 0);
      });
      c.mood = Math.min(100, c.mood + mood);
      if (soften && c.wish) c.wish.patience++; // Used by the ordinary end-of-turn decay.
    });
  }

  function requirementMet(state) {
    return !state.season || !!state.season.decor[state.cfg.season.requiredItem];
  }

  return {
    DECOR: DECOR, SEASONS: SEASONS, config: config, setup: setup, activities: activities,
    handles: handles, check: check, commands: commands, apply: apply, afterMove: afterMove,
    beforePatience: beforePatience, requirementMet: requirementMet
  };
});
