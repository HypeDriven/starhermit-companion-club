/* Club Rota rules shared by the native table and deterministic replays. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CCClubFriends = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DAY = {
    id: 'club-rota', name: 'Club Rota', seed: 61023,
    intro: 'Plan routes, look after Clover, and share the club’s jobs.',
    board: { cols: 4, rows: 5 }, fixedLayout: ['WS..', '.#M.', '....', '.P.R', '...N'],
    fixedCompanions: [
      { id: 'pip', x: 0, y: 1, wish: { activity: 'wardrobe', patience: 16 } },
      { id: 'momo', x: 2, y: 0, wish: { activity: 'snack', patience: 17 } },
      { id: 'lumi', x: 3, y: 2, wish: { activity: 'read', patience: 18 } }
    ],
    companions: ['pip', 'momo', 'lumi'], activities: ['wardrobe', 'snack', 'music', 'paint', 'read', 'nap'],
    patience: [14, 18], cooldown: 2, dayLength: 38, goal: 5, missLimit: 6,
    mechanics: { hint: true }, theme: 'hearth', clubFriends: true
  };
  var ROLES = { pip: 'host', momo: 'cook', lumi: 'reader' };
  var REQUIRED = { paint: 'host', snack: 'cook', read: 'reader' };
  var STATIONS = { snack: ['mix', 'plate'], music: ['tap', 'ring'] };
  var OUTFITS = ['scarf', 'vest'];

  function setup(state) {
    if (!state.cfg.clubFriends) return;
    state.pet = { x: 2, y: 2, restedUntil: 0 };
    state.companions.forEach(function (friend) {
      friend.role = ROLES[friend.id];
      friend.outfit = null;
    });
    var pip = state.companions.find(function (friend) { return friend.id === 'pip'; });
    if (pip) pip.wishes = [{ activity: 'paint', patience: 20, maxPatience: 20 }];
  }

  function canServe(friend, activity) {
    return !friend.role || !REQUIRED[activity] || REQUIRED[activity] === friend.role;
  }

  function wishes(friend) {
    return (friend.wish ? [friend.wish] : []).concat(friend.wishes || []);
  }

  function offeredActivities(friend, activities) {
    if (!friend.role) return activities;
    return activities.filter(function (activity) {
      return canServe(friend, activity) && !wishes(friend).some(function (wish) { return wish.activity === activity; });
    });
  }

  function wishFor(friend, activity) {
    return wishes(friend).find(function (wish) { return wish.activity === activity; }) || null;
  }

  function clearWish(friend, wish, cooldown) {
    if (friend.wish === wish) {
      friend.wish = null;
      friend.cooldown = cooldown;
    } else friend.wishes = friend.wishes.filter(function (other) { return other !== wish; });
  }

  function canCare(state, friend) {
    var pet = state.pet;
    return !!pet && pet.restedUntil <= state.tick && Math.abs(friend.x - pet.x) + Math.abs(friend.y - pet.y) <= 1;
  }

  function treat(state, friend) {
    state.pet.restedUntil = state.tick + 8;
    state.events.push({ type: 'pet-cared', companion: friend.id, cell: { x: state.pet.x, y: state.pet.y } });
  }

  function petNearby(state, friend) {
    var pet = state.pet;
    return !!pet && pet.restedUntil > state.tick && Math.abs(friend.x - pet.x) + Math.abs(friend.y - pet.y) <= 1;
  }

  function steps(state, activity) {
    return state.cfg.clubFriends ? STATIONS[activity] || null : null;
  }

  return {
    DAY: DAY, OUTFITS: OUTFITS, setup: setup, canServe: canServe, wishes: wishes, offeredActivities: offeredActivities,
    wishFor: wishFor, clearWish: clearWish, canCare: canCare, treat: treat, petNearby: petNearby, steps: steps
  };
});
