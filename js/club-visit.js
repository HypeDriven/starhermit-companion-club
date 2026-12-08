/* The two-room guest day. All coordinates share the ordinary clubhouse grid. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CCClubVisit = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var GUEST_ID = 'tansy';
  var DAY = {
    id: 'next-door', version: 1, kind: 'visit', name: 'Next door', seed: 1287,
    board: { cols: 4, rows: 5 },
    fixedLayout: ['S...', '..M.', '##.#', '..R.', 'G...'],
    activities: ['snack', 'music', 'read', 'garden'],
    companions: ['pip', 'momo'],
    fixedCompanions: [
      { id: 'pip', x: 2, y: 1, wish: { activity: 'read', patience: 16 } },
      { id: 'momo', x: 1, y: 0, wish: { activity: 'snack', patience: 14 } }
    ],
    patience: [14, 17], cooldown: 3, dayLength: 30, goal: 3, missLimit: 5,
    rooms: { door: { x: 2, y: 2 } },
    visitor: { arrivesAt: 2, stay: 8, activity: 'garden', entry: [{ x: 1, y: 4 }, { x: 1, y: 3 }, { x: 2, y: 4 }] },
    intro: 'The Sunroom is through the door. Help Aunt Tansy while she’s here.'
  };

  function isDoor(cfg, x, y) {
    var door = cfg.rooms && cfg.rooms.door;
    return !!door && door.x === x && door.y === y;
  }

  function roomAt(cfg, x, y) {
    if (!cfg.rooms || x < 0 || y < 0 || x >= cfg.board.cols || y >= cfg.board.rows || y === cfg.rooms.door.y) return null;
    return y < cfg.rooms.door.y ? 'clubroom' : 'sunroom';
  }

  function wishRoom(state, wish) {
    if (!state.cfg.rooms || !wish) return null;
    var targetRoom = null;
    for (var i = 0; i < state.stations.length; i++) {
      var station = state.stations[i];
      if (station.activity !== wish.activity) continue;
      var room = roomAt(state.cfg, station.x, station.y);
      if (!room || (targetRoom && targetRoom !== room)) return null;
      targetRoom = room;
    }
    return targetRoom;
  }

  function isGuest(companion) { return companion.guest === true; }

  function init(state) {
    if (state.cfg.visitor) state.visit = { status: 'waiting', leavesAt: null };
  }

  function afterTurn(state) {
    var visitor = state.cfg.visitor;
    if (!visitor) return;
    if (!state.visit) init(state);
    var visit = state.visit;
    if (visit.status === 'waiting' && state.tick >= visitor.arrivesAt) {
      var entry = visitor.entry.find(function (cell) {
        return state.grid[cell.y][cell.x] === 0 && !state.companions.some(function (companion) {
          return companion.x === cell.x && companion.y === cell.y;
        });
      });
      if (!entry) return;
      state.companions.push({
        id: GUEST_ID, x: entry.x, y: entry.y, guest: true, mood: 70, cooldown: 0,
        wish: { activity: visitor.activity, patience: visitor.stay, maxPatience: visitor.stay }
      });
      visit.status = 'visiting';
      visit.leavesAt = state.tick + visitor.stay;
      state.events.push({ type: 'visit-arrived', companion: GUEST_ID });
      return;
    }
    if (visit.status !== 'visiting') return;
    var served = state.events.find(function (event) { return event.type === 'serve' && event.companion === GUEST_ID; });
    if (!served && state.tick < visit.leavesAt) {
      var guest = state.companions.find(isGuest);
      if (guest && guest.wish) guest.wish.patience = visit.leavesAt - state.tick;
      return;
    }
    visit.status = served ? (served.together ? 'shared' : 'served') : 'missed';
    visit.leavesAt = null;
    state.companions = state.companions.filter(function (companion) { return !isGuest(companion); });
    state.events.push({ type: 'visit-left', companion: GUEST_ID, outcome: visit.status });
  }

  return { DAY: DAY, GUEST_ID: GUEST_ID, init: init, afterTurn: afterTurn, isGuest: isGuest, roomAt: roomAt, isDoor: isDoor, wishRoom: wishRoom };
});
