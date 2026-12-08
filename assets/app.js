import {CONFIG} from './config.js';
import {TILE_M,layoutDimensions,PATTERNS,number,money,createProject,validateProject,resizeProject,applyPattern,patternColor,lineCells,floodFill,estimate} from './model.js?v=2';

const $ = id => document.getElementById(id);
const colors = Object.fromEntries(CONFIG.colors.map(c => [c.id, c]));
const storageKey = 'modulo-floor-project-v1';

const THEME = {
  canvas: '#eceef1', dots: '#0f172a14', shadow: '#0f172a2e',
  dim: '#8a919b', dimText: '#5f6670', outline: '#c3c8cf',
  off: '#dde0e4', offMark: '#b5bbc3', grid: '#0f172a4d',
  partial: '#e09b2aaa', focusOuter: '#ffffff', focusInner: '#16181d'
};

let project = createProject(), selected = 'yellow', tool = 'brush', zoom = 1, pan = {x: 0, y: 0};
let hover = null, cursor = [0, 0], gesture = null, keyboard = false;
let undoStack = [], redoStack = [], toastTimer, saveTimer, framePending = false, view = {};

try { const saved = localStorage.getItem(storageKey); if (saved) project = validateProject(JSON.parse(saved)); } catch {}
selected = project.accent;

const clone = p => ({...p, tiles: p.tiles.slice()});
const decimal = n => n.toLocaleString('pl-PL', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const escape = text => String(text).replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));

function toast(message, error = false) {
  clearTimeout(toastTimer);
  const el = $('toast');
  el.textContent = message;
  el.classList.toggle('error', error);
  el.hidden = false;
  toastTimer = setTimeout(() => el.hidden = true, error ? 6000 : 2800);
}

function autoSave() {
  clearTimeout(saveTimer);
  $('saved-state').classList.add('pending');
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(project)); $('saved-state').textContent = 'Zapisano'; $('saved-state').classList.remove('pending', 'failed'); }
    catch { $('saved-state').textContent = 'Brak zapisu lokalnego'; $('saved-state').classList.add('failed'); }
  }, 250);
}

function history(before) { undoStack.push(before); if (undoStack.length > 50) undoStack.shift(); redoStack = []; autoSave(); update(); }
function edit(fn) {
  const before = clone(project);
  const next = fn(project);
  if (next) project = next;
  if (JSON.stringify(before) !== JSON.stringify(project)) history(before); else update();
}

/* ---------- Kolory i narzędzia ---------- */

function pickColor(id) {
  if (!colors[id]) return;
  selected = id;
  document.querySelectorAll('.swatch').forEach(b => { const on = b.dataset.color === id; b.classList.toggle('selected', on); b.setAttribute('aria-pressed', String(on)); });
  $('selected-dot').style.background = colors[id].hex;
  $('selected-name').textContent = colors[id].name;
  scheduleDraw();
}

const HINTS = {
  brush: 'Przeciągnij, aby malować',
  fill: 'Kliknij obszar jednego koloru',
  line: 'Przeciągnij od początku do końca linii',
  rect: 'Przeciągnij, aby zaznaczyć prostokąt',
  pick: 'Kliknij płytkę, aby pobrać kolor',
  erase: 'Wyłączone pola nie wliczają się do zakupu',
  pan: 'Przeciągnij widok · Shift + przeciągnięcie działa zawsze'
};

function setTool(value) {
  tool = value;
  document.querySelectorAll('.tool').forEach(b => { const on = b.dataset.tool === tool; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
  canvas.style.cursor = tool === 'pan' ? 'grab' : tool === 'pick' ? 'copy' : 'crosshair';
  $('tool-hint').textContent = HINTS[tool];
  scheduleDraw();
}

for (const color of CONFIG.colors) {
  const button = document.createElement('button');
  button.className = 'swatch';
  button.dataset.color = color.id;
  button.title = color.name + ' · ' + color.sku;
  button.setAttribute('aria-label', color.name);
  button.setAttribute('aria-pressed', 'false');
  const sw = document.createElement('span'); sw.className = 'color'; sw.style.background = color.hex;
  const label = document.createElement('span'); label.className = 'name'; label.textContent = color.name;
  button.append(sw, label);
  button.addEventListener('click', () => pickColor(color.id));
  $('palette').append(button);
  for (const id of ['base-color', 'accent-color']) {
    const option = document.createElement('option'); option.value = color.id; option.textContent = color.name; $(id).append(option);
  }
}

function drawPatternButtons() {
  const base = $('base-color').value || project.base, accent = $('accent-color').value || project.accent;
  const ns = 'http://www.w3.org/2000/svg';
  $('patterns').replaceChildren();
  for (const pattern of PATTERNS) {
    const active = project.pattern === pattern.id;
    const button = document.createElement('button');
    button.className = 'pattern' + (active ? ' selected' : '');
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute('aria-label', 'Wzór: ' + pattern.name);
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 96 64');
    for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) {
      const rect = document.createElementNS(ns, 'rect');
      rect.setAttribute('x', c * 16); rect.setAttribute('y', r * 16);
      rect.setAttribute('width', 15.4); rect.setAttribute('height', 15.4);
      rect.setAttribute('fill', colors[patternColor(pattern.id, c, r, 6, 4, base, accent)].hex);
      svg.append(rect);
    }
    const name = document.createElement('span'); name.textContent = pattern.name;
    button.append(svg, name);
    button.addEventListener('click', () => edit(p => applyPattern(p, pattern.id, $('base-color').value, $('accent-color').value)));
    $('patterns').append(button);
  }
}

/* ---------- Kosztorys ---------- */

function summary() {
  const bill = estimate(project);
  $('tile-count').textContent = bill.active.toLocaleString('pl-PL');
  $('area').textContent = decimal(bill.area);
  $('purchase-count').textContent = bill.totalTiles + ' szt.' + (bill.extra ? ' (w tym ' + bill.extra + ' zapasu)' : '');
  $('parcel-count').textContent = bill.parcels + ' × ' + money(CONFIG.shippingCents) + ' · do ' + CONFIG.tilesPerParcel + ' szt./paczka';
  $('tiles-cost').textContent = money(bill.tileCents);
  $('shipping-cost').textContent = money(bill.shippingCents);
  $('total-cost').textContent = money(bill.totalCents);
  $('grid-description').textContent = project.cols + ' × ' + project.rows + ' płytek · układ ' + decimal(bill.layout.width) + ' × ' + decimal(bill.layout.length) + ' m';

  $('bill-colors').replaceChildren();
  for (const item of bill.items) {
    const row = document.createElement('div');
    row.className = 'bill-color';
    row.title = item.sku + ' · ' + item.placed + ' w projekcie + ' + item.reserve + ' zapasu';
    const dot = document.createElement('span'); dot.className = 'color-dot'; dot.style.background = item.hex;
    const name = document.createElement('span'); name.textContent = item.name;
    const count = document.createElement('strong'); count.textContent = item.quantity + ' szt.';
    const cost = document.createElement('small'); cost.textContent = money(item.cents);
    row.append(dot, name, count, cost);
    $('bill-colors').append(row);
  }
  if (!bill.items.length) { const empty = document.createElement('p'); empty.className = 'hint'; empty.textContent = 'Brak aktywnych płytek.'; $('bill-colors').append(empty); }

  $('cut-note').textContent = [
    bill.cut ? 'Do docięcia: ' + bill.cut + ' szt.' : '',
    bill.excluded ? 'Wyłączone pola: ' + bill.excluded + '.' : ''
  ].filter(Boolean).join(' ');

  $('undo').disabled = !undoStack.length;
  $('redo').disabled = !redoStack.length;
  return bill;
}

function update(sync = true) {
  if (sync) {
    for (const [id, value] of [['room-width', decimal(project.width)], ['room-length', decimal(project.length)], ['project-name', project.name], ['base-color', project.base], ['accent-color', project.accent], ['reserve', String(project.reserve)], ['tile-fit', project.fit]])
      if (document.activeElement !== $(id)) $(id).value = value;
    drawPatternButtons();
  }
  summary();
  scheduleDraw();
}

/* ---------- Formularze ---------- */

$('base-color').value = project.base;
$('accent-color').value = project.accent;

$('size-form').addEventListener('submit', event => {
  event.preventDefault();
  try {
    const next = {...resizeProject(project, $('room-width').value, $('room-length').value, $('preserve').checked), fit: $('tile-fit').value};
    edit(() => next);
    zoom = 1; pan = {x: 0, y: 0}; cursor = [0, 0];
    update();
  } catch (error) { toast(error.message, true); }
});
for (const id of ['base-color', 'accent-color']) $(id).addEventListener('change', () => edit(p => ({...p, base: $('base-color').value, accent: $('accent-color').value})));
$('project-name').addEventListener('change', () => edit(p => ({...p, name: $('project-name').value.trim() || 'Mój projekt podłogi'})));
$('project-name').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
$('tile-fit').addEventListener('change', () => { edit(p => ({...p, fit: $('tile-fit').value})); zoom = 1; pan = {x: 0, y: 0}; scheduleDraw(); });
$('reserve').addEventListener('change', () => edit(p => ({...p, reserve: number($('reserve').value)})));
$('tools').addEventListener('click', event => { const b = event.target.closest('[data-tool]'); if (b) setTool(b.dataset.tool); });

$('undo').addEventListener('click', () => { if (!undoStack.length || gesture) return; redoStack.push(clone(project)); project = undoStack.pop(); hover = null; cursor = [0, 0]; autoSave(); update(); });
$('redo').addEventListener('click', () => { if (!redoStack.length || gesture) return; undoStack.push(clone(project)); project = redoStack.pop(); hover = null; cursor = [0, 0]; autoSave(); update(); });
$('mirror-x').addEventListener('click', () => edit(p => ({...p, tiles: p.tiles.map((_, i) => p.tiles[Math.floor(i / p.cols) * p.cols + p.cols - 1 - i % p.cols])})));
$('mirror-y').addEventListener('click', () => edit(p => ({...p, tiles: p.tiles.map((_, i) => p.tiles[(p.rows - 1 - Math.floor(i / p.cols)) * p.cols + i % p.cols])})));
$('fill-all').addEventListener('click', () => edit(p => ({...p, pattern: 'solid', tiles: p.tiles.map(c => c === null ? null : selected)})));

/* ---------- Płótno ---------- */

const canvas = $('floor-canvas');
const ctx = canvas.getContext('2d');

function scheduleDraw() { if (!framePending) { framePending = true; requestAnimationFrame(() => { framePending = false; draw(); }); } }

function fitView(w, h) {
  const layout = layoutDimensions(project);
  const scale = Math.min((w - 96) / layout.width, (h - 96) / layout.length) * zoom;
  return {scale, x: (w - layout.width * scale) / 2 + 8 + pan.x, y: (h - layout.length * scale) / 2 + 8 + pan.y, w, h};
}

function drawTile(context, x, y, w, h, color, grid = true) {
  context.fillStyle = color;
  context.fillRect(x, y, w, h);
  if (grid) { context.strokeStyle = THEME.grid; context.lineWidth = .7; context.strokeRect(x + .5, y + .5, Math.max(0, w - 1), Math.max(0, h - 1)); }
  if (w > 14 && h > 14) {
    context.strokeStyle = color === '#e8e9e4' ? '#7a808822' : '#ffffff12';
    context.lineWidth = Math.max(.4, w / 60);
    for (let k = 1; k < 5; k++) { context.beginPath(); context.moveTo(x + w * .18, y + h * k / 6); context.lineTo(x + w * .82, y + h * k / 6); context.stroke(); }
  }
}

function paintFloor(context, v, forExport = false) {
  const layout = layoutDimensions(project);
  const tile = TILE_M * v.scale;
  context.save();
  context.beginPath(); context.rect(v.x, v.y, layout.width * v.scale, layout.length * v.scale); context.clip();
  project.tiles.forEach((id, i) => {
    const c = i % project.cols, r = Math.floor(i / project.cols), x = v.x + c * tile, y = v.y + r * tile;
    if (id === null) {
      context.fillStyle = forExport ? '#f1f2f4' : THEME.off; context.fillRect(x, y, tile, tile);
      context.strokeStyle = THEME.offMark; context.lineWidth = .7;
      context.beginPath(); context.moveTo(x + tile * .25, y + tile * .25); context.lineTo(x + tile * .75, y + tile * .75); context.moveTo(x + tile * .75, y + tile * .25); context.lineTo(x + tile * .25, y + tile * .75); context.stroke();
      return;
    }
    drawTile(context, x, y, tile, tile, colors[id].hex, forExport || $('show-grid').checked);
    const partial = (c + 1) * TILE_M > layout.width + 1e-8 || (r + 1) * TILE_M > layout.length + 1e-8;
    if (partial) { context.strokeStyle = THEME.partial; context.lineWidth = 1; context.setLineDash([3, 3]); context.strokeRect(x + 1.5, y + 1.5, tile - 3, tile - 3); context.setLineDash([]); }
  });
  context.restore();
  context.strokeStyle = THEME.outline; context.lineWidth = 1;
  context.strokeRect(v.x, v.y, layout.width * v.scale, layout.length * v.scale);
}

function draw() {
  const bounds = canvas.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pw = Math.round(bounds.width * dpr), ph = Math.round(bounds.height * dpr);
  if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const w = bounds.width, h = bounds.height;

  ctx.fillStyle = THEME.canvas; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = THEME.dots;
  for (let x = 10; x < w; x += 20) for (let y = 10; y < h; y += 20) ctx.fillRect(x, y, 1, 1);

  view = fitView(w, h);
  const layout = layoutDimensions(project);
  const rw = layout.width * view.scale, rh = layout.length * view.scale;

  ctx.shadowColor = THEME.shadow; ctx.shadowBlur = 24; ctx.shadowOffsetY = 6;
  ctx.fillStyle = '#ffffff'; ctx.fillRect(view.x, view.y, rw, rh);
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  paintFloor(ctx, view);

  // wymiary
  ctx.strokeStyle = THEME.dim; ctx.fillStyle = THEME.dimText; ctx.lineWidth = 1;
  ctx.font = '500 11px Inter, system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.beginPath();
  ctx.moveTo(view.x, view.y - 16); ctx.lineTo(view.x + rw, view.y - 16);
  ctx.moveTo(view.x, view.y - 20); ctx.lineTo(view.x, view.y - 12);
  ctx.moveTo(view.x + rw, view.y - 20); ctx.lineTo(view.x + rw, view.y - 12);
  ctx.moveTo(view.x - 16, view.y); ctx.lineTo(view.x - 16, view.y + rh);
  ctx.moveTo(view.x - 20, view.y); ctx.lineTo(view.x - 12, view.y);
  ctx.moveTo(view.x - 20, view.y + rh); ctx.lineTo(view.x - 12, view.y + rh);
  ctx.stroke();
  const label = (text, x, y, rotate = false) => {
    ctx.save(); ctx.translate(x, y); if (rotate) ctx.rotate(-Math.PI / 2);
    const tw = ctx.measureText(text).width + 10;
    ctx.fillStyle = THEME.canvas; ctx.fillRect(-tw / 2, -8, tw, 15);
    ctx.fillStyle = THEME.dimText; ctx.textBaseline = 'middle'; ctx.fillText(text, 0, 0); ctx.restore();
  };
  label(decimal(layout.width) + ' m', view.x + rw / 2, view.y - 16);
  label(decimal(layout.length) + ' m', view.x - 16, view.y + rh / 2, true);

  const tile = TILE_M * view.scale;
  const preview = gesture && ['line', 'rect'].includes(gesture.tool) ? cellsFor(gesture.start, gesture.last, gesture.tool) : [];
  if (preview.length) {
    ctx.save(); ctx.beginPath(); ctx.rect(view.x, view.y, rw, rh); ctx.clip();
    ctx.globalAlpha = .75; ctx.fillStyle = colors[selected].hex;
    for (const i of preview) ctx.fillRect(view.x + i % project.cols * tile, view.y + Math.floor(i / project.cols) * tile, tile, tile);
    ctx.restore();
  }

  const focus = hover || (keyboard ? cursor : null);
  if (focus && focus[0] < project.cols && focus[1] < project.rows && tool !== 'pan') {
    const fx = view.x + focus[0] * tile, fy = view.y + focus[1] * tile;
    ctx.save(); ctx.beginPath(); ctx.rect(view.x - 2, view.y - 2, rw + 4, rh + 4); ctx.clip();
    ctx.strokeStyle = THEME.focusOuter; ctx.lineWidth = 3; ctx.strokeRect(fx + 1.5, fy + 1.5, tile - 3, tile - 3);
    ctx.strokeStyle = THEME.focusInner; ctx.lineWidth = 1.5; ctx.strokeRect(fx + 1.5, fy + 1.5, tile - 3, tile - 3);
    ctx.restore();
  }
  $('zoom-label').textContent = Math.round(zoom * 100) + '%';
}

function cellAt(event) {
  const layout = layoutDimensions(project);
  const b = canvas.getBoundingClientRect();
  const x = event.clientX - b.left, y = event.clientY - b.top;
  if (!view.scale || x < view.x || y < view.y || x >= view.x + layout.width * view.scale || y >= view.y + layout.length * view.scale) return null;
  return [Math.floor((x - view.x) / (TILE_M * view.scale)), Math.floor((y - view.y) / (TILE_M * view.scale))];
}

function cellsFor(start, end, type) {
  if (!start || !end) return [];
  if (type === 'line') return lineCells(start, end, project.cols, project.rows);
  const out = [];
  for (let r = Math.min(start[1], end[1]); r <= Math.max(start[1], end[1]); r++)
    for (let c = Math.min(start[0], end[0]); c <= Math.max(start[0], end[0]); c++) out.push(r * project.cols + c);
  return out;
}

function applyCells(indices, value) {
  let changed = false;
  for (const i of indices) if (project.tiles[i] !== value) { project.tiles[i] = value; changed = true; }
  if (changed) { summary(); scheduleDraw(); }
  return changed;
}

canvas.addEventListener('pointerdown', event => {
  if (gesture || event.button !== 0) return;
  keyboard = false;
  const cell = cellAt(event);
  if (tool === 'pan' || event.shiftKey) {
    gesture = {tool: 'pan', pointer: event.pointerId, x: event.clientX, y: event.clientY, pan: {...pan}};
    canvas.setPointerCapture(event.pointerId); canvas.style.cursor = 'grabbing'; return;
  }
  if (!cell) return;
  canvas.focus({preventScroll: true});
  cursor = cell;
  if (tool === 'pick') { const id = project.tiles[cell[1] * project.cols + cell[0]]; if (id) pickColor(id); return; }
  if (tool === 'fill') { edit(p => { floodFill(p.tiles, cell[1] * p.cols + cell[0], selected, p.cols, p.rows); return p; }); return; }
  gesture = {tool, before: clone(project), pointer: event.pointerId, start: cell, last: cell};
  canvas.setPointerCapture(event.pointerId);
  if (tool === 'brush' || tool === 'erase') applyCells([cell[1] * project.cols + cell[0]], tool === 'erase' ? null : selected);
  scheduleDraw();
});

canvas.addEventListener('pointermove', event => {
  const cell = cellAt(event);
  hover = cell;
  if (cell) { const id = project.tiles[cell[1] * project.cols + cell[0]]; $('hover-info').textContent = 'Kol. ' + (cell[0] + 1) + ' · rząd ' + (cell[1] + 1) + ' · ' + (id ? colors[id].name : 'wyłączona'); }
  else $('hover-info').textContent = '';
  if (gesture && gesture.pointer === event.pointerId) {
    if (gesture.tool === 'pan') { pan.x = gesture.pan.x + event.clientX - gesture.x; pan.y = gesture.pan.y + event.clientY - gesture.y; }
    else if (cell) {
      if (gesture.tool === 'brush' || gesture.tool === 'erase') applyCells(lineCells(gesture.last, cell, project.cols, project.rows), gesture.tool === 'erase' ? null : selected);
      gesture.last = cell;
    }
  }
  scheduleDraw();
});

function endGesture(event, cancelled = false) {
  if (!gesture || gesture.pointer !== event.pointerId) return;
  const current = gesture;
  if (current.tool !== 'pan') {
    if (cancelled) project = current.before;
    else {
      if (current.tool === 'line' || current.tool === 'rect') applyCells(cellsFor(current.start, current.last, current.tool), selected);
      if (project.tiles.some((id, i) => id !== current.before.tiles[i])) history(current.before);
    }
  }
  gesture = null;
  if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  canvas.style.cursor = tool === 'pan' ? 'grab' : tool === 'pick' ? 'copy' : 'crosshair';
  update(false);
}
canvas.addEventListener('pointerup', e => endGesture(e));
canvas.addEventListener('pointercancel', e => endGesture(e, true));
canvas.addEventListener('lostpointercapture', e => { if (gesture) endGesture(e, true); });
canvas.addEventListener('pointerleave', () => { if (!gesture) { hover = null; $('hover-info').textContent = ''; scheduleDraw(); } });

function changeZoom(factor) { zoom = Math.min(4, Math.max(.4, zoom * factor)); scheduleDraw(); }
$('zoom-in').addEventListener('click', () => changeZoom(1.2));
$('zoom-out').addEventListener('click', () => changeZoom(1 / 1.2));
$('fit').addEventListener('click', () => { zoom = 1; pan = {x: 0, y: 0}; scheduleDraw(); });
$('show-grid').addEventListener('change', scheduleDraw);
canvas.addEventListener('wheel', event => { if (event.ctrlKey || event.metaKey) { event.preventDefault(); changeZoom(event.deltaY < 0 ? 1.1 : 1 / 1.1); } }, {passive: false});

canvas.addEventListener('keydown', event => {
  keyboard = true; hover = null;
  const arrows = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};
  if (arrows[event.key]) {
    event.preventDefault();
    cursor = [Math.max(0, Math.min(project.cols - 1, cursor[0] + arrows[event.key][0])), Math.max(0, Math.min(project.rows - 1, cursor[1] + arrows[event.key][1]))];
    scheduleDraw();
  } else if (event.code === 'Space' || event.key === 'Enter') {
    event.preventDefault();
    const index = cursor[1] * project.cols + cursor[0];
    if (tool === 'pick') { const id = project.tiles[index]; if (id) pickColor(id); }
    else if (tool !== 'pan') edit(p => { if (tool === 'fill') floodFill(p.tiles, index, selected, p.cols, p.rows); else p.tiles[index] = tool === 'erase' ? null : selected; return p; });
  }
});

document.addEventListener('keydown', event => {
  if (event.target.matches('input,textarea,select') || $('confirm-dialog').open) return;
  const key = event.key.toLowerCase();
  if ((event.ctrlKey || event.metaKey) && key === 'z') { event.preventDefault(); $(event.shiftKey ? 'redo' : 'undo').click(); }
  else if ((event.ctrlKey || event.metaKey) && key === 'y') { event.preventDefault(); $('redo').click(); }
  else if (!event.ctrlKey && !event.metaKey && !event.altKey) {
    const shortcuts = {b: 'brush', f: 'fill', l: 'line', r: 'rect', i: 'pick', e: 'erase', p: 'pan'};
    if (shortcuts[key]) setTool(shortcuts[key]);
  }
});

new ResizeObserver(scheduleDraw).observe($('canvas-shell'));

/* ---------- Pliki i eksport ---------- */

function filename(ext) {
  return 'auto-gamma-' + (project.name.replace(/ł/g, 'l').replace(/Ł/g, 'L').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 45) || 'projekt') + '.' + ext;
}
function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$('save-button').addEventListener('click', () => { download(new Blob([JSON.stringify(project, null, 2)], {type: 'application/json'}), filename('json')); toast('Projekt zapisany.'); });
$('import-button').addEventListener('click', () => $('import-file').click());
$('import-file').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 2 * 1024 * 1024) throw Error('Plik jest zbyt duży (max 2 MB).');
    const next = validateProject(JSON.parse(await file.text()));
    edit(() => next);
    pan = {x: 0, y: 0}; zoom = 1; cursor = [0, 0]; hover = null;
    pickColor(project.accent); update();
    toast('Projekt wczytany.');
  } catch (error) { toast('Nie można otworzyć projektu. ' + error.message, true); }
  finally { event.target.value = ''; }
});

$('reset').addEventListener('click', () => $('confirm-dialog').showModal());
$('cancel-reset').addEventListener('click', () => $('confirm-dialog').close());
$('confirm-reset').addEventListener('click', () => {
  edit(() => createProject());
  pan = {x: 0, y: 0}; zoom = 1; cursor = [0, 0]; hover = null;
  pickColor('yellow'); update();
  $('confirm-dialog').close();
});

function exportCanvas() {
  const W = 1600, H = 1100;
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  const c = out.getContext('2d');
  c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, H);
  const logo = $('header-logo');
  c.fillStyle = '#16181d';
  if (logo.complete && logo.naturalWidth) {
    c.drawImage(logo, 443, 263, 1160, 239, 64, 48, 174, 36);
    c.font = '600 24px Segoe UI, Arial'; c.fillText(project.name.slice(0, 50), 270, 76);
  } else { c.font = '600 28px Segoe UI, Arial'; c.fillText(project.name.slice(0, 50), 64, 76); }
  const layout = layoutDimensions(project);
  c.fillStyle = '#6b7280'; c.font = '18px Segoe UI, Arial';
  c.fillText('Pomieszczenie ' + decimal(project.width) + ' × ' + decimal(project.length) + ' m   ·   układ ' + decimal(layout.width) + ' × ' + decimal(layout.length) + ' m   ·   płytka ' + CONFIG.tileCm + ' × ' + CONFIG.tileCm + ' cm', 64, 116);
  const scale = Math.min(1472 / layout.width, 690 / layout.length);
  paintFloor(c, {scale, x: (W - layout.width * scale) / 2, y: 150 + (690 - layout.length * scale) / 2}, true);
  const bill = estimate(project);
  c.fillStyle = '#16181d'; c.font = '600 24px Segoe UI, Arial';
  c.fillText(bill.totalTiles + ' płytek   ·   ' + bill.parcels + ' paczek   ·   ' + money(bill.totalCents), 64, 905);
  c.font = '17px Segoe UI, Arial';
  let x = 64, y = 950;
  for (const item of bill.items) {
    const text = item.name + ': ' + item.quantity + ' szt.';
    const tw = c.measureText(text).width;
    if (x + tw + 30 > W - 64) { x = 64; y += 34; }
    c.fillStyle = item.hex; c.fillRect(x, y - 14, 16, 16);
    c.fillStyle = '#4b5058'; c.fillText(text, x + 26, y);
    x += tw + 60;
  }
  c.fillStyle = '#9aa1ab'; c.font = '15px Segoe UI, Arial';
  c.fillText((project.fit === 'full' ? 'Pełne płytki. ' : 'Docinki liczone jako pełne płytki. ') + 'Zapas: ' + project.reserve + '%. Kolory poglądowe.', 64, 1052);
  return out;
}

$('export-png').addEventListener('click', () => {
  exportCanvas().toBlob(blob => { if (blob) download(blob, filename('png')); else toast('Nie udało się wygenerować PNG.', true); }, 'image/png');
});

$('export-glb').addEventListener('click', async () => {
  const button = $('export-glb'), label = button.textContent, snapshot = clone(project), name = filename('glb');
  button.disabled = true; button.textContent = '…';
  try {
    const {exportFloorGLB} = await import('./floor-export.js?v=2');
    const data = await exportFloorGLB(snapshot);
    download(new Blob([data], {type: 'model/gltf-binary'}), name);
  } catch (error) { toast('Eksport GLB nie powiódł się. ' + error.message, true); }
  finally { button.disabled = false; button.textContent = label; }
});

$('print').addEventListener('click', () => {
  const bill = estimate(project);
  const rows = bill.items.map(item => '<tr><td>' + escape(item.name) + '<br><small>' + escape(item.sku) + '</small></td><td>' + item.placed + '</td><td>' + item.reserve + '</td><td>' + item.quantity + '</td><td>' + money(item.cents) + '</td></tr>').join('');
  $('print-area').innerHTML =
    '<img class="print-logo" alt="Auto-Gamma" src="assets/auto-gamma-logo.png">' +
    '<h1>' + escape(project.name) + '</h1>' +
    '<p>Kosztorys podłogi modułowej · ' + new Date().toLocaleDateString('pl-PL') + '</p>' +
    '<p>Pomieszczenie: ' + decimal(project.width) + ' × ' + decimal(project.length) + ' m · Układ: ' + decimal(bill.layout.width) + ' × ' + decimal(bill.layout.length) + ' m (' + (project.fit === 'full' ? 'pełne płytki' : 'docinki') + ') · Pokrycie: ' + decimal(bill.area) + ' m² · Cena: ' + money(CONFIG.tileGrossCents) + ' brutto / szt.</p>' +
    '<img alt="Plan podłogi" src="' + exportCanvas().toDataURL('image/png') + '">' +
    '<table><thead><tr><th>Kolor</th><th>Projekt</th><th>Zapas</th><th>Zakup</th><th>Brutto</th></tr></thead><tbody>' + rows + '</tbody></table>' +
    '<p>Płytki: ' + money(bill.tileCents) + ' · Wysyłka: ' + bill.parcels + ' × ' + money(CONFIG.shippingCents) + ' = ' + money(bill.shippingCents) + '</p>' +
    '<p class="print-total">Łącznie: ' + money(bill.totalCents) + '</p>' +
    '<p class="print-note">Zapas ' + project.reserve + '%. Docinki: ' + bill.cut + '. Wyłączone pola: ' + bill.excluded + '. Wysyłka ' + money(CONFIG.shippingCents) + ' za każdą rozpoczętą paczkę do ' + CONFIG.tilesPerParcel + ' szt. Kolory poglądowe.</p>';
  Promise.all([...$('print-area').querySelectorAll('img')].map(img => img.complete ? Promise.resolve() : new Promise(r => { img.onload = r; img.onerror = r; }))).then(() => window.print());
});

window.addEventListener('beforeunload', () => { try { localStorage.setItem(storageKey, JSON.stringify(project)); } catch {} });

$('year').textContent = new Date().getFullYear();
setTool('brush');
pickColor(selected);
update();
autoSave();
