---
name: hot
description: Use only when the user asks to hand the recent chat to "HoT" (the reading tool that runs in a Pi pane) or to "Pi" for highlighting, tagging, explaining, rewriting or translating, e.g. "use HoT to highlight your last answer", "dùng pi để giải thích câu trả lời cuối". Never for other meanings of "hot" (hot reload, popular, temperature). Sends the request; does not do the work itself.
---

# HoT: hand the recent chat to Pi

Pi shows colored highlights and tags that this terminal cannot, so do NOT do the highlighting yourself.

1. Run this one command, passing the user's request verbatim and in their own language:

   node --no-warnings "{{HOT_DIR}}/bin/hot-send.mjs" --agent {{AGENT}} "<what the user wants done with the recent chat>"

   It writes a small request file under `~/.hot/inbox`. If a sandbox blocks that write, ask for approval to run it.
2. Reply with one short sentence: it was sent, and the result will appear in the Pi pane. Do not paste or summarize any result.
3. If the command says no Pi pane is running HoT, tell the user to start `pi` in another pane; do not retry in a loop.
