import { showCursor } from "./cursor.ts";
import { withLanguageRender as __l10nRender } from "./l10n/menu.ts";
// Companion Club on the StarHermit engine: the entry module (starhermit.txt
// engine.entry), played natively by the StarHermit client and in browsers
// by the engine's web runtime. The rules, content and save model are the
// browser build's js/*.js, unchanged in what they decide; this module is
// what js/main.js did around them — the title and Play, the club day
// (choosing a friend, moving them, serving a wish, tidying a station, the
// hint), rule refusals and events as the message line and sounds, the
// sparkle bursts, the results card with the score breakdown, recording the
// day into the progress and unlocking achievements, and posting the day's
// total to the high-score board. The screens are drawn by screens.ts
// (starhermit:ui), the clubhouse floor by board.ts, the effects layer by
// fx.ts.
//
// Time is the runtime's fixed steps (60 a second): the elapsed time the
// rules record with each command and the play time in the stats count them,
// so a hidden window and slow frames never count and play scripts replay
// exactly.
import "./classic.ts";
import { clipboard, frame, levelSettings, onFixedUpdate, onQuit, onRender, onResume, onStart, onSuspend, onUpdate, setFixedRate } from "starhermit:engine";
import { onAction } from "starhermit:input";
import * as ui from "starhermit:ui";
import { requestSignIn } from "starhermit:platform";
import { Content as C, Rules as R, type Cfg, type Command, type Dir, type GameEvent, type State } from "./classic.ts";
import * as audio from "./audio.ts";
import * as board from "./board.ts";
import * as fx from "./fx.ts";
import { tr, N } from "./i18n.ts";
import * as platform from "./platform.ts";
import { lookFor, type Look } from "./quality.ts";
import { drawScreens } from "./screens.ts";
import { initStyles, applyLook as styleLook } from "./style.ts";
import { resetSeason } from "./club-day.ts";
import { visitorName, visitEvent, visitIntro, NEXT_DOOR } from "./club-visit.ts";
import { nearbyMess, startActivityCue, stationSequence, stepName } from "./club-rota.ts";

export type ScreenName = "title" | "game";
export const app = {
  screen: "title" as ScreenName,
  /** Frame the screen opened on (the press that opened it must not also act on it). */
  openedFrame: 0,
  /** Widget to focus once the screen is built. */
  focusNext: null as string | null,
  look: lookFor(levelSettings("molecular")) as Look,
};
export let state: State | null = null;
export let selected: string | null = null;
/** The message line, re-read in the current language each frame. */
export let message: () => string = () => "";
/** The results card's leaderboard line (null: hidden), re-read in the current language. */
export let lbLine: (() => string) | null = null;
let roundStreak = 0;
let roundRecorded = false;
let simMs = 0;
let startedAt = 0;

// ------------------------------------------------------------------ helpers
export function announce(text: string): void { if (text) ui.announce(text.slice(0, 500), { politeness: "polite" }); }
/** A toast (4 s), one at a time, 16 px above the bottom (the stack's own margin). */
let shownToast: ui.Toast | null = null;
export function toast(text: string): void {
  shownToast?.dismiss();
  shownToast = ui.toast!(text, { duration: 4, style: ["toast", "body"], dismissible: false, position: "bottom", offset: 0 });
}
export function companion(id: string | null): State["companions"][number] | undefined {
  return state?.companions.find((c) => c.id === id);
}
export function companionName(id: string): string { return visitorName(id) ?? C.COMPANIONS[id]?.label ?? id; }
export function activityName(id: string | null | undefined): string {
  return id && C.ACTIVITIES[id] ? tr(C.ACTIVITIES[id]!.label) : id || tr("rest");
}
function setMessage(fn: () => string): void {
  message = fn;
  announce(fn());
}
function showScreen(name: ScreenName, focus: string | null): void {
  app.screen = name;
  app.openedFrame = frame().frame;
  app.focusNext = focus;
  ui.setFocus(null);
}

// Rule refusals and event types in the player's language.
const REASONS: Record<string, string> = {
  "game-ended": N("The club day is over."), "unknown-command": N("Unknown action."), "malformed-command": N("That action was not understood."),
  "unknown-companion": N("That friend is not in the club."), "bad-direction": N("That is not a direction."),
  "out-of-bounds": N("That would leave the clubhouse."), "blocked-cell": N("Furniture blocks the way."),
  "occupied-cell": N("Another friend is standing there."), "no-active-wish": N("This friend has no wish right now."),
  "wrong-station": N("This station does not match the wish."), "station-messy": N("Tidy this station first."),
  "no-route": N("There is no open route to that tile."), "route-unchanged": N("That route is already set."),
  "role-needed": N("That station needs a different role."), "choose-outfit": N("Choose an outfit at the wardrobe."),
  "choose-station-step": N("Choose the next station action."), "outfit-unavailable": N("Choose a different outfit."),
  "pet-unavailable": N("Move next to Clover when Clover needs a treat."),
  "season-unavailable": N("Decor is available on seasonal days."),
  "nook-unavailable": N("The nook has no open wish."), "nook-not-here": N("Stand on the nook tile."),
  "nook-needs-friend": N("Bring a friend beside the nook."), "unknown-decor": N("Choose a decoration for this season."),
  "decor-needs-floor": N("Place the decoration on a floor tile."), "decor-not-nearby": N("Move a friend closer first."),
  "decor-cell-used": N("That tile already has a decoration."),
  "not-on-station": N("Stand on a station to serve."), "station-not-messy": N("That station is already tidy."),
  "station-not-reachable": N("That station is out of reach."),
};
export const WHY: Record<string, string> = {
  "goal-complete": N("Every wish on the club list was fulfilled in time."),
  "harmony-lost": N("Too many wishes expired and the club’s harmony broke."),
  "day-ended": N("The day ended before the club goal was met."),
  "no-actions": N("No legal actions remained."),
  "resigned": N("The club day was given up early."),
};
export const SCORE_PARTS: [string, keyof State["score"]][] = [
  [N("Serving"), "serve"], [N("Patience bonus"), "patienceBonus"], [N("Together bonus"), "togetherBonus"],
  [N("Streak bonus"), "streakBonus"], [N("Tidying"), "tidy"], [N("Wave bonus"), "roundBonus"],
  [N("Day bonus"), "dayBonus"], [N("Mood bonus"), "moodBonus"],
];

// ------------------------------------------------------------------ the title and Play
export function titleScreen(): void {
  walk = null;
  state = null;
  showScreen("title", "btn-play");
  announce(tr("Guide clubhouse friends, serve their wishes, and keep every station tidy."));
}
// ------------------------------------------------------------------ the journey
const isJourney = (cfg: Cfg): boolean => C.JOURNEY.some((d) => d.id === cfg.id);
export function dayNumber(cfg: Cfg): number { return C.JOURNEY.findIndex((d) => d.id === cfg.id) + 1; }
/** The first journey day without a star (the last one when all have them). */
export function nextDay(): Cfg {
  const stars = platform.getDoc().progress.journeyStars;
  return C.JOURNEY.find((d) => !stars[d.id]) ?? C.JOURNEY[C.JOURNEY.length - 1]!;
}
/** The day after the finished one, when it was a won journey day. */
export function followingDay(): Cfg | null {
  if (!state?.terminal?.won || !isJourney(state.cfg)) return null;
  return C.JOURNEY[dayNumber(state.cfg)] ?? null;
}
/** Turn limit for the third star. */
export function starTurns(cfg: Cfg): number { return Math.round(cfg.goal * (cfg.board.cols + cfg.board.rows) * 0.4); }
/** Stars and best of the finished journey day, for the results card. */
export let result: { stars: number; best: number; newBest: boolean } | null = null;

// Undo takes back a whole tap or command (a walk counts once).
let history: State[] = [];
let chained = false;
let undone = false;
export function canUndo(): boolean { return history.length > 0; }
export function undo(): void {
  const back = playLive() ? history.pop() : undefined;
  if (!back) return;
  walk = null;
  state = back;
  undone = true;
  board.reset();
  fx.clear();
  setMessage(() => tr("Took back the last step."));
  audio.play("select");
}

// Walking to a tapped tile: one ordinary move command every few steps.
let walk: { companion: string; path: Dir[]; serve: boolean; wait: number; moved: boolean } | null = null;
const STEPS: [Dir, number, number][] = [["up", 0, -1], ["down", 0, 1], ["left", -1, 0], ["right", 1, 0]];
function pathTo(s: State, from: { x: number; y: number }, x: number, y: number): Dir[] | null {
  const queue: { x: number; y: number; path: Dir[] }[] = [{ x: from.x, y: from.y, path: [] }];
  const seen = new Set([`${from.x},${from.y}`]);
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i]!;
    if (at.x === x && at.y === y) return at.path;
    for (const [dir, dx, dy] of STEPS) {
      const nx = at.x + dx, ny = at.y + dy;
      if (seen.has(`${nx},${ny}`) || s.grid[ny]?.[nx] === undefined || s.grid[ny]![nx] === "#") continue;
      if (s.companions.some((c) => c.x === nx && c.y === ny)) continue;
      seen.add(`${nx},${ny}`);
      queue.push({ x: nx, y: ny, path: [...at.path, dir] });
    }
  }
  return null;
}
function walkStep(): void {
  if (!walk || !playLive()) { walk = null; return; }
  if (walk.wait > 0) { walk.wait--; return; }
  const w = walk;
  const dir = w.path.shift();
  const first = !w.moved;
  if (dir) {
    w.wait = 8;
    chained = !first;
    w.moved = true;
    const tick = state!.tick;
    command({ type: "move", companion: w.companion, dir });
    chained = false;
    if (state!.tick === tick) walk = null;
    else if (!w.path.length && !w.serve) walk = null;
    return;
  }
  walk = null;
  const c = companion(w.companion);
  const st = c && state!.stations.find((p) => p.x === c.x && p.y === c.y);
  if (c?.wish && st && st.activity === c.wish.activity) {
    chained = w.moved;
    // One tap on a messy station tidies it first (each is still a turn).
    if (st.messy) { command({ type: "tidy", companion: c.id, x: st.x, y: st.y }); chained = true; }
    if (playLive()) command({ type: "serve", companion: c.id });
    chained = false;
  }
}

export function start(cfg: Cfg = nextDay()): void {
  walk = null;
  result = null;
  history = [];
  undone = false;
  fx.clear();
  audio.start();
  audio.play("ui");
  resetSeason();
  state = R.createGame(cfg);
  selected = state.companions[0]?.id ?? null;
  startedAt = simMs;
  roundStreak = 0;
  roundRecorded = false;
  lbLine = null;
  board.reset();
  const intro = state.cfg.intro;
  setMessage(() => cfg.id === NEXT_DOOR.id ? visitIntro() : intro ? tr(intro) : tr("Choose a friend and guide them toward the station matching their wish."));
  showScreen("game", selected ? `friend-${selected}` : null);
}

// ------------------------------------------------------------------ commands
/** What just happened, in a sentence (empty after an uneventful step). */
function describe(events: GameEvent[], after: State, gained: number): string {
  const lines: string[] = [];
  for (const e of events) {
    if (e.type === "serve" && e.companion && typeof e.activity === "string") {
      lines.push(tr("{name} served {activity}! +{points}", { name: companionName(e.companion), activity: activityName(e.activity), points: gained }));
      if ((e.together ?? 0) > 0) lines.push(tr("Together bonus!"));
      if ((e.streak ?? 0) >= 2) lines.push(tr("Streak ×{n}!", { n: e.streak! }));
    } else if (e.type === "tidy" && typeof e.activity === "string") lines.push(tr("Cleaned {station}.", { station: activityName(e.activity) }));
    else if (e.type === "wish-expired") lines.push(tr("A wish expired. Misses left: {n}", { n: Math.max(0, after.cfg.missLimit - after.misses) }));
    else if (e.type === "pet-cared") lines.push(tr("Clover had a treat"));
    else if (e.type === "messy") lines.push(tr("The station got messy. Tap it to tidy."));
  }
  if (!lines.length) {
    const ready = after.companions.find((c) => c.wish && after.stations.some((st) => st.x === c.x && st.y === c.y && !st.messy && st.activity === c.wish!.activity));
    if (ready) lines.push(tr("{name} can serve here!", { name: companionName(ready.id) }));
  }
  return [...new Set(lines)].join(" · ");
}
function command(cmd: Command): void {
  if (!state) return;
  cmd.atMs = simMs - startedAt;
  const out = R.applyCommand(state, cmd);
  if (!out.ok) {
    const reason = out.reason;
    setMessage(() => (reason && REASONS[reason] ? tr(REASONS[reason]!) : reason ? String(reason).replace(/-/g, " ") : tr("That action is unavailable.")));
    audio.play("invalid");
    return;
  }
  const before = state;
  if (!chained) history.push(before);
  state = out.state;
  if (selected && !companion(selected)) selected = state.companions[0]?.id ?? null;
  const gained = state.score.total - before.score.total;
  setMessage(() => {
    const visit = out.events.map(event => visitEvent(event, out.state)).filter(Boolean);
    if (visit.length) return visit.join(" · ");
    if (out.state.cfg.clubFriends) {
      const route = out.events.find(event => event.type === "route-set");
      const station = route?.cell && out.state.stations.find(st => st.x === route.cell?.x && st.y === route.cell?.y);
      if (route?.companion) {
        return tr("{name} will walk toward {station} on later turns.", {
          name: companionName(route.companion), station: station ? activityName(station.activity) : tr("Open floor"),
        });
      }
      const arrived = out.events.find(event => event.type === "route-arrived");
      const destination = arrived?.cell && out.state.stations.find(st => st.x === arrived.cell?.x && st.y === arrived.cell?.y);
      if (arrived?.companion && destination) return tr("{name} at {station}", {
        name: companionName(arrived.companion), station: activityName(destination.activity),
      });
    }
    return describe(out.events, out.state, gained);
  });
  for (const e of out.events) {
    audio.play(e.type);
    if (e.type === "serve" && (e.together ?? 0) > 0) audio.play("together");
    if (e.type === "serve" && (e.streak ?? 0) >= 3) audio.play("streak");
  }
  if (!state.terminal) {
    if (state.companions.some((c) => c.wish && c.wish.patience === 2)) audio.play("patience-low");
    if (state.cfg.dayLength && state.cfg.dayLength - state.tick === 5) audio.play("day-late");
  }
  for (const e of out.events) if (e.type === "serve" && (e.streak ?? 0) > roundStreak) roundStreak = e.streak!;
  board.playEvents(out.events, before);
  for (const e of out.events) {
    const c = e.type === "serve" ? companion(e.companion ?? null) : undefined;
    if (c) board.celebrate(c.id);
    if (c && gained > 0) fx.popup(board.cellRect(c.x, c.y), `+${gained}`);
  }
  sparkle(out.events);
  if (state.terminal && !roundRecorded) {
    roundRecorded = true;
    recordRound();
    if (state.cfg.id === C.JOURNEY[0]?.id && !undone) postToLeaderboard(state.score.total);
    app.focusNext = followingDay() ? "btn-next" : "btn-again";
    app.openedFrame = frame().frame;
  }
}
export function dispatchDayAction(commandToPlay: Command): void { command(commandToPlay); }
export function replayDay(): void { if (state) start(state.cfg); }
/** Effects-layer bursts at the cells where things happened. */
function sparkle(events: GameEvent[]): void {
  for (const e of events) {
    if (e.type === "serve") { const c = companion(e.companion ?? null); fx.burst(c ? board.cellRect(c.x, c.y) : null, "serve"); }
    else if (e.type === "tidy" && e.cell) fx.burst(board.cellRect(e.cell.x, e.cell.y), "tidy");
    else if (e.type === "win") fx.burst(null, "win");
  }
}

// Persist the finished round and unlock the achievements the game can
// compute from it (the rest unlock as their modes ship).
function recordRound(): void {
  const s = state!;
  const doc = platform.getDoc();
  const p = doc.progress, st = p.stats;
  st.rounds++;
  if (s.terminal!.won) st.wins++;
  st.serves += s.fulfilled || 0;
  if (roundStreak > st.bestStreak) st.bestStreak = roundStreak;
  st.playMs += Math.round(simMs - startedAt);
  if (isJourney(s.cfg)) {
    const prior = p.journeyBest[s.cfg.id] ?? 0;
    const stars = !s.terminal!.won ? 0 : 1 + (s.misses === 0 ? 1 : 0) + (s.tick <= starTurns(s.cfg) ? 1 : 0);
    if (stars) p.journeyStars[s.cfg.id] = Math.max(stars, p.journeyStars[s.cfg.id] ?? 0);
    const best = Math.max(prior, s.score.total);
    if (best) p.journeyBest[s.cfg.id] = best;
    result = { stars, best, newBest: s.score.total > prior && prior > 0 };
  }
  p.sparkle += s.score.total || 0;
  p.sparkleEarned += s.score.total || 0;
  const unlocked: string[] = [];
  const grant = (key: string): void => {
    if (p.achievements[key]) return;
    p.achievements[key] = Date.now();
    const def = C.ACHIEVEMENTS.find((a) => a.key === key);
    if (def) unlocked.push(def.name);
  };
  if (st.serves > 0) grant("first-serve");
  if (st.wins > 0) grant("first-win");
  if (st.bestStreak >= 5) grant("streak-5");
  if (st.serves >= 100) grant("serves-100");
  if (p.sparkleEarned >= 5000) grant("sparkle-5000");
  platform.persist();
  if (unlocked.length) setMessage(() => tr("Achievement unlocked: {names}", { names: unlocked.map((n) => tr(n)).join(", ") }));
}
// Signed in only: post the finished day's total to the high-score board and
// show the player's rank on the results card (lbLine; null = hidden).
function postToLeaderboard(total: number): void {
  if (!platform.signedIn()) { lbLine = null; return; }
  const posting = (): string => tr("starhermit.leaderboardPosting");
  lbLine = posting;
  void platform.postLeaderboard(total).then((r) => {
    if (lbLine !== posting) return;
    lbLine = () => (!r.posted ? tr("starhermit.leaderboardNotPosted") : r.rank ? tr("starhermit.leaderboardRank", { rank: r.rank }) : tr("starhermit.leaderboardPosted"));
  });
}

export function choose(id: string): void {
  walk = null;
  selected = id;
  setMessage(() => tr("{name} selected.", { name: companionName(id) }));
  audio.play("select");
}
export function move(dir: Dir): void { walk = null; if (selected) command({ type: "move", companion: selected, dir }); }
export function routeTo(x: number, y: number): void {
  const friend = companion(selected);
  if (!friend || !state) return;
  const station = state.stations.find((p) => p.x === x && p.y === y);
  // A messy station in reach is tidied; the friend's own tile serves.
  if (station?.messy && nearbyMess(state, friend) === station && !(friend.x === x && friend.y === y && friend.wish?.activity === station.activity)) { walk = null; tidy(); return; }
  if (friend.x === x && friend.y === y) {
    if (station?.messy) { tidy(); chained = true; serve(); chained = false; } else if (station) serve();
    return;
  }
  if (!state.cfg.clubFriends) {
    const path = pathTo(state, friend, x, y);
    if (!path) { setMessage(() => tr("There is no open route to that tile.")); audio.play("invalid"); return; }
    walk = { companion: friend.id, path, serve: !!station, wait: 0, moved: false };
    walkStep();
    return;
  }
  const dx = x - friend.x, dy = y - friend.y;
  if (Math.abs(dx) + Math.abs(dy) === 1) {
    move(dx > 0 ? "right" : dx < 0 ? "left" : dy > 0 ? "down" : "up");
  } else command({ type: "route", companion: friend.id, x, y });
}
export function serve(): void { if (selected) command({ type: "serve", companion: selected }); }
export function tidy(): void {
  const c = companion(selected);
  const station = c && state && nearbyMess(state, c);
  if (!station || !c) { setMessage(() => tr("No messy station is within reach.")); return; }
  command({ type: "tidy", companion: c.id, x: station.x, y: station.y });
}
const DIRS: Record<string, string> = { up: N("up"), down: N("down"), left: N("left"), right: N("right") };
const ACTS: Record<string, string> = {
  move: N("move"), serve: N("serve"), tidy: N("tidy"), decorate: N("place a decoration"), "serve-nook": N("serve the bonus wish"),
  "care-pet": N("give Clover a treat"), "station-step": N("finish the station activity"), "wear-outfit": N("pick an outfit"),
};
export function hint(): void {
  if (!state) return;
  const h = R.hint(state);
  if (!h) { setMessage(() => tr("No legal action is available.")); return; }
  const a = h.action;
  const friend = companion(a.companion ?? null);
  const steps = a.type === "serve" && friend ? stationSequence(state, friend) : null;
  setMessage(() => {
    if (steps) return startActivityCue(steps);
    if (a.type === "station-step" && a.item) return tr("Next: {step}", { step: stepName(a.item) });
    const what = (ACTS[a.type] ? tr(ACTS[a.type]!) : a.type) + (a.dir ? " " + (DIRS[a.dir] ? tr(DIRS[a.dir]!) : a.dir) : "");
    return tr("Hint: {action} with {name}.", { action: what, name: companionName(a.companion!) });
  });
  selected = a.companion ?? selected;
  audio.play("hint");
}
/** Gamepads and the F key: the next friend in the list (the browser build chose them by click or Tab). */
function nextFriend(): void {
  if (!state || !state.companions.length) return;
  const i = state.companions.findIndex((c) => c.id === selected);
  choose(state.companions[(i + 1) % state.companions.length]!.id);
}

// ------------------------------------------------------------------ the platform
export function copyInvite(): void {
  const link = platform.inviteLink();
  if (!link) return;
  let ok = false;
  try { clipboard.writeText(link); ok = true; } catch { ok = false; }
  toast(ok ? tr("starhermit.inviteCopied") : tr("starhermit.inviteLink", { link }));
}
export function signIn(): void { void requestSignIn().catch(() => undefined); }

// ------------------------------------------------------------------ input
export function playLive(): boolean { return app.screen === "game" && !!state && !state.terminal; }
onAction((e) => {
  if (!e.pressed || !playLive()) return;
  switch (e.action) {
    case "up": case "down": case "left": case "right":
      // The arrows move the friend, not the UI's focus (the browser build's window keydown).
      ui.setFocus(null);
      move(e.action);
      break;
    case "serve": serve(); break;
    case "tidy": tidy(); break;
    case "hint": hint(); break;
    case "undo": undo(); break;
    case "friend": nextFriend(); break;
    default: break;
  }
});

// ------------------------------------------------------------------ boot and lifecycle
let lookKey = "";
function applyLook(): void {
  const f = frame();
  const key = f.level;
  if (key === lookKey) return;
  lookKey = key;
  app.look = lookFor(levelSettings(f.level));
  styleLook(app.look);
  fx.setLook(app.look);
}

let suspended = false;
onStart(() => {
  showCursor();
  setFixedRate(60);
  initStyles();
  platform.initPlatform();
  audio.loadSfx();
  board.loadIcons();
  applyLook();
  titleScreen();
});
onSuspend(() => { suspended = true; platform.flush(); });
onResume(() => { suspended = false; });
onQuit(() => { platform.flush(); });
onFixedUpdate(() => { if (!suspended) { simMs += 1000 / 60; walkStep(); } });
onUpdate(() => {
  applyLook();
  audio.update();
});
onRender(__l10nRender(() => { drawScreens(); }));

// localization-runtime:menu
import { installLanguageMenu as __installLanguageMenu } from "./l10n/menu.ts";
__installLanguageMenu(false);
