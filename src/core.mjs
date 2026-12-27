// RecutMap uses integer milliseconds and half-open intervals [start, end).
export const FORMAT = 'recutmap/1';
export const MAX_MS = 24 * 60 * 60 * 1000;
export const MAX_PROJECT = 4 * 1024 * 1024;
export const MAX_NOTES = 1500;
export const MAX_EDITS = 200;

function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}
const validTime = n => Number.isSafeInteger(n) && n >= 0 && n <= MAX_MS;
const pad = n => String(n).padStart(2, '0');

export function parseTime(raw) {
  const value = String(raw ?? '').trim();
  const match = /^(?:(?:(\d{1,2}):)?(\d{1,4}):)?(\d{1,5})(?:[.,](\d{1,3}))?$/.exec(value);
  const invalid = 'Invalid time “' + value.slice(0, 50) + '”. Use seconds, M:SS or H:MM:SS, with optional milliseconds.';
  requireValue(match, invalid);
  const [, hours, minutes, seconds, fraction = ''] = match;
  if (hours !== undefined) requireValue(minutes.length === 2 && +minutes < 60, invalid);
  if (minutes !== undefined) requireValue(seconds.length === 2 && +seconds < 60, invalid);
  const ms = (((+(hours || 0) * 60) + +(minutes || 0)) * 60 + +seconds) * 1000 + +fraction.padEnd(3, '0');
  requireValue(validTime(ms), 'Time must be between 0 and 24 hours.');
  return ms;
}

export function clock(ms, srt = false) {
  requireValue(validTime(ms), 'Invalid millisecond count.');
  const seconds = Math.floor(ms / 1000);
  const hours = Math.floor(seconds / 3600);
  const frac = String(ms % 1000).padStart(3, '0');
  return (hours || srt ? pad(hours) + ':' : '') + pad(Math.floor(seconds / 60) % 60) +
    ':' + pad(seconds % 60) + (srt ? ',' + frac : ms % 1000 ? '.' + frac.replace(/0+$/, '') : '');
}

export function delta(ms) {
  if (!ms) return '0s';
  return (ms < 0 ? '−' : '+') + Math.abs(ms) / 1000 + 's';
}

// Only leading player timestamps are recognized. Preserve everything else.
const stamp = String.raw`(?:\d{1,2}:)?\d{1,4}:\d{2}(?:[.,]\d{1,3})?`;
const leading = new RegExp('^\\[?(' + stamp + ')\\]?(?=\\s|$|[-–—|])');
const spanEnd = new RegExp('^\\s*(?:-->|[-–—]|to)\\s*\\[?(' + stamp + ')\\]?(?=\\s|$|[-–—|])', 'i');

export function parseNotes(input) {
  requireValue(typeof input === 'string' && input.length <= 250000, 'Paste up to 250,000 characters.');
  const notes = [];
  for (const raw of input.split(/\r\n?|\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const loose = () => notes.push({ start: null, end: null, text: line, done: false });
    const cleaned = line.replace(/^[-•*]\s+/, '');
    const first = leading.exec(cleaned);
    if (!first) { loose(); continue; }
    let rest = cleaned.slice(first[0].length);
    const last = spanEnd.exec(rest);
    if (last) rest = rest.slice(last[0].length);
    // Do not turn an unsupported range end into an unrelated point note.
    if (!last && /^\s*(?:-->|[-–—]|to)\s*\[?\d+:\d/.test(rest)) { loose(); continue; }
    const text = rest.replace(/^\s*(?:[-–—|]\s*)?/, '').trim();
    try {
      const start = parseTime(first[1]);
      const end = last ? parseTime(last[1]) : null;
      if (!text || (end !== null && end <= start)) { loose(); continue; }
      notes.push({ start, end, text, done: false });
    } catch { loose(); }
  }
  requireValue(notes.length <= MAX_NOTES, 'Use up to 1,500 notes per project.');
  return notes;
}

function validateNote(n) {
  requireValue(n && typeof n.text === 'string' && n.text.trim() && n.text.length <= 4000 &&
    typeof n.done === 'boolean', 'Each note needs text of up to 4,000 characters and a completion status.');
  requireValue((n.start === null || validTime(n.start)) &&
    (n.end === null || (n.start !== null && validTime(n.end) && n.end > n.start)),
    'Invalid note range. The end must follow the start.');
  return { start: n.start, end: n.end, text: n.text.trim(), done: n.done };
}

function validateEdit(edit, duration) {
  requireValue(edit && validTime(edit.at) && edit.at <= duration, 'An edit starts outside the original video.');
  if (edit.type === 'cut') {
    requireValue(validTime(edit.end) && edit.end > edit.at && edit.end <= duration,
      'A cut must end after its start and within the original video.');
    return { type: 'cut', at: edit.at, end: edit.end };
  }
  requireValue(edit.type === 'insert' && validTime(edit.length) && edit.length > 0,
    'An insert needs a positive duration.');
  return { type: 'insert', at: edit.at, length: edit.length };
}

export function timeline(duration, edits) {
  requireValue(validTime(duration) && duration > 0, 'Original duration must be greater than 0 and at most 24 hours.');
  requireValue(Array.isArray(edits) && edits.length <= MAX_EDITS, 'Use up to 200 edits per project.');
  const sorted = edits.map(e => validateEdit(e, duration)).sort((a, b) =>
    a.at - b.at || Number(a.type === 'cut') - Number(b.type === 'cut'));
  const blocks = [];
  let old = 0, now = 0;
  function keep(until) {
    if (until === old) return;
    const length = until - old;
    blocks.push({ type: 'keep', a: old, b: until, x: now, y: now + length });
    old = until;
    now += length;
  }
  for (const e of sorted) {
    requireValue(e.at >= old, e.type === 'insert' ?
      'An insert sits inside a cut. Move it to either edge.' : 'Cuts overlap. Combine them or adjust their times.');
    keep(e.at);
    if (e.type === 'cut') {
      blocks.push({ type: 'cut', a: old, b: e.end, x: now, y: now });
      old = e.end;
    } else {
      blocks.push({ type: 'insert', a: old, b: old, x: now, y: now + e.length });
      now += e.length;
    }
  }
  keep(duration);
  requireValue(now > 0 && now <= MAX_MS, 'The new cut must be longer than zero and no longer than 24 hours.');
  return { duration, revised: now, edits: sorted, blocks };
}

export function mapNote(note, map) {
  const { start, end } = note;
  const result = (status, parts = []) => ({ ...note, status, parts });
  if (start === null) return result('Untimed');
  if (start >= map.duration || (end !== null && end > map.duration)) return result('Outside');
  const parts = [];
  let total = 0;
  for (const block of map.blocks) {
    if (block.type !== 'keep' || block.b <= start) continue;
    const shift = block.x - block.a;
    if (end === null) {
      if (start < block.a) break;
      return result(shift ? 'Shifted' : 'Same', [{ start: start + shift, end: null }]);
    }
    if (block.a >= end) break;
    const from = Math.max(block.a, start) + shift;
    const to = Math.min(block.b, end) + shift;
    total += to - from;
    // A cut can bring the surviving pieces back together. An insert leaves a gap.
    if (parts.at(-1)?.end === from) parts.at(-1).end = to;
    else parts.push({ start: from, end: to });
  }
  if (!parts.length) return result('Removed');
  const trimmed = total < end - start;
  if (parts.length > 1) return result(trimmed ? 'Trimmed + split' : 'Split', parts);
  if (trimmed) return result('Trimmed', parts);
  return result(parts[0].start === start ? 'Same' : 'Shifted', parts);
}

export function buildProject(raw) {
  requireValue(raw?.format === FORMAT, 'Select a RecutMap v1 JSON project.');
  requireValue(typeof raw.title === 'string' && raw.title.trim() && raw.title.length <= 100 &&
    !/[\r\n]/.test(raw.title), 'Give the project a title of 1–100 characters.');
  requireValue(Array.isArray(raw.notes) && raw.notes.length <= MAX_NOTES, 'Use up to 1,500 notes.');
  const map = timeline(raw.duration, raw.edits);
  const project = { format: FORMAT, title: raw.title.trim(), duration: raw.duration,
    edits: map.edits, notes: raw.notes.map(validateNote) };
  requireValue(new TextEncoder().encode(JSON.stringify(project)).length <= MAX_PROJECT,
    'This project exceeds the 4 MiB limit.');
  let segments = 0;
  const rows = project.notes.map((n, index) => {
    const row = mapNote(n, map);
    segments += row.parts.length;
    requireValue(segments <= 12000, 'This project has too many split ranges. Separate it into smaller sections.');
    return { ...row, index };
  });
  return { project, map, rows };
}

export function timeLabel(note) {
  if (note.start === null) return '—';
  return clock(note.start) + (note.end === null ? '' : '–' + clock(note.end));
}

export function updatedText(rows) {
  const linked = [], unlinked = [];
  for (const row of rows) {
    if (row.parts.length) {
      for (const part of row.parts) linked.push({ ...part, text: row.text });
    } else unlinked.push('[' + row.status + '] ' + (row.start === null ? '' : timeLabel(row) + ' · ') + row.text);
  }
  const lines = linked.sort((a, b) => a.start - b.start).map(item => timeLabel(item) + ' ' + item.text);
  if (unlinked.length) lines.push(...(lines.length ? [''] : []), 'Review separately (original times)', ...unlinked);
  return lines.join('\n');
}

function csvCell(value) {
  let text = String(value);
  if (/^[\s\uFEFF]*[=+@-]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}
export function csv(rows) {
  const records = [['Note', 'V1 start', 'V1 end', 'V2 start', 'V2 end', 'Mapping', 'Done', 'Feedback']];
  const time = t => t == null ? '' : clock(t);
  for (const row of rows) {
    for (const part of row.parts.length ? row.parts : [null]) {
      records.push([row.index + 1, time(row.start), time(row.end), time(part?.start), time(part?.end),
        row.status, row.done ? 'Yes' : 'No', row.text]);
    }
  }
  return records.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

// Point notes last up to three seconds. Stop before fresh material.
// Sweep shared boundaries so simultaneous notes become one readable subtitle.
export function subtitles(rows, map) {
  const events = new Map();
  function event(t, key, add) {
    if (!events.has(t)) events.set(t, []);
    events.get(t).push({ key, add });
  }
  for (const row of rows) {
    for (const part of row.parts) {
      const nextInsert = map.blocks.find(b => b.type === 'insert' && b.x > part.start);
      const end = part.end ?? Math.min(part.start + 3000, nextInsert?.x ?? map.revised);
      const clean = row.text.replace(/\s+/g, ' ').replaceAll('-->', '→')
        .replaceAll('<', '‹').replaceAll('>', '›');
      event(part.start, row.index, clean);
      event(end, row.index, null);
    }
  }
  const active = new Map(), cues = [];
  let prev = 0, size = 0;
  for (const at of [...events.keys()].sort((a, b) => a - b)) {
    if (active.size) {
      const text = [...active.values()].join('\n');
      size += text.length;
      requireValue(size <= 4000000, 'Too many overlapping subtitles. Export fewer notes at a time.');
      cues.push((cues.length + 1) + '\n' + clock(prev, true) + ' --> ' + clock(at, true) + '\n' + text);
    }
    for (const { key, add } of events.get(at)) {
      if (add === null) active.delete(key);
      else active.set(key, add);
    }
    prev = at;
  }
  return cues.length ? cues.join('\n\n') + '\n' : '';
}
