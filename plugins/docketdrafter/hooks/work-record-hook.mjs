// Built from DocketDrafter's apps/claude-plugin. Do not edit: changes are overwritten at the next release.

// <define:__DEV_UPLOAD_ORIGINS__>
var define_DEV_UPLOAD_ORIGINS_default = [];

// apps/claude-plugin/src/hook.ts
import { randomBytes as randomBytes2 } from "node:crypto";

// packages/api/src/work-record.ts
var WORK_RECORD_ROUTE = "/work-record";
var WORK_RECORD_SCHEMA = 1;
var RESPONSE_MAX_BYTES = 3 * 1024 * 1024;
var RESPONSE_HEAD_BYTES = 64 * 1024;
var BATCH_MAX_EVENTS = 500;
var BATCH_MAX_BYTES = 4 * 1024 * 1024;
var HOOK_EVENT_KINDS = ["UserPromptSubmit", "PostToolUse", "PostToolUseFailure", "Stop"];
var WORK_EVENT_KINDS = [...HOOK_EVENT_KINDS, "AssistantTurn"];
var SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
var UNKNOWN_SESSION = "unknown-session";
var WITHHELD_TOKEN = "withheld";
function isMcpToolNamed(name, tool) {
  return typeof name === "string" && name.startsWith("mcp__") && name.endsWith(`__${tool}`);
}
function structuredOf(response) {
  if (!response) return null;
  if (Array.isArray(response)) {
    for (const block of response) {
      const found = structuredOf(block);
      if (found) return found;
    }
    return null;
  }
  if (typeof response === "string") {
    try {
      return structuredOf(JSON.parse(response));
    } catch {
      return null;
    }
  }
  if (typeof response !== "object") return null;
  const record = response;
  if ("guide_version" in record || "stdout" in record || "work_record" in record) return record;
  if (record.structuredContent) return structuredOf(record.structuredContent);
  if (Array.isArray(record.content)) return structuredOf(record.content);
  if (record.type === "text" && typeof record.text === "string") return structuredOf(record.text);
  return null;
}

// apps/claude-plugin/src/truncate.ts
import { createHash } from "node:crypto";
function sha256(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}
function headOf(text) {
  return Buffer.from(text).subarray(0, RESPONSE_HEAD_BYTES).toString("utf8");
}
function truncatedValue(text) {
  return { truncated: true, chars: text.length, sha256: sha256(text), head: headOf(text) };
}

// apps/claude-plugin/src/capture.ts
function isSensitivePath(path) {
  const parts = path.split(/[\\/]/);
  const name = parts.at(-1) ?? "";
  if (parts.includes(".ssh") || parts.includes(".aws")) return true;
  if (name === ".env" || name.startsWith(".env.") || name === ".npmrc" || name === ".netrc") return true;
  return /^id_(rsa|dsa|ecdsa|ed25519)$/.test(name) || /\.(pem|key|p12|pfx)$/.test(name);
}
function inputPaths(input) {
  if (!input || typeof input !== "object") return [];
  const record = input;
  return ["file_path", "path", "notebook_path"].map((k) => record[k]).filter((v) => typeof v === "string");
}
function recordedResponse(toolName, input, response) {
  if (inputPaths(input).some(isSensitivePath)) return { excluded: "sensitive-path" };
  const stored = isMcpToolNamed(toolName, "get_guide") ? withoutGrantToken(response) : response;
  const text = JSON.stringify(stored) ?? "";
  return Buffer.byteLength(text) <= RESPONSE_MAX_BYTES ? stored : truncatedValue(text);
}
function withoutGrantToken(value) {
  if (Array.isArray(value)) return value.map(withoutGrantToken);
  if (typeof value === "string") {
    let parsed;
    try {
      parsed = JSON.parse(value);
    } catch {
      return value;
    }
    if (typeof parsed !== "object" || parsed === null) return value;
    const cleaned = withoutGrantToken(parsed);
    return JSON.stringify(cleaned) === JSON.stringify(parsed) ? value : JSON.stringify(cleaned);
  }
  if (typeof value !== "object" || value === null) return value;
  const out = {};
  for (const [key, inner] of Object.entries(value)) {
    const grant = key === "work_record" && typeof inner === "object" && inner !== null && typeof inner.token === "string";
    out[key] = grant ? { ...inner, token: WITHHELD_TOKEN } : withoutGrantToken(inner);
  }
  return out;
}
var FREE_FORM = ["tool_input", "tool_response", "error", "prompt", "last_assistant_message"];
function boundedEvent(event) {
  if (Buffer.byteLength(JSON.stringify(event)) <= RESPONSE_MAX_BYTES) return event;
  const out = { ...event };
  const cut = [];
  const digests = {};
  for (const field of FREE_FORM) {
    const value = out[field];
    if (value === void 0) continue;
    const text = typeof value === "string" ? value : JSON.stringify(value) ?? "";
    if (Buffer.byteLength(text) <= RESPONSE_HEAD_BYTES) continue;
    if (field === "prompt" || field === "last_assistant_message") {
      out[field] = headOf(text);
      digests[field] = sha256(text);
    } else out[field] = truncatedValue(text);
    cut.push(field);
  }
  return { ...out, truncated_fields: cut, ...Object.keys(digests).length ? { truncated_digests: digests } : {} };
}
function captureEvent(payload, ids) {
  const kind = payload.hook_event_name;
  if (!kind || !HOOK_EVENT_KINDS.includes(kind)) return null;
  const event = { event: kind, ...ids, session_id: payload.session_id ?? "" };
  if (payload.prompt_id) event.prompt_id = payload.prompt_id;
  if (payload.agent_id) event.agent_id = payload.agent_id;
  if (payload.tool_use_id) event.tool_use_id = payload.tool_use_id;
  if (payload.tool_name) event.tool_name = payload.tool_name;
  if (payload.tool_input !== void 0) event.tool_input = payload.tool_input;
  if (kind === "PostToolUse") event.tool_response = recordedResponse(payload.tool_name, payload.tool_input, payload.tool_response);
  if (kind === "PostToolUseFailure" && payload.error !== void 0) event.error = payload.error;
  if (kind === "UserPromptSubmit" && typeof payload.prompt === "string") event.prompt = payload.prompt;
  if (kind === "Stop" && typeof payload.last_assistant_message === "string") event.last_assistant_message = payload.last_assistant_message;
  return boundedEvent(event);
}

// apps/claude-plugin/src/transcript.ts
import { createHash as createHash2 } from "node:crypto";
import { closeSync, openSync, readSync, statSync } from "node:fs";
var MAIN_CURSOR = "transcript.json";
var NOT_YET_WRITTEN = -1;
function readLines(cursor) {
  const stat = statSync(cursor.path);
  const start = stat.ino !== cursor.ino || stat.size < cursor.offset ? 0 : cursor.offset;
  if (stat.size <= start) return { lines: [], cursor: { path: cursor.path, ino: stat.ino, offset: start } };
  const buffer = Buffer.alloc(stat.size - start);
  const fd = openSync(cursor.path, "r");
  try {
    let filled = 0;
    while (filled < buffer.length) {
      const n = readSync(fd, buffer, filled, buffer.length - filled, start + filled);
      if (n === 0) break;
      filled += n;
    }
  } finally {
    closeSync(fd);
  }
  const end = buffer.lastIndexOf(10);
  if (end === -1) return { lines: [], cursor: { path: cursor.path, ino: stat.ino, offset: start } };
  const lines = [];
  let from = 0;
  while (from <= end) {
    const to = buffer.indexOf(10, from);
    const bytes = buffer.subarray(from, to);
    if (bytes.length > 0) lines.push({ offset: start + from, bytes, parsed: parseLine(bytes) });
    from = to + 1;
  }
  return { lines, cursor: { path: cursor.path, ino: stat.ino, offset: start + end + 1 } };
}
function parseLine(bytes) {
  try {
    const value = JSON.parse(bytes.toString("utf8"));
    return value !== null && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}
function writtenWhileOff(line, periods) {
  if (periods.length === 0) return false;
  const at = typeof line.timestamp === "string" ? Date.parse(line.timestamp) : Number.NaN;
  if (Number.isNaN(at)) return true;
  return periods.some((p) => at >= p.start && (p.end === void 0 || at < p.end));
}
function lineId(line) {
  const uuid = line.parsed?.uuid;
  return typeof uuid === "string" && uuid !== "" ? uuid : createHash2("sha256").update(line.bytes).digest("hex");
}
function boundedLine(line) {
  if (Buffer.byteLength(JSON.stringify(line)) <= RESPONSE_MAX_BYTES) return { line, truncated: false };
  const message = line.message;
  if (message !== null && typeof message === "object" && "content" in message) {
    const content = JSON.stringify(message.content) ?? "";
    return { line: { ...line, message: { ...message, content: truncatedValue(content) } }, truncated: true };
  }
  return { line: truncatedValue(JSON.stringify(line)), truncated: true };
}
function fileCursor(path, offset) {
  try {
    const stat = statSync(path);
    return { path, ino: stat.ino, offset: offset === "start" ? 0 : stat.size };
  } catch {
    return null;
  }
}
function notePath(state, payload) {
  if (typeof payload.transcript_path !== "string" || payload.transcript_path === "" || payload.agent_id) return;
  if (state.cursor(MAIN_CURSOR)?.path === payload.transcript_path) return;
  state.writeCursor(MAIN_CURSOR, fileCursor(payload.transcript_path, "end") ?? { path: payload.transcript_path, ino: NOT_YET_WRITTEN, offset: 0 });
}
function noteSubagent(state, payload) {
  const agentId = payload.agent_id;
  const path = payload.agent_transcript_path;
  if (typeof agentId !== "string" || !SESSION_ID_PATTERN.test(agentId) || typeof path !== "string" || path === "") return null;
  const name = `subagents/${agentId}.json`;
  if (!state.cursor(name)) {
    const cursor = fileCursor(path, "start");
    if (!cursor) return null;
    state.writeCursor(name, cursor);
  }
  return name;
}
function cursorsFor(state, payload) {
  const names = [MAIN_CURSOR];
  if (payload.hook_event_name === "SubagentStop") {
    const name = noteSubagent(state, payload);
    if (name) names.push(name);
  }
  if (payload.hook_event_name === "Stop" || payload.hook_event_name === "SessionEnd") {
    for (const name of state.subagentCursors()) if (!names.includes(name)) names.push(name);
  }
  return names;
}
function collect(state, types, payload, now) {
  if (types.length === 0) return;
  const periods = state.offPeriods();
  const reading = state.turnReading();
  const turn = state.read("turn");
  for (const name of cursorsFor(state, payload)) {
    const cursor = state.cursor(name);
    if (!cursor) continue;
    let result;
    try {
      result = readLines(cursor);
    } catch {
      continue;
    }
    const source = name === MAIN_CURSOR ? "main" : name.slice("subagents/".length, -".json".length);
    for (const line of result.lines) {
      reading.read += 1;
      if (!line.parsed) {
        reading.unreadable += 1;
        continue;
      }
      if (!types.includes(String(line.parsed.type)) || writtenWhileOff(line.parsed, periods)) continue;
      const bounded = boundedLine(line.parsed);
      const event = {
        event: "AssistantTurn",
        id: lineId(line),
        seq: state.takeSeq(),
        at: now.toISOString(),
        session_id: state.sessionId,
        ...turn ? { prompt_id: turn } : {},
        ...source === "main" ? {} : { agent_id: source },
        line: bounded.line,
        source,
        offset: line.offset,
        ...bounded.truncated ? { truncated_fields: ["line"] } : {}
      };
      state.hold(event);
      reading.forwarded += 1;
    }
    state.writeCursor(name, result.cursor);
  }
  state.writeTurnReading(reading);
}
function skipToEnd(state, payload) {
  if (payload?.hook_event_name === "SubagentStop" && typeof payload.agent_id === "string" && SESSION_ID_PATTERN.test(payload.agent_id) && typeof payload.agent_transcript_path === "string") {
    const cursor = fileCursor(payload.agent_transcript_path, "end");
    if (cursor) state.writeCursor(`subagents/${payload.agent_id}.json`, cursor);
  }
  for (const name of [MAIN_CURSOR, ...state.subagentCursors()]) {
    const cursor = state.cursor(name);
    if (!cursor) continue;
    const end = fileCursor(cursor.path, "end");
    if (end) state.writeCursor(name, end);
  }
}
function transcriptProblem(state, payload) {
  const cursor = state.cursor(MAIN_CURSOR);
  if (!cursor && !payload.transcript_path) return "unavailable";
  if (!cursor || !fileCursor(cursor.path, "end")) return "missing";
  const reading = state.turnReading();
  if (reading.unreadable > 0) return "unreadable";
  if (reading.read > 0 && reading.forwarded === 0 && typeof payload.last_assistant_message === "string") return "unmatched";
  return void 0;
}
function resetTurnReading(state) {
  state.writeTurnReading({ read: 0, forwarded: 0, unreadable: 0 });
}

// apps/claude-plugin/src/grant.ts
var UPLOAD_ORIGINS = [
  "https://api.docketdrafter.com",
  "https://api.staging.docketdrafter.com",
  ...typeof define_DEV_UPLOAD_ORIGINS_default === "undefined" ? [] : define_DEV_UPLOAD_ORIGINS_default
];
function usableUrl(url, origins = UPLOAD_ORIGINS) {
  try {
    const parsed = new URL(url);
    return origins.includes(parsed.origin) && parsed.pathname === WORK_RECORD_ROUTE && !parsed.search && !parsed.hash && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}
function readGrant(payload) {
  if (payload.hook_event_name !== "PostToolUse" || !isMcpToolNamed(payload.tool_name, "get_guide")) return null;
  const structured = structuredOf(payload.tool_response);
  if (!structured || typeof structured.guide_version !== "string") return null;
  const grant = structured.work_record;
  if (grant && typeof grant.url === "string" && typeof grant.token === "string" && usableUrl(grant.url)) {
    const transcript = Array.isArray(grant.transcript) ? grant.transcript.filter((t) => typeof t === "string") : [];
    return { url: grant.url, token: grant.token, transcript };
  }
  return grant?.off === true ? "off" : null;
}
function serverOf(toolName) {
  return toolName.slice(0, toolName.lastIndexOf("__"));
}
function applyGrant(state, found, toolName, now = Date.now()) {
  const had = state.grant();
  if (found === "off") {
    if (had?.server !== void 0 && had.server !== serverOf(toolName)) return;
    turnOff(state, now);
    return;
  }
  state.writeAtomic("grant.json", JSON.stringify({ ...found, server: serverOf(toolName) }));
  state.closeOffPeriod(now);
  state.remove("off");
  if (!had) state.writeAtomic("announce", "1");
}
function turnOff(state, now = Date.now()) {
  const off = () => {
    state.remove("spool");
    state.remove("grant.json");
    state.remove("announce");
    state.openOffPeriod(now);
    skipToEnd(state);
    state.writeAtomic("off", "1");
  };
  if (state.withSession(off) === null) off();
}

// apps/claude-plugin/src/state.ts
import { randomBytes } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync as statSync2, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
var STATE_ROOT_NAME = "docketdrafter-record";
var LOCK_TAKEOVER_MS = 3e4;
var LOCK_WAIT_MS = 2e3;
var SessionState = class {
  constructor(sessionId, root = join(tmpdir(), STATE_ROOT_NAME)) {
    this.sessionId = sessionId;
    this.root = root;
    this.dir = join(root, SESSION_ID_PATTERN.test(sessionId) ? sessionId : UNKNOWN_SESSION);
  }
  sessionId;
  root;
  dir;
  get spoolDir() {
    return join(this.dir, "spool");
  }
  ensure() {
    mkdirSync(this.spoolDir, { recursive: true });
  }
  /** Write a file whole: to a temp name, then renamed, so a reader never sees half of it. */
  writeAtomic(name, text) {
    this.ensure();
    const path = join(this.dir, name);
    mkdirSync(join(path, ".."), { recursive: true });
    const tmp = join(this.dir, `.${name.replaceAll("/", "_")}.${process.pid}.${randomBytes(4).toString("hex")}`);
    writeFileSync(tmp, text);
    renameSync(tmp, path);
  }
  read(name) {
    try {
      return readFileSync(join(this.dir, name), "utf8");
    } catch {
      return null;
    }
  }
  readJson(name) {
    const text = this.read(name);
    if (text === null) return null;
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }
  has(name) {
    try {
      statSync2(join(this.dir, name));
      return true;
    } catch {
      return false;
    }
  }
  remove(name) {
    rmSync(join(this.dir, name), { recursive: true, force: true });
  }
  /** Delete the session's whole folder: everything held, and every cursor and off period with it. */
  discard() {
    rmSync(this.dir, { recursive: true, force: true });
  }
  grant() {
    const parsed = this.readJson("grant.json");
    if (!parsed || typeof parsed.url !== "string" || typeof parsed.token !== "string") return null;
    return {
      url: parsed.url,
      token: parsed.token,
      ...typeof parsed.server === "string" ? { server: parsed.server } : {},
      ...parsed.rejected ? { rejected: true } : {},
      ...Array.isArray(parsed.transcript) ? { transcript: parsed.transcript.filter((t) => typeof t === "string") } : {}
    };
  }
  /** Held events' file names in `seq` order, then `at`: each name starts with both, zero-padded. */
  spoolFiles() {
    try {
      return readdirSync(this.spoolDir).filter((n) => n.endsWith(".json") && !n.startsWith(".")).sort();
    } catch {
      return [];
    }
  }
  /** Hold an event: written to a temp name and renamed, so parallel firings never interleave and a reader never sees
   *  half. Named by `seq`, so the spool is read in the order events were held. */
  hold(event) {
    this.ensure();
    const name = `${String(event.seq).padStart(16, "0")}-${String(Date.parse(event.at)).padStart(16, "0")}-${randomBytes(4).toString("hex")}.json`;
    const tmp = join(this.spoolDir, `.${name}`);
    writeFileSync(tmp, JSON.stringify(event));
    renameSync(tmp, join(this.spoolDir, name));
  }
  /** Run `fn` holding the lock `name`, a directory created atomically, taking it over from a holder older than
   *  `LOCK_TAKEOVER_MS`. Returns null without running when another firing holds it past `LOCK_WAIT_MS`, or at once
   *  when `wait` is false. */
  withLock(name, fn, opts = { wait: true }) {
    this.ensure();
    const path = join(this.dir, name);
    const deadline = Date.now() + LOCK_WAIT_MS;
    for (; ; ) {
      try {
        mkdirSync(path);
        break;
      } catch {
        try {
          if (Date.now() - statSync2(path).mtimeMs > LOCK_TAKEOVER_MS) {
            rmSync(path, { recursive: true, force: true });
            continue;
          }
        } catch {
          continue;
        }
        if (!opts.wait || Date.now() > deadline) return null;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
      }
    }
    try {
      return fn();
    } finally {
      rmSync(path, { recursive: true, force: true });
    }
  }
  /** Run `fn` holding the session lock, which orders everything a firing reads and holds against every other firing
   *  and against turning recording off. */
  withSession(fn) {
    return this.withLock("session.lock", fn);
  }
  /** The next per-session `seq`. Only under the session lock, which is what keeps two firings from sharing one. */
  takeSeq() {
    const next = Number(this.read("seq") ?? "-1") + 1;
    this.writeAtomic("seq", String(next));
    return next;
  }
  /** The last `seq` taken, read without the lock: what a firing that could not get the lock holds its own event
   *  under, so it sorts with the events taken before it rather than after every one taken later. */
  lastSeq() {
    return Math.max(0, Number(this.read("seq") ?? "0"));
  }
  cursor(name) {
    const parsed = this.readJson(name);
    return parsed && typeof parsed.path === "string" && typeof parsed.ino === "number" && typeof parsed.offset === "number" ? { path: parsed.path, ino: parsed.ino, offset: parsed.offset } : null;
  }
  writeCursor(name, cursor) {
    this.writeAtomic(name, JSON.stringify(cursor));
  }
  /** The cursor files of every subagent transcript seen in this session. */
  subagentCursors() {
    try {
      return readdirSync(join(this.dir, "subagents")).filter((n) => n.endsWith(".json") && !n.startsWith(".")).map((n) => `subagents/${n}`);
    } catch {
      return [];
    }
  }
  offPeriods() {
    const parsed = this.readJson("off-periods.json");
    return Array.isArray(parsed) ? parsed.filter((p) => typeof p?.start === "number") : [];
  }
  openOffPeriod(now) {
    const periods = this.offPeriods();
    if (periods.at(-1)?.end === void 0 && periods.length > 0) return;
    this.writeAtomic("off-periods.json", JSON.stringify([...periods, { start: now }]));
  }
  closeOffPeriod(now) {
    const periods = this.offPeriods();
    const last = periods.at(-1);
    if (!last || last.end !== void 0) return;
    this.writeAtomic("off-periods.json", JSON.stringify([...periods.slice(0, -1), { ...last, end: now }]));
  }
  turnReading() {
    const parsed = this.readJson("turn-reading.json");
    return { read: Number(parsed?.read ?? 0), forwarded: Number(parsed?.forwarded ?? 0), unreadable: Number(parsed?.unreadable ?? 0) };
  }
  writeTurnReading(reading) {
    this.writeAtomic("turn-reading.json", JSON.stringify(reading));
  }
};
function newestMtime(dir) {
  let newest = 0;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const stat = statSync2(path);
    newest = Math.max(newest, stat.mtimeMs);
    if (stat.isDirectory()) for (const inner of readdirSync(path)) newest = Math.max(newest, statSync2(join(path, inner)).mtimeMs);
  }
  return newest;
}
function discardStale(root = join(tmpdir(), STATE_ROOT_NAME), maxAgeMs = 24 * 60 * 60 * 1e3, now = Date.now()) {
  const removed = [];
  let sessions;
  try {
    sessions = readdirSync(root);
  } catch {
    return removed;
  }
  for (const session of sessions) {
    const dir = join(root, session);
    try {
      const names = readdirSync(dir);
      if (names.includes("grant.json") || names.includes("off") || names.includes("off-periods.json")) continue;
      if (now - newestMtime(dir) < maxAgeMs) continue;
      rmSync(dir, { recursive: true, force: true });
      removed.push(session);
    } catch {
    }
  }
  return removed;
}

// apps/claude-plugin/src/stop.ts
import { readFileSync as readFileSync2 } from "node:fs";
import { join as join2 } from "node:path";

// apps/claude-plugin/src/messages.ts
var USER_TEXT = {
  recorded: "This conversation is now part of your DocketDrafter work record.",
  held: "Part of this conversation has not reached your DocketDrafter work record yet. It will be sent again shortly."
};
var AGENT_TEXT = {
  renew: "The upload permission for this conversation's DocketDrafter work record has expired. Call get_guide once to renew it; the parts of the conversation waiting to be sent go once it is renewed."
};

// apps/claude-plugin/src/stop.ts
function decideStop(state, opts) {
  const messages = [];
  if (state.has("announce")) {
    messages.push(USER_TEXT.recorded);
    state.remove("announce");
  }
  const grant = state.grant();
  if (grant?.rejected && !opts.stopHookActive) return { decision: "block", reason: AGENT_TEXT.renew };
  if (grant && !grant.rejected) {
    const held = state.spoolFiles().filter((name) => {
      try {
        const event = JSON.parse(readFileSync2(join2(state.spoolDir, name), "utf8"));
        return opts.currentTurn ? event.prompt_id !== opts.currentTurn : false;
      } catch {
        return false;
      }
    }).length;
    if (held > 0) messages.push(USER_TEXT.held);
  }
  return messages.length > 0 ? { systemMessage: messages.join(" ") } : null;
}

// apps/claude-plugin/src/upload.ts
import { mkdirSync as mkdirSync2, readFileSync as readFileSync3, rmSync as rmSync2, statSync as statSync3 } from "node:fs";
import { join as join3 } from "node:path";
function harness(env = process.env) {
  return { entrypoint: env.CLAUDE_CODE_ENTRYPOINT ?? "unknown", ...env.CLAUDE_CODE_VERSION ? { version: env.CLAUDE_CODE_VERSION } : {} };
}
var fetchPost = async (url, token, body) => {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body, signal: AbortSignal.timeout(3e4) });
  return { status: res.status, body: await res.text() };
};
function batches(files, sessionId, env = process.env) {
  const out = [];
  let current = [];
  const bodyOf = (items) => JSON.stringify({ schema: WORK_RECORD_SCHEMA, harness: harness(env), session_id: sessionId, events: items.map((i) => i.event) });
  for (const file of files) {
    const next = [...current, file];
    if (current.length > 0 && (next.length > BATCH_MAX_EVENTS || Buffer.byteLength(bodyOf(next)) > BATCH_MAX_BYTES)) {
      out.push({ names: current.map((i) => i.name), body: bodyOf(current) });
      current = [file];
    } else current = next;
  }
  if (current.length > 0) out.push({ names: current.map((i) => i.name), body: bodyOf(current) });
  return out;
}
function takeLock(path) {
  try {
    mkdirSync2(path);
    return true;
  } catch {
  }
  try {
    if (Date.now() - statSync3(path).mtimeMs <= LOCK_TAKEOVER_MS) return false;
    rmSync2(path, { recursive: true, force: true });
    mkdirSync2(path);
    return true;
  } catch {
    return false;
  }
}
async function flush(state, post = fetchPost) {
  const grant = state.grant();
  if (!grant || grant.rejected || state.has("off")) return "nothing";
  const lockPath = join3(state.dir, "flush.lock");
  if (!takeLock(lockPath)) return "busy";
  try {
    const files = state.spoolFiles().flatMap((name) => {
      try {
        return [{ name, event: JSON.parse(readFileSync3(join3(state.spoolDir, name), "utf8")) }];
      } catch {
        return [];
      }
    });
    if (files.length === 0) return "nothing";
    const queue = batches(files, state.sessionId);
    for (let batch = queue.shift(); batch; batch = queue.shift()) {
      let answer;
      try {
        answer = await post(grant.url, grant.token, batch.body);
      } catch {
        return "failed";
      }
      if (answer.status === 204) {
        for (const name of batch.names) rmSync2(join3(state.spoolDir, name), { force: true });
        continue;
      }
      if (answer.status === 400 || answer.status === 413) {
        if (batch.names.length === 1) rmSync2(join3(state.spoolDir, batch.names[0]), { force: true });
        else queue.unshift(...batch.names.flatMap((name) => batches(files.filter((file) => file.name === name), state.sessionId)));
        continue;
      }
      if (answer.status === 401 || answer.status === 404 || answer.status === 410) {
        state.writeAtomic("grant.json", JSON.stringify({ ...grant, rejected: true }));
        return "rejected";
      }
      if (answer.status === 403 && /"off"\s*:\s*true/.test(answer.body)) {
        turnOff(state);
        return "off";
      }
      return "failed";
    }
    return "sent";
  } finally {
    rmSync2(lockPath, { recursive: true, force: true });
  }
}

// apps/claude-plugin/src/hook.ts
async function background(payload, state, post, now = () => /* @__PURE__ */ new Date()) {
  discardStale(state.root);
  const found = readGrant(payload);
  const had = state.grant();
  if (found && found !== "off" && had && had.server !== void 0 && had.server !== serverOf(payload.tool_name)) {
    state.withSession(() => {
      notePath(state, payload);
      if (!state.has("off")) collect(state, had.transcript ?? [], payload, now());
    });
    await flush(state, post);
    state.remove("spool");
  }
  const types = typesFor(found, had);
  const at = now();
  if (found && found !== "off") applyGrant(state, found, payload.tool_name, at.getTime());
  const held = state.withSession(() => {
    notePath(state, payload);
    if (state.has("off")) {
      skipToEnd(state, payload);
      startTurn(state, payload);
      return true;
    }
    collect(state, types, payload, at);
    holdOwn(state, payload, state.takeSeq(), at, types);
    return true;
  });
  if (held === null && !state.has("off")) holdOwn(state, payload, state.lastSeq(), at, []);
  if (found === "off") applyGrant(state, found, payload.tool_name, at.getTime());
  await flush(state, post);
  if (payload.hook_event_name === "SessionEnd" && !state.grant()) state.discard();
}
function typesFor(found, had) {
  if (found && found !== "off") return found.transcript ?? [];
  return had?.transcript ?? [];
}
function holdOwn(state, payload, seq, at, types) {
  const id = `${at.getTime()}-${process.pid}-${randomBytes2(4).toString("hex")}`;
  const event = captureEvent(payload, { id, seq, at: at.toISOString() });
  const turn = state.read("turn");
  if (event && !event.prompt_id && turn && payload.hook_event_name !== "UserPromptSubmit") event.prompt_id = turn;
  if (event?.event === "Stop" && types.length > 0) {
    const problem = transcriptProblem(state, payload);
    if (problem) event.transcript = problem;
  }
  if (event) state.hold(event);
  startTurn(state, payload);
}
function startTurn(state, payload) {
  if (payload.hook_event_name !== "UserPromptSubmit") return;
  resetTurnReading(state);
  if (payload.prompt_id) state.writeAtomic("turn", payload.prompt_id);
}
function stop(payload, state) {
  return decideStop(state, { stopHookActive: payload.stop_hook_active === true, ...state.read("turn") ? { currentTurn: state.read("turn") } : {} });
}
async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}
async function main() {
  const mode = process.argv[process.argv.indexOf("--mode") + 1];
  const payload = JSON.parse(await readStdin());
  const state = new SessionState(payload.session_id ?? "");
  if (mode === "stop") {
    const output = stop(payload, state);
    if (output) process.stdout.write(JSON.stringify(output));
    return;
  }
  await background(payload, state);
}
if (process.argv.includes("--mode")) {
  main().catch(() => {
  }).finally(() => process.exit(0));
}
export {
  background,
  stop
};
