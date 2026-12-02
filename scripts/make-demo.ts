/**
 * Builds the README clips (one GIF per feature, with red callouts) and the full video assets/demo.mp4.
 * Every card is drawn by the real renderers (src/adapters/pi/render.ts) with sample data, so the picture is what Pi shows,
 * but the model calls are not live. Needs rsvg-convert and ffmpeg. Run: npm run demo
 */
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { spansFor, toPlain } from "../src/core/actions.ts";
import { clearSwap, codeCard, highlightCard, NUM, paint, setNote, setSwap, tagCard } from "../src/adapters/pi/render.ts";
import { type Mark, type Overlay, render, svgFromLines, theme } from "./lib.ts";

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "assets");
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), "taki-demo-"));
const COLS = 92;

// ---------- screen pieces ----------

const pill = (bg: number, fg: number, text: string) => `\x1b[48;5;${bg}m\x1b[38;5;${fg}m\x1b[1m ${text} \x1b[0m`;
const head = pill(238, 75, "TAKI");
const dim = (s: string) => `\x1b[38;5;244m${s}\x1b[0m`;
const mute = (s: string) => `\x1b[38;5;250m${s}\x1b[0m`;
const orange = (s: string) => `\x1b[38;5;208m${s}\x1b[0m`;
const cap = (s: string) => `\x1b[1m\x1b[38;5;214m${s}\x1b[0m`;
const rule = dim("─".repeat(COLS - 2));

const listening = `${head} ${pill(22, 114, "● LISTENING")} ${mute("claude · my-app")}`;
const three = `${head} ${pill(22, 114, "● LISTENING")} ${mute("3 sessions: my-app, api, docs")}`;
const working = (what: string) => `${head} ${pill(238, 214, `◌ ${what}`)} ${mute("claude · my-app")}`;
const claude = `${pill(166, 232, "CLAUDE CODE")} ${mute("my-app")}`;

interface Frame {
	lines: string[];
	dur: number;
	marks?: Mark[];
	keys?: string[];
	images?: Overlay[];
}

/** One clip: a caption, then frames of a terminal with a status line and an input box at the bottom. */
class Clip {
	readonly frames: Frame[] = [];
	readonly name: string;
	caption: string;
	/** Terminal height: just enough for what this clip shows. */
	readonly rows: number;
	constructor(name: string, caption: string, rows: number) {
		this.name = name;
		this.caption = caption;
		this.rows = rows;
	}
	screen(body: string[], badge = listening, input = "", cursor = true, prompt = theme.fg("accent", "› ")): string[] {
		const room = this.rows - 5;
		const shown = body.slice(-room);
		return [cap(` ${this.caption}`), ...Array(room - shown.length).fill(""), ...shown, badge, rule, `${prompt}${input}${cursor ? "\x1b[7m \x1b[27m" : ""}`, rule];
	}
	hold(lines: string[], dur: number, extra: Omit<Frame, "lines" | "dur"> = {}) {
		this.frames.push({ lines, dur, ...extra });
	}
	/** Type a command, then point at it. */
	type(body: string[], text: string, label: string, badge = listening) {
		for (let i = 0; i <= text.length; i += 2) this.hold(this.screen(body, badge, text.slice(0, i)), 0.07);
		this.hold(this.screen(body, badge, text), 2.4, { marks: [{ find: `› ${text}`, label }] });
	}
}

const wrap = (text: string, width: number): string[] => {
	const out: string[] = [];
	let line = "";
	for (const word of text.split(" ")) {
		if ((line + " " + word).trim().length > width) {
			out.push(line);
			line = word;
		} else line = (line + " " + word).trim();
	}
	return line ? [...out, line] : out;
};

function picker(title: string, ticks: boolean[] | undefined, sel: number): string[] {
	const rows = [
		["claude", "my-app", "2m ago", "Prompt caching saves money. The cache…"],
		["codex", "api", "9m ago", "Added the /orders route and a migration."],
		["claude", "docs", "14m ago", "README now explains the install steps."],
	];
	const body = [
		`\x1b[1m ${title} \x1b[0m`,
		"",
		...rows.map((r, i) => {
			const box = ticks ? (ticks[i] ? "[x] " : "[ ] ") : "";
			const text = `${box}${r[0]!.padEnd(7)} ${r[1]!.padEnd(8)} ${r[2]!.padEnd(8)} ${r[3]}`;
			return i === sel ? theme.bg("selectedBg", theme.bold(`▸ ${text}`)) : `  ${text}`;
		}),
	];
	const side = theme.fg("accent", "│");
	return [theme.fg("accent", `┌${"─".repeat(COLS - 6)}┐`), ...body.map((x) => `${side} ${x}`), theme.fg("accent", `└${"─".repeat(COLS - 6)}┘`)];
}

// ---------- sample content ----------

const src = { agent: "claude" as const, cwd: "/work/my-app", id: "x", snippet: "" };
const text = toPlain(
	"Prompt caching stores a reusable static prefix of a prompt so it does not need to be processed from scratch each time. A cache hit occurs when a new request begins with the same cached prefix, reducing latency and cost. The cached data remains available only for a limited TTL (time to live) before it expires.",
);
const groups = [
	{ label: "Cache", meaning: "the saved copy of the prompt start", terms: ["Prompt caching", "cache hit", "cached prefix"], color: 0 },
	{ label: "Prefix", meaning: "the unchanged beginning of the prompt", terms: ["static prefix"], color: 1 },
	{ label: "Time", meaning: "how long the copy is kept", terms: ["TTL (time to live)"], color: 3 },
];
const highlight = () => render(highlightCard({ instruction: "highlight the hard terms", source: src, plain: text, groups, spans: spansFor(text, groups) }, theme), COLS);

const tags = render(
	tagCard(
		{
			source: { ...src, snippet: "Prompt caching stores a reusable static prefix…" },
			tags: [
				{ kind: "conclusion", label: "What it is", why: "The start of your prompt is saved so the model does not read it again.", preview: "Prompt caching stores a reusable static prefix…" },
				{ kind: "result", label: "Why it matters", why: "When a request starts the same way, you answer faster and pay less.", preview: "A cache hit occurs when a new request…" },
				{ kind: "problem", label: "Watch out", why: "The saved copy is thrown away after a while.", preview: "The cached data remains available only…" },
			],
		},
		theme,
	),
	COLS,
);

const evidence = render(
	tagCard(
		{
			source: { ...src, snippet: "Fixed the login bug and all tests pass…" },
			tags: [
				{ kind: "conclusion", label: "Fixed", why: "The agent says the login bug is fixed and the tests pass.", preview: "Fixed the login bug and all tests pass…", evidence: ["✎ src/auth.ts", "$ npm test → Tests: 12 passed, 0 failed"], missing: "that the linter was run" },
			],
		},
		theme,
	),
	COLS,
);

// ---------- the clips ----------

const sentence = (s: string): [number, number] => [text.indexOf(s), text.indexOf(s) + s.length];
const rewrite = (original: string, shown: string, state: "busy" | "same") => {
	const [start, end] = sentence(original);
	setSwap(text, { start, end, original, text: shown, state, note: "" });
};
const TTL = "The cached data remains available only for a limited TTL (time to live) before it expires.";
const HIT = "A cache hit occurs when a new request begins with the same cached prefix, reducing latency and cost.";

// ask: the agent finished a long job; ask about it in your own words
const ask = new Clip("ask", "Claude Code finished a long job. What happened?", 17);
{
	const work = [
		...["Read(src/auth.ts)", "Update(src/auth.ts)", "Update(src/session.ts)", "Bash(npm test)  ⎿ 12 passed", "Bash(npm run migrate)  ⎿ error: no DATABASE_URL"].map((t) => `${orange("●")} ${mute(t)}`),
		"",
		...wrap("Refactored token refresh to rotate on each use and moved session state server side. The migration did not run because DATABASE_URL is unset; existing sessions remain valid until expiry unless revoked.", COLS - 8).map((l, i) => (i === 0 ? `${orange("●")} ${l}` : `  ${l}`)),
	];
	ask.hold(ask.screen(work, claude, "", true, orange("> ")), 3.6, { marks: [{ find: "● Read(src/auth.ts)", to: "unless revoked.", label: "A lot happened" }] });
	ask.caption = "Ask taki in the pane next to it";
	ask.type([], "what did it change, and what must I do?", "1 · Ask in your own words");
	ask.hold(ask.screen([], working("ASKING")), 0.8);
	const reply = [
		dim("── taki · claude · my-app ──"),
		"\x1b[1mChanged:\x1b[22m login tokens are now replaced every time they are used.",
		"\x1b[1mNot done:\x1b[22m the database update did not run.",
		"\x1b[1mYou must:\x1b[22m set DATABASE_URL, run it again, and decide whether to sign old users out.",
		"",
	];
	ask.hold(ask.screen(reply), 5, { marks: [{ find: "Changed:", to: "sign old users out.", label: "2 · A short, plain answer" }] });
}

const tag = new Clip("tag", "Tags: what is each paragraph?", 16);
tag.type([], "/tax", "1 · Type /tax");
tag.hold([cap(` ${tag.caption}`), ...Array(2).fill(""), ...picker("taki · pick a session", undefined, 0)], 2.8, { marks: [{ find: "▸ claude", to: "▸ claude", label: "2 · Pick your agent's session" }] });
tag.hold(tag.screen([], working("TAGGING")), 0.8);
tag.hold(tag.screen(tags), 3.2, { marks: [{ find: " ✓ WHAT IT IS ", label: "3 · A label per paragraph" }] });
tag.hold(tag.screen(tags), 3.2, { marks: [{ find: "↳ The start of your prompt", to: "↳ The start of your prompt", label: "and why, in plain words" }] });

const hl = new Clip("highlight", "Highlight: same color = same idea", 18);
hl.type([], "/tax highlight the hard terms", "1 · Say what to mark");
hl.hold(hl.screen([], working("HIGHLIGHT")), 0.8);
hl.hold(hl.screen(highlight()), 3.2, { marks: [{ find: "① Cache", to: "④ Time", label: "2 · One color per idea" }] });
hl.hold(hl.screen(highlight()), 3.6, { marks: [{ find: "Prompt caching" }, { find: "cache hit" }, { find: "cached prefix", label: "3 · Three wordings, one idea" }] });

const click = new Clip("plain-click", "Plain words: click a colored phrase", 18);
click.hold(click.screen(highlight()), 3, { marks: [{ find: "TTL (time to live) ", label: "1 · Click what you don't get" }] });
rewrite(TTL, TTL, "busy");
click.hold(click.screen(highlight(), working("PLAIN")), 1.4, { marks: [{ find: "The cached data", to: "before it expires.", label: "2 · The model rewrites this sentence" }] });
rewrite(TTL, "The cached data is kept only for a limited time before it is thrown away.", "same");
click.hold(click.screen(highlight()), 3.8, { marks: [{ find: "The cached data is kept", to: "thrown away. ✓", label: "3 · Replaced right there" }] });
click.hold(click.screen(highlight()), 3, { marks: [{ find: "✓", label: "meaning checked · click to undo" }] });
clearSwap(text, sentence(TTL)[0]);

const select = new Clip("plain-select", "Plain words: select anything, press Option+A", 20);
{
	const [a, b] = sentence(HIT);
	let cursor = 0;
	const rows = wrap(text, COLS - 6).map((l) => {
		const start = text.indexOf(l, cursor);
		cursor = start + l.length;
		const lo = Math.max(a, start) - start;
		const hi = Math.min(b, start + l.length) - start;
		return "  " + (hi > lo ? `${l.slice(0, lo)}\x1b[48;5;24m\x1b[38;5;255m${l.slice(lo, hi)}\x1b[0m${l.slice(hi)}` : l);
	});
	const answer = [dim("── an answer on screen ──"), ...rows, "", ""];
	select.hold(select.screen(answer), 3, { marks: [{ find: "A cache hit", to: "latency and cost.", label: "1 · Drag the mouse over it" }] });
	select.hold(select.screen(answer), 2.2, { keys: ["⌥ Option", "A"] });
	rewrite(HIT, "When a new request starts with the same saved beginning, the answer comes back faster and cheaper.", "same");
	select.hold(select.screen(highlight()), 4.5, { marks: [{ find: "When a new request", to: "cheaper. ✓", label: "2 · Plain words, in place" }] });
	clearSwap(text, a);
}

const ev = new Clip("evidence", "Evidence: did it really do that?", 16);
ev.type([], "/tax", "1 · Tag the answer");
ev.hold(ev.screen([], working("TAGGING")), 0.8);
ev.hold(ev.screen(evidence), 3.6, { marks: [{ find: "✎ src/auth.ts", to: "$ npm test", label: "2 · The tool calls behind the claim" }] });
ev.hold(ev.screen(evidence), 3.6, { marks: [{ find: "⚠ no step shows", to: "⚠ no step shows", label: "3 · What nothing shows" }] });

const shot = new Clip("screenshot", "Screenshots: boxes in the same color as the text", 29);
{
	const passage = "A wrong password now shows a red message. The tests pass, 12 of 12. I did not touch the Forgot password link.";
	const plain = toPlain(passage);
	const g = [
		{ label: "Password error", meaning: "a wrong password shows a message", terms: ["wrong password", "red message"], color: 0 },
		{ label: "Tests pass", meaning: "nothing else broke", terms: ["The tests pass", "12 of 12"], color: 1 },
		{ label: "Forgot password", meaning: "the link is unchanged", terms: ["Forgot password link"], color: 2 },
	];
	const card = render(highlightCard({ instruction: "highlight the keywords", source: src, plain, groups: g, spans: spansFor(plain, g) }, theme), COLS);
	const legend = ([[0, "Red password field and invalid-password message"], [2, "Forgot password link below the button"]] as const).map(([c, note]) => `   ▣ ${paint(c, ` ${NUM[c]} `)} ${theme.fg("muted", note)}`);
	const IMG_ROWS = 11;
	const lines = shot.screen([...card, ...legend, ...Array(IMG_ROWS).fill("")]);
	const row = lines.indexOf(legend[1]!) + 1;
	const images = [{ file: path.join(OUT, "image-highlight.png"), row, col: 5, widthCols: 42 }];
	shot.hold(lines, 3.2, { images, marks: [{ find: "① Password error", to: "③ Forgot password", label: "1 · Ideas and their colors" }] });
	shot.hold(lines, 4, { images, marks: [{ area: { row, col: 5, rows: IMG_ROWS, cols: 42 }, label: "2 · Same colors on the picture" }] });
	const big = shot.screen([...legend, "", ...Array(21).fill("")]);
	const bigRow = big.indexOf(legend[1]!) + 2;
	shot.hold(big, 4.5, { images: [{ file: path.join(OUT, "image-highlight.png"), row: bigRow, col: 6, widthCols: 80 }] });
}

const many = new Clip("sessions", "Several agents at once", 15);
many.type([], "/tax add", "1 · Add sessions");
for (const [ticks, sel] of [[[true, false, false], 1], [[true, true, false], 2], [[true, true, true], 2]] as const)
	many.hold([cap(` ${many.caption}`), ...Array(2).fill(""), ...picker("taki · add sessions · Space tick · Enter add", [...ticks], sel)], 1.1, { marks: [{ find: "[x] claude", label: "2 · Space ticks each one" }] });
many.type([], "summarize each in one line", "3 · Ask once", three);
const summary = [
	dim("── taki · 3 sessions ──"),
	"\x1b[1mSession 1 (my-app):\x1b[22m explained prompt caching; nothing changed in the code.",
	"\x1b[1mSession 2 (api):\x1b[22m added the /orders route and a migration; not deployed yet.",
	"\x1b[1mSession 3 (docs):\x1b[22m rewrote the install steps; links still unchecked.",
	"",
];
many.hold(many.screen(summary, three), 4.5, { marks: [{ find: "Session 1", to: "links still unchecked.", label: "One line per agent" }] });

const code = new Clip("code", "AI wrote code you do not get? Ask which part does what", 22);
{
	const result = {
		file: "src/Login.tsx",
		start: 28,
		lines: [
			'<form onSubmit={handleSubmit}>',
			'  {error && <p role="alert">{error}</p>}',
			'  <button type="submit"',
			'    disabled={sending}>',
			'    {sending ? "Signing in…" : "Sign in"}',
			'  </button>',
			'</form>',
		],
		groups: [
			{ label: "Send the form", meaning: "pressing the button sends email and password", lines: [28, 30] },
			{ label: "No double click", meaning: "the button is locked while sending", lines: [31, 32] },
			{ label: "Show errors", meaning: "a message appears if the login fails", lines: [29] },
		],
		sent: ["src/Login.tsx"],
	};
	const card = () => render(codeCard({ instruction: "explain the code that makes the Sign in button", code: result, source: src }, theme, () => {}), COLS);
	code.type([], "/tax explain the code that makes the Sign in button", "1 · Say what you are looking for");
	code.hold(code.screen([], working("READING CODE")), 0.9);
	code.hold(code.screen(card()), 3.4, { marks: [{ find: "① Send the form", to: "③ Show errors", label: "2 · One color per purpose" }] });
	code.hold(code.screen(card()), 3.6, { marks: [{ find: "disabled={sending}", label: "3 · Click a line you do not get" }] });
	setNote(result, 31, "While this is true the button is greyed out, so it cannot be pressed twice.");
	code.hold(code.screen(card()), 4.2, { marks: [{ find: "↳ While this is true", to: "pressed twice.", label: "4 · Explained under the line" }] });
}

// ---------- render ----------

const clips = [ask, code, tag, hl, click, select, ev, shot, many];
const full: string[] = [];
const ffmpeg = (...args: string[]) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args]);
const concat = (list: string[], out: string) => {
	const file = path.join(WORK, `${path.basename(out)}.txt`);
	fs.writeFileSync(file, [...list, list.at(-2)!].join("\n")); // the concat demuxer needs the last file repeated
	ffmpeg("-f", "concat", "-safe", "0", "-i", file, "-vf", "fps=20,scale=1280:-2,format=yuv420p", "-c:v", "libx264", "-crf", "20", "-movflags", "+faststart", out);
};

for (const clip of clips) {
	const list: string[] = [];
	clip.frames.forEach((f, i) => {
		const lines = [...f.lines];
		while (lines.length < clip.rows) lines.push("");
		const svg = path.join(WORK, `${clip.name}-${String(i).padStart(3, "0")}.svg`);
		const png = svg.replace(/svg$/, "png");
		fs.writeFileSync(svg, svgFromLines(lines, { cols: COLS, title: "taki", images: f.images, marks: f.marks, keys: f.keys }));
		execFileSync("rsvg-convert", ["-w", "1280", "-o", png, svg]);
		list.push(`file '${png}'`, `duration ${f.dur}`);
	});
	const mp4 = path.join(WORK, `${clip.name}.mp4`);
	concat(list, mp4);
	const padded = path.join(WORK, `${clip.name}-padded.mp4`);
	ffmpeg("-i", mp4, "-vf", "scale=1280:960:force_original_aspect_ratio=decrease,pad=1280:960:(ow-iw)/2:(oh-ih)/2:color=0x0e0f12,format=yuv420p", "-c:v", "libx264", "-crf", "20", padded);
	full.push(`file '${padded}'`);
	const gif = path.join(OUT, `${clip.name}.gif`);
	ffmpeg("-i", mp4, "-vf", "fps=10,scale=900:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=4", gif);
	console.log(`${clip.name}: ${clip.frames.reduce((a, f) => a + f.dur, 0).toFixed(1)}s, ${Math.round(fs.statSync(gif).size / 1024)} KB`);
}
fs.writeFileSync(path.join(WORK, "full.txt"), full.join("\n"));
ffmpeg("-f", "concat", "-safe", "0", "-i", path.join(WORK, "full.txt"), "-c", "copy", "-movflags", "+faststart", path.join(OUT, "demo.mp4"));
fs.rmSync(WORK, { recursive: true, force: true });
