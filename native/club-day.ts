import * as draw from "starhermit:draw";
import * as ui from "starhermit:ui";
import { Content, type Cfg, type State } from "./classic.ts";
import { tr, N } from "./i18n.ts";
import { localizedStyle } from "./l10n/font.ts";

type Item = "rug" | "lamp" | "cushion";
interface Cell { x: number; y: number }
interface SeasonConfig { items: Item[]; requiredItem: Item; nook: Cell & { wish: string } }
interface SeasonState { decor: Partial<Record<Item, Cell>>; nook: "hidden" | "open" | "served" }
export type SeasonCommand =
  | { type: "decorate"; companion: string; item: Item; x: number; y: number }
  | { type: "serve-nook"; companion: string };
type Dispatch = (command: SeasonCommand) => void;

interface ClubDayApi {
  SEASONS: { id: string; name: string }[];
  DECOR: Record<Item, { name: string }>;
  config(base: Cfg, id: string): Cfg;
  check(state: State, command: SeasonCommand): string | null;
}
function day(): ClubDayApi {
  return (globalThis as unknown as { CCClubDay: ClubDayApi }).CCClubDay;
}

let picker = false;
let placing: Item | null = null;
const info: Record<Item, string> = {
  rug: N("Nearby friends gain mood each turn."),
  lamp: N("Nearby wishes lose patience every other turn."),
  cushion: N("Nearby friends gain a little mood and keep patience every third turn."),
};
const badge: Record<Item, string> = { rug: "#fbd78c", lamp: "#ffd18d", cushion: "#e8acdf" };

export function seasonalDays(): ClubDayApi["SEASONS"] { return day().SEASONS; }
export function seasonalConfig(id: string): Cfg { return day().config(Content.JOURNEY[0]!, id); }
export function resetSeason(): void { picker = false; placing = null; }

function seasonOf(state: State): { rules: SeasonConfig; current: SeasonState } | null {
  const rules = state.cfg.season as SeasonConfig | undefined;
  const current = (state as State & { season?: SeasonState }).season;
  return rules && current ? { rules, current } : null;
}
function itemName(item: Item): string { return tr(day().DECOR[item].name); }

function button(id: string, label: string, disabled = false): boolean {
  return ui.style(localizedStyle("btn"), localizedStyle("btn-secondary")).id(id).button(label, { disabled });
}

function drawPicker(items: Item[], width: number): void {
  const stillOpen = ui.dialog("place-club-decor", tr("Decor"), picker, () => {
    ui.style(localizedStyle("side")).column("decor-picker", () => {
      for (const item of items) {
        if (button(`choose-decor-${item}`, itemName(item))) { placing = item; picker = false; }
        ui.style(localizedStyle("friend-sub")).paragraph(tr(info[item]), width - 26);
      }
      if (button("close-decor-picker", tr("Back"))) picker = false;
    }, { width, spacing: 7, padding: 13 });
  });
  picker = picker && stillOpen;
}

export function drawSeason(state: State, selected: string | null, width: number, live: boolean, dispatch: Dispatch): void {
  const view = seasonOf(state);
  if (!view) return;
  const wanted = view.rules.requiredItem;
  const placed = !!view.current.decor[wanted];
  const nook: SeasonCommand | null = selected ? { type: "serve-nook", companion: selected } : null;
  const nookReason = nook ? day().check(state, nook) : null;
  const canServe = nook !== null && nookReason === null;
  const summary = placing
    ? tr("Tap a nearby floor tile to place {item}.", { item: itemName(placing) })
    : tr(placed ? "{item} is set out." : "Set out the {item}.", { item: itemName(wanted) });

  ui.column("season-controls", () => {
    ui.row("season-decor", () => {
      ui.style(localizedStyle("friend-sub")).paragraph(summary, Math.max(90, width - 104));
      ui.spacer();
      if (placing) {
        if (button("cancel-decor-placement", tr("Cancel"), !live)) placing = null;
      } else if (button("open-decor-picker", tr("Decor"), !live)) picker = true;
    }, { width, spacing: 5, align: "center" });
    if (view.current.nook === "open") {
      ui.style(localizedStyle("friend-sub")).paragraph(tr(view.rules.nook.wish), width);
      const hint = nookReason === "nook-not-here" ? tr("Stand on the nook tile.")
        : nookReason === "nook-needs-friend" ? tr("Bring a friend beside the nook.") : null;
      if (hint) ui.style(localizedStyle("friend-sub")).paragraph(hint, width);
      if (button("serve-nook", tr("Serve bonus wish"), !live || !canServe) && nook) dispatch(nook);
    }
  }, { width, spacing: 3 });
  if (picker && live) drawPicker(view.rules.items, Math.min(width, 300));
}

function decorAction(state: State, companion: string | null, x: number, y: number): SeasonCommand | null {
  if (!companion || !placing) return null;
  const cmd: SeasonCommand = { type: "decorate", companion, x, y, item: placing };
  return day().check(state, cmd) === null ? cmd : null;
}

export function canPlaceSeasonTile(state: State, companion: string | null, x: number, y: number): boolean {
  return decorAction(state, companion, x, y) !== null;
}

export function useSeasonTile(state: State, companion: string | null, x: number, y: number, dispatch: Dispatch): boolean {
  const cmd = decorAction(state, companion, x, y);
  if (!cmd) return false;
  placing = null;
  dispatch(cmd);
  return true;
}

function at(cell: Cell | undefined, x: number, y: number): boolean { return cell?.x === x && cell.y === y; }

export function seasonTileLabel(state: State, x: number, y: number): string {
  const view = seasonOf(state);
  if (!view) return "";
  if (at(view.rules.nook, x, y)) return view.current.nook === "hidden" ? tr("Loose floorboard") : tr("Secret nook");
  const item = view.rules.items.find((entry) => at(view.current.decor[entry], x, y));
  return item ? itemName(item) : "";
}

export function drawSeasonTile(state: State, x: number, y: number, rect: ui.Rect, scale: number, eligible: boolean): void {
  const view = seasonOf(state);
  if (!view) return;
  if (eligible) draw.box(rect.x + 2 * scale, rect.y + 2 * scale, rect.width - 4 * scale, rect.height - 4 * scale, {
    radius: 7, border: { width: 2, color: "#afe7ac" },
  });
  const size = Math.min(rect.width * 0.26, 17 * scale);
  const corner = 5 * scale;
  const item = view.rules.items.find((entry) => at(view.current.decor[entry], x, y));
  if (item) {
    const left = rect.x + rect.width - size - corner;
    const top = rect.y + corner;
    draw.box(left, top, size, size, { radius: item === "cushion" ? 8 : 3, background: badge[item] });
    if (item === "lamp") draw.circle(left + size / 2, top + size / 2, size * 0.24, "#74515a");
    if (item === "rug") draw.line(left + size * 0.22, top + size * 0.58, left + size * 0.78, top + size * 0.58, "#785447", scale);
  }
  if (at(view.rules.nook, x, y)) {
    const left = rect.x + corner;
    const base = rect.y + rect.height - corner - size * 0.4;
    if (view.current.nook === "hidden") draw.line(left, base, left + size * 0.6, base - 1.5 * scale, "#d0aa8f", scale);
    else draw.circle(left + size * 0.32, base, size * 0.31, view.current.nook === "open" ? "#ade8c5" : "#878477");
  }
}
