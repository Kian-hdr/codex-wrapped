<p align="center"><strong>Codex Wrapped</strong></p>
<p align="center">An offline year in review for your Codex sessions.</p>
<p align="center"><a href="#install">Install from source</a></p>
<p align="center"><a href="#try-the-demo">Try the demo</a> · Node.js 20+ · MIT</p>

## Overview

Codex Wrapped reads local Codex session logs and turns them into an interactive HTML story. Revisit your busiest days, prompt streaks, most-used models and tools, and recorded token usage. Use **Export images** on any slide to preview and save one 1080 × 1920 PNG or download all images in a ZIP. The 9:16 layouts leave room for Instagram Story controls and include titles, model counts, activity, and total tokens as available.

## Install

With Codex, Git, and Node.js 20 or later installed, clone into your Codex skills directory from a POSIX shell.

```bash
git clone https://github.com/Kian-hdr/codex-wrapped.git "${CODEX_HOME:-$HOME/.codex}/skills/codex-wrapped"
```

Start a new Codex chat and enter `$codex-wrapped`. The skill returns the path to your report.

You can also run the generator directly. It prints the HTML path and writes a JSON summary next to it. By default, both files are in `~/codex-wrapped/`.

```bash
node "${CODEX_HOME:-$HOME/.codex}/skills/codex-wrapped/scripts/wrapped.mjs" --no-open
```

Use `--year YYYY` for another year, `--timezone Area/City` to set your timezone, and `--out DIR` to choose where the files are written. Repeat `--codex-home DIR` to combine profiles you select. Run with `--help` for all options.

## Try the demo

From a checkout, run the command below and open the printed HTML path. Demo mode uses synthetic data and reads no session files.

```bash
node scripts/wrapped.mjs --demo --no-open
```

## Data and privacy

The generator reads active and archived rollout logs from the selected local Codex home. Coverage depends on the logs present on that device. Activity duration is estimated from recorded turns, with overlapping time counted once. The report lists every model label it finds and shows how many turns lack one. It shows exact token totals alongside input, output, cached input, and reasoning output. The report flags malformed records it skipped.

The HTML works offline and includes no external assets. Prompt text and project folder names are omitted by default. Use `--include-details` to include them in a private report. The share images use aggregate data only and group unrecognized model names as “Other model.”

## License

[MIT](LICENSE). Created by Kian Konrad. The year-in-review concept and procedural soundtrack build on [Nate Herk’s Claude Wrapped](https://github.com/nateherkai/claude-wrapped). The upstream copyright notice is retained in the license.
