---
name: taki
description: Use when the user asks to have Pi (or "taki") highlight, tag, explain, rewrite or translate the recent chat, e.g. "dùng pi để highlight từ khoá", "ask pi to explain the last answer", "use taki on this". Sends the request to the Pi pane; does not do the work itself.
---

# taki: hand the recent chat to Pi

Pi shows colored highlights and tags that this terminal cannot, so do NOT do the highlighting yourself.

1. Run this one command, passing the user's request verbatim and in their own language:

   node "{{TAKI_DIR}}/bin/taki-send.mjs" --agent {{AGENT}} "<what the user wants done with the recent chat>"

   It writes a small request file under `~/.taki/inbox`. If a sandbox blocks that write, ask for approval to run it.
2. Reply with one short sentence: it was sent, and the result will appear in the Pi pane. Do not paste or summarize any result.
3. If the command says no Pi pane is running taki, tell the user to start `pi` in another pane; do not retry in a loop.
