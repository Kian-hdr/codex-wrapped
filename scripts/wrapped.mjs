#!/usr/bin/env node
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { summarize } from './history.mjs';

const usage = 'Usage: node wrapped.mjs [--year YYYY] [--name NAME] [--timezone Area/City]\n' +
  '       [--codex-home DIR ...] [--out DIR] [--no-open] [--include-details] [--demo]';

async function main() {
  const { values } = parseArgs({ options: {
    year: { type: 'string' }, name: { type: 'string' }, timezone: { type: 'string' },
    'codex-home': { type: 'string', multiple: true }, out: { type: 'string' }, 'no-open': { type: 'boolean' },
    'include-details': { type: 'boolean' }, demo: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
  } });
  if (values.help) { console.log(usage); return; }
  if (values.timezone) {
    new Intl.DateTimeFormat('en', { timeZone: values.timezone });
    process.env.TZ = values.timezone;
  }
  const year = values.year === undefined ? new Date().getFullYear() : Number(values.year);
  if (!Number.isInteger(year) || year < 2000 || year > 9998) throw new Error('Use a year from 2000 through 9998.');
  const roots = (values['codex-home'] || [process.env.CODEX_HOME || path.join(os.homedir(), '.codex')]).map(root => path.resolve(root));
  const out = path.resolve(values.out || path.join(os.homedir(), 'codex-wrapped'));
  const result = values.demo ? demo(year) : await summarize(roots, year, values['include-details']);
  if (!result.totals.sessions) throw new Error(`No local Codex activity for ${year}. Check the year or selected Codex home.`);
  if (values.name) result.name = values.name.trim().slice(0, 60);
  const [template, music, exports, player] = await Promise.all(
    ['template.html', 'music.js', 'story-exports.js', 'player.js'].map(file => readFile(new URL('../assets/' + file, import.meta.url), 'utf8'))
  );
  const json = JSON.stringify(result, null, 2) + '\n';
  const html = template.replace(/__(WRAPPED_DATA|WRAPPED_PLAYER)__/g, (_, slot) =>
    slot === 'WRAPPED_DATA' ? json.replaceAll('<', '\\u003c') : [music, exports, player].join('\n'));
  const base = `codex-wrapped-${year}${values.demo ? '-demo' : ''}`;
  const htmlPath = path.join(out, base + '.html');
  await mkdir(out, { recursive: true, mode: 0o700 });
  // Write each output privately to a unique temporary file before publishing it.
  const temp = path.join(out, '.' + base + '-' + randomUUID());
  try {
    await writeFile(temp + '.json', json, { mode: 0o600, flag: 'wx' });
    await writeFile(temp + '.html', html, { mode: 0o600, flag: 'wx' });
    await rename(temp + '.json', path.join(out, base + '.json'));
    await rename(temp + '.html', htmlPath);
  } finally {
    await Promise.all(['.json', '.html'].map(suffix => rm(temp + suffix, { force: true })));
  }
  if (result.scan.unreadable || result.scan.malformed) {
    console.error(`Skipped ${result.scan.unreadable} unreadable files and ${result.scan.malformed} malformed records.`);
  }
  console.log(htmlPath);
  if (!values['no-open']) {
    const opener = { darwin: 'open', win32: 'explorer.exe', linux: 'xdg-open' }[process.platform];
    if (!opener) return;
    const browser = spawn(opener, [htmlPath], { stdio: 'ignore', detached: true });
    browser.on('error', () => console.error('Open the printed HTML path in your browser.'));
    browser.unref();
  }
}

function demo(year) {
  const heat = {};
  for (let month = 0; month < 12; month++) {
    for (let day = 1; day <= 24; day++) {
      if ((month + day) % 4 === 0 || (month * day) % 7 === 1) continue;
      const date = new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
      heat[date] = 1 + (month * 13 + day * 7) % 42;
    }
  }
  const days = Object.keys(heat);
  const prompts = Object.values(heat).reduce((sum, n) => sum + n, 0);
  const clock = Array(24).fill(0);
  for (let i = 0; i < prompts; i++) clock[[8, 9, 10, 11, 14, 14, 14, 15, 16, 20, 22][i % 11]]++;
  return {
    year, demo: true, timezone: 'UTC',
    totals: { sessions: 614, prompts, activeDays: days.length, activeMinutes: 14_280, longestStreak: 5,
      toolCalls: 28_100, tokens: 493_000_000, inputTokens: 486_000_000, outputTokens: 7_000_000,
      cachedTokens: 401_000_000, reasoningTokens: 2_000_000, modelTurns: 4423, turnsWithoutModel: 128, tokenSessions: 609 },
    models: [{ name: 'gpt-5.4', count: 3210 }, { name: 'gpt-5.3-codex', count: 1213 }],
    tools: [{ name: 'Shell', count: 14840 }, { name: 'MCP tools', count: 8860 }, { name: 'File changes', count: 4400 }],
    skills: [{ name: 'skill-creator', count: 40 }, { name: 'frontend-app-builder', count: 31 }],
    coverage: { firstDay: days[0], lastDay: days.at(-1) }, heat, clock,
    scan: { unreadable: 0, malformed: 0 },
    biggestDay: { date: days.find(day => heat[day] === Math.max(...Object.values(heat))), prompts: 42 },
  };
}

main().catch(error => {
  console.error(`Codex Wrapped: ${error.message}`);
  process.exitCode = 1;
});
