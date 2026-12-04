---
name: codex-wrapped
description: Generate an offline Codex Wrapped year-in-review story and a downloadable summary card from local Codex desktop and CLI history. Use when asked for Codex Wrapped, Codex usage recap, or a year with Codex.
---

# Codex Wrapped

Run the bundled Node.js 20+ generator from this skill's installation directory.

```bash
node scripts/wrapped.mjs --no-open
```

It reads session and archived-session rollouts from the current `CODEX_HOME` (default `~/.codex`) and writes a self-contained HTML story plus an aggregate JSON file to `~/codex-wrapped/`. Use `--year YYYY`, `--name "Display name"`, `--timezone Area/City`, and `--out DIR` when requested. For another local profile, use `--codex-home DIR` only when the user selects that profile. Use `--demo` for a synthetic preview without reading any session files.

Link the generated HTML using its absolute path. Give a brief summary if useful. The story shows the dates covered by the local records. Active time is an estimate from recorded turn activity. Model rankings use labeled turns and tokens use recorded usage, with coverage depending on the available logs.

The default report omits prompt text and project names. Pass `--include-details` only when the user requests those details for the local story. The downloadable card uses aggregate stats and omits those details in both modes. Keep generated files private unless the user asks to share them. Only open the report in a browser when requested, by omitting `--no-open`.
