import "./classic.ts";
import type { Cfg, GameEvent, State, Wish } from "./classic.ts";
import { tr } from "./i18n.ts";

type Room = "clubroom" | "sunroom";
type VisitOutcome = "waiting" | "visiting" | "shared" | "served" | "missed";
type VisitState = { status: VisitOutcome; leavesAt: number | null };
type VisitConfig = { arrivesAt: number };
type ClubVisitApi = {
  DAY: Cfg;
  GUEST_ID: string;
  roomAt(cfg: Cfg, x: number, y: number): Room | null;
  isDoor(cfg: Cfg, x: number, y: number): boolean;
  wishRoom(state: State, wish: Wish | null): Room | null;
};

const clubVisit = (globalThis as unknown as { CCClubVisit: ClubVisitApi }).CCClubVisit;
export const NEXT_DOOR = clubVisit.DAY;

export function visitorName(id: string): string | null {
  return id === clubVisit.GUEST_ID ? tr("Aunt Tansy") : null;
}

export function visitorAppearance(id: string): { icon: string; color: number } | null {
  return id === clubVisit.GUEST_ID ? { icon: "bramble", color: 0x9d829a } : null;
}

export function visitIntro(): string { return tr("The Sunroom is through the door. Help Aunt Tansy while she’s here."); }

export function roomAt(state: State, x: number, y: number): Room | null { return clubVisit.roomAt(state.cfg, x, y); }
export function isDoor(state: State, x: number, y: number): boolean { return clubVisit.isDoor(state.cfg, x, y); }
export function roomName(room: Room): string { return room === "sunroom" ? tr("Sunroom") : tr("Clubroom"); }
export function doorName(): string { return tr("Sunroom doorway"); }

export function roomWish(state: State, wish: Wish | null, activity: string): string | null {
  const room = clubVisit.wishRoom(state, wish);
  return room && wish ? tr("{activity} in the {room} · {n} patience", { activity, room: roomName(room), n: wish.patience }) : null;
}

export function visitStatus(state: State): string | null {
  const visit = (state as State & { visit?: VisitState }).visit;
  const visitor = state.cfg.visitor as VisitConfig | undefined;
  if (!visit || !visitor) return null;
  switch (visit.status) {
    case "waiting": return tr("Aunt Tansy arrives on turn {n}.", { n: visitor.arrivesAt });
    case "visiting": return tr("Aunt Tansy’s visit · {n} turns left", { n: Math.max(0, (visit.leavesAt ?? state.tick) - state.tick) });
    case "shared": return tr("Aunt Tansy left delighted after visiting with a friend.");
    case "served": return tr("Aunt Tansy left happy after her wish was served.");
    case "missed": return tr("Aunt Tansy’s visit ended before her wish was served.");
  }
}

export function visitEvent(event: GameEvent, state: State): string | null {
  if (event.type === "visit-arrived") return tr("Aunt Tansy arrived in the Sunroom.");
  if (event.type === "visit-left") return visitStatus(state);
  return null;
}
