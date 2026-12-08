import "./classic.ts";
import * as ui from "starhermit:ui";
import type { Cfg, Command, Companion, State, Station } from "./classic.ts";
import { tr, N } from "./i18n.ts";
import { localizedStyle } from "./l10n/font.ts";
import { activityName } from "./main.ts";

const friends = (globalThis as unknown as { CCClubFriends: {
  DAY: Cfg; OUTFITS: ("scarf" | "vest")[];
  steps(state: State, activity: string): string[] | null;
  canServe(friend: Companion, activity: string): boolean;
  wishFor(friend: Companion, activity: string): unknown;
} }).CCClubFriends;
export const CLUB_ROTA = friends.DAY;
export const ROLE = { host: N("Host"), cook: N("Cook"), reader: N("Reader") };
export const OUTFIT = { scarf: N("Scarf"), vest: N("Vest") };
const STEP: Record<string, string> = { mix: N("Mix"), plate: N("Plate"), tap: N("Tap"), ring: N("Ring") };

export function stepName(step: string): string { return tr(STEP[step] ?? step); }

export function stationSequence(state: State, friend: Companion): string[] | null {
  const station = state.stations.find(at => at.x === friend.x && at.y === friend.y && !at.messy);
  return station && friends.canServe(friend, station.activity) && friends.wishFor(friend, station.activity)
    ? friends.steps(state, station.activity)
    : null;
}

export function startActivityCue(steps: string[]): string {
  return tr("Tap {button} to start: {steps}.", {
    button: tr("Serve wish"), steps: steps.map(stepName).join(" → "),
  });
}

function proximity(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

export function nearbyMess(state: State, friend: Companion): Station | undefined {
  return state.stations.find(at => at.messy && proximity(at, friend) === 0)
    ?? state.stations.find(at => at.messy && proximity(at, friend) === 1);
}

export function drawRota(state: State, selected: Companion | undefined, width: number, live: boolean, dispatch: (command: Command) => void): void {
  if (!state.cfg.clubFriends || !selected) return;
  const c = selected, pet = state.pet;
  const station = state.stations.find(at => at.x === c.x && at.y === c.y && !at.messy);
  const button = (id: string, text: string, type: Command["type"], item?: string): void => {
    if (ui.style(localizedStyle("btn")).id(id).button(text, { disabled: !live })) dispatch({ type, companion: c.id, item });
  };
  const steps = stationSequence(state, c);
  const nextOutfits = station?.activity === "wardrobe" && [c.wish, ...(c.wishes ?? [])].some(wish => wish?.activity === "wardrobe");
  const canTreat = pet && pet.restedUntil <= state.tick && proximity(pet, c) <= 1;
  const mess = nearbyMess(state, c);
  if (steps && c.stationStep == null) {
    ui.style(localizedStyle("friend-sub")).id("rota-start-activity").paragraph(startActivityCue(steps), width);
  } else if (steps && c.stationStep != null) {
    const currentStep = c.stationStep;
    const next = steps[currentStep];
    if (next) ui.row("rota-station-actions", () => {
      ui.style(localizedStyle("friend-sub")).paragraph(tr("Next: {step}", { step: stepName(next) }), Math.min(width, 130));
      steps.forEach((step, index) => {
        const name = stepName(step);
        if (index < currentStep) {
          ui.style(localizedStyle("btn")).id(`btn-station-${step}-done`).button(tr("{step} complete", { step: name }), {
            disabled: true,
            content: () => { ui.style(localizedStyle({ text: { color: "#a6d88b", weight: "bold" } })).label(`✓ ${name}`); },
          });
        } else button(`btn-station-${step}`, name, "station-step", step);
      });
    }, { width, spacing: 6, align: "center", wrap: true });
  } else if (mess) {
    ui.style(localizedStyle("friend-sub")).id("rota-tidy-cue").paragraph(tr("Tap {button} to clean {station}.", {
      button: tr("Tidy"), station: activityName(mess.activity),
    }), width);
  }
  if (canTreat || nextOutfits) ui.row("rota-actions", () => {
    if (canTreat) button("btn-pet-treat", tr("Give Clover a treat"), "care-pet");
    if (nextOutfits) {
      for (const outfit of friends.OUTFITS) {
        if (outfit !== c.outfit) button(`btn-outfit-${outfit}`, tr(OUTFIT[outfit]), "wear-outfit", outfit);
      }
    }
  }, { width, spacing: 6, align: "center", wrap: true });
}
