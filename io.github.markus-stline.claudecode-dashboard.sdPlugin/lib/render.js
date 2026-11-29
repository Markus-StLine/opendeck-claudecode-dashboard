// Key drawing (144x144 SVG).
"use strict";
const { t, dateLocale } = require("./i18n");
const esc = (s) => String(s).replace(/[\u0000-\u0008\u000b-\u001f￾￿]/g, "").replace(/[\ud800-\udfff]/g, "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const FONT = "Inter, 'Adwaita Sans', 'Noto Sans', sans-serif";
const C = { brand: "#E8825A", green: "#34D399", amber: "#FBBF24", red: "#F87171", blue: "#7C9CFF", violet: "#B794F6", teal: "#2DD4BF", text: "#F4F6FB", muted: "#8B93A7", dim: "#3B4153" };

function text(s, x, y, size, color = C.text, weight = 600, extra = "") {
  return `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" text-anchor="middle" fill="${color}" ${extra}>${esc(s)}</text>`;
}
// Spaced uppercase label.
const caps = (s, y, color = C.muted, size = 13) => text(s, 72, y, size, color, 700, 'letter-spacing="1.6"');
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

function wrap(s, width) {
  const lines = [];
  for (let para of String(s).split("\n")) {
    para = para.trim().replace(/\s+/g, " ");
    while (para.length > width) {
      let cut = para.lastIndexOf(" ", width);
      if (cut < width / 2) cut = width;
      lines.push(para.slice(0, cut));
      para = para.slice(cut).trim();
    }
    if (para) lines.push(para);
  }
  return lines;
}

// Line icons on a 24x24 grid.
const ICONS = {
  check: "M4.5 12.5l5 5L19.5 7",
  cross: "M6 6l12 12M18 6L6 18",
  always: "M2 12.5l5 5L17 7.5M12 16l1.5 1.5L22 8.5",
  hand: "M8 12V5.5a1.5 1.5 0 013 0V11M11 10V4a1.5 1.5 0 013 0v7M14 10.5V5.5a1.5 1.5 0 013 0V14c0 4-2.500 7-6 7-2.500 0-4-1-5.5-3.500L3.500 14a1.500 1.500 0 012.500-1.500L8 15v-4",
  bolt: "M13 2L4 14h7l-1 8 9-12h-7z",
  chip: "M7 7h10v10H7zM10 10h4v4h-4zM9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4",
  spark: "M12 2.500v5M12 16.500v5M2.500 12h5M16.500 12h5M5.300 5.300l3.500 3.500M15.200 15.200l3.500 3.500M18.700 5.300l-3.500 3.500M8.800 15.200l-3.500 3.500",
  bars: "M5 20v-7M12 20V4M19 20v-11",
};

function icon(name, cx, cy, size, color, width = 2.2) {
  const k = size / 24;
  return `<path d="${ICONS[name]}" transform="translate(${cx - size / 2} ${cy - size / 2}) scale(${k})" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
}

// Rounded card; "glow" tints the background, "border" outlines it.
function frame(inner, { glow, border, solid } = {}) {
  const [top, bottom] = solid || ["#1A1E29", "#0D0F15"];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144"><defs>` +
    `<linearGradient id="bg" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>` +
    (glow ? `<radialGradient id="gl" cx="0.5" cy="0" r="0.95"><stop offset="0" stop-color="${glow}" stop-opacity="0.34"/><stop offset="1" stop-color="${glow}" stop-opacity="0"/></radialGradient>` : "") +
    `</defs><rect width="144" height="144" fill="#050609"/><rect x="3" y="3" width="138" height="138" rx="24" fill="url(#bg)"/>` +
    (glow ? `<rect x="3" y="3" width="138" height="138" rx="24" fill="url(#gl)"/>` : "") +
    `<rect x="${border ? 5 : 3.5}" y="${border ? 5 : 3.5}" width="${border ? 134 : 137}" height="${border ? 134 : 137}" rx="${border ? 22 : 23.5}" fill="none" stroke="${border || "#fff"}" stroke-opacity="${border ? 1 : 0.07}" stroke-width="${border ? 4 : 1}"/>` +
    inner + "</svg>";
}

const badge = (name, color, cy = 58, on = true) =>
  `<circle cx="72" cy="${cy}" r="31" fill="${color}" fill-opacity="${on ? 0.16 : 0.05}"/>` + icon(name, 72, cy, 36, on ? color : C.dim);

function when(ms) {
  if (!ms) return "";
  const d = new Date(ms);
  const time = d.toLocaleTimeString(dateLocale(), { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString(dateLocale(), { weekday: "short" })} ${time}`;
}

const PROBLEMS = ["login", "expired", "offline", "nodata"];

function limits(mode, w, problem, updated) {
  const label = t(`limits.${mode}`);
  if (!w) {
    const [a, b] = PROBLEMS.includes(problem) ? [t(`problem.${problem}`), t(`problem.${problem}.hint`)] : [t("error"), problem || ""];
    return frame(caps(label, 34, C.brand) + text(a, 72, 84, 26, C.text, 800) + text(b, 72, 114, 12, C.muted, 500), { glow: C.brand });
  }
  const stale = Date.now() - updated > 15 * 60_000;
  const color = stale ? C.muted : w.pct >= 90 ? C.red : w.pct >= 70 ? C.amber : C.green;
  // 270-degree arc, open at the bottom
  const R = 50, full = 2 * Math.PI * R, arc = full * 0.75;
  const ring = (len, stroke, extra = "") =>
    `<circle cx="72" cy="66" r="${R}" fill="none" stroke="${stroke}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${len.toFixed(1)} ${full.toFixed(1)}" transform="rotate(135 72 66)" ${extra}/>`;
  const n = Math.round(w.pct);
  return frame(
    ring(arc, "#fff", 'stroke-opacity="0.08"') +
    (w.pct > 0 ? ring((arc * w.pct) / 100, color) : "") +
    `<text x="72" y="77" font-family="${FONT}" font-weight="800" text-anchor="middle" fill="${C.text}" font-size="36" letter-spacing="-1">${n}<tspan font-size="17" font-weight="700" fill="${color}" dx="1">%</tspan></text>` +
    caps(label, 108, C.brand, 12) +
    text(stale ? t("limits.stale") : w.reset ? `↻ ${when(w.reset)}` : "", 72, 130, 13, C.muted, 600),
    { glow: color });
}

function request(q, count, blink) {
  if (!q) return frame(badge("spark", C.brand, 55) + caps("DASHBOARD", 108, C.text, 13) + text(t("request.none"), 72, 128, 12, C.muted, 500), { glow: C.brand });
  const question = q.questions?.[q.qIndex];
  const lines = wrap(question ? question.question : q.text, 16);
  const pages = Math.max(1, Math.ceil(lines.length / 4));
  const page = q.page % pages;
  const accent = q.danger ? C.red : question ? C.blue : C.amber;
  const title = question ? question.header || t("request.question") : q.tool.replace(/^mcp__.*__/, "");
  return frame(
    `<rect x="16" y="13" width="112" height="26" rx="13" fill="${accent}"/>` +
    text(clip(title, 11).toUpperCase() + (count > 1 ? ` +${count - 1}` : ""), 72, 31, 13, "#0D0F15", 800, 'letter-spacing="0.8"') +
    lines.slice(page * 4, page * 4 + 4).map((l, i) => text(l, 72, 60 + i * 18, 14, C.text, 600)).join("") +
    text(clip(q.project, 14) + (pages > 1 ? `  ${page + 1}/${pages}` : ""), 72, 131, 11, C.muted, 600),
    { glow: accent, border: blink ? accent : null });
}

function button(kind, q, armed) {
  const permission = q && !q.questions;
  const confirm = q?.questions?.[q.qIndex].multiSelect && q.picked.size > 0;
  const defs = {
    allow: { on: permission || confirm, solid: ["#22B573", "#0B7A4B"], color: C.green, icon: "check", label: t(confirm ? "button.confirm" : "button.allow"), hint: permission && q.danger ? t("button.danger") : "" },
    deny: { on: !!q, solid: ["#EF5350", "#A3202B"], color: C.red, icon: "cross", label: t("button.deny"), hint: "" },
    always: { on: permission && q.suggestions.some((s) => s.behavior !== "deny" && s.type !== "setMode"), solid: ["#1FB6A6", "#0C6A6E"], color: C.teal, icon: "always", label: t("button.always"), hint: "" },
  };
  const d = defs[kind];
  if (!(d.on && armed)) return frame(badge(d.icon, d.color, 58, false) + caps(d.label, 116, C.dim, 15));
  return frame(
    `<circle cx="72" cy="58" r="33" fill="#fff" fill-opacity="0.18"/>` + icon(d.icon, 72, 58, 42, "#fff", 2.8) +
    caps(d.label, d.hint ? 111 : 118, "#fff", 15) + (d.hint ? caps(d.hint, 130, "#FFE58A", 11) : ""),
    { solid: d.solid });
}

function option(i, q) {
  const question = q?.questions?.[q.qIndex];
  const o = question?.options?.[i];
  if (!o) return frame(`<circle cx="72" cy="72" r="28" fill="none" stroke="${C.dim}" stroke-width="2"/>` + text(i + 1, 72, 82, 28, C.dim, 700));
  const picked = q.picked.has(i);
  const lines = wrap(o.label, 13);
  if (lines.length > 4) lines.splice(3, lines.length, clip(lines.slice(3).join(" "), 13));
  const top = 90 - (lines.length - 1) * 9.5;
  return frame(
    `<circle cx="72" cy="31" r="17" fill="${picked ? "#fff" : C.blue}"/>` +
    (picked ? icon("check", 72, 31, 22, "#3451C7", 3.2) : text(i + 1, 72, 38, 19, "#0D0F15", 800)) +
    lines.map((l, n) => text(l, 72, top + n * 19, 16, C.text, 700)).join(""),
    picked ? { solid: ["#5576F0", "#2C3FA3"] } : { glow: C.blue, border: C.blue });
}

function sessions(c, blink) {
  const total = c.working + c.waiting + c.done + c.idle;
  const row = (y, n, label, color) =>
    `<circle cx="25" cy="${y - 5}" r="4.5" fill="${n ? color : C.dim}"/>` +
    `<text x="39" y="${y}" font-family="${FONT}" font-size="15" font-weight="600" fill="${n ? C.text : C.muted}">${n} ${esc(label)}</text>`;
  return frame(
    caps(t("sessions.title"), 29, C.violet, 12) +
    row(58, c.working, t("sessions.working"), C.blue) + row(82, c.waiting, t("sessions.waiting"), C.amber) + row(106, c.done, t("sessions.done"), C.green) +
    text(c.last ? clip(c.last.project, 16) : total ? "" : t("sessions.none"), 72, 129, 11, C.muted, 500),
    { glow: C.violet, border: c.waiting && blink ? C.amber : null });
}

const MODES = ["default", "auto", "acceptEdits", "plan", "dontAsk", "bypassPermissions"];

function mode(forced, appMode) {
  if (forced) return frame(badge("hand", C.amber, 52) + caps(t("mode.manual"), 105, C.text, 17) + text(t("mode.forced"), 72, 126, 12, C.amber, 600), { glow: C.amber, border: C.amber });
  const name = t(`mode.name.${MODES.includes(appMode) ? appMode : "unknown"}`);
  return frame(badge("bolt", C.blue, 52) + caps(t("mode.app"), 105, C.text, 17) + text(t("mode.now", { mode: name }), 72, 126, 12, C.muted, 600), { glow: C.blue });
}

// "menu": a long press can open the app menu; "problem": why the last attempt failed.
function model(name, menu, problem) {
  if (problem) return frame(badge("chip", C.amber, 52) + caps(t("model.title"), 105, C.text, 17) + text(t(`model.${problem}`), 72, 126, 11, C.amber, 600), { glow: C.amber, border: C.amber });
  const label = name === null ? t("error") : name === "default" ? t("model.default") : name.replace(/^claude-/, "").toUpperCase();
  return frame(badge("chip", C.brand, 52) + text(clip(label, 12), 72, 107, label.length > 8 ? 15 : 20, C.text, 800, 'letter-spacing="1"') +
    text(t(menu ? "model.scopeMenu" : "model.scope"), 72, 127, 11, C.muted, 600), { glow: C.brand });
}

// Static images for the OpenDeck action list.
function staticIcon(name, color) {
  return frame(`<circle cx="72" cy="72" r="48" fill="${color}" fill-opacity="0.18"/>` + icon(name, 72, 72, 60, color, 2.4), { glow: color });
}

module.exports = { limits, request, button, option, sessions, mode, model, staticIcon, C };
