import { buildProject, parseNotes, parseTime, timeLabel, clock, delta, csv, subtitles, updatedText, FORMAT, MAX_PROJECT } from './core.mjs';

const $ = id => document.getElementById(id);
function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS(svg.namespaceURI, 'use');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', '#' + name);
  svg.append(use);
  return svg;
}
function editButton(label, action) {
  const button = element('button', 'compact');
  button.title = label;
  button.setAttribute('aria-label', label);
  button.append(icon('edit'));
  button.onclick = action;
  return button;
}
let state = buildProject(example);
let isDemo = true, dirty = false, newProject = false;
let filter = 'all', page = 0, editIndex, noteIndex, videoURL, timer;
const perPage = 16;
function toast(text) {
  clearTimeout(timer);
  $('toast').textContent = text;
  $('toast').hidden = false;
  timer = setTimeout(() => { $('toast').hidden = true; }, 3200);
}
function fail(text = '') {
  $('alert').hidden = !text;
  $('alert').textContent = text;
}
function saveFile(value, ext, mime) {
  const link = element('a');
  const url = URL.createObjectURL(new Blob([value], { type: mime }));
  const clean = state.project.title.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 96);
  link.href = url;
  link.download = (clean || 'Review') + '.' + ext;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}
function show(id) {
  const dialog = $(id);
  const error = dialog.querySelector('.error');
  if (error) error.textContent = '';
  dialog.showModal();
}
function submit(id, handler) {
  $(id).onsubmit = event => {
    event.preventDefault();
    const form = event.currentTarget;
    try {
      handler();
      form.closest('dialog').close();
    } catch (e) { form.querySelector('.error').textContent = e.message; }
  };
}
function replaceProject(raw, demo = false) {
  const next = buildProject(raw);
  detachVideo();
  state = next;
  filter = 'all';
  page = 0;
  dirty = false;
  isDemo = demo;
  render();
}
function change(patch) {
  state = buildProject({ ...state.project, ...patch });
  dirty = true;
  isDemo = false;
  render();
}
function confirmReplace() {
  return !dirty || confirm('Replace this unsaved project? Save a JSON copy first if you need it later.');
}
function render() {
  fail();
  $('sample').hidden = !isDemo;
  $('title').textContent = state.project.title;
  $('title').title = state.project.title;
  document.title = state.project.title + ' · RecutMap';
  $('exportBtn').disabled = !state.rows.length;
  drawMap();
  renderEdits();
  renderNotes();
  videoSummary();
}

function drawMap() {
  const { duration, revised, blocks } = state.map;
  const plot = $('plot'), longest = Math.max(duration, revised);
  const width = Math.max(200, plot.clientWidth);
  const x = t => t / longest * width;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  function shape(parent, tag, attrs) {
    const n = document.createElementNS(svg.namespaceURI, tag);
    for (const [name, value] of Object.entries(attrs)) n.setAttribute(name, value);
    parent.append(n);
    return n;
  }
  plot.replaceChildren(svg);
  svg.setAttribute('viewBox', '0 0 ' + width + ' 120');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  const pattern = shape(shape(svg, 'defs', {}), 'pattern', {
    id: 'slashes', width: 8, height: 8, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(35)'
  });
  shape(pattern, 'rect', { width: 8, height: 8, fill: '#ff9a7c' });
  shape(pattern, 'path', { d: 'M0 0V8', stroke: '#e75e3a', 'stroke-width': 6 });
  $('v1').textContent = clock(duration);
  $('v2').textContent = clock(revised);
  $('diff').textContent = delta(revised - duration);
  const removed = duration - blocks.filter(b => b.type === 'keep').reduce((sum, b) => sum + b.b - b.a, 0);
  $('totals').textContent = removed / 1000 + 's cut · ' + (removed + revised - duration) / 1000 + 's inserted';
  const hint = 'Select a section to see its original and revised times.';
  $('inspect').textContent = hint;
  const slices = Math.max(2, Math.min(10, Math.floor(width / (longest >= 3600000 ? 122 : 88)), longest));
  for (let i = 0; i <= slices; i++) {
    const t = Math.round(i * longest / slices);
    const tick = element('span', 'tick' + (i === 0 ? ' first' : i === slices ? ' last' : ''), clock(t));
    tick.style.left = (t / longest * 100) + '%';
    plot.append(tick);
    shape(svg, 'line', {x1:x(t), x2:x(t), y1:0, y2:120, stroke:'#e1e5ea','stroke-dasharray':'3 4'});
  }
  for (const y of [0, 84]) shape(svg, 'rect', {x:0, y, width, height:36, rx:5, fill:'#f1f3f5'});
  for (const b of blocks) {
    const cut = b.type === 'cut', insert = b.type === 'insert';
    const a = x(b.a), end = x(b.b), c = x(b.x), d = x(b.y);
    const path = 'M' + a + ' 36H' + end + 'L' + d + ' 84H' + c + 'Z';
    shape(svg, 'path', { d: path, fill: cut ? '#ffe7dd' : insert ? '#d8f3e7' : '#e6edff',
      stroke: '#fff', 'stroke-width': 1 });
    const oldTime = clock(b.a) + '–' + clock(b.b);
    const newTime = clock(b.x) + '–' + clock(b.y);
    const description = cut ? 'Cut ' + oldTime + ' · ' + delta(b.a - b.b) :
      insert ? 'Inserted at ' + clock(b.a) + ' → ' + newTime : 'Kept ' + oldTime + ' → ' + newTime;
    const color = cut ? 'url(#slashes)' : insert ? '#24966e' : '#4265e5';
    function band(left, right, y) {
      if (right <= left) return;
      const span = right - left, gap = Math.min(2, span * .12);
      shape(svg, 'rect', {x:left + gap / 2, y, width:span - gap, height:36, rx:Math.min(5, span / 5), fill:color});
      if (b.type === 'keep' && span > 36) {
        for (const px of [left + 9, right - 10]) {
          shape(svg, 'path', {d:'M' + px + ' ' + (y + 10) + 'v16',stroke:'#fff','stroke-opacity':.55,'stroke-width':1.4});
        }
      }
      const btn = element('button', 'segment' + (y ? ' lower' : ''));
      btn.style.left = left / width * 100 + '%';
      btn.style.width = span / width * 100 + '%';
      btn.title = description;
      btn.setAttribute('aria-label', (y ? 'New cut. ' : 'Original. ') + description);
      const message = cut ? delta(b.a - b.b) : insert ? delta(b.y - b.x) : '';
      if (message && span > message.length * 7 + 6) btn.append(element('span', '', message));
      btn.onclick = btn.onfocus = btn.onmouseenter = () => { $('inspect').textContent = description; };
      btn.onmouseleave = () => { if (document.activeElement !== btn) $('inspect').textContent = hint; };
      plot.append(btn);
    }
    band(a, end, 0);
    band(c, d, 84);
  }
}

function renderEdits() {
  const list = $('edits');
  const { edits } = state.project;
  $('editCount').textContent = edits.length;
  list.replaceChildren();
  if (!edits.length) list.append(element('div', 'empty', 'Add a cut or insert to update the map.'));
  edits.forEach((e, i) => {
    const cut = e.type === 'cut';
    const row = element('div', 'editRow');
    const badge = element('span', 'badge ' + e.type);
    badge.append(icon(cut ? 'cut' : 'plus'));
    const info = element('div', 'editText');
    info.append(element('b', '', cut ? 'Cut' : 'Insert'),
      element('div', 'time', cut ? timeLabel({ start:e.at, end:e.end }) : 'At ' + clock(e.at)));
    row.append(badge, info, element('span', 'shift ' + e.type, delta(cut ? e.at - e.end : e.length)),
      editButton('Edit ' + e.type + ' at ' + clock(e.at), () => editDialog(i)));
    list.append(row);
  });
}

function needsReview(row) { return !['Same', 'Shifted'].includes(row.status); }
function renderNotes() {
  const { rows } = state;
  const list = $('notes');
  list.replaceChildren();
  $('noteCount').textContent = rows.length;
  $('progress').textContent = rows.filter(r => r.done).length + ' of ' + rows.length + ' done';
  for (const btn of $('filters').querySelectorAll('button')) btn.setAttribute('aria-pressed', btn.dataset.filter === filter);
  const shown = rows.filter(r => filter === 'all' || (filter === 'review' ? needsReview(r) :
    filter === 'done' ? r.done : !r.done));
  if (!shown.length) list.append(element('div', 'empty', rows.length ? 'No matching notes.' : 'Paste feedback to start mapping notes.'));
  const pages = Math.ceil(shown.length / perPage);
  page = Math.min(page, Math.max(0, pages - 1));
  $('pages').hidden = pages < 2;
  $('page').textContent = (page + 1) + ' / ' + pages;
  $('prev').disabled = !page;
  $('next').disabled = page + 1 >= pages;
  for (const r of shown.slice(page * perPage, (page + 1) * perPage)) {
    const row = element('div', 'line' + (r.done ? ' complete' : ''));
    const toggle = element('input');
    toggle.type = 'checkbox';
    toggle.checked = r.done;
    toggle.id = 'done-' + r.index;
    toggle.setAttribute('aria-label', 'Mark note ' + (r.index + 1) + ' done');
    toggle.onchange = () => {
      const notes = state.project.notes.slice();
      notes[r.index] = { ...notes[r.index], done: toggle.checked };
      change({ notes });
      ($(toggle.id) || $('notesBtn')).focus({ preventScroll:true });
    };
    const title = element('div', 'feedback', r.text);
    const current = element('div', 'stamp new');
    for (const part of r.parts) {
      const time = element(videoURL ? 'button' : 'span', '', timeLabel(part));
      if (videoURL) {
        time.title = 'Seek linked video to ' + clock(part.start);
        time.onclick = () => {
          const player = $('player');
          if (!Number.isFinite(player.duration) || part.start / 1000 >= player.duration) {
            toast('Time unavailable in this video.');
            return;
          }
          player.pause();
          player.currentTime = part.start / 1000;
          player.scrollIntoView({ block:'nearest' });
        };
      }
      current.append(time);
    }
    if (needsReview(r)) {
      const mod = r.status === 'Removed' ? 'removed' : r.status.includes('Split') ? 'split' : '';
      current.append(element('span', 'status ' + mod, r.status));
    }
    row.append(toggle, title, element('span', 'stamp', timeLabel(r)), current,
      editButton('Edit note ' + (r.index + 1), () => noteDialog(r.index)));
    list.append(row);
  }
}

function settings(create) {
  newProject = create;
  $('settingsTitle').textContent = create ? 'New project' : 'Project settings';
  $('projectTitle').value = create ? '' : state.project.title;
  $('duration').value = create ? '' : clock(state.project.duration);
  $('replaceHint').hidden = !create || !dirty;
  $('settingsSave').textContent = create ? 'Create project' : 'Save changes';
  show('settings');
  $('projectTitle').focus();
}
submit('settingsForm', () => {
  const data = { title: $('projectTitle').value, duration: parseTime($('duration').value) };
  if (newProject) replaceProject({ ...data, format:FORMAT, notes:[], edits:[] });
  else change(data);
});
function editLabels() {
  const cut = $('kind').value === 'cut';
  $('fromLabel').textContent = cut ? 'Cut from' : 'Insert at';
  $('toLabel').textContent = cut ? 'Cut until' : 'Duration';
  $('to').placeholder = cut ? '00:20' : '5';
  $('boundHint').textContent = cut ? 'The start is removed. The end is the first moment kept.' :
    'The inserted footage plays before the original material at this time.';
}
function editDialog(i = -1) {
  editIndex = i;
  const e = state.project.edits[i];
  $('editTitle').textContent = e ? 'Change edit' : 'Add edit';
  $('kind').value = e?.type || 'cut';
  $('deleteEdit').hidden = !e;
  $('from').value = e ? clock(e.at) : '';
  $('to').value = e ? clock(e.end ?? e.length) : '';
  editLabels();
  show('editDialog');
}
$('kind').onchange = () => { $('to').value = ''; editLabels(); };
submit('editForm', () => {
  const type = $('kind').value;
  const next = { type, at:parseTime($('from').value),
    [type === 'cut' ? 'end' : 'length']:parseTime($('to').value) };
  const edits = state.project.edits.slice();
  if (editIndex < 0) edits.push(next);
  else edits[editIndex] = next;
  change({ edits });
});
$('deleteEdit').onclick = () => {
  try {
    change({ edits:state.project.edits.filter((_, i) => i !== editIndex) });
    $('editDialog').close();
  } catch (e) { $('editDialog').querySelector('.error').textContent = e.message; }
};

function noteDialog(i) {
  noteIndex = i;
  const note = state.project.notes[i];
  $('noteStart').value = note.start === null ? '' : clock(note.start);
  $('noteEnd').value = note.end === null ? '' : clock(note.end);
  $('noteText').value = note.text;
  show('noteDialog');
}
submit('noteForm', () => {
  const notes = state.project.notes.slice();
  const time = id => $(id).value.trim() ? parseTime($(id).value) : null;
  notes[noteIndex] = { ...notes[noteIndex], text:$('noteText').value, start:time('noteStart'), end:time('noteEnd') };
  change({ notes });
});
$('deleteNote').onclick = () => {
  change({ notes:state.project.notes.filter((_, i) => i !== noteIndex) });
  $('noteDialog').close();
};
$('pasteArea').oninput = () => {
  try {
    const batch = parseNotes($('pasteArea').value);
    const loose = batch.filter(note => note.start === null).length;
    $('pasteInfo').textContent = batch.length + ' notes · ' + loose + ' without a timestamp';
  } catch (err) { $('pasteInfo').textContent = err.message; }
};
submit('pasteForm', () => {
  const batch = parseNotes($('pasteArea').value);
  if (!batch.length) throw new Error('Paste at least one note.');
  const notes = $('replace').checked ? batch : [...state.project.notes, ...batch];
  change({ notes });
  filter = 'all';
  page = Math.floor((notes.length - batch.length) / perPage);
  renderNotes();
});

function refreshExport() {
  const type = $('format').value;
  const rows = state.rows.filter(r => !$('unfinished').checked || !r.done);
  const skipped = rows.filter(r => !r.parts.length).length;
  const error = $('exportDialog').querySelector('.error');
  error.textContent = '';
  $('exportInfo').textContent = type === 'csv' ? 'One row per surviving section, with both times and completion status.' :
    type === 'srt' ? 'Points display for up to 3 seconds. ' + skipped + ' notes without a revised time will be skipped.' :
    'Revised times in order. Unmapped notes appear separately at the end.';
  try {
    $('preview').value = !rows.length ? '' : type === 'csv' ? csv(rows) :
      type === 'srt' ? subtitles(rows, state.map) : updatedText(rows);
    if (!$('preview').value) error.textContent = 'No matching notes to export.';
  } catch (e) {
    $('preview').value = '';
    error.textContent = e.message;
  }
  $('copy').disabled = $('download').disabled = !$('preview').value;
}
$('format').onchange = $('unfinished').onchange = refreshExport;
$('download').onclick = () => {
  const type = $('format').value;
  saveFile((type === 'csv' ? '\uFEFF' : '') + $('preview').value, type,
    type === 'csv' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8');
};
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('preview').value);
    $('copy').textContent = 'Copied';
    setTimeout(() => $('copy').replaceChildren(icon('copy'), 'Copy'), 1800);
  } catch {
    $('preview').select();
    $('exportDialog').querySelector('.error').textContent = 'Use Ctrl+C or ⌘C to copy the selected text.';
  }
};
$('saveBtn').onclick = () => {
  saveFile(JSON.stringify(state.project), 'recut.json', 'application/json');
  dirty = false;
};
$('openFile').onchange = async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file || !confirmReplace()) return;
  try {
    if (file.size > MAX_PROJECT) throw new Error('Choose a JSON project up to 4 MiB.');
    replaceProject(JSON.parse(await file.text()));
  } catch (error) { fail('Could not open project. ' + error.message); }
};
function detachVideo() {
  if (!videoURL) return;
  const player = $('player');
  player.pause();
  player.removeAttribute('src');
  player.load();
  URL.revokeObjectURL(videoURL);
  videoURL = null;
  player.hidden = $('detach').hidden = true;
  $('videoBtn').textContent = 'Choose local video';
  $('videoBtn').prepend(icon('film'));
  $('videoHelp').textContent = 'Link the new cut to jump to a note. Your video stays on this device.';
}
function videoSummary() {
  if (!videoURL) return;
  const diff = Math.round($('player').duration * 1000) - state.map.revised;
  $('videoHelp').textContent = Number.isFinite(diff) && Math.abs(diff) > 250 ?
    'Video length differs by ' + delta(diff) + '. Check the edit times.' : 'Select any new timestamp to jump to that moment.';
}
$('videoFile').onchange = event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  detachVideo();
  videoURL = URL.createObjectURL(file);
  $('player').src = videoURL;
  $('player').hidden = $('detach').hidden = false;
  $('videoBtn').textContent = 'Replace video';
  renderNotes();
};
$('player').onloadedmetadata = videoSummary;
$('player').onerror = () => {
  if (!videoURL) return;
  detachVideo();
  renderNotes();
  toast('This browser could not play the file. Try an MP4 or WebM video.');
};
$('detach').onclick = () => { detachVideo(); renderNotes(); };
$('videoBtn').onclick = () => $('videoFile').click();

for (const b of document.querySelectorAll('[data-icon]')) b.prepend(icon(b.dataset.icon));
for (const b of document.querySelectorAll('.cancel')) b.onclick = () => b.closest('dialog').close();
for (const b of document.querySelectorAll('[data-filter]')) {
  b.onclick = () => { filter = b.dataset.filter; page = 0; renderNotes(); };
}
$('prev').onclick = () => { page--; renderNotes(); };
$('next').onclick = () => { page++; renderNotes(); };
$('guideBtn').onclick = () => show('guide');
$('openBtn').onclick = () => $('openFile').click();
$('newBtn').onclick = () => settings(true);
$('rename').onclick = () => settings(false);
$('demoBtn').onclick = () => { if (confirmReplace()) replaceProject(example, true); };
$('editBtn').onclick = () => editDialog();
$('notesBtn').onclick = () => {
  $('pasteArea').value = $('pasteInfo').textContent = '';
  $('replace').checked = false;
  $('replace').parentElement.hidden = !state.rows.length;
  show('pasteDialog');
  $('pasteArea').focus();
};
$('exportBtn').onclick = () => {
  $('unfinished').checked = false;
  show('exportDialog');
  refreshExport();
};
new ResizeObserver(drawMap).observe($('plot'));
render();
