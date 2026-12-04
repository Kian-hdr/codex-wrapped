---
name: codex-wrapped
description: Generate an offline Codex Wrapped year-in-review story and downloadable Instagram Story PNGs from local Codex desktop and CLI history. Use when asked for Codex Wrapped, Codex usage recap, or a year with Codex.
---

# Codex Wrapped

Run the bundled Node.js 20+ generator from this skill's installation directory.

```bash
node scripts/wrapped.mjs --no-open
```

It reads session and archived-session rollouts from the current `CODEX_HOME` (default `~/.codex`) and writes a self-contained HTML story plus an aggregate JSON file to `~/codex-wrapped/`. Use `--year YYYY`, `--name "Display name"`, `--timezone Area/City`, and `--out DIR` when requested. Use `--codex-home DIR` for a selected profile. Repeat it to combine multiple profiles the user identifies and authorizes. Use `--demo` for a synthetic preview without reading any session files.

Link the generated HTML using its absolute path. Give a brief summary if useful. The story shows the dates covered by the local records. Active time is an estimate from recorded turn activity. Model rankings use labeled turns and tokens use recorded usage, with coverage depending on the available logs.

The default report omits prompt text and project names. Pass `--include-details` only when the user requests those details for the local story. Use **Export images** in the report to download one PNG or all PNGs as a ZIP. The 9:16 images use aggregate stats and omit those details in both modes. Keep generated files private unless the user asks to share them. Only open the report in a browser when requested, by omitting `--no-open`.
