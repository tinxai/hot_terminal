#!/usr/bin/env node
/**
 * Send a request to the Pi pane that runs taki. Used by the Claude Code skill (and anything else that can run a command).
 * Usage: taki-send.mjs [--agent claude|codex] "what to do with the recent chat"
 * The session is the calling agent's own: the newest-modified transcript of that agent (it was just written to).
 */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { listSessions } from "../src/core/transcripts.ts";

const args = process.argv.slice(2);
let agent = "claude";
const words = [];
for (let i = 0; i < args.length; i++) {
	if (args[i] === "--agent") agent = args[++i];
	else words.push(args[i]);
}
const instruction = words.join(" ").trim();

const [session] = listSessions({ limit: 1, agents: [agent] });
if (!session) {
	console.error(`taki: no ${agent} session found`);
	process.exit(1);
}

const dir = path.join(os.homedir(), ".taki");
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

console.log(alive ? `Sent to Pi: "${instruction || "tag"}" (${session.agent} · ${path.basename(session.cwd)}). The result appears in the Pi pane.` : `Request saved, but no Pi pane running taki was found. Start one (pi -e <taki>/src/adapters/pi/extension.ts) and it will pick this up.`);
