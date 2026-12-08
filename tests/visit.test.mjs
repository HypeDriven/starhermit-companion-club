import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const rules = require('../js/rules.js');
const visit = require('../js/club-visit.js');

const move = (companion, dir) => ({ type: 'move', companion, dir });
const serve = companion => ({ type: 'serve', companion });

function turn(state, command) {
  const result = rules.applyCommand(state, command);
  assert.ok(result.ok, result.reason);
  return result.state;
}

function welcomeGuest() {
  let state = rules.createGame(visit.DAY);
  assert.equal(state.visit.status, 'waiting');
  state = turn(state, move('momo', 'left'));
  assert.equal(state.companions.some(visit.isGuest), false);
  state = turn(state, serve('momo'));
  assert.equal(state.visit.status, 'visiting');
  assert.equal(state.events.some(event => event.type === 'visit-arrived'), true);
  return state;
}

test('a wish leads through the door and serving the visitor together shares the bonus', () => {
  let state = welcomeGuest();
  assert.equal(visit.wishRoom(state, state.companions[0].wish), 'sunroom');
  assert.equal(visit.wishRoom(state, { activity: 'music' }), 'clubroom');
  state = turn(state, move('pip', 'down'));
  assert.equal(visit.isDoor(state.cfg, state.companions[0].x, state.companions[0].y), true);
  for (const action of [move('pip', 'down'), move('pip', 'left'), move('pip', 'left'), move(visit.GUEST_ID, 'left')]) {
    state = turn(state, action);
  }
  state = turn(state, serve(visit.GUEST_ID));
  assert.equal(state.visit.status, 'shared');
  assert.equal(state.score.togetherBonus, 40);
  assert.equal(state.companions.some(visit.isGuest), false);
  assert.equal(state.fulfilled, 2);
  assert.equal(state.events.find(event => event.type === 'visit-left').outcome, 'shared');
  for (const action of [move('pip', 'right'), move('pip', 'right'), serve('pip')]) state = turn(state, action);
  assert.equal(state.terminal.won, true);
});

test('the last turn can serve a visitor, and an unserved visit does not break harmony', () => {
  let state = turn(welcomeGuest(), move(visit.GUEST_ID, 'left'));
  const deadline = state.visit.leavesAt;
  while (state.tick < deadline - 1) state = turn(state, move('momo', state.tick % 2 === 1 ? 'right' : 'left'));
  assert.equal(state.companions.find(visit.isGuest).wish.patience, 1);
  const served = turn(state, serve(visit.GUEST_ID));
  assert.equal(served.tick, deadline);
  assert.equal(served.visit.status, 'served');
  assert.equal(served.score.togetherBonus, 0);

  const missed = turn(state, move('momo', 'right'));
  assert.equal(missed.tick, deadline);
  assert.equal(missed.visit.status, 'missed');
  assert.equal(missed.misses, 0);
  assert.equal(missed.companions.some(visit.isGuest), false);
  assert.equal(missed.events.some(event => event.type === 'wish-expired' && event.companion === visit.GUEST_ID), false);
});
