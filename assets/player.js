'use strict';

const report = JSON.parse(document.querySelector('#data').textContent);
const totals = report.totals;
const panel = document.querySelector('#panel');
const next = document.querySelector('#next');
const back = document.querySelector('#back');
const sound = document.querySelector('#sound');
const progress = document.querySelector('#progress');
const count = document.querySelector('#count');
const fmt = new Intl.NumberFormat('en-US');
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const date = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const formatDate = day => date.format(new Date(day + 'T00:00:00Z'));
const esc = text => String(text ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const active = totals.activeMinutes < 60 ? `${totals.activeMinutes} min` : `${fmt.format(Math.round(totals.activeMinutes / 60))} hr`;
const topModel = report.models[0];
const activeRange = report.coverage.firstDay && report.coverage.lastDay
  ? `${formatDate(report.coverage.firstDay)} to ${formatDate(report.coverage.lastDay)}` : '';
const slides = [];
let current = 0;

function slide(label, content, options = {}) {
  slides.push({ label, content, ...options });
}

function metric(value, label) {
  return `<span class="stat">${esc(value)}</span>${esc(label)}`;
}

function ranking(items) {
  return `<ol class="rank">${items.map(item => `<li>
    <div class="row"><span>${esc(item.name)}</span><span>${fmt.format(item.count)}</span></div>
    <div class="track" aria-hidden="true"><div class="fill" style="width:${Math.round(100 * item.count / items[0].count)}%"></div></div>
  </li>`).join('')}</ol>`;
}

function calendar() {
  const months = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' });
  return `<div class="calendar" aria-hidden="true">${Array.from({ length: 12 }, (_, month) => {
    const first = new Date(Date.UTC(report.year, month, 1));
    const days = new Date(Date.UTC(report.year, month + 1, 0)).getUTCDate();
    const cells = Array.from({ length: days }, (_, i) => {
      const iso = new Date(Date.UTC(report.year, month, i + 1)).toISOString().slice(0, 10);
      return `<span class="cell${report.heat[iso] ? ' active' : ''}"></span>`;
    });
    const leading = first.getUTCDay();
    const blank = count => '<span class="blank"></span>'.repeat(count);
    return `<div class="month"><b>${months.format(first)}</b>${blank(leading)}${cells.join('')}${blank(42 - leading - days)}</div>`;
  }).join('')}</div>`;
}

function workStyle() {
  const timeEvents = report.clock.reduce((sum, n) => sum + n, 0);
  const lateEvents = report.clock.reduce((sum, n, hour) => sum + (hour < 6 || hour >= 21 ? n : 0), 0);
  if (timeEvents >= 8 && lateEvents / timeEvents >= .35) return ['Night Owl', 'At least 35% of your prompts arrived between 9 PM and 6 AM.'];
  if (totals.longestStreak >= 7) return ['Steady Builder', 'You kept a streak of at least seven consecutive prompt days.'];
  if (totals.toolCalls >= 3 * Math.max(1, totals.prompts) && totals.toolCalls >= 8) {
    return ['Toolsmith', 'You recorded at least three tool calls per prompt overall.'];
  }
  return ['Explorer', 'You used Codex across the sessions recorded in this recap.'];
}

slide(report.demo ? 'Sample data' : 'Local year in review', () => `
  <h1>${report.year}<br>Codex<br>Wrapped</h1>
  <p>${report.name ? esc(report.name) + ', take' : 'Take'} a look back at your year with Codex.</p>
  <button class="action" type="button" id="start">View recap</button>`, { theme: 'cover' });

if (report.firstPrompt) slide('First recorded prompt', () => `
  <h2>${esc(formatDate(report.firstPrompt.date))}</h2><blockquote>${esc(report.firstPrompt.text)}</blockquote>`);

if (totals.activeDays) slide('Activity', () => `
  <h2>${metric(fmt.format(totals.activeDays), 'days with a prompt')}</h2>
  ${calendar()}<p>Longest streak: ${fmt.format(totals.longestStreak)} days. Recorded prompt dates: ${activeRange}.</p>`);

slide('Your year', () => `
  <h2>${metric(fmt.format(totals.prompts), 'recorded prompts')}</h2>
  <p>${fmt.format(totals.sessions)} sessions · ${fmt.format(totals.tokens)} recorded tokens</p>
  ${totals.activeMinutes ? `<p>About ${active} of recorded turn activity. Overlapping turns count once.</p>` : ''}`);

if (topModel) slide('Top model', () => `
  <h2>${esc(topModel.name)}</h2><p>${Math.round(100 * topModel.count / totals.modelTurns)}% of turns with a recorded model.</p>
  ${ranking(report.models)}
  ${totals.turnsWithoutModel ? `<p>${fmt.format(totals.turnsWithoutModel)} turns have no model label in the local logs.</p>` : ''}`, { theme: 'accent' });

if (report.tools.length) slide('Toolbox', () => `
  <h2>${metric(fmt.format(totals.toolCalls), 'recorded tool calls')}</h2>${ranking(report.tools.slice(0, 8))}`);

if (report.skills.length) slide('Skills you mentioned', () => `
  <h2>On repeat</h2><p>Counts reflect explicit skill mentions in your prompts.</p>${ranking(report.skills.slice(0, 8))}`);

if (report.projects?.length) slide('Project folders', () => `
  <h2>Where you worked</h2><p>Ranked by recorded prompts.</p>${ranking(report.projects.slice(0, 8))}`);

if (report.biggestDay) slide('Your Codex clock', () => {
  const peak = report.clock.indexOf(Math.max(...report.clock));
  const hour = new Intl.DateTimeFormat('en-US', { hour: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(2000, 0, 1, peak)));
  return `<h2>${metric(hour, 'was your busiest hour')}</h2>
    <p>Your biggest day was ${formatDate(report.biggestDay.date)} with ${fmt.format(report.biggestDay.prompts)} prompts.</p>
    <p>Timezone: ${esc(report.timezone)}.</p>`;
});

if (totals.tokens) slide('Token usage', () => `
  <h2>${metric(fmt.format(totals.tokens), 'total recorded tokens')}</h2>
  <p>${compact.format(totals.inputTokens)} input · ${compact.format(totals.outputTokens)} output</p>
  <p>${compact.format(totals.cachedTokens)} cached input · ${compact.format(totals.reasoningTokens)} reasoning output.
  These are included in their respective totals.</p>
  <p>Usage recorded in ${fmt.format(totals.tokenSessions)} of ${fmt.format(totals.sessions)} sessions.</p>`);

const [personality, trait] = workStyle();
slide('Your Codex style', () => `<h2>${esc(personality)}</h2><p>${esc(trait)}</p>`, { theme: 'accent' });

const exportDialog = document.querySelector('#story-export');
const exportsList = storyCards(report, personality, fmt, active, formatDate);
const openExports = bindStoryExport(exportDialog, exportsList, report);
document.querySelector('#open-export').onclick = openExports;
slide('Share your recap', () => `
  <h2>Your year, ready to share.</h2><p>${exportsList.length} portrait PNGs with your recap already laid out.</p>
  <button id="share-recap" type="button" class="action">Export images</button>
  ${report.scan.malformed || report.scan.unreadable ? '<p>Some local records could not be read. Totals reflect the available data.</p>' : ''}`);

function show(index) {
  current = Math.max(0, Math.min(slides.length - 1, index));
  const selected = slides[current];
  panel.className = 'panel ' + (selected.theme || '');
  panel.innerHTML = `<article><div class="kicker">${selected.label}</div>${selected.content()}</article>`;
  [...progress.children].forEach((bar, i) => { bar.className = i === current ? 'current' : i < current ? 'past' : ''; });
  count.textContent = `${current + 1} / ${slides.length}`;
  back.disabled = current === 0;
  next.textContent = current === slides.length - 1 ? 'Restart' : 'Next';
  panel.querySelector('#start')?.addEventListener('click', () => { show(1); next.focus(); });
  panel.querySelector('#share-recap')?.addEventListener('click', openExports);
  Music.setEnergy(current === 0 ? 1 : Math.min(4, 1 + Math.floor(current / 2)));
}

progress.replaceChildren(...slides.map(() => document.createElement('span')));
back.onclick = () => show(current - 1);
next.onclick = () => show(current + 1 < slides.length ? current + 1 : 0);
sound.onclick = () => {
  const muted = Music.toggle();
  sound.setAttribute('aria-pressed', String(!muted));
  sound.textContent = muted ? 'Sound off' : 'Sound on';
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden) Music.suspend();
  else if (sound.getAttribute('aria-pressed') === 'true') Music.resume();
});
document.addEventListener('keydown', event => {
  if (exportDialog.open || event.altKey || event.metaKey || event.ctrlKey || event.target?.matches?.('input, textarea, select')) return;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    show(current + (event.key === 'ArrowLeft' ? -1 : 1));
  }
});
show(0);
