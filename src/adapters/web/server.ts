/**
 * HoT in a browser: list the chats on this machine, search them, highlight / tag / explain them.
 * Listens on 127.0.0.1 only, and every request needs the random token printed at start.
 */
import { execFile } from "node:child_process";
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as http from "node:http";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { highlightText, plainSentence, runFreeform, runMulti, sentenceRange, tagText, toPlain } from "../../core/actions.ts";
import { explainLine, findCode, touchedFiles } from "../../core/code.ts";
import { addTerms, loadMemory, saveMemory } from "../../core/memory.ts";
import { readSteps } from "../../core/steps.ts";
import { listSessions, readMessages } from "../../core/transcripts.ts";
import type { Complete, Msg, Session } from "../../core/types.ts";
import { claudeComplete } from "./models.ts";

const SESSIONS_LISTED = 200;
const MESSAGES_SHOWN = 40;
const HITS_PER_SESSION = 3;
const ALL_JARGON = "every jargon or technical term";

export const sessionKey = (s: Session) => crypto.createHash("sha1").update(s.path).digest("hex").slice(0, 16);
export const messageKey = (m: Msg) => crypto.createHash("sha1").update(`${m.role}\n${m.ts ?? ""}\n${m.text}`).digest("hex").slice(0, 16);

/** Tags Claude Code and Codex wrap around commands and notices; they say nothing in a one-line title. */
const oneLine = (text: string) => text.replace(/<([a-z][\w-]*)[^>]*>[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

export function titleOf(msgs: Msg[]): string {
	for (const role of ["user", "assistant"] as const)
		for (let i = msgs.length - 1; i >= 0; i--) {
			const t = msgs[i]!.role === role ? oneLine(msgs[i]!.text) : "";
			if (t) return t.slice(0, 90);
		}
	return "(no text)";
}

export interface Hit {
	key: string; // message
	role: Msg["role"];
	before: string;
	match: string;
	after: string;
}

/** Plain, case-insensitive search; newest messages first. */
export function searchMessages(msgs: Msg[], query: string, limit = HITS_PER_SESSION): Hit[] {
	const q = query.toLowerCase();
	const hits: Hit[] = [];
	for (let i = msgs.length - 1; i >= 0 && hits.length < limit; i--) {
		const plain = toPlain(msgs[i]!.text);
		const at = plain.toLowerCase().indexOf(q);
		if (at < 0) continue;
		const flat = (s: string) => s.replace(/\s+/g, " ");
		hits.push({ key: messageKey(msgs[i]!), role: msgs[i]!.role, before: flat(plain.slice(Math.max(0, at - 50), at)), match: plain.slice(at, at + q.length), after: flat(plain.slice(at + q.length, at + q.length + 70)) });
	}
	return hits;
}

export interface ServerOptions {
	complete: Complete;
	token: string;
	home?: string;
	memoryFile?: string;
}

export function createServer(opts: ServerOptions): http.Server {
	const page = fs.readFileSync(new URL("./page.html", import.meta.url), "utf8");
	const known = new Map<string, Session>();
	const cache = new Map<string, { mtimeMs: number; msgs: Msg[] }>();

	const sessions = () => {
		const list = listSessions({ home: opts.home, limit: SESSIONS_LISTED });
		for (const s of list) known.set(sessionKey(s), s);
		return list;
	};
	// the browser only ever names a session by its key: it cannot ask for a path
	const session = (key: unknown): Session => {
		if (!known.size) sessions();
		const s = known.get(String(key));
		if (!s) throw new Error("Unknown chat. Reload the page.");
		return s;
	};
	const messages = (s: Session): Msg[] => {
		const mtimeMs = fs.statSync(s.path).mtimeMs;
		const hit = cache.get(s.path);
		if (hit?.mtimeMs === mtimeMs) return hit.msgs;
		const msgs = readMessages(s);
		cache.set(s.path, { mtimeMs, msgs });
		return msgs;
	};
	const message = (s: Session, key: unknown) => {
		const msgs = messages(s);
		const m = msgs.find((x) => messageKey(x) === String(key));
		if (!m) throw new Error("That message is no longer in the chat. Reload it.");
		return { m, msgs };
	};
	const info = (s: Session) => ({ key: sessionKey(s), agent: s.agent, cwd: s.cwd, project: path.basename(s.cwd) || s.cwd, mtimeMs: s.mtimeMs });

	const api: Record<string, (body: any) => Promise<unknown> | unknown> = {
		sessions: () =>
			sessions().map((s) => {
				// titles only need the end of the file
				let msgs = readMessages(s, { bytes: 128 * 1024 });
				if (!msgs.some((m) => m.role === "user")) msgs = messages(s);
				return { ...info(s), title: titleOf(msgs) };
			}),
		session: (b) => {
			const s = session(b.session);
			return { ...info(s), messages: messages(s).slice(-MESSAGES_SHOWN).map((m) => ({ key: messageKey(m), role: m.role, ts: m.ts, text: m.text })) };
		},
		search: (b) => {
			const q = String(b.query ?? "").trim();
			if (q.length < 2) return [];
			return sessions().flatMap((s) => {
				const msgs = messages(s);
				const hits = searchMessages(msgs, q);
				return hits.length ? [{ ...info(s), title: titleOf(msgs), hits }] : [];
			});
		},
		highlight: async (b) => {
			const s = session(b.session);
			const { m } = message(s, b.message);
			const memory = loadMemory(opts.memoryFile);
			const h = await highlightText(opts.complete, m.text, String(b.instruction || "the hard terms and the main points"), { memory, sessionId: s.id });
			saveMemory(memory, opts.memoryFile);
			return { groups: h.groups };
		},
		tag: async (b) => {
			const s = session(b.session);
			const { m, msgs } = message(s, b.message);
			// the tool calls on file belong to the latest turn, so only the latest answer gets evidence
			const latest = [...msgs].reverse().find((x) => x.role === "assistant") === m;
			const memory = loadMemory(opts.memoryFile);
			const { tags, terms } = await tagText(opts.complete, m.text, { steps: latest ? readSteps(s) : [], glossary: memory.glossary });
			addTerms(memory, terms);
			saveMemory(memory, opts.memoryFile);
			return { tags };
		},
		plain: async (b) => {
			const { m } = message(session(b.session), b.message);
			// positions are inside one paragraph, list item or cell, as the page shows it
			const text = String(b.text ?? "").slice(0, 20_000);
			const start = Number(b.start);
			const end = Number(b.end);
			if (!(Number.isInteger(start) && Number.isInteger(end) && start >= 0 && end > start && end <= text.length)) throw new Error("Nothing selected");
			// a clicked phrase: rewrite its sentence. A selection: rewrite exactly what was selected.
			const [a, z] = b.selected ? [start, end] : sentenceRange(text, start);
			const term = b.selected ? ALL_JARGON : text.slice(start, end);
			return { start: a, end: z, ...(await plainSentence(opts.complete, toPlain(m.text), term, text.slice(a, z))) };
		},
		ask: async (b) => {
			const picked: Session[] = (Array.isArray(b.sessions) ? b.sessions.slice(0, 5) : []).map(session);
			const question = String(b.question ?? "").trim();
			if (!picked.length || !question) throw new Error("Open a chat and type a question");
			const memory = loadMemory(opts.memoryFile);
			const answer =
				picked.length === 1
					? await runFreeform(opts.complete, messages(picked[0]!), question, { glossary: memory.glossary })
					: await runMulti(opts.complete, picked.map((s) => ({ label: `${s.agent} · ${path.basename(s.cwd)}`, msgs: messages(s) })), question, { glossary: memory.glossary });
			addTerms(memory, answer.terms);
			saveMemory(memory, opts.memoryFile);
			return { text: answer.text };
		},
		code: async (b) => {
			const s = session(b.session);
			const request = String(b.request ?? "").trim();
			if (!request) throw new Error("Say which code you want explained");
			return findCode(opts.complete, request, s.cwd, touchedFiles(s));
		},
		line: async (b) => ({ text: await explainLine(opts.complete, b.code, Number(b.line), String(b.request ?? "")) }),
	};

	return http.createServer(async (req, res) => {
		const send = (status: number, type: string, body: string) => {
			res.writeHead(status, {
				"content-type": `${type}; charset=utf-8`,
				"cache-control": "no-store",
				"referrer-policy": "no-referrer",
				"x-content-type-options": "nosniff",
				"content-security-policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'",
			});
			res.end(body);
		};
		// a web page on another site must not reach this server, even by pointing a domain name at 127.0.0.1
		if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host ?? "")) return send(403, "text/plain", "forbidden");
		const url = new URL(req.url ?? "/", "http://localhost");
		if (req.method === "GET" && url.pathname === "/") {
			return url.searchParams.get("t") === opts.token ? send(200, "text/html", page) : send(403, "text/plain", "Open the full address printed in your terminal.");
		}
		const name = url.pathname.replace(/^\/api\//, "");
		const fn = req.method === "POST" && Object.hasOwn(api, name) ? api[name] : undefined;
		if (!fn) return send(404, "text/plain", "not found");
		if (req.headers["x-hot-token"] !== opts.token) return send(403, "text/plain", "forbidden");
		try {
			let raw = "";
			for await (const chunk of req.setEncoding("utf8")) {
				raw += chunk;
				if (raw.length > 200_000) throw new Error("Request too large");
			}
			send(200, "application/json", JSON.stringify(await fn(raw ? JSON.parse(raw) : {})));
		} catch (e: any) {
			send(400, "application/json", JSON.stringify({ error: String(e?.message ?? e) }));
		}
	});
}

function main() {
	const arg = (name: string) => {
		const i = process.argv.indexOf(`--${name}`);
		return i > 0 ? process.argv[i + 1] : undefined;
	};
	const token = crypto.randomBytes(16).toString("hex");
	const model = arg("model") ?? "haiku";
	const server = createServer({ complete: claudeComplete(model), token });
	server.on("error", (e) => {
		console.error(`HoT web could not start: ${e.message}`);
		process.exit(1);
	});
	server.listen(Number(arg("port") ?? 4477), "127.0.0.1", () => {
		const { port } = server.address() as { port: number };
		const url = `http://127.0.0.1:${port}/?t=${token}`;
		console.log(`HoT web (model: ${model}, through your Claude Code login)\n\n  ${url}\n\nCtrl+C to stop.`);
		if (!process.argv.includes("--no-open")) execFile(process.platform === "darwin" ? "open" : "xdg-open", [url], () => {});
	});
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
