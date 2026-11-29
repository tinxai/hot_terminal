<p align="center"><img src="assets/logo.svg" alt="taki" width="420"></p>

<p align="center">
  <b>Tag, highlight and explain your coding agent's chat.</b><br>
  English · <a href="README.vi.md">Tiếng Việt</a>
</p>

---

## 1. What is taki for?

Coding agents answer in long walls of text. It is hard to see which paragraph is the answer, which is a warning, and which words mean the same thing.

**taki adds a reading layer on top of the chat you already have:**

| | What you get |
|---|---|
| **Tags** | Every important paragraph gets a colored label (`✓ Answer`, `✗ Watch out`, `▸ How to apply`, `◆ Your call`) and one plain sentence saying why it matters. |
| **Highlight** | Keywords are painted in the text. **Phrases that mean the same thing share one color**, so you can follow one idea through the answer. |
| **Ask** | Type what you want: *"explain the latest answer"*, *"rewrite it more naturally"*, *"translate to Vietnamese"*. |
| **Remembers** | Pick a chat session once; taki keeps using it. A status badge always shows which session it is on. |

taki reads the chat of **Claude Code, Codex or Pi** (read-only) and shows the result in a **[Pi](https://pi.dev) pane**. Why Pi? Pi lets an extension draw colored cards in the terminal. We tried a colored sample inside Claude Code tool output and no colors showed, so the colored view lives in Pi, next to your agent.

<p align="center"><img src="assets/flow.svg" alt="Your agent → inbox → Pi pane running taki" width="780"></p>

## 2. How to install

### Requirements

| Needed | Version | Why |
|---|---|---|
| Node.js | 22.19 or newer | required by Pi |
| [Pi coding agent](https://pi.dev) | 1.7.0 (`@earendil-works/pi-coding-agent`) | taki runs as a Pi extension |
| A model signed in inside Pi | any | taki calls it for tags and answers (no separate API key) |
| Claude Code *(optional)* | any | only for the "ask Pi from Claude Code" skill |
| A split terminal *(optional)* | Herdr, tmux, ... | to keep Pi in a pane beside your agent |

### Install

```bash
git clone https://github.com/tinxai/taki.git
cd taki
npm install
```

Run Pi with taki loaded:

```bash
npx pi -e ./src/adapters/pi/extension.ts
```

*(Optional) install it for good.* Pi's docs say a local folder can be installed with `pi install ./taki`. The author has **not tested** this yet.

*(Optional) use it from Claude Code.* Copy the skill and tell it where taki is:

```bash
mkdir -p ~/.claude/skills/taki && cp skills/claude-code/SKILL.md ~/.claude/skills/taki/
echo 'export TAKI_DIR="/path/to/taki"' >> ~/.zshrc   # must be visible to the shell Claude Code runs commands in
```

Choose a cheaper model for taki with `TAKI_MODEL="provider/id"`. Set `TAKI_DEBUG=1` to write a debug log to `/tmp/taki.log`.

**Tested on:** macOS, Pi 1.7.0. Sessions of Claude Code, Codex and Pi were read successfully. The skill was tried by running its command directly; whether Claude Code triggers it by itself from a sentence was **not** tested. There is no Codex skill yet.

## 3. Use cases

### A. Skim a long answer: tags

Type `/tag` in Pi, choose a session, and press Enter. Leave the instruction empty to tag the latest answer.

<p align="center"><img src="assets/tags.svg" alt="Paragraph tags" width="820"></p>

### B. Follow one idea: highlight

*"highlight the keywords, same color for phrases that mean the same"*

Here `cache`, `Prompt caching` and `cache hit rate` share blue; `prefix`, `static prefix` and `system prompt` share orange. The model only picks the phrases and groups. **The painting is done by code on your original text**, and phrases the model invents are dropped.

<p align="center"><img src="assets/highlight.svg" alt="Highlight with colors" width="820"></p>

### C. Ask anything about the recent chat

Once a session is chosen, just type:

- `explain the latest answer to a beginner`
- `rewrite the last answer so it sounds natural`
- `translate the last answer to Vietnamese`
- `summarize it in three sentences`

### D. Always know the state

<p align="center"><img src="assets/states.svg" alt="Status badge" width="820"></p>

### E. Ask Pi from inside Claude Code

Say *"use pi to highlight the keywords in the last answer"*. The skill drops a request into `~/.taki/inbox`; Pi picks it up and shows the result in its pane.

### Commands (inside Pi)

| Command | Does |
|---|---|
| `/tag` | pick a session (remembered), then say what to do. Empty = tag the latest answer |
| `/tag <what to do>` | run at once on the remembered session |
| `/tag pick` | switch session |
| `/tag here …` | use this Pi session instead |
| `/tag on` · `/tag off` | listening: plain text goes to taki, or back to Pi (`!` at the start always goes to Pi) |
| `/explain [text]` | popup chat about selected text (copy it first) |
| `/tags` | toggle automatic tags on Pi's own answers; `/tags now` tags the last one |
| `Alt+T` | open the prompt box *(not tested; your terminal must send the Alt key)* |

### Good to know

- Every action costs **one model call**. Pi's own answers are also tagged automatically; switch that off with `/tags`.
- taki sees the **last 10 messages** of a session, each cut at 5000 characters.
- Choosing "my own" Claude Code session for the skill uses the most recently written session file. If you run several Claude Code sessions at the same moment, it can pick the wrong one.
- Results are shown in Pi only. They are not sent back into your agent's context.

## What to do next

Not built yet, and not needed right now:

- **Select text in a tmux pane (copy mode), then get a popup chat.** Today `/explain` works inside Pi: copy the text first, then run the command. Selecting text straight in tmux and opening a popup chat that knows the conversation is a possible next step. [tmux-llm](https://github.com/hynek-urban/tmux-llm) does a one-shot version (answer in a popup, no follow-up chat, no conversation context).
- **Read several sessions at once.** Pick more than one session (for example the agents running in different panes) and summarize them together, to think across them. Today taki reads one remembered session. It would need a multi-select in the session picker and a size limit per session, since every session adds to what the model has to read.

## 4. Citation, references, author

**Cite**

```bibtex
@software{nguyen2026taki,
  author  = {Nguyen, Tin},
  title   = {taki: tag, highlight and explain your coding agent's chat},
  year    = {2026},
  version = {0.1.0},
  url     = {https://github.com/tinxai/taki}
}
```

A machine-readable version is in [`CITATION.cff`](CITATION.cff).

**References**

- Pi coding agent, packages and extensions: <https://pi.dev> · docs shipped in `@earendil-works/pi-coding-agent`
- Mario Zechner, *What I learned building an opinionated and minimal coding agent* (2025): <https://www.mariozechner.at/posts/2025-11-30-pi-coding-agent/>
- Claude Code hooks (considered for the Claude Code side): <https://code.claude.com/docs/en/hooks>
- Herdr, terminal workspace manager for coding agents: <https://herdr.dev>

**Related projects**

- [tmux-llm](https://github.com/hynek-urban/tmux-llm): select text in tmux and get an LLM answer in a popup.
- [Watcher](https://watcher.apolloresearch.ai/blog/monitor-coding-agents.html) (Apollo Research): a model that monitors a coding agent's session transcript.

**Author**

Tin Nguyen · GitHub [@tinxai](https://github.com/tinxai)

**License**

[MIT](LICENSE)
