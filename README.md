<p align="center"><img src="assets/logo.svg" alt="taki" width="420"></p>

<p align="center">
  <b>Make your coding agent's answers easy to read.</b><br>
  English · <a href="README.vi.md">Tiếng Việt</a>
</p>

<p align="center"><img src="assets/flow.svg" alt="Your agent writes its session file; taki reads it in a Pi pane beside it" width="800"></p>

taki is a [Pi](https://pi.dev) extension. It reads the chat of **Claude Code, Codex or Pi** (read-only) and shows a colored, plain-language view of it in a pane next to your agent.

<p align="center"><img src="assets/demo.gif" alt="taki demo" width="820"></p>
<p align="center"><sub><a href="assets/demo.mp4">Video (mp4)</a> · sample data, scripted model calls</sub></p>

## Install

Needs Node.js 22.19+, [Pi](https://pi.dev) 1.7+ and a model signed in inside Pi (no extra API key).

```bash
git clone https://github.com/tinxai/taki.git
cd taki
npm install
pi install "$PWD"     # now every `pi` has /tag
```

## Use it

Put your agent on the left and `pi` on the right, then:

| Step | Do this in Pi | You get |
|---|---|---|
| 1 | `/tag` → pick your session, press Enter | tags on its latest answer |
| 2 | `/tag highlight the hard terms` | colored phrases |
| 3 | click a colored phrase | that sentence in plain words |
| 4 | select any text, press **Option+A** (Mac) or **Alt+A** | that text in plain words |
| 5 | just type a question | an answer about the chat |

## What you get

### Tags: what is each paragraph?

<p align="center"><img src="assets/tags.svg" alt="Paragraph tags" width="820"></p>

### Highlight: same color, same idea

<p align="center"><img src="assets/highlight.svg" alt="Highlight with colors" width="820"></p>

The color of an idea stays the same the next time you ask.

### Plain words, in place

<p align="center"><img src="assets/demo-plain.gif" alt="Click a phrase or select text; the sentence is rewritten in place" width="820"></p>

- **Click** a highlighted phrase, or **select** any text and press Option+A / Alt+A.
- `✓` means a second model call says the meaning is kept; `⚠` means it may not be.
- Click the new sentence to get the original back.
- Text outside taki's highlight card cannot be edited, so its plain version appears as a new card.

### Evidence: did it really do that?

<p align="center"><img src="assets/evidence.svg" alt="Tag with evidence lines" width="820"></p>

The step lines come from the agent's real tool calls. `⚠` is the model's guess at what no step shows.

### Screenshots: boxes in the same color

<p align="center"><img src="assets/demo-boxes-highlight.png" alt="Boxes on a screenshot in the colors of the highlight groups" width="820"></p>

If the agent saw a screenshot, taki boxes where each idea shows up. Needs a model that accepts images. The boxes are the model's guess, so check them.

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
<summary><b>Options, Claude Code skill, troubleshooting</b></summary>

**Options** (environment variables)

| Variable | Does |
|---|---|
| `TAKI_MODEL="provider/id"` | use another (cheaper) model |
| `TAKI_IMAGES=0` | draw screenshots as text |
| `PI_IMAGE_PROTOCOL=kitty` or `iterm2` | force real images |
| `TAKI_DEBUG=1` | log to `/tmp/taki.log` |

**Ask from inside Claude Code** (then say *"use pi to highlight the last answer"*)

```bash
mkdir -p ~/.claude/skills/taki && cp skills/claude-code/SKILL.md ~/.claude/skills/taki/
echo 'export TAKI_DIR="/path/to/taki"' >> ~/.zshrc
```

**Troubleshooting**

- No `/tag` in Pi: run `pi list`; it should show the taki folder.
- Option+A does nothing: select text first, and keep the input box empty.
- No screenshot shown: the model must accept images; only the 3 newest PNG/JPEG of the latest turn are used.
- Update: `git pull && npm install`, then `/reload` in Pi.

**Files:** memory in `~/.taki/memory.json`, annotated pictures in `~/.taki/img/` (never deleted by taki).

**Tested on** macOS, Pi 1.7.0, Herdr inside WezTerm. Clicks and selection were tested with simulated mouse input. Not tested: images in other terminals, Claude Code triggering the skill by itself. There is no Codex skill yet.

**Develop:** `npm test` · `npm run typecheck` · `npm run assets` · `npm run demo` (needs `rsvg-convert` and `ffmpeg`).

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
