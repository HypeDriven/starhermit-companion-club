import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const rules = require('../js/rules.js');
const friends = require('../js/club-friends.js');

const action = (type, companion, details) => ({ type, companion, ...details });
const position = (state, who) => {
  const { x, y } = state.companions.find(friend => friend.id === who);
  return [x, y];
};

function turn(state, command) {
  const outcome = rules.applyCommand(state, command);
  assert.ok(outcome.ok, outcome.reason);
  return outcome.state;
}

test('a route advances while another friend starts and completes a recipe', () => {
  const initial = rules.createGame(friends.DAY);
  assert.deepEqual(friends.wishes(initial.companions[0]).map(wish => wish.activity), ['wardrobe', 'paint']);
  let state = turn(initial, action('route', 'pip', { x: 1, y: 3 }));
  assert.deepEqual(position(state, 'pip'), [0, 1]);
  state = turn(state, action('move', 'momo', { dir: 'left' }));
  assert.deepEqual(position(state, 'pip'), [0, 2]);
  state = turn(state, action('serve', 'momo'));
  assert.equal(state.fulfilled, 0);
  assert.deepEqual(rules.hint(state).action, action('station-step', 'momo', { item: 'mix' }));
  const wrongStep = rules.applyCommand(state, action('station-step', 'momo', { item: 'plate' }));
  assert.equal(wrongStep.reason, 'choose-station-step');
  assert.equal(wrongStep.state, state);
  state = turn(state, action('station-step', 'momo', { item: 'mix' }));
  assert.deepEqual(position(state, 'pip'), [1, 3]);
  assert.equal(state.events.some(event => event.type === 'route-arrived'), true);
  assert.equal(state.fulfilled, 0);
  assert.deepEqual(rules.hint(state).action, action('station-step', 'momo', { item: 'plate' }));
  state = turn(state, action('station-step', 'momo', { item: 'plate' }));
  assert.equal(state.fulfilled, 1);
  state = turn(state, action('serve', 'pip'));
  assert.deepEqual(friends.wishes(state.companions[0]).map(wish => wish.activity), ['wardrobe']);
});

test('wardrobe choices, roles, and Clover enforce their own conditions', () => {
  const stage = structuredClone(friends.DAY);
  Object.assign(stage.fixedCompanions[0], { x: 0, y: 0 });
  Object.assign(stage.fixedCompanions[1], { x: 1, y: 3, wish: { activity: 'paint', patience: 16 } });
  let state = rules.createGame(stage);
  assert.equal(rules.applyCommand(state, action('serve', 'momo')).reason, 'role-needed');
  assert.equal(rules.applyCommand(state, action('serve', 'pip')).reason, 'choose-outfit');
  assert.equal(rules.applyCommand(state, action('care-pet', 'pip')).reason, 'pet-unavailable');
  state = turn(state, action('wear-outfit', 'pip', { item: 'scarf' }));
  assert.equal(state.companions[0].outfit, 'scarf');
  assert.deepEqual(friends.wishes(state.companions[0]).map(wish => wish.activity), ['paint']);
  state = turn(state, action('care-pet', 'lumi'));
  assert.equal(state.pet.restedUntil, state.tick + 8);
  assert.equal(friends.petNearby(state, state.companions[2]), true);
  assert.equal(rules.applyCommand(state, action('care-pet', 'lumi')).reason, 'pet-unavailable');
});

test('hints can serve a secondary wish while the primary wish is cooling down', () => {
  const stage = structuredClone(friends.DAY);
  stage.fixedLayout[0] = 'WP..';
  stage.fixedLayout[3] = '.S.R';
  stage.cooldown = 3;
  Object.assign(stage.fixedCompanions[0], { x: 0, y: 0 });
  let state = rules.createGame(stage);
  assert.deepEqual(rules.hint(state).action, action('wear-outfit', 'pip', { item: 'scarf' }));
  state = turn(state, action('wear-outfit', 'pip', { item: 'scarf' }));
  state = turn(state, action('move', 'pip', { dir: 'right' }));
  assert.equal(state.companions[0].wish, null);
  assert.deepEqual(rules.hint(state).action, action('serve', 'pip'));
});
