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
| A model that accepts images *(optional)* | for example the `gpt-5.x` models in Pi | only for the box-on-screenshot feature (section 3, I) |
| A terminal that shows images *(optional)* | Herdr, Kitty, Ghostty, WezTerm, iTerm2 | to see the screenshot itself; otherwise taki draws it as text |

### Install

```bash
git clone https://github.com/tinxai/taki.git
cd taki
npm install
```

Install it into Pi, so every new `pi` has `/tag`:

```bash
pi install "$PWD"        # run inside the taki folder; undo with: pi remove "$PWD"
```

Or just try it for one session without installing:

```bash
npx pi -e ./src/adapters/pi/extension.ts
```

If `/tag` is missing in a new Pi, taki is not installed: `pi list` should show the taki folder.

*(Optional) the box-on-screenshot feature.* It needs no extra setup beyond `npm install`, which also installs its two small libraries (`pngjs`, `jpeg-js`). If you cloned taki before this feature existed, update and reload:

```bash
cd taki && git pull && npm install   # then type /reload inside Pi
```

To try it, run `/tag` in Pi on a session whose latest answer comes after a screenshot (a tool result such as a browser screenshot or an image the agent read, or an image you pasted into that agent). The picture appears under the tags, with a colored `▣ ①` legend line for each box and the same ① next to the tag it belongs to. If nothing shows up:

- Pi's current model must accept images. Check with `/model`; for a model that only takes text, taki skips the pictures and you get the normal text evidence.
- Only the newest 3 pictures of the latest turn are used, and a picture over about 2 MB is skipped. Only PNG and JPEG are read.
- The annotated files are in `~/.taki/img/` (`<id>.png` is the full picture, `<id>.crop.png` the crop). You can open them with any viewer, for example `kitten icat ~/.taki/img/<id>.png`.
- If the picture looks coarse and blocky, your terminal was not recognised as an image terminal and taki is drawing the text version. Set `PI_IMAGE_PROTOCOL=kitty` (or `iterm2`) before starting Pi to force real images.

*(Optional) use it from Claude Code.* Copy the skill and tell it where taki is:

```bash
mkdir -p ~/.claude/skills/taki && cp skills/claude-code/SKILL.md ~/.claude/skills/taki/
echo 'export TAKI_DIR="/path/to/taki"' >> ~/.zshrc   # must be visible to the shell Claude Code runs commands in
```

Choose a cheaper model for taki with `TAKI_MODEL="provider/id"`. Set `TAKI_DEBUG=1` to write a debug log to `/tmp/taki.log`.

**Tested on:** macOS, Pi 1.7.0, Herdr inside WezTerm. Sessions of Claude Code, Codex and Pi were read successfully. The screenshot box was tried on real Codex sessions (screenshots from tool results and a pasted one), on a sample Claude Code transcript and in Pi; Kitty images in Herdr were looked at by the author, Kitty images in other terminals were **not** tested. The skill was tried by running its command directly; whether Claude Code triggers it by itself from a sentence was **not** tested. There is no Codex skill yet.

## 3. Use cases

### How to use it, step by step

The situation: you work in Claude Code (or Codex) in one pane. Its answer is long or full of words you do not know. You keep taki in a second Pi pane next to it.

1. **Put two panes side by side.** Left: your agent. Right: Pi with taki (`pi`, after the install above).
2. **Pick the session and tag.** In Pi type `/tag` with nothing after it. A list of your recent Claude Code / Codex / Pi sessions opens; choose the one you are working in and its answer, press Enter. taki tags that answer: each paragraph gets a colored label and a one-sentence reason (section A). taki remembers the session (the `TAKI ● LISTENING` badge shows which); `/tag pick` changes it later.
3. **Say what you want.** From now on `/tag <wish>` works on the remembered session straight away, for example `/tag highlight the hard terms` (or *keywords*, *causes*, *decisions*). Phrases of one idea share a color, and the same idea keeps its color in the next request (sections B, E). While the badge says LISTENING you can also just type the wish without `/tag`.
4. **Tag again after the agent answers.** Type `/tag` once more to tag its newest answer.
5. **Click a colored phrase** you do not understand. Its sentence is redrawn in place, in green, without that phrase and with the same meaning. `✓` means a second check agrees. Click the new sentence to bring the original back (section K).
6. **Select anything else and press Option+A** (Alt+A on Linux). Drag the mouse over any passage in Pi; Pi copies it; Option+A rewrites it without jargon, in place if it is in the highlight card, otherwise as a small card (section L).
7. **Ask in plain words** when you need something else: *"explain the latest answer to a beginner"*, *"translate to Vietnamese"*, or `/explain` for a popup chat about a selection (section C).

Good to know before you start:
- Click and selection need Pi's default fullscreen mode. In `regular` mode use `/tag plain` and copy + Alt+A instead.
- On a Mac, Option+A types "å" in most terminals; taki accepts that "å" as the shortcut while the input box is empty. If it does nothing, check that you selected something first (Option+A reads the clipboard).
- Each rewrite is two small calls to the model Pi is using (section "Token use").
- Things taki cannot do: edit the text inside Claude Code or Pi's own chat (it only redraws inside its own cards), or prove that a rewrite keeps the meaning (the `✓` is a second model's opinion).
- If `/tag` does not exist in a new Pi, taki is not installed: run `pi install "$PWD"` inside the taki folder and check `pi list`.


<p align="center"><img src="assets/demo.gif" alt="taki demo" width="820"></p>

<p align="center"><sub>a 100-second walk through: a hard-to-read Claude Code answer, then Pi with taki tagging it; click a phrase to rewrite its sentence in place; select any text and press Option+A; several sessions, colors that stay the same, tag with evidence, boxes on a screenshot in the same colors, how to install it. <a href="assets/demo.mp4">Video (mp4)</a>. The cards are drawn by taki's real renderers with sample data; the model calls in the clip are scripted, not live. Regenerate with <code>npm run demo</code>.</sub></p>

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

### E. Colors that stay the same

Highlight again later in the same session and the same idea keeps its color. Here `Cache` is still blue and `Prefix` still orange, and the new idea `Latency` takes a free color. The circled number in the legend is the color's identity, so ② always means the same thing in that session. taki remembers the ideas per session in `~/.taki/memory.json` and tells the model their labels, so it reuses them instead of renaming.

<p align="center"><img src="assets/colors.svg" alt="Same color across requests" width="820"></p>

### F. Terms are explained once

When taki explains a jargon word (in a tag, or in "explain this"), it remembers the word and does not define it again later. `/tag terms` lists them, `/tag know <term>` marks one as already known, and `/tag forget <term|all>` makes taki explain it again. The list is yours, not per session.

### G. Several sessions at once

Use this to summarize or compare agents running in different panes.

| Command | Does |
|---|---|
| `/tag add` | open the session list; **Space** ticks several, **Enter** adds them to the group (at most 5) |
| `/tag drop` | remove one session from the group |
| `/tag solo` | go back to a single session |
| `/tag all <what to do>` | ask the whole group; plain text does the same while a group is set |

The status badge shows how many sessions are read. Each session contributes its last 4 messages, and the answer says which session each point comes from. With an empty instruction you get one short paragraph per session. In group mode taki does free-form requests only; tags and highlights stay on a single session.

### H. A tag that points at its evidence

When the agent says "fixed, tests pass", the card also shows the steps in the transcript that back it, and says so when nothing does:

<p align="center"><img src="assets/evidence.svg" alt="Tag with evidence lines" width="820"></p>

The step lines (`✎` edit, `$` command, `◧` read, `⌕` search) are built **by code** from the real tool calls and their output. The model only says which step numbers back which paragraph, and numbers it invents are dropped. The `⚠` line is the model's reading of what no step shows, so treat it as a hint, not a verdict. taki does **not** score risk or decide whether the agent did right; it only puts the evidence next to the claim so you can judge. It works for sessions of Claude Code, Codex and Pi chosen in the picker or sent through the skill (not for `/tag here`, and not for the automatic tags of Pi's own answers). It looks at the latest turn only, up to the last 40 tool calls.

### I. Boxes on the screenshot, in the same color as the text

If a tool result is a picture (a screenshot the agent took, an image it read) or you pasted an image to the agent, taki sends it to the model together with the answer and asks where in the picture each point can be seen. Code draws those boxes on **one picture, many boxes**, and **each box has the color and number of the tag or highlight group it belongs to**. So the relation reads at a glance: ① in the text is ① on the picture.

<p align="center"><img src="assets/demo-boxes-tag.png" alt="One screenshot with two boxes, blue 1 around the password field and error, orange 2 around the Forgot password link" width="820"></p>

Above: a tag card with two tags, ① and ②. Each tag's claim is boxed in its color on the same screenshot (a sample login page; the boxes are what the model returned in a real run in Pi).

The same works for highlight. Phrases of one idea share a color in the text (as in section B), and where that idea shows up in the picture gets a box of that color:

<p align="center"><img src="assets/demo-boxes-highlight.png" alt="Screenshot with a blue 1 box and a green 3 box, matching the highlight groups" width="820"></p>

Here the groups "Password error" (blue) and "Forgot password" (green) are boxed in their colors; the group "Tests pass" has no box because nothing in the picture shows it, which is expected.

- **The boxes are the model's guess.** Code removes impossible boxes (reversed, thinner than 0.5% of the picture, covering over 60% of it, on a step without a picture), but it cannot tell whether a box is on the right element. Check the box against the claim before trusting it.
- **Needs a model that accepts images.** taki checks this from Pi's model list and sends no pictures otherwise (you still get the text). Pictures are shrunk to 900 px wide, and only the 3 newest of the latest turn are used.
- **Real images need a terminal that supports them.** Pi draws images with the Kitty or iTerm2 protocol (Herdr, Kitty, Ghostty, WezTerm, iTerm2). Where Pi detects none (for example inside tmux), taki draws a zoomed crop around the boxes with half-block characters (`▀`, 2 pixels per cell, 256 colors, up to 18 rows), outlined in the same colors. That is coarse but readable. The full annotated PNG and the crop are always saved in `~/.taki/img/`, so you can open them yourself (for example with `kitten icat`). `TAKI_IMAGES=0` forces the text drawing.
- Drawing uses two small pure-JS libraries, `pngjs` and `jpeg-js`, installed with the package.

### J. Ask Pi from inside Claude Code

Say *"use pi to highlight the keywords in the last answer"*. The skill drops a request into `~/.taki/inbox`; Pi picks it up and shows the result in its pane.

### K. Click a phrase: its sentence is rewritten in place, without the jargon

<p align="center"><img src="assets/demo-plain.gif" alt="Click a phrase, or select any text and press Option+A: the sentence is rewritten in place" width="820"></p>

<p align="center"><sub>26 seconds: click a highlighted phrase (K), then select any passage and press Option+A (L). <a href="assets/demo-plain.mp4">Video (mp4)</a>. Sample data, scripted model calls.</sub></p>


In a highlight card, click a colored phrase (left click, in Pi's default fullscreen mode). The sentence that contains it is redrawn **right there in the passage**, in green italics, in plain words and without that phrase. A second model call checks that the meaning is kept and the sentence ends with `✓`. Click the rewritten sentence to put the original back. No new card, no popup.

```
before:  The cached data remains available only for a limited TTL (time to live) before it expires.
click TTL
after:   The cached data remains available only for a limited amount of time before it expires. ✓
```

If the sentence cannot keep its meaning without the phrase, the original stays and gets `⚠ cannot say it without "…": reason`; if the check disagrees, the new sentence is orange with `⚠ meaning may differ`. While the model works the sentence is dimmed with `…`.

- No mouse (Pi's `regular` mode, or a terminal that does not send clicks): `/tag plain` opens a list of the highlighted phrases, `/tag plain cache hit` picks one directly (part of the phrase is enough). Picking a sentence that is already rewritten puts the original back.
- It works on the latest highlight card, so run `/tag highlight …` first. Every click is two small model calls. The rewrite lives in memory only: reloading Pi shows the original sentences again.
- The rewrite is the model's own; the check is a second opinion from the same kind of model, not a proof.
- Idea suggested by a professor.

### L. Select any passage: it is rewritten without the jargon

This works on **any text you select**, not only the phrases highlighting picked (K is the click on highlighted phrases; L is your own selection). Drag the mouse over a passage; Pi copies it to your clipboard when you let go (Pi's default `fullscreenCopyOnSelect`). Then press **Alt+A** (on a Mac **Option+A**; taki also accepts the "å" it types, but only while the input box is empty). Every jargon or technical term in that passage is said in plain words, keeping the meaning, and a second model call checks it (`✓`).

- If the passage is inside the latest highlight card, it is redrawn **in place**, exactly like K, and you click it to undo. Selecting across wrapped lines works.
- If it comes from anywhere else (Pi's own answer, a tool output), Pi owns that text and extensions cannot edit it, so taki adds a small card with the original and the plain version.
- Want a conversation about the selection instead? `/explain` opens a popup chat about the clipboard text, with the latest answer as context.
- Pi has to be in fullscreen mode for mouse selection (the default). In `regular` mode select with your terminal as usual, copy, then press Alt+A.
- Extensions do not receive mouse events in Pi, so taki cannot show a hint right after you select; you press Alt+A yourself.
- Alt+A reads whatever is on your clipboard at that moment and sends it to the model only when you press it.
- A selection that starts or ends mid-sentence is rewritten as it is, so the join with the text around it can read a little oddly.
- Cost: each rewrite is two small calls to your model (see "Token use" below).

### Token use

Rewriting (K and L) and everything else taki does call the model Pi is currently using, through your own Pi login, the same as asking Pi directly. Each rewrite is two short calls: the rewrite and the meaning check. They are separate from your Pi conversation, so they do not enter its context, and Pi's footer counters did not change in my tests. They are still billed or counted by your provider. Set `TAKI_MODEL="provider/id"` to use a cheaper model for taki.

### Commands (inside Pi)

| Command | Does |
|---|---|
| `/tag` | pick a session (remembered), then say what to do. Empty = tag the latest answer |
| `/tag <what to do>` | run at once on the remembered session |
| `/tag pick` | switch session |
| `/tag here …` | use this Pi session instead |
| `/tag add` · `/tag drop` · `/tag solo` · `/tag all …` | read several sessions at once (see G) |
| `/tag plain [phrase]` | a highlighted phrase's sentence without the jargon (see K) |
| `/tag terms` · `/tag know …` · `/tag forget …` | the list of jargon already explained (see F) |
| `/tag on` · `/tag off` | listening: plain text goes to taki, or back to Pi (`!` at the start always goes to Pi) |
| **Alt+A** (Mac: Option+A) | rewrite the text you selected without its jargon (see L) |
| `/explain [text]` | popup chat about the selected or copied text |
| `/tags` | toggle automatic tags on Pi's own answers; `/tags now` tags the last one |
| `Alt+T` | open the prompt box *(not tested; your terminal must send the Alt key)* |

### Good to know

- Every action costs **one model call**. Pi's own answers are also tagged automatically; switch that off with `/tags`.
- taki sees the **last 10 messages** of a session, each cut at 5000 characters. With several sessions, **4 messages** each, and the total is capped, so every extra session means less detail per session.
- What taki remembers (colors per session, explained terms) lives in `~/.taki/memory.json`. Delete the file to start fresh.
- Choosing "my own" Claude Code session for the skill uses the most recently written session file. If you run several Claude Code sessions at the same moment, it can pick the wrong one.
- Annotated screenshots pile up in `~/.taki/img/` (taki never deletes them); clear the folder whenever you like.
- Results are shown in Pi only. They are not sent back into your agent's context.

## What to do next

Not built yet, and not needed right now:

- **Select text in a tmux pane (copy mode), then get a popup chat.** Today `/explain` works inside Pi: copy the text first, then run the command. Selecting text straight in tmux and opening a popup chat that knows the conversation is a possible next step. [tmux-llm](https://github.com/hynek-urban/tmux-llm) does a one-shot version (answer in a popup, no follow-up chat, no conversation context).


## 4. Citation, references, author

**Cite**

```bibtex
@software{nguyen2026taki,
  author  = {Nguyen, Tin},
  title   = {taki: tag, highlight and explain your coding agent's chat},
  year    = {2026},
  version = {0.4.0},
  url     = {https://github.com/tinxai/taki}
}
```

A machine-readable version is in [`CITATION.cff`](CITATION.cff).

**References**

- Pi coding agent, packages and extensions: <https://pi.dev> · docs shipped in `@earendil-works/pi-coding-agent`
- Mario Zechner, *What I learned building an opinionated and minimal coding agent* (2025): <https://www.mariozechner.at/posts/2025-11-30-pi-coding-agent/>
- Claude Code hooks (considered for the Claude Code side): <https://code.claude.com/docs/en/hooks>
- Herdr, terminal workspace manager for coding agents: <https://herdr.dev>
- Highlighted chain of thought, the project page behind the idea of coloring phrases that mean the same: <https://highlightedchainofthought.github.io/>

**Related projects**

- [tmux-llm](https://github.com/hynek-urban/tmux-llm): select text in tmux and get an LLM answer in a popup.
- [Watcher](https://watcher.apolloresearch.ai/blog/monitor-coding-agents/) (Apollo Research): scores each tool call of Claude Code or Codex for risk and can block it. It is about safety; taki is about making the chat readable.
- [auditable](https://github.com/yzhao062/auditable): a Python library of auditing methods that check an agent's configuration and detect failed runs or the faulty step. It is research tooling that reads traces as data; taki shows the evidence next to a claim for a human reader and does not judge it.

**Author**

Tin Nguyen · [tinxai.github.io](https://tinxai.github.io/) · GitHub [@tinxai](https://github.com/tinxai)

**License**

[MIT](LICENSE)
