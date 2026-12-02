---
name: tax
description: Use only when the user asks to hand the recent chat to "tax" (the tag-and-explain tool that runs in a Pi pane) or to "Pi" for highlighting, tagging, explaining, rewriting or translating, e.g. "use tax to highlight your last answer", "dùng pi để giải thích câu trả lời cuối". Never for questions about money taxes. Sends the request; does not do the work itself.
---

# tax: hand the recent chat to Pi

Pi shows colored highlights and tags that this terminal cannot, so do NOT do the highlighting yourself.

1. Run this one command, passing the user's request verbatim and in their own language:

   node "{{TAX_DIR}}/bin/tax-send.mjs" --agent {{AGENT}} "<what the user wants done with the recent chat>"

   It writes a small request file under `~/.tax/inbox`. If a sandbox blocks that write, ask for approval to run it.
2. Reply with one short sentence: it was sent, and the result will appear in the Pi pane. Do not paste or summarize any result.
3. If the command says no Pi pane is running tax, tell the user to start `pi` in another pane; do not retry in a loop.
