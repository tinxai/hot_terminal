/**
 * Builds assets/demo.mp4 and assets/demo.gif: a scripted walk through taki.
 * Every card is drawn by the real renderers (src/adapters/pi/render.ts) with sample data, so the picture is what Pi shows,
 * but the model calls are not live. Needs rsvg-convert and ffmpeg. Run: npx tsx scripts/make-demo.ts
 */
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { spansFor, toPlain } from "../src/core/actions.ts";
import { clearSwap, highlightCard, NUM, paint, setSwap, tagCard } from "../src/adapters/pi/render.ts";
import { type Overlay, render, svgFromLines, theme } from "./lib.ts";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "assets");
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), "taki-demo-"));
const COLS = 92;
const ROWS = 30;

const pill = (bg: number, fg: number, text: string) => `\x1b[48;5;${bg}m\x1b[38;5;${fg}m\x1b[1m ${text} \x1b[0m`;
const head = pill(238, 75, "TAKI");
const dim = (s: string) => `\x1b[38;5;244m${s}\x1b[0m`;
const mute = (s: string) => `\x1b[38;5;250m${s}\x1b[0m`;
const cap = (s: string) => `\x1b[1m\x1b[38;5;214m${s}\x1b[0m`;
const rule = dim("─".repeat(COLS - 2));

const badges = {
	none: `${head} ${pill(238, 250, "○ NO SESSION")} ${dim("/tag <what to do> to pick one")}`,
	three: `${head} ${pill(22, 114, "● LISTENING")} ${mute("3 sessions: my-app, api, docs")} ${dim("· ask once, all three answer")}`,
	one: `${head} ${pill(22, 114, "● LISTENING")} ${mute("claude · my-app")} ${dim("· type to ask about it")}`,
	work: (what: string) => `${head} ${pill(238, 214, `◌ ${what}`)} ${mute("claude · my-app")}`,
};

interface Frame {
	lines: string[];
	dur: number;
	images?: Overlay[];
	/** Also save this frame as a still in assets/ (used by the README). */
	still?: string;
}
const frames: Frame[] = [];

function screen(caption: string, body: string[], badge: string, input: string, cursor = true): string[] {
	const room = ROWS - 5;
	const shown = body.slice(-room);
	const pad = Array(room - shown.length).fill("");
	const typed = `${theme.fg("accent", "› ")}${input}${cursor ? "\x1b[7m \x1b[27m" : ""}`;
	return [cap(` ${caption}`), ...pad, ...shown, badge, rule, typed, rule];
}

function type(caption: string, body: string[], badge: string, text: string, step = 2, dt = 0.07) {
	for (let i = 0; i <= text.length; i += step) frames.push({ lines: screen(caption, body, badge, text.slice(0, i)), dur: dt });
	frames.push({ lines: screen(caption, body, badge, text), dur: 0.5 });
}

// ----- sample content (same data as the README images) -----

const picker = (ticked: boolean[], sel: number): string[] => {
	const rows = [
		["claude", "my-app", "2m ago", "The fix is in auth.ts; tests pass."],
		["codex", "api", "9m ago", "Added the /orders route and a migration."],
		["claude", "docs", "14m ago", "README now explains the install steps."],
		["pi", "scratch", "3h ago", "Prompt caching reuses the unchanged start."],
	];
	const inner = COLS - 6;
	const body = [
		`\x1b[1m taki · add sessions \x1b[0m${dim(" ↑↓ move · Space tick · Enter add · Esc close")}`,
		`${theme.fg("accent", "filter ›")}`,
		"",
		...rows.map((r, i) => {
			const text = `${ticked[i] ? "[x]" : "[ ]"} ${i < 3 ? theme.fg("success", "●") : theme.fg("dim", "○")} ${r[0]!.padEnd(6)} ${r[1]!.padEnd(10)} ${r[2]!.padEnd(8)} ${r[3]}`;
			return i === sel ? theme.bg("selectedBg", theme.bold(`▸ ${text}`)) : `  ${text}`;
		}),
	];
	const box = (x: string) => `${theme.fg("accent", "│")} ${x}`;
	return [theme.fg("accent", `┌${"─".repeat(inner)}┐`), ...body.map(box), theme.fg("accent", `└${"─".repeat(inner)}┘`)];
};

const summary = [
	dim("── taki · 3 sessions: my-app, api, docs ──"),
	`${theme.fg("accent", "›")} ${mute("summarize each in one line")}`,
	"",
	`**Session 1 (my-app):** fixed the login bug; tests pass.`.replace(/\*\*/g, "\x1b[1m").replace(":\x1b[1m", ":\x1b[22m") + "",
	`\x1b[1mSession 2 (api):\x1b[22m added the /orders route and a migration; not deployed yet.`,
	`\x1b[1mSession 3 (docs):\x1b[22m rewrote the install steps; links still unchecked.`,
];

const passage1 =
	"Prompt caching saves money. The cache stores the static prefix of your prompt, so the model does not re-read it. Keep the prefix stable: system prompt first, user turn last. A cache miss is billed at the full input price.";
const plain1 = toPlain(passage1);
const g1 = [
	{ label: "Cache", meaning: "the saved copy of the prompt start", terms: ["Prompt caching", "cache"], color: 0 },
	{ label: "Prefix", meaning: "the unchanged beginning of the prompt", terms: ["static prefix", "prefix", "system prompt"], color: 1 },
	{ label: "Cost", meaning: "what you pay for input tokens", terms: ["saves money", "full input price"], color: 2 },
];
const src = { agent: "claude" as const, cwd: "/work/my-app", id: "x", snippet: "" };
const card1 = render(highlightCard({ instruction: "highlight the keywords in the latest answer", source: src, plain: plain1, groups: g1, spans: spansFor(plain1, g1) }, theme), COLS);

const passage2 = "The cache is still warm, so the second call is fast. A longer prefix means a bigger cache. Latency drops while the price stays low.";
const plain2 = toPlain(passage2);
const g2 = [
	{ label: "Cache", meaning: "same idea as before", terms: ["cache"], color: 0 },
	{ label: "Prefix", meaning: "same idea as before", terms: ["prefix"], color: 1 },
	{ label: "Latency", meaning: "new idea: how fast it answers", terms: ["fast", "Latency"], color: 3 },
];
const card2 = render(highlightCard({ instruction: "highlight the keywords again", source: src, plain: plain2, groups: g2, spans: spansFor(plain2, g2) }, theme), COLS);

const evidence = render(
	tagCard(
		{
			source: { ...src, snippet: "Fixed the login bug and all tests pass…" },
			tags: [
				{
					kind: "conclusion",
					label: "Fixed",
					why: "The agent says the login bug is fixed and the tests pass.",
					preview: "Fixed the login bug and all tests pass…",
					evidence: ["✎ src/auth.ts", "$ npm test → Tests: 12 passed, 0 failed"],
					missing: "that the linter was run",
				},
				{ kind: "problem", label: "Watch out", why: "Old sessions stay valid until they expire.", preview: "Existing tokens are not revoked…" },
			],
		},
		theme,
	),
	COLS,
);

// tag card with two tags that each have a box: the tag and its box share a color (① blue, ② orange), both boxes on one picture
const shotTags = render(
	tagCard(
		{
			source: { ...src, snippet: "I changed the login form so a wrong password now shows a red message…" },
			tags: [
				{
					kind: "result",
					label: "Password error message",
					why: "States the change: a wrong password now shows a red message under the field.",
					preview: "I changed the login form so a wrong password now shows a red message…",
					evidence: ["✎ src/Login.tsx"],
					color: 0,
				},
				{ kind: "info", label: "Link unchanged", why: "States the Forgot password link was not modified.", preview: "I did not touch the Forgot password link.", color: 1 },
			],
		},
		theme,
	),
	COLS,
);
const legend = (items: [number, string][]) => items.map(([c, note]) => `   ▣ ${paint(c, ` ${NUM[c]} `)} ${theme.fg("muted", note)}`);
const shotLegend = legend([[0, "Red password field and invalid-password message"], [1, "Forgot password link below the button"]]);

// highlight card: phrases of one idea share a color in the text, and the same color marks where the idea is in the picture
const passage3 = "A wrong password now shows a red message. The tests pass, 12 of 12. I did not touch the Forgot password link.";
const plain3 = toPlain(passage3);
const g3 = [
	{ label: "Password error", meaning: "a wrong password shows a message", terms: ["wrong password", "red message"], color: 0 },
	{ label: "Tests pass", meaning: "nothing else broke", terms: ["The tests pass", "12 of 12"], color: 1 },
	{ label: "Forgot password", meaning: "the link is unchanged", terms: ["Forgot password link"], color: 2 },
];
const hlShot = render(highlightCard({ instruction: "highlight the keywords", source: src, plain: plain3, groups: g3, spans: spansFor(plain3, g3) }, theme), COLS);
const hlLegend = legend([[0, "Red password field and invalid-password message"], [2, "Forgot password link below the button"]]);
const SHOT_ROWS = 14;

// ----- the script -----

const C1 = "1 · Read several sessions at once";
const C2 = "2 · Same idea, same color, in every request";
const C3 = "3 · A tag that points at its evidence";
const C4 = "4 · Boxes on the screenshot, same color as the tag or the highlighted text";
const C5 = "5 · Install the screenshot feature";

// ----- story: the answer in Claude Code is hard to follow, so the reader opens Pi next to it -----

const ccPill = pill(166, 232, "CLAUDE CODE");
const ccBadge = `${ccPill} ${mute("my-app")} ${dim("· pane 1")}`;
const wrap = (text: string, width: number): string[] => {
	const out: string[] = [];
	let line = "";
	for (const w of text.split(" ")) {
		if ((line + " " + w).trim().length > width) {
			out.push(line);
			line = w;
		} else line = (line + " " + w).trim();
	}
	return line ? [...out, line] : out;
};
const orange = (s: string) => `\x1b[38;5;208m${s}\x1b[0m`;
const ccAnswer = [
	`${orange("●")} ${mute("Read(src/client.ts)")}`,
	"",
	...wrap(passage1, COLS - 8).map((l, i) => (i === 0 ? `${orange("●")} ${l}` : `  ${l}`)),
	"",
	...wrap("The prefix must stay byte-identical or the TTL resets, so put volatile fields after the breakpoint.", COLS - 8).map((l, i) => (i === 0 ? `${orange("●")} ${l}` : `  ${l}`)),
];
const ccScreen = (caption: string, body: string[], input: string, cursor = true): string[] => {
	const room = ROWS - 5;
	const shown = body.slice(-room);
	const pad = Array(room - shown.length).fill("");
	const typed = `${orange("> ")}${input}${cursor ? "\x1b[7m \x1b[27m" : ""}`;
	return [cap(` ${caption}`), ...pad, ...shown, ccBadge, rule, typed, rule];
};
const CS1 = "Claude Code gives a long answer full of jargon…";
const CS2 = "…and it is hard to follow. Open Pi in the next pane.";
const CS3 = "Pi + taki read that answer. Tag each paragraph by what it is:";
const tagStory = render(
	tagCard(
		{
			source: { ...src, snippet: "Prompt caching saves money. The cache stores the static prefix…" },
			tags: [
				{ kind: "conclusion", label: "Why it matters", why: "Caching saves money because the model does not re-read the start of your prompt.", preview: "Prompt caching saves money. The cache stores the static prefix…" },
				{ kind: "steps", label: "What to do", why: "Keep the start of the prompt the same every time: instructions first, the user's message last.", preview: "Keep the prefix stable: system prompt first, user turn last." },
				{ kind: "problem", label: "Watch out", why: "If the start changes, the saved copy is not used and you pay the full price ('cache miss').", preview: "A cache miss is billed at the full input price." },
			],
		},
		theme,
	),
	COLS,
);
frames.push({ lines: ccScreen(CS1, ccAnswer.slice(0, 2), ""), dur: 1.2 });
frames.push({ lines: ccScreen(CS1, ccAnswer, ""), dur: 3.5 });
{
	const q = "wait, what is a prefix? what is a cache miss?";
	for (let i = 0; i <= q.length; i += 3) frames.push({ lines: ccScreen(CS2, ccAnswer, q.slice(0, i)), dur: 0.06 });
	frames.push({ lines: ccScreen(CS2, ccAnswer, q, false), dur: 2.2 });
}
frames.push({ lines: screen(CS3, [], badges.one, ""), dur: 1.4 });
type(CS3, [], badges.one, "/tag", 1, 0.1);
frames.push({ lines: screen(CS3, [], badges.work("TAGGING"), ""), dur: 0.8 });
frames.push({ lines: screen(CS3, tagStory, badges.one, ""), dur: 6 });

// ----- K and L: rewrite a sentence in place, by click or by selection -----

const pK = toPlain(
	"Prompt caching stores a reusable static prefix of a prompt so it does not need to be processed from scratch each time. A cache hit occurs when a new request begins with the same cached prefix, reducing latency and cost. The cached data remains available only for a limited TTL (time to live) before it expires.",
);
const gK = [
	{ label: "Cache", meaning: "the saved copy of the prompt start", terms: ["Prompt caching", "cache hit", "cached prefix"], color: 0 },
	{ label: "Prefix", meaning: "the unchanged beginning of the prompt", terms: ["static prefix"], color: 1 },
	{ label: "Time", meaning: "how long the copy is kept", terms: ["TTL (time to live)"], color: 3 },
];
const sK = spansFor(pK, gK);
const cardK = () => render(highlightCard({ instruction: "highlight the hard terms", source: src, plain: pK, groups: gK, spans: sK }, theme, () => {}), COLS);
const sent = (needle: string): [number, number] => {
	const a = pK.indexOf(needle);
	return [a, a + needle.length];
};
const plainFrom = frames.length;
const K1 = "Hard to read?  Click a colored phrase: its sentence is rewritten right there";
const L1 = "Any other text: select it, press Option+A (Alt+A). Same rewrite, in place";
const hint = (txt: string) => ["", `   ${theme.fg("accent", "☛")} ${theme.fg("muted", txt)}`];

type(K1, [], badges.one, "highlight the hard terms", 3, 0.05);
frames.push({ lines: screen(K1, [], badges.work("HIGHLIGHT"), ""), dur: 0.8 });
frames.push({ lines: screen(K1, [...cardK(), ...hint("click “TTL (time to live)”")], badges.one, ""), dur: 3.8 });
{
	const orig = "The cached data remains available only for a limited TTL (time to live) before it expires.";
	const [a, b] = sent(orig);
	setSwap(pK, { start: a, end: b, original: orig, text: orig, state: "busy", note: "" });
	frames.push({ lines: screen(K1, [...cardK(), ...hint("model is rewriting that sentence…")], badges.work("PLAIN"), ""), dur: 1.2 });
	setSwap(pK, { start: a, end: b, original: orig, text: "The cached data remains available only for a limited amount of time before it expires.", state: "same", note: "" });
	frames.push({ lines: screen(K1, [...cardK(), ...hint("same sentence, no jargon · ✓ = a second check says the meaning is kept · click it to undo")], badges.one, ""), dur: 6 });
	clearSwap(pK, a);
}

// L: a selection of any text (shown inverted), then the result in place
{
	const picked = "A cache hit occurs when a new request begins with the same cached prefix, reducing latency and cost.";
	const [a, b] = sent(picked);
	const wrapAt = (text: string, w: number) => {
		const out: string[] = [];
		let line = "";
		for (const word of text.split(" ")) {
			if ((line + " " + word).trim().length > w) (out.push(line), (line = word));
			else line = (line + " " + word).trim();
		}
		return line ? [...out, line] : out;
	};
	const rows: string[] = [];
	{
		let cursor = 0;
		for (const l of wrapAt(pK, COLS - 6)) {
			const start = pK.indexOf(l, cursor);
			cursor = start + l.length;
			const lo = Math.max(a, start) - start;
			const hi = Math.min(b, start + l.length) - start;
			rows.push("  " + (hi > lo ? l.slice(0, lo) + "\x1b[48;5;24m\x1b[38;5;255m" + l.slice(lo, hi) + "\x1b[0m" + l.slice(hi) : l));
		}
	}
	const answer = [theme.fg("dim", "── Pi's own answer, or any text on screen ──"), ...rows];
	type(L1, [], badges.one, "", 1, 0.1);
	frames.push({ lines: screen(L1, [...answer, ...hint("drag the mouse over any passage (Pi copies it as you let go)")], badges.one, ""), dur: 3.6 });
	frames.push({ lines: screen(L1, [...answer, ...hint("now press Option+A  (Alt+A on Linux)")], badges.work("PLAIN"), ""), dur: 1.6 });
	setSwap(pK, { start: a, end: b, original: picked, text: picked, state: "busy", note: "" });
	frames.push({ lines: screen(L1, [...cardK(), ...hint("rewriting the selection…")], badges.work("PLAIN"), ""), dur: 1 });
	setSwap(pK, { start: a, end: b, original: picked, text: "When a new request starts with the same saved beginning, the answer comes back faster and cheaper.", state: "same", note: "" });
	frames.push({ lines: screen(L1, [...cardK(), ...hint("the selected sentence is replaced in place · ✓ meaning kept · click it to undo")], badges.one, ""), dur: 6.5 });
	clearSwap(pK, a);
}
const plainTo = frames.length;

frames.push({ lines: screen(C1, [], badges.none, ""), dur: 1.4 });
type(C1, [], badges.none, "/tag add");
const tick = [[false, false, false, false, 0], [true, false, false, false, 0], [true, false, false, false, 1], [true, true, false, false, 1], [true, true, false, false, 2], [true, true, true, false, 2]] as const;
for (const t of tick) frames.push({ lines: [cap(` ${C1}`), ...Array(2).fill(""), ...picker([...t.slice(0, 4)] as boolean[], t[4]), ...Array(ROWS - 3 - 11).fill("")], dur: 0.8 });
frames.push({ lines: screen(C1, [], badges.three, ""), dur: 1 });
type(C1, [], badges.three, "summarize each in one line", 3, 0.06);
frames.push({ lines: screen(C1, summary, badges.work("3 SESSIONS"), ""), dur: 0.8 });
frames.push({ lines: screen(C1, summary, badges.three, ""), dur: 3.6 });

type(C2, [], badges.one, "highlight the keywords in the latest answer", 4, 0.05);
frames.push({ lines: screen(C2, [], badges.work("HIGHLIGHT"), ""), dur: 0.8 });
frames.push({ lines: screen(C2, card1, badges.one, ""), dur: 3.2 });
type(C2, card1, badges.one, "highlight the keywords again", 4, 0.05);
frames.push({ lines: screen(C2, card1, badges.work("HIGHLIGHT"), ""), dur: 0.8 });
frames.push({ lines: screen(C2, [...card1, ...card2], badges.one, ""), dur: 5 });

type(C3, [], badges.one, "/tag", 1, 0.1);
frames.push({ lines: screen(C3, [], badges.work("TAGGING"), ""), dur: 0.8 });
frames.push({ lines: screen(C3, evidence, badges.one, ""), dur: 5.5 });

type(C4, [], badges.one, "/tag", 1, 0.1);
frames.push({ lines: screen(C4, [], badges.work("TAGGING"), ""), dur: 0.8 });
{
	const body = [...shotTags, ...shotLegend, ...Array(SHOT_ROWS).fill("")];
	const lines = screen(C4, body, badges.one, "");
	const start = lines.indexOf(shotLegend[1]!) + 1;
	frames.push({ lines, dur: 7, still: "demo-boxes-tag.png", images: [{ file: path.join(OUT, "image-evidence.png"), row: start, col: 5, widthCols: 52 }] });
}
type(C4, [], badges.one, "highlight the keywords", 3, 0.06);
frames.push({ lines: screen(C4, [], badges.work("HIGHLIGHT"), ""), dur: 0.8 });
{
	const body = [...hlShot, ...hlLegend, ...Array(SHOT_ROWS).fill("")];
	const lines = screen(C4, body, badges.one, "");
	const start = lines.indexOf(hlLegend[1]!) + 1;
	frames.push({ lines, dur: 7, still: "demo-boxes-highlight.png", images: [{ file: path.join(OUT, "image-highlight.png"), row: start, col: 5, widthCols: 52 }] });
}

// install card: instructions only, no invented output
const bold = (s: string) => `\x1b[1m${s}\x1b[22m`;
const install = [
	bold("  Already have taki? Update and reload:"),
	"",
	`    ${theme.fg("accent", "$")} cd taki && git pull && npm install`,
	`    ${theme.fg("accent", "pi")}  /reload`,
	"",
	bold("  Then try it:"),
	"",
	`    ${theme.fg("accent", "pi")}  /tag        ${dim("on a session whose answer follows a screenshot")}`,
	"",
	bold("  Needs:"),
	`    ${theme.fg("muted", "· a model in Pi that accepts images")}`,
	`    ${theme.fg("muted", "· Herdr, Kitty, Ghostty, WezTerm or iTerm2 for the real picture")}`,
	`    ${theme.fg("muted", "  (anywhere else taki draws a text version)")}`,
	"",
	dim("  github.com/tinxai/taki"),
];
frames.push({ lines: [cap(` ${C5}`), "", ...install], dur: 8 });

// ----- render -----

const list: string[] = [];
frames.forEach((f, i) => {
	const lines = f.lines.slice(0, ROWS);
	while (lines.length < ROWS) lines.push("");
	const svg = path.join(WORK, `f${String(i).padStart(4, "0")}.svg`);
	const png = svg.replace(/svg$/, "png");
	fs.writeFileSync(svg, svgFromLines(lines, { cols: COLS, title: "taki demo", images: f.images }));
	execFileSync("rsvg-convert", ["-w", "1280", "-o", png, svg]);
	if (f.still) fs.copyFileSync(png, path.join(OUT, f.still));
	list.push(`file '${png}'`, `duration ${f.dur}`);
});
list.push(`file '${path.join(WORK, `f${String(frames.length - 1).padStart(4, "0")}.png`)}'`); // concat needs the last file repeated
fs.writeFileSync(path.join(WORK, "list.txt"), list.join("\n"));
const mp4 = path.join(OUT, "demo.mp4");
const gif = path.join(OUT, "demo.gif");
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", path.join(WORK, "list.txt"), "-vf", "fps=20,scale=1280:-2,format=yuv420p", "-c:v", "libx264", "-crf", "20", "-movflags", "+faststart", mp4]);
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", mp4, "-vf", "fps=10,scale=900:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=bayer:bayer_scale=4", gif]);
// a short clip of just the two rewrite scenes, for the README sections K and L
{
	const part = frames.slice(plainFrom, plainTo);
	const lines: string[] = [];
	part.forEach((f, i) => {
		const idx = plainFrom + i;
		const png = path.join(WORK, `f${String(idx).padStart(4, "0")}.png`);
		lines.push(`file '${png}'`, `duration ${f.dur}`);
	});
	lines.push(`file '${path.join(WORK, `f${String(plainTo - 1).padStart(4, "0")}.png`)}'`);
	fs.writeFileSync(path.join(WORK, "plain.txt"), lines.join("\n"));
	const pm = path.join(OUT, "demo-plain.mp4");
	const pg = path.join(OUT, "demo-plain.gif");
	execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", path.join(WORK, "plain.txt"), "-vf", "fps=20,scale=1280:-2,format=yuv420p", "-c:v", "libx264", "-crf", "20", "-movflags", "+faststart", pm]);
	execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", pm, "-vf", "fps=10,scale=900:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=bayer:bayer_scale=4", pg]);
	console.log(`plain clip: ${part.reduce((a, f) => a + f.dur, 0).toFixed(1)}s`);
}
const kb = (f: string) => `${Math.round(fs.statSync(f).size / 1024)} KB`;
console.log(`frames=${frames.length} seconds=${frames.reduce((a, f) => a + f.dur, 0).toFixed(1)} mp4=${kb(mp4)} gif=${kb(gif)}`);
fs.rmSync(WORK, { recursive: true, force: true });
