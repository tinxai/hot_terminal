<p align="center"><img src="assets/logo.svg" alt="HoT: highlight, tag, explain" width="520"></p>

<p align="center">
  <b>Make your coding agent's answers easy to read, and explain jargon right where it appears.</b>
</p>

<p align="center">
  <a href="https://pi.dev/packages/pi-hot"><b>Pi package</b></a> ·
  <a href="https://www.npmjs.com/package/pi-hot">npm</a> ·
  <code>pi install npm:pi-hot</code> ·
  <a href="#or-use-hot-in-your-browser"><b>Web version</b></a>
</p>

<p align="center"><img src="assets/flow.svg" alt="Your agent writes its session file; HoT reads it in a Pi pane beside it" width="900"></p>

HoT is a [Pi](https://pi.dev) extension. It reads the chat of **Claude Code, Codex or Pi** (read-only) and shows a colored, plain-language view of it in a pane next to your agent.

<p align="center"><sub><a href="assets/demo.mp4">Full video (mp4)</a> · sample data, scripted model calls</sub></p>

## Install

Needs Node.js 22.19+, [Pi](https://pi.dev) 1.7+ and a model signed in inside Pi (no extra API key).

```bash
pi install npm:pi-hot     # now every `pi` has /hot
```

## Or use HoT in your browser

New: the same actions on a web page that runs on your machine. **No Pi needed.**

```bash
git clone https://github.com/tinxai/hot_terminal && cd hot_terminal
npm install
npm run web          # opens the page; Ctrl+C stops it
```

Needs Node.js 22.19+ and the `claude` command (Claude Code) signed in.

<p align="center"><img src="assets/web-home.jpg" alt="Start page: your Claude Code, Codex and Pi chats on the left, a question box in the middle" width="900"></p>

<p align="center"><img src="assets/web-chat.jpg" alt="A chat with colored highlights and one note per idea on the right" width="900"></p>

<p align="center"><sub>Sample data, scripted highlight</sub></p>

- **Search** all your chats, then open one at the matching message.
- **Highlight** or **Tag** any message. Notes appear on the right.
- **Click** a colored phrase, or select text and press **Plain words**, to rewrite it in place.
- **Ask** about a chat, or tick up to 5 and ask them together.
- **Explain code**: say which code you mean, then click a line.

The page is served on `127.0.0.1` only, behind a random token. Model calls go through your `claude` login and count against your account (Haiku by default; `npm run web -- --model sonnet` to change). Search covers the 200 newest chats and the last 4 MB of each; an opened chat shows its last 40 messages. Highlights and notes are gone after a reload, and screenshot boxes are only in the Pi version. This is not in the npm package release yet, so run it from a clone.

## Use it in Pi

Put your agent on the left and `pi` on the right.

<p align="center"><img src="assets/steps.svg" alt="1 /hot pick your chat, 2 highlight hard words, 3 click a phrase or select text, get plain words" width="900"></p>

## What you get

### You ask a question about your agent's chat

Type it in your own words in the HoT pane. HoT reads the chat and answers shortly.

<p align="center"><img src="assets/ask.gif" alt="Claude Code finishes a long job; you ask HoT what changed and get a short plain answer" width="820"></p>

### HoT explains the code your agent wrote

AI wrote code you cannot follow? Ask for the part you care about, for example `/hot explain the code that makes the Sign in button`. HoT finds it in what the agent edited (or in the project folder), colors the lines by what they are for, and explains a line when you click it.

<p align="center"><img src="assets/code.gif" alt="Ask for the code behind a button; lines are colored by purpose and explained on click" width="820"></p>

- The code shown is copied from your file. The model only picks the lines and writes the explanations, so check that it picked the right part.
- The files listed under the card are sent to your model. `.env`, key and credential files are never read.
- It explains code. It does not judge it or look for bugs.

### HoT rewrites a sentence without its jargon

You hit a word you do not know. Instead of a definition to read somewhere else, HoT **rewrites the sentence itself without that word**, keeping its meaning, and shows it in the same place.

<p align="center"><img src="assets/plain.svg" alt="Before: a sentence with TTL. After clicking: the same sentence in plain words" width="840"></p>

**Way 1: click** a highlighted phrase.

<p align="center"><img src="assets/plain-click.gif" alt="Click a highlighted phrase; its sentence is rewritten in place" width="820"></p>

**Way 2: select** any text, then press **Option+A** (Mac) or **Alt+A**. Use it for words the highlight did not pick.

<p align="center"><img src="assets/plain-select.gif" alt="Select any text and press Option+A" width="820"></p>

- `✓` = a second model call agrees the meaning is kept. `⚠` = it may not be.
- Click the new sentence to get the original back.
- HoT can only redraw its own highlight card. For text elsewhere on screen, the plain version appears as a new card below.

### HoT labels each paragraph of an answer

<p align="center"><img src="assets/tag.gif" alt="Type /hot, pick a session, each paragraph gets a label" width="820"></p>

### HoT colors the phrases that share one idea

Different words for one idea get one color, and keep it the next time you ask.

<p align="center"><img src="assets/highlight.gif" alt="Highlight the hard terms; one color per idea" width="820"></p>

### HoT shows the tool calls behind a claim

Under a claim, the agent's real tool calls. `⚠` is the model's guess at what no step shows.

<p align="center"><img src="assets/evidence.gif" alt="Tool calls shown under a tag" width="820"></p>

### HoT boxes your agent's screenshot in matching colors

If the agent saw a screenshot, HoT boxes where each idea shows up. Needs a model that accepts images. The boxes are the model's guess, so check them.

<p align="center"><img src="assets/screenshot.gif" alt="Boxes on a screenshot in the colors of the highlighted ideas" width="820"></p>

### You ask several agents one question

You add sessions once with `/hot add`, then every question goes to all of them.

<p align="center"><img src="assets/sessions.gif" alt="Add several sessions and ask once" width="820"></p>

### Claude Code and Codex send requests to HoT

You stay in your agent and say *"use HoT to highlight your last answer"*. The result appears in the Pi pane.

```bash
/hot skills           # type this in Pi: installs the skill into Claude Code and Codex
```

Then open `pi` in another pane, type `/hot` once and start a new agent session. Codex may ask you to approve the command, because it writes outside your project. Asked this way, HoT reads the chat as it was before your request, and tags show no tool evidence.

## Commands

| Command | Does |
|---|---|
| `/hot` | pick a session and tag its latest answer |
| `/hot explain the code that ...` | find that code, color it, explain it |
| `/hot <wish>` | do it on the remembered session (highlight, explain, translate, ...) |
| `/hot pick` · `/hot here <wish>` | switch session · use this Pi chat |
| `/hot add` · `/hot drop` · `/hot solo` | read up to 5 sessions at once (Space ticks) |
| `/hot all <wish>` | ask all of them |
| `/hot plain [phrase]` | plain version without using the mouse |
| `/hot terms` · `/hot know <term>` · `/hot forget <term>` | words already explained to you |
| `/hot off` · `/hot on` | stop / start sending plain typing to HoT |
| `/hot auto` | automatic tags on Pi's own answers, on/off |

## Good to know

- Plain typing goes to HoT only after you use `/hot` in that Pi, and requests from agents go to the Pi where you used `/hot` last.
- Each action calls the model Pi is using, so it counts against your account. A rewrite is two calls. Pi's own answers are tagged automatically (`/hot auto` turns that off).
- Click and select need Pi's default fullscreen mode.
- HoT sees the last 10 messages of a session (4 each with several sessions), long ones cut.
- Nothing is sent back into your agent.
- A rewrite or a `✓` can be wrong.

<details>
<summary><b>Options, troubleshooting</b></summary>

**Options** (environment variables)

| Variable | Does |
|---|---|
| `HOT_MODEL="provider/id"` | use another (cheaper) model |
| `HOT_IMAGES=0` | draw screenshots as text |
| `PI_IMAGE_PROTOCOL=kitty` or `iterm2` | force real images |
| `HOT_DEBUG=1` | log to `/tmp/hot.log` |

**Troubleshooting**

- No `/hot` in Pi: run `pi list`; it should show the HoT folder.
- Option+A does nothing: select text first, and keep the input box empty.
- No screenshot shown: the model must accept images; only the 3 newest PNG/JPEG of the latest turn are used.
- Update: `pi update --extensions`, then `/reload` in Pi.

**Files:** memory in `~/.hot/memory.json`, annotated pictures in `~/.hot/img/` (never deleted by HoT).

**Tested on** macOS, Pi 1.7.0, Herdr inside WezTerm. Clicks and selection were tested with simulated mouse input. The skill was triggered by one sentence in Claude Code and in Codex (non-interactive runs). Not tested: images in other terminals.

**Develop:** clone the repo, `npm install`, `pi install "$PWD"`, then `npm test` · `npm run typecheck` · `npm run demo` (needs `rsvg-convert` and `ffmpeg`).

</details>

## Cite and credits

```bibtex
@software{nguyen2026hot,
  author  = {Nguyen, Tin},
  title   = {HoT: tag, highlight and explain your coding agent's chat},
  year    = {2026},
  version = {0.4.0},
  url     = {https://github.com/tinxai/hot_terminal}
}
```

- Coloring phrases of one meaning: [Highlighted Chain of Thought (HoT)](https://highlightedchainofthought.github.io/).
- Click a term to rewrite its sentence: suggested by a professor.
- Built on [Pi](https://pi.dev); runs well in [Herdr](https://herdr.dev).
- Related: [tmux-llm](https://github.com/hynek-urban/tmux-llm) (popup answers in tmux), [Watcher](https://watcher.apolloresearch.ai/blog/monitor-coding-agents/) (safety monitoring), [auditable](https://github.com/yzhao062/auditable) (auditing agent runs).

**Author:** Tin Nguyen · [tinxai.github.io](https://tinxai.github.io/) · [@tinxai](https://github.com/tinxai) · [MIT license](LICENSE)
