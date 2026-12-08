import { localizedDrawOptions as __l10nDrawOptions } from "./l10n/font.ts";
// The clubhouse floor as the browser build's DOM board drew it (js/main.js
// renderBoard, css/style.css .cc-board and css/gfx.css): a square grid of
// cells, each a ui.widget with the old button's accessible name ("Row 3,
// column 2: Pip"). A friend's cell is a button (a click or Enter chooses
// them, as before); floor, station and wall cells are disabled, as the DOM
// buttons were. Per cell: the floor or station tile (the station tinted on
// Detailed), the friend or station icon (the emoji the browser showed,
// pre-rendered once from Noto Color Emoji into assets/icons.png, since the
// engine draws no colour emoji), the name under it (hidden on phones, as
// the CSS hid it below 700 px), the station badge when a friend stands on
// a station ("!" when messy), the selection ring, the messy ring, the
// wall's hatching; on the graphics level: drop shadows, the friend tokens,
// glows, the idle bob and the selection pulse. All drawn with
// starhermit:draw in window pixels (logical sizes times the UI's scale).
import { frame } from "starhermit:engine";
import * as draw from "starhermit:draw";
import * as ui from "starhermit:ui";
import { createImageBitmap, type ImageBitmap } from "starhermit:canvas";
import { Content as C, type GameEvent, type State } from "./classic.ts";
import { tr } from "./i18n.ts";
import { activityName, app, choose, companionName, dispatchDayAction, playLive, routeTo, serve, selected, state } from "./main.ts";
import { COLORS } from "./style.ts";
import { canPlaceSeasonTile, drawSeasonTile, seasonTileLabel, useSeasonTile } from "./club-day.ts";
import { doorName, isDoor, roomAt, visitorAppearance } from "./club-visit.ts";

// --- icons ---------------------------------------------------------------------------------
/** assets/icons.png: 128 px cells in this order. */
const ICON_ORDER = ["pip", "momo", "bramble", "lumi", "snack", "paint", "music", "nap", "garden", "read"];
let atlas: ImageBitmap | null = null;
export function loadIcons(): void {
  createImageBitmap("assets/icons.png").then((b) => { atlas = b; }, (e: unknown) => console.warn(`icons: ${String(e)}`));
}
/** An icon (a companion's or an activity's) in a size × size square at (x, y); tint for shadows. */
function icon(id: string, x: number, y: number, size: number, tint?: string): void {
  const i = ICON_ORDER.indexOf(id);
  if (i < 0 || !atlas) return;
  draw.image(atlas, x, y, size, size, { source: { x: i * 128, y: 0, width: 128, height: 128 }, ...(tint ? { tint } : {}) });
}

// --- colours ---------------------------------------------------------------------------------
function hex(n: number): string { return "#" + (n >>> 0).toString(16).padStart(6, "0"); }
function rgb(c: string): [number, number, number] { return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]; }
/** CSS color-mix(in srgb, a p, b): b "transparent" keeps a's colour at alpha p. */
function mix(a: string, p: number, b: string | null): string {
  const A = rgb(a);
  if (!b) return a + Math.round(p * 255).toString(16).padStart(2, "0");
  const B = rgb(b);
  return "#" + A.map((v, i) => Math.round(v * p + B[i]! * (1 - p)).toString(16).padStart(2, "0")).join("");
}

// --- per-round state ------------------------------------------------------------------------
const rects = new Map<number, ui.Rect>();
let cols = 1;
/** A new club day. */
export function reset(): void { rects.clear(); hops.clear(); walks.clear(); }
const hops = new Map<string, number>();
const walks = new Map<string, { x: number; y: number; at: number }>();
/** A served friend jumps for joy. */
export function celebrate(id: string): void { hops.set(id, frame().time); }
export function playEvents(_events: GameEvent[], before: State): void {
  // Friends who moved slide from the tile they left.
  for (const c of before.companions) {
    const now = state?.companions.find((p) => p.id === c.id);
    if (now && Math.abs(now.x - c.x) + Math.abs(now.y - c.y) === 1) walks.set(c.id, { x: c.x, y: c.y, at: frame().time });
  }
}
/** The window rectangle of a cell, as last drawn (for the sparkles). */
export function cellRect(x: number, y: number): ui.Rect | null { return rects.get(y * cols + x) ?? null; }

// --- layout ---------------------------------------------------------------------------------
export interface BoardSize { cell: number; gap: number; width: number; height: number }
/** The board in availW × availH logical pixels: square cells, the CSS gap clamp(4px, 1vw, 9px). */
export function sizeBoard(availW: number, availH: number, vw: number): BoardSize {
  const s = state!;
  const c = s.cfg.board.cols, r = s.cfg.board.rows;
  const gap = Math.max(4, Math.min(9, vw * 0.01));
  const width = Math.max(40, Math.min(availW, ((availH - 8) * c) / r));
  const cell = Math.max(16, (width - gap * (c - 1)) / c);
  return { cell, gap, width: cell * c + gap * (c - 1), height: cell * r + gap * (r - 1) };
}

/** Builds the board grid at the current place in the UI. */
export function buildBoard(B: BoardSize, showNames: boolean, vw: number): void {
  const s = state;
  if (!s) return;
  cols = s.cfg.board.cols;
  ui.grid("board", () => {
    for (let y = 0; y < s.cfg.board.rows; y++) for (let x = 0; x < s.cfg.board.cols; x++) cellWidget(s, x, y, B.cell, showNames, vw);
  }, { columns: Array.from({ length: cols }, () => B.cell), gap: B.gap });
}

function cellWidget(s: State, x: number, y: number, size: number, showNames: boolean, vw: number): void {
  const c = s.companions.find((p) => p.x === x && p.y === y);
  const visitor = c ? visitorAppearance(c.id) : null;
  const pet = s.pet?.x === x && s.pet.y === y ? s.pet : null;
  const destination = s.companions.find(p => p.destination?.x === x && p.destination.y === y);
  const st = s.stations.find((p) => p.x === x && p.y === y);
  const door = isDoor(s, x, y);
  const sunroom = roomAt(s, x, y) === "sunroom";
  const blocked = s.grid[y]![x] === "#";
  const stationLabel = st ? (st.messy ? tr("{activity}, messy", { activity: activityName(st.activity) }) : activityName(st.activity)) : "";
  const label = c ? (st ? tr("{name} at {station}", { name: companionName(c.id), station: stationLabel }) : companionName(c.id))
    : st ? stationLabel : door ? doorName() : pet ? tr("Clover") : blocked ? tr("Wall") : tr("Open floor");
  const marker = seasonTileLabel(s, x, y);
  const route = destination ? tr("Destination for {name}", { name: companionName(destination.id) }) : "";
  const name = tr("Row {row}, column {col}: {label}", { row: y + 1, col: x + 1, label: [label, marker, route].filter(Boolean).join(" · ") });
  const isSel = !!c && c.id === selected;
  const idx = y * s.cfg.board.cols + x;
  const L = app.look;
  const live = playLive();
  const placeable = live && canPlaceSeasonTile(s, selected, x, y);
  const routeTile = !!selected && (!blocked || !!s.cfg.clubFriends) && (!c || c.id === selected);
  const res = ui.id(`cell-${x}-${y}`).widget(name, {
    role: "button", size: { width: size, height: size }, disabled: !live || (!c && !placeable && !routeTile),
    draw: (r, ws) => {
      rects.set(idx, r);
      const k = ws.scale;
      const hc = ws.highContrast;
      const t = frame().time;
      const anim = L.ambient && !ws.reducedMotion;
      const stationTint = st ? hex(C.ACTIVITIES[st.activity]?.color ?? 0xf6b85f) : COLORS.accent;
      // --- the tile
      const detailed = L.detailed && !hc;
      let bg: ui.Fill | ui.Fill[] = st ? "#4a352c" : sunroom ? "#3d4a36" : COLORS.soft;
      if (detailed) {
        if (st) bg = [{ type: "radial", center: { x: 0.5, y: 0.42 }, radius: "closest-side", shape: "circle", stops: [{ color: mix(stationTint, 0.42, null), at: 0 }, { color: mix(stationTint, 0, null), at: 1 }] },
          { type: "linear", angle: 172, stops: ["#57413a", "#3f2e28"] }];
        else if (blocked) bg = [{ type: "linear", angle: 45, repeating: true, stops: [{ color: "#4b382e", at: [0, 7] }, { color: "#3a2b24", at: [7, 14] }] }];
        else bg = [{ type: "linear", angle: 90, repeating: true, stops: [{ color: "#ffffff06", at: [0, 1] }, { color: "#00000000", at: [1, size / 4] }] },
          { type: "linear", angle: 172, stops: sunroom ? ["#46513a", "#333f2e"] : ["#402f29", "#30231e"] }];
      }
      const sh: ui.Shadow[] = [];
      if (st?.messy) { sh.push({ spread: 2, inset: true, color: "#e0705a" }); if (L.bloom) sh.push({ blur: 14, color: "#e0705a70" }); }
      if (isSel) sh.push(L.bloom ? { spread: 2, color: "#f6b85faa" } : { spread: 2, color: "#f6b85f55" });
      if (isSel && L.bloom) sh.push({ blur: 18, spread: 3, color: "#f6b85f59" });
      if (detailed && !blocked) sh.push({ y: 1, inset: true, color: "#ffffff17" }, { y: -3, inset: true, color: "#0000003d" });
      if (detailed && blocked) sh.push({ spread: 2, inset: true, color: "#0000004d" });
      if (L.shadows === "low") sh.push({ y: 2, blur: 4, color: "#00000055" });
      else if (L.shadows === "medium") sh.push({ y: 4, blur: 8, color: "#00000077" }, { y: 1, blur: 2, color: "#00000066" });
      else if (L.shadows === "high") sh.push({ y: 7, blur: 14, color: "#00000088" }, { y: 2, blur: 3, color: "#00000077" });
      const borderColor = isSel || (ws.hovered && !!c && live) ? COLORS.accent : COLORS.line;
      draw.box(r.x, r.y, r.width, r.height, {
        background: bg, radius: showNames ? 10 : 7, shadow: sh.slice(0, 6), // a box takes at most 6
        border: detailed && st ? { width: 1, color: { top: mix(stationTint, 0.75, "#ffffff"), start: borderColor, end: borderColor, bottom: borderColor } } : { width: 1, color: borderColor },
        opacity: blocked ? (detailed ? 0.62 : 0.42) : 1,
      });
      // the selection pulse (Ambient motion)
      if (isSel && anim) {
        const a = 0.35 + 0.65 * (0.5 - 0.5 * Math.cos((t / 2.4) * Math.PI * 2));
        draw.box(r.x, r.y, r.width, r.height, { radius: showNames ? 10 : 7, shadow: { blur: 14, inset: true, color: mix("#f6b85f", 0.35 * a, null) } });
      }
      // --- content: icon (b) over the name (span)
      const phoneLabel = st ? activityName(st.activity) : blocked ? tr("Wall") : "";
      const drawnName = showNames ? label : st || s.cfg.clubFriends ? phoneLabel : "";
      const nameSize = (showNames ? Math.max(8, Math.min(12, vw * 0.011)) : 10) * k;
      const nameWidth = r.width - (showNames ? 8 : 4) * k;
      const unwrapped = drawnName && !showNames ? draw.measureText(drawnName, __l10nDrawOptions({ size: nameSize })).width : 0;
      const nameOpts = { size: unwrapped > nameWidth ? Math.max(8 * k, nameSize * nameWidth / unwrapped) : nameSize, maxWidth: nameWidth };
      const nameH = drawnName ? Math.min(r.height * 0.42, draw.measureText(drawnName, __l10nDrawOptions(nameOpts)).height + 2 * k) : 0;
      // the icon at clamp(18px, 4vw, 38px), never more than the tile has room for (a token is 1.25 icons across)
      const iconSize = Math.min(Math.max(c ? 26 : 18, Math.min(c ? 56 : 38, vw * (c ? 0.07 : 0.04))) * k * 1.15, (r.height - nameH - 6 * k) / (detailed && c ? 1.3 : 1.05));
      const cx = r.x + r.width / 2;
      const top = r.y + Math.max(2 * k, (r.height - iconSize - nameH) / 2);
      const iconY = top;
      if (c) {
        const since = t - (hops.get(c.id) ?? -9);
        const hop = !ws.reducedMotion && since >= 0 && since < 0.9 ? Math.abs(Math.sin((since / 0.45) * Math.PI)) * -r.height * 0.22 * (1 - since / 0.9) : 0;
        const bob = hop + (anim ? Math.sin(((t + (idx % 2 ? 1.3 : 0)) / 2.6) * Math.PI * 2) * -1.5 * k - 1.5 * k : 0);
        const tint = hex(visitor?.color ?? C.COMPANIONS[c.id]?.color ?? 0x888888);
        const w0 = walks.get(c.id);
        const left = w0 && !ws.reducedMotion ? Math.max(0, 1 - (t - w0.at) / 0.13) : 0;
        const from = left ? cellRect(w0!.x, w0!.y) : null;
        const slideX = from ? (from.x - r.x) * left : 0, slideY = from ? (from.y - r.y) * left : 0;
        if (detailed) {
          // the friend token: a tinted disc 1.6 em across with a highlight
          const D = iconSize * 1.25, tx = cx - D / 2 + slideX, ty = iconY + iconSize / 2 - D / 2 + bob + slideY;
          draw.box(tx, ty, D, D, {
            radius: D / k,
            background: [
              { type: "radial", center: { x: 0.34, y: 0.27 }, radius: { x: 0.24, y: 0.24 }, stops: [{ color: "#ffffff99", at: 0.2 }, { color: "#ffffff00", at: 1 }] },
              { type: "radial", center: { x: 0.5, y: 0.62 }, radius: "closest-side", stops: [{ color: mix(tint, 0.88, "#000000"), at: 0 }, { color: mix(tint, 0.42, "#1a1210"), at: 1 }] },
            ],
            shadow: [{ y: -4, blur: 7, inset: true, color: "#00000066" }, { y: 2, blur: 3, inset: true, color: "#ffffff4d" }, { spread: isSel ? 3 : 2, color: isSel ? COLORS.accent : "#1a1210aa" }],
          });
        }
        const isz = detailed ? iconSize * 0.82 : iconSize;
        const ix = cx - isz / 2 + slideX, iy = iconY + (iconSize - isz) / 2 + bob + slideY;
        const companionIcon = visitor?.icon ?? c.id;
        if (L.shadows !== "off") icon(companionIcon, ix, iy + (L.shadows === "high" ? 4 : 2) * k, isz, "#00000088");
        icon(companionIcon, ix, iy, isz);
        if (c.outfit) {
          const color = c.outfit === "scarf" ? "#c55575" : "#6bc9bd";
          draw.roundRect(ix + isz * 0.22, iy + isz * 0.64, isz * 0.58, isz * 0.19, 2 * k, color);
        }
      } else if (st) {
        if (L.bloom && !st.messy && !hc) draw.circle(cx, iconY + iconSize / 2, iconSize * 0.62, mix(stationTint, 0.3, null), { blend: "add" });
        if (st.activity === "wardrobe") {
          const left = cx - iconSize * 0.36, w = iconSize * 0.72;
          draw.box(left, iconY, w, iconSize, { radius: 3, background: "#643d56", border: { width: 1, color: "#ecbfcf" } });
          draw.line(cx, iconY + 3 * k, cx, iconY + iconSize - 3 * k, "#ecbfcf", k);
          draw.circle(cx - iconSize * 0.14, iconY + iconSize * 0.54, 1.3 * k, "#ffc77c");
          draw.circle(cx + iconSize * 0.14, iconY + iconSize * 0.54, 1.3 * k, "#ffc77c");
        } else {
          if (L.shadows !== "off") icon(st.activity, cx - iconSize / 2, iconY + (L.shadows === "high" ? 4 : 2) * k, iconSize, "#00000088");
          icon(st.activity, cx - iconSize / 2, iconY, iconSize);
        }
      } else if (pet) {
        const cy = iconY + iconSize * 0.57;
        const color = pet.restedUntil > s.tick ? "#a7d289" : "#f4bc8a";
        draw.circle(cx, cy + iconSize * 0.13, iconSize * 0.19, color);
        for (const dx of [-0.23, -0.08, 0.08, 0.23]) {
          draw.circle(cx + dx * iconSize, cy - iconSize * (Math.abs(dx) < 0.1 ? 0.24 : 0.12), iconSize * 0.075, color);
        }
      } else if (blocked) {
        if (!detailed) {
          // ▦ (no symbol font): a hatched square
          const q = iconSize * 0.7, qx = cx - q / 2, qy = iconY + (iconSize - q) / 2;
          draw.strokeRect(qx, qy, q, q, COLORS.text, Math.max(1, 1.5 * k));
          for (let i = 1; i < 4; i++) {
            draw.line(qx + (q * i) / 4, qy, qx + (q * i) / 4, qy + q, COLORS.text, Math.max(1, k));
            draw.line(qx, qy + (q * i) / 4, qx + q, qy + (q * i) / 4, COLORS.text, Math.max(1, k));
          }
        }
      } else if (door) {
        const w = iconSize * 0.72;
        draw.box(cx - w / 2, iconY + iconSize * 0.12, w, iconSize * 0.82, {
          radius: 4, background: "#191e16", border: { width: 2, color: "#dfc78b" },
        });
        draw.circle(cx + w * 0.22, iconY + iconSize * 0.57, Math.max(1, 1.2 * k), "#dfc78b");
      } else {
        draw.text("·", cx, iconY + iconSize * 0.15, __l10nDrawOptions({ size: iconSize * 0.7, color: COLORS.text, align: "center", weight: "bold" }));
      }
      if (drawnName) {
        draw.text(drawnName, cx, iconY + iconSize + 2 * k, __l10nDrawOptions({ ...nameOpts, color: COLORS.text, align: "center", clip: { x: r.x, y: r.y, width: r.width, height: r.height } }));
      }
      // --- the station badge (a friend standing on a station keeps its identity)
      if (st?.messy && s.cfg.clubFriends) {
        const text = tr("Tidy");
        const opts = __l10nDrawOptions({ size: 9 * k, maxWidth: r.width - 6 * k, weight: "bold" });
        const width = Math.min(r.width - 4 * k, draw.measureText(text, opts).width + 5 * k);
        const x = r.x + r.width - width - 2 * k, y = r.y + 2 * k;
        draw.box(x, y, width, 11 * k, { background: "#40251d", radius: 3 });
        draw.text(text, x + width / 2, y + k, __l10nDrawOptions({
          ...opts, align: "center", color: "#ffb29e", clip: { x, y, width, height: 11 * k },
        }));
      } else if (st && c) {
        const bs = Math.max(14 * k, Math.min(24 * k, r.width * 0.28));
        const txt = st.messy ? "!" : "";
        const tw = txt ? draw.measureText(txt, __l10nDrawOptions({ size: bs, weight: "bold" })).width : 0;
        const bw = bs + tw + (detailed ? 8 * k : 0), bh = bs * 1.25;
        const bx = r.x + r.width - 4 * k - bw, by = r.y + 2 * k;
        if (detailed) draw.box(bx, by, bw, bh, { background: "#1a1210cc", radius: 8 });
        icon(st.activity, bx + (detailed ? 4 * k : 0), by + (bh - bs) / 2, bs);
        if (txt) draw.text(txt, bx + (detailed ? 4 * k : 0) + bs, by + (bh - bs) / 2 - bs * 0.1, __l10nDrawOptions({ size: bs, weight: "bold", color: st.messy ? "#ff9a86" : COLORS.accent }));
      }
      // --- the wish bubble and patience bar over a friend
      if (c?.wish && !s.cfg.clubFriends) {
        const d = Math.max(14 * k, r.width * 0.34);
        const left = r.x + 2 * k, top2 = r.y + 2 * k;
        draw.circle(left + d / 2, top2 + d / 2, d / 2, "#fff1dc");
        icon(c.wish.activity, left + d * 0.14, top2 + d * 0.14, d * 0.72);
        const part = Math.max(0, Math.min(1, c.wish.patience / c.wish.maxPatience));
        const bw = r.width - 10 * k, bh = Math.max(3 * k, r.height * 0.06);
        draw.roundRect(r.x + 5 * k, r.y + r.height - bh - 3 * k, bw, bh, bh / 2, "#00000088");
        if (part > 0) draw.roundRect(r.x + 5 * k, r.y + r.height - bh - 3 * k, bw * part, bh, bh / 2, c.wish.patience <= 3 ? "#ff6f59" : part < 0.5 ? "#f6b85f" : "#8fd07a");
      }
      // --- a pulsing green ring and tick: tap this friend to serve
      if (c?.wish && st && !st.messy && st.activity === c.wish.activity && !s.cfg.clubFriends && live) {
        const a = anim ? 0.5 + 0.5 * Math.sin(t * 6) : 1;
        draw.strokeRoundRect(r.x + 2 * k, r.y + 2 * k, r.width - 4 * k, r.height - 4 * k, 8 * k, "#8fd07a", (2.5 + 1.5 * a) * k);
        const d = Math.max(16 * k, r.width * 0.32), bx = r.x + r.width - d / 2 - 2 * k, by = r.y + r.height - d / 2 - r.height * 0.12;
        draw.circle(bx, by, (d / 2) * (0.9 + 0.12 * a), "#8fd07a");
        draw.line(bx - d * 0.24, by, bx - d * 0.06, by + d * 0.18, "#14240f", 2.5 * k);
        draw.line(bx - d * 0.06, by + d * 0.18, bx + d * 0.26, by - d * 0.18, "#14240f", 2.5 * k);
      }
      if (st?.messy && !c && !s.cfg.clubFriends) {
        draw.roundRect(r.x + 2 * k, r.y + 2 * k, r.width - 4 * k, r.height - 4 * k, 6 * k, "#8a3a2a66");
        for (const [px, py, pr] of [[0.18, 0.22, 0.07], [0.82, 0.18, 0.05], [0.86, 0.5, 0.07], [0.14, 0.52, 0.05]] as const) draw.circle(r.x + r.width * px, r.y + r.height * py, r.width * pr, "#c98a62");
      }
      drawSeasonTile(s, x, y, r, k, placeable);
      if (destination) draw.strokeRoundRect(r.x + 3 * k, r.y + 3 * k, r.width - 6 * k, r.height - 6 * k, 6 * k, COLORS.accent, Math.max(1, 2 * k));
    },
  });
  if (!res.activated || !live || useSeasonTile(s, selected, x, y, dispatchDayAction)) return;
  const here = c && s.stations.find((p) => p.x === x && p.y === y);
  const ready = !s.cfg.clubFriends && !!c?.wish && !!here && !here.messy && here.activity === c.wish.activity;
  if (c && c.id !== selected) { choose(c.id); if (ready) serve(); }
  else if (routeTile) routeTo(x, y);
}
