#!/usr/bin/env node
/**
 * Send a request to the Pi pane that runs HoT. Used by the Claude Code skill (and anything else that can run a command).
 * Usage: hot-send.mjs [--agent claude|codex] "what to do with the recent chat"
 * The session is the calling agent's own, found by the id the agent puts in the environment;
 * without it, the newest-modified transcript of that agent.
 */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { stripTypeScriptTypes } from "node:module";

// Node refuses to run .ts files inside node_modules (an npm install), so strip the types here. That file imports only Node built-ins.
const source = fs.readFileSync(new URL("../src/core/transcripts.ts", import.meta.url), "utf8");
const { listSessions } = await import(`data:text/javascript,${encodeURIComponent(stripTypeScriptTypes(source))}`);

const args = process.argv.slice(2);
let agent = "claude";
const words = [];
for (let i = 0; i < args.length; i++) {
	if (args[i] === "--agent") agent = args[++i];
	else words.push(args[i]);
}
const instruction = words.join(" ").trim();

const ownId = agent === "codex" ? process.env.CODEX_THREAD_ID : process.env.CLAUDE_CODE_SESSION_ID;
const sessions = listSessions({ limit: ownId ? 200 : 1, agents: [agent] });
const session = sessions.find((x) => x.id === ownId) ?? sessions[0];
if (!session) {
	console.error(`HoT: no ${agent} session found`);
	process.exit(1);
}

const dir = path.join(os.homedir(), ".hot");
const inbox = path.join(dir, "inbox");
fs.mkdirSync(inbox, { recursive: true });
const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`;
const tmp = path.join(dir, `.${name}.tmp`);
fs.writeFileSync(tmp, JSON.stringify({ instruction, session, createdAt: Date.now() }));
fs.renameSync(tmp, path.join(inbox, name)); // atomic: Pi never sees a half-written file

let alive = false;
try {
	const pi = JSON.parse(fs.readFileSync(path.join(dir, "pi.json"), "utf8"));
	process.kill(pi.pid, 0);
	alive = true;
} catch {}

console.log(alive ? `Sent to Pi: "${instruction || "tag"}" (${session.agent} · ${path.basename(session.cwd)}). The result appears in the Pi pane.` : `Request saved, but no Pi pane running HoT was found. Install HoT (pi install git:github.com/tinxai/hot_terminal), start pi, and it will pick this up.`);
