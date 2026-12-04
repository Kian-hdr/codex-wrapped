const STORY_WIDTH = 1080;
const STORY_HEIGHT = 1920;
const storyThemes = [
  ['Midnight blue', '#142a57', '#a9caff'],
  ['Violet', '#2d1b51', '#d2baef'],
  ['Evergreen', '#0b3a31', '#96e2c6'],
  ['Graphite', '#333944', '#e3e8f1'],
];

function storyCards(report, style, fmt, active, formatDate) {
  const t = report.totals;
  const card = (id, title, value, rows) => ({ id, title, value, rows });
  const output = [
    card('summary', 'My Codex year', String(report.year), [
      ['Total tokens', fmt.format(t.tokens)], ['Prompts', fmt.format(t.prompts)],
      ['Sessions', fmt.format(t.sessions)], ['Days with a prompt', fmt.format(t.activeDays)],
    ]),
  ];
  if (t.prompts) {
    output.push(card('activity', 'Days with a prompt', fmt.format(t.activeDays), [
      ['Longest streak', t.longestStreak + ' days'],
      ...(t.activeMinutes ? [['Recorded activity', active]] : []),
      ...(report.biggestDay ? [['Busiest day', formatDate(report.biggestDay.date)],
        ['Prompts that day', fmt.format(report.biggestDay.prompts)]] : []),
    ]));
  }
  if (t.tokens) {
    output.push(card('tokens', 'Total tokens', fmt.format(t.tokens), [
      ['Input', fmt.format(t.inputTokens)], ['Output', fmt.format(t.outputTokens)],
      ['Cached input', fmt.format(t.cachedTokens)], ['Reasoning output', fmt.format(t.reasoningTokens)],
    ]));
  }
  // Preserve public model families. Group Custom provider aliases on share images.
  const publicModels = new Map();
  for (const model of report.models) {
    const name = /^(?:gpt-(?:[3-9](?:\.[0-9]+)?|4o)(?:-(?:nano|mini|max|pro|turbo|codex|instant|thinking|sol|astra|terra|luna))*|o[1-9](?:-(?:mini|pro|preview))?|codex-mini-latest)(?:-\d{4}-\d{2}-\d{2})?$/i.test(model.name)
      ? model.name : 'Other model';
    publicModels.set(name, (publicModels.get(name) || 0) + model.count);
  }
  const modelRows = [...publicModels].sort((a, b) => b[1] - a[1]);
  for (let i = 0; i < modelRows.length; i += 4) {
    output.push(card('models-' + (1 + i / 4), i ? 'More models' : 'Turns by model',
      i ? null : fmt.format(t.modelTurns),
      modelRows.slice(i, i + 4).map(([model, count]) => [model, fmt.format(count)])));
  }
  if (report.tools.length) {
    output.push(card('tools', 'Tool calls', fmt.format(t.toolCalls),
      report.tools.slice(0, 4).map(({ name, count }) => [name, fmt.format(count)])));
  }
  output.push(card('style', 'My Codex style', style, []));
  return output;
}

function drawStory(canvas, card, theme, year, demo) {
  canvas.width = STORY_WIDTH;
  canvas.height = STORY_HEIGHT;
  const ctx = canvas.getContext('2d');
  const [, color, accent] = theme;
  const bg = ctx.createLinearGradient(0, 0, 950, STORY_HEIGHT);
  bg.addColorStop(0, color);
  bg.addColorStop(1, '#05070c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT);
  ctx.save();
  ctx.globalAlpha = .12;
  ctx.strokeStyle = accent;
  ctx.beginPath();
  for (let x = 36; x < STORY_WIDTH; x += 72) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 620);
  }
  for (let y = 0; y < 620; y += 72) {
    ctx.moveTo(0, y);
    ctx.lineTo(STORY_WIDTH, y);
  }
  ctx.stroke();
  ctx.restore();

  // Keep essential content within x=100–980, y=290–1230. Platform chrome can occupy
  // the surrounding full-bleed background without covering text.
  const left = 100;
  const width = 880;
  function line(value, y, size, weight, color, max = width, x = left, align = 'left') {
    const text = String(value);
    ctx.textAlign = align;
    ctx.fillStyle = color;
    const setFont = px => { ctx.font = `${weight} ${px}px system-ui, sans-serif`; };
    setFont(size);
    const measured = ctx.measureText(text).width;
    if (measured > max) setFont(Math.floor(size * max / measured));
    ctx.fillText(text, x, y, max);
  }

  ctx.fillStyle = accent;
  ctx.fillRect(left, 293, 94, 7);
  line(demo ? 'CODEX WRAPPED  /  DEMO' : 'CODEX WRAPPED', 352, 40, 700, accent);
  line(String(year), 352, 40, 700, accent, 155, 980, 'right');
  line(card.title, 480, 76, 750, '#f3f6ff');
  if (card.value) line(card.value, card.rows.length ? 647 : 800, card.rows.length ? 132 : 142, 780, accent);
  const firstRow = card.value ? 790 : 625;
  card.rows.forEach(([label, value], index) => {
    const y = firstRow + index * 128;
    ctx.strokeStyle = '#ffffff3d';
    ctx.beginPath();
    ctx.moveTo(left, y - 67);
    ctx.lineTo(980, y - 67);
    ctx.stroke();
    line(label, y, 45, 520, '#e0e7f8', 410);
    line(value, y, 48, 680, '#f3f6ff', 395, 980, 'right');
  });
}

function pngBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG export failed.')), 'image/png');
  });
}

function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

const crcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
  let crc = byte;
  for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  return crc;
});

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

// PNGs are already compressed. A stored ZIP keeps export offline and avoids browser
// download throttling for a sequence of separate files.
async function zipPngs(entries) {
  const local = [];
  const central = [];
  const encoder = new TextEncoder();
  let offset = 0, centralSize = 0;
  for (const { name, blob } of entries) {
    const filename = encoder.encode(name);
    const data = new Uint8Array(await blob.arrayBuffer());
    const crc = crc32(data);
    const header = new DataView(new ArrayBuffer(30));
    header.setUint32(0, 0x04034b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(12, 0x21, true);
    header.setUint32(14, crc, true);
    header.setUint32(18, data.byteLength, true);
    header.setUint32(22, data.byteLength, true);
    header.setUint16(26, filename.byteLength, true);
    local.push(header.buffer, filename, data);

    const directory = new DataView(new ArrayBuffer(46));
    directory.setUint32(0, 0x02014b50, true);
    directory.setUint16(4, 20, true);
    directory.setUint16(6, 20, true);
    directory.setUint16(14, 0x21, true);
    directory.setUint32(16, crc, true);
    directory.setUint32(20, data.byteLength, true);
    directory.setUint32(24, data.byteLength, true);
    directory.setUint16(28, filename.byteLength, true);
    directory.setUint32(42, offset, true);
    central.push(directory.buffer, filename);
    offset += header.byteLength + filename.byteLength + data.byteLength;
    centralSize += directory.byteLength + filename.byteLength;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...local, ...central, end.buffer], { type: 'application/zip' });
}

function bindStoryExport(dialog, cards, report) {
  const canvas = dialog.querySelector('canvas');
  const chooser = dialog.querySelector('select');
  const theme = dialog.querySelector('#theme');
  const one = dialog.querySelector('#download-one');
  const all = dialog.querySelector('#download-all');
  const status = dialog.querySelector('#export-status');
  const basename = `codex-wrapped-${report.year}${report.demo ? '-demo' : ''}`;
  chooser.replaceChildren(...cards.map((card, index) => new Option(card.title, index)));
  storyThemes.forEach(([name], i) => theme.add(new Option(name, i)));
  const filename = (card, index) => `${String(index + 1).padStart(2, '0')}-${basename}-${card.id}.png`;
  function paint() {
    drawStory(canvas, cards[chooser.selectedIndex], storyThemes[theme.selectedIndex], report.year, report.demo);
  }
  chooser.onchange = paint;
  theme.onchange = paint;

  async function download(button, work) {
    for (const control of [one, all, theme, chooser]) control.disabled = true;
    status.textContent = 'Preparing download…';
    try {
      const [blob, name] = await work();
      saveBlob(blob, name);
      status.textContent = 'Download ready.';
    } catch {
      status.textContent = 'The download could not be prepared. Try again.';
    } finally {
      for (const control of [one, all, theme, chooser]) control.disabled = false;
      if (dialog.open) button.focus();
    }
  }

  one.onclick = () => download(one, async () => {
    const index = chooser.selectedIndex;
    return [await pngBlob(canvas), filename(cards[index], index)];
  });
  all.onclick = () => download(all, async () => {
    const scratch = document.createElement('canvas');
    const entries = [];
    for (const [index, card] of cards.entries()) {
      drawStory(scratch, card, storyThemes[theme.selectedIndex], report.year, report.demo);
      entries.push({ name: filename(card, index), blob: await pngBlob(scratch) });
    }
    return [await zipPngs(entries), basename + '-stories.zip'];
  });

  return () => {
    if (dialog.open) return;
    status.textContent = '';
    paint();
    dialog.showModal();
  };
}
