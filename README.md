<p align="center"><img src="assets/logo.svg" alt="taki" width="420"></p>

<p align="center">
  <b>Make your coding agent's answers easy to read, and explain jargon right where it appears.</b><br>
  English · <a href="README.vi.md">Tiếng Việt</a>
</p>

<p align="center"><img src="assets/flow.svg" alt="Your agent writes its session file; taki reads it in a Pi pane beside it" width="900"></p>

taki is a [Pi](https://pi.dev) extension. It reads the chat of **Claude Code, Codex or Pi** (read-only) and shows a colored, plain-language view of it in a pane next to your agent.

<p align="center"><sub><a href="assets/demo.mp4">Full video (mp4)</a> · sample data, scripted model calls</sub></p>

## Install

Needs Node.js 22.19+, [Pi](https://pi.dev) 1.7+ and a model signed in inside Pi (no extra API key).

```bash
git clone https://github.com/tinxai/taki.git
cd taki
npm install
pi install "$PWD"     # now every `pi` has /tag
```

## Use it

Put your agent on the left and `pi` on the right.

<p align="center"><img src="assets/steps.svg" alt="1 /tag pick your chat, 2 highlight hard words, 3 click a phrase or select text, get plain words" width="900"></p>

## What you get

### You ask a question about your agent's chat

Type it in your own words in the taki pane. taki reads the chat and answers shortly.

<p align="center"><img src="assets/ask.gif" alt="Claude Code finishes a long job; you ask taki what changed and get a short plain answer" width="820"></p>

### taki rewrites a sentence without its jargon

You hit a word you do not know. Instead of a definition to read somewhere else, taki **rewrites the sentence itself without that word**, keeping its meaning, and shows it in the same place.

<p align="center"><img src="assets/plain.svg" alt="Before: a sentence with TTL. After clicking: the same sentence in plain words" width="840"></p>

**Way 1: click** a highlighted phrase.

<p align="center"><img src="assets/plain-click.gif" alt="Click a highlighted phrase; its sentence is rewritten in place" width="820"></p>

**Way 2: select** any text, then press **Option+A** (Mac) or **Alt+A**. Use it for words the highlight did not pick.

<p align="center"><img src="assets/plain-select.gif" alt="Select any text and press Option+A" width="820"></p>

- `✓` = a second model call agrees the meaning is kept. `⚠` = it may not be.
- Click the new sentence to get the original back.
- taki can only redraw its own highlight card. For text elsewhere on screen, the plain version appears as a new card below.

### taki labels each paragraph of an answer

<p align="center"><img src="assets/tag.gif" alt="Type /tag, pick a session, each paragraph gets a label" width="820"></p>

### taki colors the phrases that share one idea

Different words for one idea get one color, and keep it the next time you ask.

<p align="center"><img src="assets/highlight.gif" alt="Highlight the hard terms; one color per idea" width="820"></p>

### taki shows the tool calls behind a claim

Under a claim, the agent's real tool calls. `⚠` is the model's guess at what no step shows.

<p align="center"><img src="assets/evidence.gif" alt="Tool calls shown under a tag" width="820"></p>

### taki boxes your agent's screenshot in matching colors

If the agent saw a screenshot, taki boxes where each idea shows up. Needs a model that accepts images. The boxes are the model's guess, so check them.

<p align="center"><img src="assets/screenshot.gif" alt="Boxes on a screenshot in the colors of the highlighted ideas" width="820"></p>

### You ask several agents one question

You add sessions once with `/tag add`, then every question goes to all of them.

<p align="center"><img src="assets/sessions.gif" alt="Add several sessions and ask once" width="820"></p>

### Claude Code and Codex send requests to taki

You stay in your agent and say *"use taki to highlight your last answer"*. The result appears in the Pi pane.

```bash
npm run skills        # installs the skill into Claude Code and Codex (the ones you have)
```

Then open `pi` in another pane and start a new agent session. Codex may ask you to approve the command, because it writes outside your project. Asked this way, taki reads the chat as it was before your request, and tags show no tool evidence.

## Commands

| Command | Does |
|---|---|
| `/tag` | pick a session and tag its latest answer |
| `/tag <wish>` | do it on the remembered session (highlight, explain, translate, ...) |
| `/tag pick` · `/tag here <wish>` | switch session · use this Pi chat |
| `/tag add` · `/tag drop` · `/tag solo` | read up to 5 sessions at once (Space ticks) |
| `/tag all <wish>` | ask all of them |
| `/tag plain [phrase]` | plain version without using the mouse |
| `/tag terms` · `/tag know <term>` · `/tag forget <term>` | words already explained to you |
| `/tag off` · `/tag on` | stop / start sending plain typing to taki |
| `/explain` | chat about the text you copied |
| `/tags` | automatic tags on Pi's own answers, on/off |

## Good to know

- Each action calls the model Pi is using, so it counts against your account. A rewrite is two calls. Pi's own answers are tagged automatically (`/tags` turns that off).
- Click and select need Pi's default fullscreen mode.
- taki sees the last 10 messages of a session (4 each with several sessions), long ones cut.
- Nothing is sent back into your agent.
- A rewrite or a `✓` can be wrong.

<details>
<summary><b>Options, troubleshooting</b></summary>

**Options** (environment variables)

| Variable | Does |
|---|---|
| `TAKI_MODEL="provider/id"` | use another (cheaper) model |
| `TAKI_IMAGES=0` | draw screenshots as text |
| `PI_IMAGE_PROTOCOL=kitty` or `iterm2` | force real images |
| `TAKI_DEBUG=1` | log to `/tmp/taki.log` |

**Troubleshooting**

- No `/tag` in Pi: run `pi list`; it should show the taki folder.
- Option+A does nothing: select text first, and keep the input box empty.
- No screenshot shown: the model must accept images; only the 3 newest PNG/JPEG of the latest turn are used.
- Update: `git pull && npm install`, then `/reload` in Pi.

**Files:** memory in `~/.taki/memory.json`, annotated pictures in `~/.taki/img/` (never deleted by taki).

**Tested on** macOS, Pi 1.7.0, Herdr inside WezTerm. Clicks and selection were tested with simulated mouse input. The skill was triggered by one sentence in Claude Code and in Codex (non-interactive runs). Not tested: images in other terminals.

**Develop:** `npm test` · `npm run typecheck` · `npm run demo` (needs `rsvg-convert` and `ffmpeg`).

</details>

## Cite and credits

```bibtex
@software{nguyen2026taki,
  author  = {Nguyen, Tin},
  title   = {taki: tag, highlight and explain your coding agent's chat},
  year    = {2026},
  version = {0.4.0},
  url     = {https://github.com/tinxai/taki}
}
```

- Coloring phrases of one meaning: [Highlighted chain of thought](https://highlightedchainofthought.github.io/).
- Click a term to rewrite its sentence: suggested by a professor.
- Built on [Pi](https://pi.dev); runs well in [Herdr](https://herdr.dev).
- Related: [tmux-llm](https://github.com/hynek-urban/tmux-llm) (popup answers in tmux), [Watcher](https://watcher.apolloresearch.ai/blog/monitor-coding-agents/) (safety monitoring), [auditable](https://github.com/yzhao062/auditable) (auditing agent runs).

**Author:** Tin Nguyen · [tinxai.github.io](https://tinxai.github.io/) · [@tinxai](https://github.com/tinxai) · [MIT license](LICENSE)
