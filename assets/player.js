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
let cardTheme = 0;

function slide(label, content, options = {}) {
  slides.push({ label, content, ...options });
}

function metric(value, label) {
  return `<span class="stat">${esc(value)}</span>${esc(label)}`;
}

function ranking(items) {
  return `<ol class="rank">${items.slice(0, 5).map(item => `<li>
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
    return `<div class="month"><b>${months.format(first)}</b>${'<span></span>'.repeat(first.getUTCDay())}${cells.join('')}</div>`;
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

if (totals.prompts) slide('Quick quiz', () => `
  <h2>How many prompts did you send?</h2>
  <form id="quiz"><input id="guess" aria-label="Your guess" type="number" inputmode="numeric" min="0" step="1" required>
  <button type="submit" class="action">Reveal</button></form>
  <p id="reveal" role="status">Take a guess.</p>`, { theme: 'accent' });

slide('Your year', () => `
  <h2>${metric(fmt.format(totals.prompts), 'recorded prompts')}</h2>
  <p>${fmt.format(totals.sessions)} sessions${totals.activeMinutes ? ` and about ${active} of recorded turn activity. Overlapping turns count once.` : '.'}</p>`);

if (topModel) slide('Top model', () => `
  <h2>${esc(topModel.name)}</h2><p>${Math.round(100 * topModel.count / totals.modelTurns)}% of turns with a recorded model.</p>
  ${ranking(report.models)}`, { theme: 'accent' });

if (report.tools.length) slide('Toolbox', () => `
  <h2>${metric(fmt.format(totals.toolCalls), 'recorded tool calls')}</h2>${ranking(report.tools)}`);

if (report.skills.length) slide('Skills you mentioned', () => `
  <h2>On repeat</h2><p>Counts reflect explicit skill mentions in your prompts.</p>${ranking(report.skills)}`);

if (report.projects?.length) slide('Project folders', () => `
  <h2>Where you worked</h2><p>Ranked by recorded prompts.</p>${ranking(report.projects)}`);

if (report.biggestDay) slide('Your Codex clock', () => {
  const peak = report.clock.indexOf(Math.max(...report.clock));
  const hour = new Intl.DateTimeFormat('en-US', { hour: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(2000, 0, 1, peak)));
  return `<h2>${metric(hour, 'was your busiest hour')}</h2>
    <p>Your biggest day was ${formatDate(report.biggestDay.date)} with ${fmt.format(report.biggestDay.prompts)} prompts.</p>
    <p>Timezone: ${esc(report.timezone)}.</p>`;
});

if (totals.tokens) slide('Token usage', () => `
  <h2>${metric(compact.format(totals.tokens), 'recorded tokens')}</h2>
  <p>${compact.format(totals.inputTokens)} input · ${compact.format(totals.outputTokens)} output ·
  ${compact.format(totals.cachedTokens)} cached input. Cached input is included in the input total.</p>`);

const [personality, trait] = workStyle();
slide('Your Codex style', () => `<h2>${esc(personality)}</h2><p>${esc(trait)}</p>`, { theme: 'accent' });

const themes = [
  ['Midnight blue', '#0a1021', '#a6c7ff'],
  ['Violet', '#17102d', '#d2baef'],
  ['Evergreen', '#071d19', '#96e2c6'],
  ['Graphite', '#171717', '#e3e3e3'],
];
slide('Summary card', () => `
  <h2>Take your year with you.</h2><canvas width="1080" height="1920" id="card" role="img" aria-label="Codex Wrapped summary card"></canvas>
  <div class="card-actions"><button type="button" id="theme">Color: ${themes[cardTheme][0]}</button>
  <button type="button" id="download" class="action">Save PNG</button></div>
  ${report.scan.malformed || report.scan.unreadable ? '<p>Some local records could not be read. Totals reflect the available data.</p>' : ''}`);

function drawCard(canvas) {
  const ctx = canvas.getContext('2d');
  const [, background, accent] = themes[cardTheme];
  const gradient = ctx.createLinearGradient(0, 0, 1080, 1620);
  gradient.addColorStop(0, background);
  gradient.addColorStop(1, '#050608');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 1080, 1920);
  ctx.strokeStyle = accent;
  ctx.globalAlpha = .15;
  for (let x = 0; x < 1080; x += 72) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 560); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = accent;
  ctx.font = '600 40px ui-monospace, monospace';
  ctx.fillText(`›_  CODEX WRAPPED${report.demo ? ' / SAMPLE DATA' : ''}`, 80, 160, 920);
  ctx.fillStyle = '#ededed';
  ctx.font = '750 200px system-ui, sans-serif';
  ctx.fillText(String(report.year), 70, 425);
  ctx.font = '700 80px system-ui, sans-serif';
  ctx.fillText(personality, 80, 610, 920);
  const stats = [
    [fmt.format(totals.prompts), 'Recorded prompts'], [fmt.format(totals.activeDays), 'Active days'],
    [fmt.format(totals.sessions), 'Sessions'], totals.activeMinutes ? [active, 'Recorded turn activity'] :
      [fmt.format(totals.toolCalls), 'Recorded tool calls'],
  ];
  stats.forEach(([value, label], index) => {
    const y = 830 + 202 * index;
    ctx.strokeStyle = '#434956';
    ctx.beginPath(); ctx.moveTo(80, y - 85); ctx.lineTo(1000, y - 85); ctx.stroke();
    ctx.fillStyle = accent;
    ctx.font = '700 104px system-ui, sans-serif';
    ctx.fillText(value, 80, y + 35, 920);
    ctx.fillStyle = '#d0d4df';
    ctx.font = '45px system-ui, sans-serif';
    ctx.fillText(label, 80, y + 103, 920);
  });
  ctx.fillStyle = accent;
  ctx.font = '40px ui-monospace, monospace';
  ctx.fillText('$codex-wrapped', 80, 1780);
}

function enableCard() {
  const canvas = panel.querySelector('#card');
  if (!canvas) return;
  drawCard(canvas);
  const theme = panel.querySelector('#theme');
  theme.onclick = () => {
    cardTheme = (cardTheme + 1) % themes.length;
    theme.textContent = 'Color: ' + themes[cardTheme][0];
    drawCard(canvas);
  };
  panel.querySelector('#download').onclick = () => canvas.toBlob(blob => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.download = `codex-wrapped-${report.year}${report.demo ? '-demo' : ''}.png`;
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  });
}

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
  panel.querySelector('#quiz')?.addEventListener('submit', event => {
    event.preventDefault();
    const guessed = Number(panel.querySelector('#guess').value);
    const result = guessed === totals.prompts ? 'Exactly right.' : 'You sent ' + fmt.format(totals.prompts) + ' prompts.';
    panel.querySelector('#reveal').textContent = result;
  });
  Music.setEnergy(current === 0 ? 1 : Math.min(4, 1 + Math.floor(current / 2)));
  enableCard();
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
  if (event.altKey || event.metaKey || event.ctrlKey || event.target?.matches?.('input, textarea')) return;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    show(current + (event.key === 'ArrowLeft' ? -1 : 1));
  }
});
show(0);
