import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import test from 'node:test';
import { summarize } from '../scripts/history.mjs';

const stamp = (minute, days = '01') => `2026-05-${days}T12:${String(minute).padStart(2, '0')}:00Z`;
const row = (minute, type, payload) => ({ timestamp: stamp(minute), type, payload });
const event = (minute, type, fields) => row(minute, 'event_msg', { type, ...fields });
const context = (minute, id, model) => row(minute, 'turn_context', { turn_id: id, model });
const start = (minute, id) => event(minute, 'task_started', { turn_id: id });
const prompt = (minute, text) => row(minute, 'response_item', {
  type: 'message', role: 'user', content: [{ type: 'input_text', text }],
});
const meta = id => row(0, 'session_meta', { id, source: 'cli', history_mode: 'paginated' });
const usage = (total, input, output) => ({ total_tokens: total, input_tokens: input, output_tokens: output });

async function put(home, folder, id, records) {
  const destination = path.join(home, folder);
  await mkdir(destination, { recursive: true });
  await writeFile(path.join(destination, `rollout-${id}.jsonl`), records.map(r => JSON.stringify(r)).join('\n') + '\n');
}

test('mixed rollouts keep response-only prompts and model context without duplicating canonical records', async () => {
  const home = await mkdtemp(path.join(os.tmpdir(), 'wrapped-history-'));
  try {
    const records = [
      meta('mixed'),
      start(1, 'one'), context(1, 'one', 'gpt-5.4'),
      prompt(2, 'A duplicated representation'),
      event(2, 'item_completed', { turn_id: 'one', item: {
        type: 'UserMessage', id: 'u1', content: [{ type: 'text', text: 'A duplicated representation' }],
      } }),
      event(3, 'token_count', { info: { total_token_usage: usage(20, 14, 6) } }),
      event(4, 'task_complete', { turn_id: 'one' }),
      context(5, 'two', 'gpt-5.3-codex'),
      prompt(6, 'A response-only prompt'),
      row(7, 'token_usage_record', { turn_id: 'two', response_id: 'r2', usage: usage(30, 24, 6) }),
      event(7, 'token_count', { info: { total_token_usage: usage(50, 38, 12) } }),
    ];
    await put(home, 'sessions', 'mixed', records);
    await put(home, 'archived_sessions', 'copy', records);
    const report = await summarize(home, 2026, false);
    assert.equal(report.totals.sessions, 1);
    assert.equal(report.totals.prompts, 2);
    assert.equal(report.totals.tokens, 50);
    assert.equal(report.totals.modelTurns, 2);
    assert.equal(report.scan.duplicateSessions, 1);
    assert.ok(report.models.some(model => model.name === 'gpt-5.3-codex'));
    assert.equal('firstPrompt' in report, false);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('combining explicitly selected profiles retains all model rows and deduplicates shared history', async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'wrapped-profiles-'));
  try {
    const profiles = ['alpha', 'beta'].map(dir => path.join(temp, dir));
    for (let model = 0; model < 11; model++) {
      const id = `fixture-${model}`;
      const records = [meta(id), start(1, id), context(1, id, `gpt-5.${model}`), prompt(2, 'Synthetic prompt')];
      await put(profiles[model % 2], 'sessions', id, records);
      if (model === 0) await put(profiles[1], 'archived_sessions', id, records);
    }
    const report = await summarize(profiles, 2026, false);
    assert.equal(report.totals.sessions, 11);
    assert.equal(report.totals.modelTurns, 11);
    assert.equal(report.models.length, 11);
    assert.equal(report.scan.duplicateSessions, 1);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});
