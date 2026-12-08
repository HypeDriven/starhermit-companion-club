import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const Day = require('../js/club-day.js');
const Content = require('../js/content.js');
const Rules = require('../js/rules.js');

const day = (name, extra = {}) => Rules.createGame({ ...Day.config(Content.JOURNEY[0], name), ...extra });
const friend = (state, id) => state.companions.find(companion => companion.id === id);
const move = (companion, dir) => ({ type: 'move', companion, dir });
const place = (companion, item, x, y) => ({ type: 'decorate', companion, item, x, y });
const serveNook = { type: 'serve-nook', companion: 'pip' };

function step(state, cmd) {
  const result = Rules.applyCommand(state, cmd);
  assert.equal(result.ok, true, result.reason);
  return result.state;
}

test('holidays have different wish pools while Welcome Mat keeps its rules', () => {
  const lantern = day('lantern');
  const bloom = day('bloom');
  assert.deepEqual(Day.activities(lantern, Rules.activitiesOnBoard(lantern)), ['music', 'read', 'read']);
  assert.deepEqual(Day.activities(bloom, Rules.activitiesOnBoard(bloom)), ['garden', 'garden', 'paint']);
  assert.notEqual(friend(lantern, 'pip').wish.activity, friend(bloom, 'pip').wish.activity);
  assert.equal(lantern.cfg.season.requiredItem, 'lamp');
  assert.equal(bloom.cfg.season.requiredItem, 'rug');
  const welcome = Rules.createGame(Content.JOURNEY[0]);
  assert.equal(welcome.season, undefined);
  assert.ok(!Rules.legalActions(welcome).some(cmd => Day.handles(cmd.type)));
});

test('placing decor uses canonical legality, and effects are local on every turn', () => {
  const start = day('lantern');
  assert.equal(Rules.hint(start).why, 'season-decor');
  assert.equal(Rules.validateCommandShape(place('pip', 'lamp', 0, 3)), null);
  assert.equal(Rules.validateCommandShape(place('pip', 'lamp', 0.5, 3)), 'malformed-command');
  assert.equal(Rules.applyCommand(start, place('pip', 'lamp', 0, 0)).reason, 'decor-needs-floor');
  assert.equal(Rules.applyCommand(start, place('pip', 'lamp', 2, 0)).reason, 'decor-not-nearby');
  const lantern = step(start, place('pip', 'lamp', 0, 3));
  assert.deepEqual(start.season.decor, {});
  assert.deepEqual(lantern.season.decor.lamp, { x: 0, y: 3 });
  assert.equal(lantern.events[0].type, 'decor-placed');
  assert.equal(Rules.applyCommand(lantern, place('pip', 'rug', 0, 3)).reason, 'decor-cell-used');
  const followingTurn = step(lantern, move('momo', 'up'));
  assert.equal(friend(followingTurn, 'pip').wish.patience, friend(lantern, 'pip').wish.patience);
  assert.equal(friend(followingTurn, 'momo').wish.patience, friend(lantern, 'momo').wish.patience - 1);

  const bloom = step(day('bloom'), place('pip', 'rug', 1, 3));
  assert.equal(friend(bloom, 'pip').mood, 73);
  assert.equal(friend(bloom, 'momo').mood, 70);
});

test('moving onto the loose floorboard reveals one optional, shared bonus wish', () => {
  let state = day('lantern');
  assert.equal(Rules.applyCommand(state, serveNook).reason, 'nook-unavailable');
  state = step(state, move('momo', 'up'));
  state = step(state, move('pip', 'right'));
  assert.equal(state.season.nook, 'open');
  assert.equal(state.events.find(event => event.type === 'nook-found').wish, 'Read together in the nook');
  assert.equal(Rules.applyCommand(state, serveNook).reason, 'nook-needs-friend');
  state = step(state, move('momo', 'down'));
  assert.ok(Rules.legalActions(state).some(cmd => cmd.type === 'serve-nook' && cmd.companion === 'pip'));
  state = step(state, serveNook);
  assert.equal(state.season.nook, 'served');
  assert.equal(state.score.togetherBonus, 80);
  assert.equal(state.fulfilled, 0);
  assert.equal(friend(state, 'pip').mood, 85);
  assert.equal(friend(state, 'momo').mood, 85);
  assert.equal(Rules.applyCommand(state, serveNook).reason, 'nook-unavailable');
  assert.equal(Rules.hashState(state), Rules.hashState(Rules.deserialize(Rules.serialize(state))));
});

test('the holiday goal requires its decoration even after all ordinary wishes are served', () => {
  let state = day('lantern', { goal: 1 });
  state = step(state, move('momo', 'right'));
  state = step(state, { type: 'serve', companion: 'momo' });
  assert.equal(state.fulfilled, 1);
  assert.equal(state.terminal, null);
  state = step(state, place('momo', 'lamp', 3, 1));
  assert.equal(state.terminal.won, true);
});
