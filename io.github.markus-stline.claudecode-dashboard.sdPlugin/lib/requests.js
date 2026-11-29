// Coda delle richieste di interazione (hook PermissionRequest) e stato delle sessioni.
"use strict";
const path = require("node:path");
const { isDeepStrictEqual } = require("node:util");

const queue = [];          // richieste in attesa; queue[0] è quella mostrata
const sessions = new Map(); // session_id -> { project, state, at }
let shownSince = 0, seq = 0;
let appMode = null;        // ultimo permission_mode ricevuto da una sessione

const DANGER = /\brm\s+(-\S*[rf]|--recursive|--force)|\bsudo\b|\bdoas\b|\bmkfs|\bdd\s+if=|\bgit\s+(push\b.*(--force|-f\b)|reset\s+--hard|clean\s+-\S*f)|\b(curl|wget)\b[^|]*\|\s*(ba|z|fi)?sh\b|\bchmod\s+(-R\s+)?777\b|>\s*\/dev\/sd|\b(shutdown|reboot|poweroff)\b|\bRemove-Item\b[^|;]*-(Recurse|Force)|\b(rmdir|rd|del|erase)\s+\/[sq]\b|\bFormat-Volume\b|\bStop-Computer\b|\bRestart-Computer\b/i;

function describe(tool, input = {}) {
  if (tool === "ExitPlanMode") return String(input.plan || "Approvare il piano?");
  const v = input.command ?? input.file_path ?? input.url ?? input.query ?? input.pattern;
  return String(v ?? JSON.stringify(input));
}

function touch(ev, state) {
  if (ev.permission_mode) appMode = ev.permission_mode;
  if (!ev.session_id) return;
  sessions.set(ev.session_id, { project: path.basename(ev.cwd || "") || "?", state, at: Date.now() });
}

function head() { return queue[0] || null; }

function remove(item, answer) {
  const i = queue.indexOf(item);
  if (i < 0) return;
  queue.splice(i, 1);
  if (i === 0) shownSince = Date.now();
  item.reply(answer);
  const s = sessions.get(item.session);
  if (s && !queue.some((q) => q.session === item.session)) s.state = "working";
}

// reply(null) = nessuna decisione: resta il dialogo a schermo.
function add(ev, reply, ttl) {
  touch(ev, "waiting");
  const tool = ev.tool_name || "?";
  const input = ev.tool_input || {};
  const questions = tool === "AskUserQuestion" && Array.isArray(input.questions) && input.questions.length ? input.questions : null;
  const text = describe(tool, input);
  const item = {
    id: ++seq, session: ev.session_id, project: path.basename(ev.cwd || "") || "?",
    tool, input, text, reply, questions, qIndex: 0, answers: {}, picked: new Set(), page: 0,
    danger: (tool === "Bash" || tool === "PowerShell") && DANGER.test(text),
    suggestions: Array.isArray(ev.permission_suggestions) ? ev.permission_suggestions : [],
    at: Date.now(),
  };
  item.timer = setTimeout(() => remove(item, null), ttl);
  console.log(`richiesta ${item.id}: ${tool}, suggerimenti: ${item.suggestions.map((s) => `${s.type}/${s.behavior || s.mode || "-"}`).join(" ") || "nessuno"}`);
  if (!queue.length) shownSince = Date.now();
  queue.push(item);
  return () => { clearTimeout(item.timer); remove(item, null); };
}

function decide(item, decision) {
  clearTimeout(item.timer);
  remove(item, { hookSpecificOutput: { hookEventName: "PermissionRequest", decision } });
}

// Ignora le pressioni subito dopo che la richiesta mostrata è cambiata.
function armed() { return queue.length > 0 && Date.now() - shownSince > 700; }

function allow() {
  const q = head();
  if (!q || !armed()) return false;
  if (q.questions) {
    if (!q.questions[q.qIndex].multiSelect || !q.picked.size) return false;
    return answer(q, [...q.picked].sort((a, b) => a - b));
  }
  decide(q, { behavior: "allow" });
  return true;
}

function always() {
  const q = head();
  if (!q || !armed() || q.questions) return false;
  const rules = q.suggestions.filter((s) => s.behavior !== "deny" && s.type !== "setMode");
  if (!rules.length) return false;
  decide(q, { behavior: "allow", updatedPermissions: rules });
  return true;
}

function deny() {
  const q = head();
  if (!q || !armed()) return false;
  decide(q, { behavior: "deny", message: "Negato dall'utente tramite Stream Deck." });
  return true;
}

function answer(q, indexes) {
  const question = q.questions[q.qIndex];
  q.answers[question.question] = indexes.map((i) => question.options[i].label).join(", ");
  q.picked.clear();
  q.page = 0;
  if (++q.qIndex < q.questions.length) { shownSince = Date.now(); return true; }
  decide(q, { behavior: "allow", updatedInput: { ...q.input, answers: q.answers } });
  return true;
}

function option(i) {
  const q = head();
  if (!q?.questions || !armed()) return false;
  const question = q.questions[q.qIndex];
  if (!question.options?.[i]) return false;
  if (!question.multiSelect) return answer(q, [i]);
  if (!q.picked.delete(i)) q.picked.add(i);
  return true;
}

function rotate() {
  if (queue.length < 2) return;
  queue.push(queue.shift());
  shownSince = Date.now();
}

// Eventi informativi: aggiornano lo stato e tolgono le richieste già risolte a schermo.
function event(ev) {
  if (ev.permission_mode) appMode = ev.permission_mode;
  const name = ev.hook_event_name;
  const mine = queue.filter((q) => q.session === ev.session_id);
  const drop = (list) => list.forEach((q) => { clearTimeout(q.timer); remove(q, null); });
  if (name === "PostToolUse" || name === "PostToolUseFailure") {
    drop(mine.filter((q) => q.tool === ev.tool_name && (q.questions || isDeepStrictEqual(q.input, ev.tool_input))));
    if (!queue.some((q) => q.session === ev.session_id)) touch(ev, "working");
  } else if (name === "UserPromptSubmit") { drop(mine); touch(ev, "working"); }
  else if (name === "Stop") { drop(mine); touch(ev, "done"); }
  else if (name === "SessionStart") touch(ev, "idle");
  else if (name === "SessionEnd") { drop(mine); sessions.delete(ev.session_id); }
  else if (name === "Notification") {
    if (["permission_prompt", "elicitation_dialog", "agent_needs_input"].includes(ev.notification_type)) touch(ev, "waiting");
    else if (ev.notification_type === "idle_prompt") touch(ev, "done");
  }
}

function counts() {
  const c = { working: 0, waiting: 0, done: 0, idle: 0, last: null };
  for (const [id, s] of sessions) {
    if (Date.now() - s.at > 6 * 3600_000) { sessions.delete(id); continue; }
    c[s.state]++;
    if (s.state === "waiting" || (s.state === "done" && c.last?.state !== "waiting")) c.last = s;
  }
  return c;
}

function acknowledge() {
  for (const s of sessions.values()) if (s.state !== "working") s.state = "idle";
}

module.exports = { appMode: () => appMode, queue, sessions, head, add, allow, always, deny, option, rotate, event, counts, acknowledge, armed };
