import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import path from 'node:path';

const minute = 60_000;
const ignoredPrompt = /^(?:<environment_context>|# AGENTS\.md instructions|<subagent_notification>|<user_action>|<task_notification>)/i;
const automatedTurns = new Set(['goal', 'app_tool_send_message', 'resume_interrupted_task']);
const toolTypes = {
  CommandExecution: 'Shell', FileChange: 'File changes', ImageView: 'Image viewer',
  WebSearch: 'Web search', CollabAgentToolCall: 'Agent collaboration',
};
const toolNames = new Map([
  ['exec_command', 'Shell'], ['shell', 'Shell'], ['local_shell_call', 'Shell'],
  ['write_stdin', 'Terminal input'], ['apply_patch', 'File changes'], ['web_search_call', 'Web search'],
  ['view_image', 'Image viewer'], ['update_plan', 'Task planning'],
  ['spawn_agent', 'Agent collaboration'], ['wait_agent', 'Agent collaboration'],
]);

function add(map, key, n = 1) {
  map.set(key, (map.get(key) || 0) + n);
}

function rank(map) {
  return [...map].sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .map(([name, count]) => ({ name, count }));
}

function textContent(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map(part => typeof part?.text === 'string' ? part.text : '').filter(Boolean).join('\n');
}

function skillNames(text) {
  // Explicit Codex mentions, with plugin-qualified names supported.
  return new Set([...text.matchAll(/(?:^|\s)\$([a-z][a-z0-9]*(?:[-:][a-z0-9]+)+)\b/gi)]
    .map(match => match[1].toLowerCase()));
}

function isBackground(meta) {
  const source = meta.source;
  return Boolean(source && typeof source === 'object' && 'subagent' in source) ||
    (typeof source === 'string' && /^subagent/i.test(source)) ||
    (typeof meta.thread_source === 'string' && /^(?:memory|subagent)/i.test(meta.thread_source));
}

async function* files(dir) {
  let entries;
  try { entries = await readdir(dir, { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return; throw error; }
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* files(file);
    else if (entry.isFile() && /^rollout-.*\.jsonl$/.test(entry.name)) yield file;
  }
}

function loggedTool(item) {
  if (item.type === 'McpToolCall') {
    // Connector names may be workspace-specific. Publish a generic category.
    return item.server === 'functions' ? toolNames.get(item.tool) || 'Function tools' : 'MCP tools';
  }
  if (item.type === 'Extension' && item.kind === 'web_search') return 'Web search';
  return toolTypes[item.type];
}

function responseTool(item) {
  if (['function_call', 'custom_tool_call', 'local_shell_call', 'web_search_call'].includes(item.type)) {
    if (item.namespace) return 'MCP tools';
    return toolNames.get(item.name || item.type) || 'Function tools';
  }
}

function usageNumbers(usage) {
  const number = (v) => Number.isSafeInteger(v) && v >= 0 ? v : 0;
  const input = number(usage.input_tokens);
  const output = number(usage.output_tokens);
  return [number(usage.total_tokens) || input + output, input, output,
    number(usage.cached_input_tokens), number(usage.reasoning_output_tokens)];
}

function cleanLabel(v) {
  return typeof v === 'string' && /^[a-z0-9][a-z0-9._:+/-]{0,79}$/i.test(v) && !v.includes('/')
    ? v : '';
}

async function readSession(file, from, to, details) {
  const size = (await stat(file)).size;
  if (!size) return {};
  const input = createReadStream(file, { encoding: 'utf8', end: size - 1 });
  const reader = createInterface({ input, crlfDelay: Infinity });
  // Forward stream failures to the iterator, including failures between stat and open.
  input.on('error', () => {});
  let meta = {}, turnId, serial = 0, priorUsage, malformed = 0;
  const turns = new Map(), prompts = [], legacyPrompts = [], responses = [];
  const tools = new Map(), legacyTools = new Map(), usage = new Map(), legacyUsage = [];
  const modernUsageTurns = new Set();
  const inYear = ms => ms >= from && ms < to;
  const items = new Set(), calls = new Set();
  let firstUsageRecord = Infinity;
  const getTurn = (id) => {
    if (!id) return undefined;
    if (!turns.has(id)) turns.set(id, { id, start: Infinity, end: -Infinity });
    return turns.get(id);
  };
  function prompt(target, content, ms, id, hasAttachment = false) {
    const text = textContent(content).trim();
    if ((!text && !hasAttachment) || ignoredPrompt.test(text)) return;
    target.push({ ms, id, skills: [...skillNames(text)], text: details ? text.slice(0, 180) : undefined });
  }
  try {
    for await (const line of reader) {
      if (!line.trim()) continue;
      let row;
      try { row = JSON.parse(line); } catch { malformed++; continue; }
      if (!row || typeof row !== 'object') continue;
      const p = row.payload;
      if (!p || typeof p !== 'object') continue;
      const ms = Date.parse(row.timestamp);
      if (row.type === 'session_meta') {
        // A copied legacy fork can have multiple headers. The first one owns its rollout.
        if (!meta.id) meta = p;
        if (isBackground(meta)) return { excluded: true };
        continue;
      }
      if (!Number.isFinite(ms) || ms >= to) continue;
      if (row.type === 'turn_context') {
        turnId = p.turn_id || turnId || ('turn-' + ++serial);
        const turn = getTurn(turnId);
        turn.contextAt = Math.min(turn.contextAt ?? Infinity, ms);
        turn.model = cleanLabel(p.model) || turn.model;
        turn.cwd = details && typeof p.cwd === 'string' ? p.cwd : turn.cwd;
        continue;
      }
      if (row.type === 'token_usage_record') {
        if (p.usage && p.response_id) {
          firstUsageRecord = Math.min(firstUsageRecord, ms);
          if (p.turn_id) modernUsageTurns.add(p.turn_id);
          if (inYear(ms)) usage.set(p.response_id, usageNumbers(p.usage));
        }
        continue;
      }
      if (row.type === 'response_item' && inYear(ms)) {
        const tool = responseTool(p);
        if (tool && (!p.call_id || !calls.has(p.call_id))) {
          add(legacyTools, tool);
          if (p.call_id) calls.add(p.call_id);
        }
        if (p.type === 'message' && p.role === 'user') {
          prompt(responses, p.content, ms, turnId, p.content?.some?.(part => part.type === 'input_image'));
        }
      }
      if (row.type !== 'event_msg') continue;
      if (['task_started', 'turn_started'].includes(p.type)) {
        turnId = p.turn_id || ('turn-' + ++serial);
        const turn = getTurn(turnId);
        turn.start = Math.min(turn.start, Number.isFinite(p.started_at) ? p.started_at * 1000 : ms);
        turn.trigger = p.turn_attribution?.turn_trigger;
        turn.model = cleanLabel(p.model) || turn.model;
      }
      const turn = getTurn(p.turn_id || turnId);
      if (['task_complete', 'turn_complete', 'turn_aborted'].includes(p.type) && turn) {
        turn.end = Math.max(turn.end, Number.isFinite(p.completed_at) ? p.completed_at * 1000 : ms);
      }
      if (p.type === 'item_completed' && p.item) {
        const item = p.item;
        if (item.id && items.has(item.id)) continue;
        if (item.id) items.add(item.id);
        if (turn && Number.isFinite(p.completed_at_ms)) turn.end = Math.max(turn.end, p.completed_at_ms);
        if (!inYear(ms)) continue;
        if (item.type === 'UserMessage') {
          prompt(prompts, item.content, ms, turn?.id, item.content?.some?.(part => /image/i.test(part.type)));
        }
        const tool = loggedTool(item);
        if (tool) add(tools, tool);
      }
      if (p.type === 'user_message' && inYear(ms)) {
        prompt(legacyPrompts, p.message ?? p.content, ms, turn?.id, Boolean(p.images?.length));
      }
      if (p.type === 'token_count' && p.info?.total_token_usage) {
        const total = usageNumbers(p.info.total_token_usage);
        if (inYear(ms)) {
          const values = total.map((n, i) => n >= (priorUsage?.[i] || 0) ? n - (priorUsage?.[i] || 0) : n);
          legacyUsage.push({ ms, id: turn?.id, values });
        }
        priorUsage = total;
      }
    }
  } finally {
    reader.close();
    input.destroy();
  }
  // A single rollout may persist one turn canonically and another as response items.
  // Select the best available representation per turn, never sum mirrored events.
  const canonicalTurnIds = new Set(prompts.map(prompt => prompt.id).filter(Boolean));
  const fromLegacy = legacyPrompts.filter(prompt => prompt.id ? !canonicalTurnIds.has(prompt.id) : !prompts.length);
  const eventTurnIds = new Set([...canonicalTurnIds, ...fromLegacy.map(prompt => prompt.id).filter(Boolean)]);
  const events = [...prompts, ...fromLegacy];
  const fromResponses = responses.filter(prompt => prompt.id ? !eventTurnIds.has(prompt.id) : !events.length);
  const recordedPrompts = [...events, ...fromResponses];
  const earlierUsage = legacyUsage.filter(record => record.ms < firstUsageRecord && !modernUsageTurns.has(record.id));
  return {
    id: meta.session_id || meta.id || (path.basename(file).match(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i)?.[0] ?? file),
    prompts: recordedPrompts.filter(p => !automatedTurns.has(turns.get(p.id)?.trigger)),
    turns, malformed, cwd: details ? meta.cwd : undefined,
    tools: legacyTools.size ? legacyTools : tools,
    usage: [...earlierUsage.map(record => record.values), ...usage.values()],
  };
}

function unionMinutes(intervals) {
  let total = 0, end = -Infinity;
  for (const [start, nextEnd] of intervals.sort(([a], [b]) => a - b)) {
    total += Math.max(0, nextEnd - Math.max(start, end));
    end = Math.max(end, nextEnd);
  }
  return Math.round(total / minute);
}

function dayKey(ms) {
  const d = new Date(ms);
  const pad = n => String(n).padStart(2, '0');
  return [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-');
}

function longestStreak(days) {
  let longest = 0, streak = 0, previous;
  for (const date of days) {
    const current = Date.parse(date);
    streak = current - previous === 86_400_000 ? streak + 1 : 1;
    longest = Math.max(longest, streak);
    previous = current;
  }
  return longest;
}

export async function summarize(homes, year, details) {
  const from = new Date(year, 0, 1).getTime(), to = new Date(year + 1, 0, 1).getTime();
  const totals = { sessions: 0, prompts: 0, activeDays: 0, activeMinutes: 0, longestStreak: 0,
    toolCalls: 0, tokens: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0,
    reasoningTokens: 0, modelTurns: 0, turnsWithoutModel: 0, tokenSessions: 0 };
  const models = new Map(), tools = new Map(), skills = new Map(), projects = new Map(), heat = new Map();
  const clock = Array(24).fill(0), seen = new Set(), intervals = [];
  const scan = { files: 0, unreadable: 0, malformed: 0, duplicateSessions: 0 };
  let firstPrompt;
  for (const home of new Set([homes].flat())) {
    for (const dir of ['sessions', 'archived_sessions']) {
      for await (const file of files(path.join(home, dir))) {
        scan.files++;
        let data;
        try { data = await readSession(file, from, to, details); }
        catch (error) {
          if (error.code === 'ENOENT' || error.code === 'EACCES' || error.code === 'EPERM') {
            scan.unreadable++;
            continue;
          }
          throw error;
        }
        if (!data.id) continue;
        if (seen.has(data.id)) { scan.duplicateSessions++; continue; }
        seen.add(data.id);
        scan.malformed += data.malformed;
        const recordedTurns = [...data.turns.values()].filter(turn => {
          const at = Math.min(turn.start, turn.contextAt ?? Infinity);
          return at >= from && at < to;
        });
        if (!(data.prompts.length || data.tools.size || data.usage.some(row => row[0]) || recordedTurns.length)) continue;
        totals.sessions++;
        for (const p of data.prompts) {
          totals.prompts++;
          add(heat, dayKey(p.ms));
          clock[new Date(p.ms).getHours()]++;
          for (const skill of p.skills) add(skills, skill);
          if (details && p.text && (!firstPrompt || p.ms < firstPrompt.ms)) firstPrompt = p;
          const project = data.turns.get(p.id)?.cwd || data.cwd;
          if (details && project) add(projects, path.basename(project) || '(root)');
        }
        for (const turn of data.turns.values()) {
          if (turn.end >= from && turn.start < to && turn.end > turn.start) {
            intervals.push([Math.max(turn.start, from), Math.min(turn.end, to)]);
          }
        }
        for (const turn of recordedTurns) {
          if (turn.model) {
            add(models, turn.model);
            totals.modelTurns++;
          } else {
            totals.turnsWithoutModel++;
          }
        }
        if (data.usage.some(row => row[0])) totals.tokenSessions++;
        for (const [tool, count] of data.tools) {
          add(tools, tool, count);
          totals.toolCalls += count;
        }
        for (const [total, input, output, cached, reasoning] of data.usage) {
          totals.tokens += total;
          totals.inputTokens += input;
          totals.outputTokens += output;
          totals.cachedTokens += cached;
          totals.reasoningTokens += reasoning;
        }
      }
    }
  }
  const days = [...heat.keys()].sort();
  totals.activeDays = days.length;
  totals.activeMinutes = unionMinutes(intervals);
  totals.longestStreak = longestStreak(days);
  const [biggestDay] = [...heat].sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
  return {
    year, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    totals, models: rank(models), tools: rank(tools), skills: rank(skills),
    heat: Object.fromEntries(heat), clock, scan,
    coverage: { firstDay: days[0] ?? null, lastDay: days.at(-1) ?? null },
    biggestDay: biggestDay ? { date: biggestDay[0], prompts: biggestDay[1] } : null,
    ...(details ? { projects: rank(projects),
      firstPrompt: firstPrompt ? { date: dayKey(firstPrompt.ms), text: firstPrompt.text } : null } : {}),
  };
}
