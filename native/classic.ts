// The browser build's pure game scripts, shared with the Node tests: the
// seeded random streams, the rules engine, the content (companions,
// activities, the Journey, achievements) and the save model (js/*.js, UMD),
// evaluated as classic scripts so their globals are
// this module's exports.
import { loadClassic } from "starhermit:script";

for (const f of ["js/rng.js", "js/club-day.js", "js/club-visit.js", "js/club-friends.js", "js/rules.js", "js/content.js", "js/store.js"]) loadClassic(f);

// -- The shapes this client reads -------------------------------------------------
export type Dir = "up" | "down" | "left" | "right";
export interface Wish { activity: string; patience: number; maxPatience: number }
export interface Companion {
  id: string; x: number; y: number; wish: Wish | null; cooldown: number; mood: number;
  wishes?: Wish[]; role?: "host" | "cook" | "reader"; outfit?: "scarf" | "vest" | null;
  stationStep?: number; wishNo?: number; destination?: { x: number; y: number };
}
export interface Station { x: number; y: number; activity: string; messy: boolean }
export interface Score {
  serve: number; patienceBonus: number; togetherBonus: number; streakBonus: number; tidy: number;
  roundBonus: number; dayBonus: number; moodBonus: number; serves: number; total: number;
}
export interface Cfg {
  id: string; name: string; seed: number; board: { cols: number; rows: number }; goal: number; dayLength: number;
  missLimit: number; intro?: string; [key: string]: unknown;
}
export interface State {
  v: number; cfg: Cfg; tick: number; grid: (0 | "#" | string)[][]; stations: Station[]; companions: Companion[];
  score: Score; streak: number; fulfilled: number; misses: number; terminal: { reason: string; won: boolean } | null;
  pet?: { x: number; y: number; restedUntil: number };
}
export interface GameEvent { type: string; companion?: string; cell?: { x: number; y: number }; together?: number; streak?: number; [key: string]: unknown }
export interface Command { type: "move" | "serve" | "tidy" | "resign" | "decorate" | "serve-nook" | "route" | "care-pet" | "station-step" | "wear-outfit"; companion?: string; dir?: Dir; x?: number; y?: number; item?: string; atMs?: number }
export interface Outcome { ok: boolean; reason?: string; state: State; events: GameEvent[] }

export interface Progress {
  achievements: Record<string, number>; journeyStars: Record<string, number>; journeyBest: Record<string, number>; sparkle: number; sparkleEarned: number;
  stats: { rounds: number; wins: number; serves: number; wishesMissed: number; bestStreak: number; playMs: number };
  [key: string]: unknown;
}
export interface Doc { v: number; progress: Progress }

interface RulesApi {
  createGame(cfg: Cfg): State;
  nextWish(s: State, friend: Companion): string | null;
  applyCommand(s: State, cmd: Command): Outcome;
  hint(s: State): { action: Command; why: string } | null;
}
interface ContentApi {
  COMPANIONS: Record<string, { label: string; color: number }>;
  COMPANION_ORDER: string[];
  ACTIVITIES: Record<string, { label: string; color: number }>;
  ACTIVITY_ORDER: string[];
  JOURNEY: Cfg[];
  ACHIEVEMENTS: { key: string; name: string; desc: string }[];
}
interface StoreApi {
  docFromSave(data: unknown): Doc | null;
  fromBrowserSave(text: string | null | undefined): Doc | null;
  mergeDocs(a: unknown, b: unknown): Doc | null;
  mergeProgress(a: Progress, b: Progress): Progress;
  defaultProgress(): Progress;
}
const g = globalThis as unknown as {
  CCRules: RulesApi; CCContent: ContentApi; CCStore: StoreApi;
};
export const Rules = g.CCRules;
export const Content = g.CCContent;
export const Store = g.CCStore;
