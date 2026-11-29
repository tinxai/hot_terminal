---
name: taki
description: Use when the user asks to have Pi (or "taki") highlight, tag, explain, rewrite or translate the recent chat, e.g. "dùng pi để highlight từ khoá", "ask pi to explain the last answer". Sends the request to the Pi pane; does not do the work itself.
---

# taki: hand the recent chat to Pi

Pi shows colored highlights and tags that this terminal cannot, so do NOT do the highlighting yourself.

1. Run one command, passing the user's request verbatim and in their own language
   (`TAKI_DIR` is the folder where taki is cloned; it is set in the user's shell profile):

   node "$TAKI_DIR/bin/taki-send.mjs" "<what the user wants done with the recent chat>"

2. Reply with one short sentence: it was sent, and the result will appear in the Pi pane. Do not paste or summarize any result.
3. If the command says no Pi pane is running taki, tell the user to start one; do not retry in a loop.
