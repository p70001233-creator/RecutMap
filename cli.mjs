#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { statSync, readFileSync } from 'node:fs';
import { buildProject, MAX_PROJECT, parseNotes, updatedText, subtitles, csv } from './src/core.mjs';

const usage = [
  'Usage: node cli.mjs PROJECT.json [--notes FILE.txt] [--format txt|csv|srt|json] [--open]',
  '',
  'PROJECT.json  A saved RecutMap project, with edit positions in original milliseconds.',
  '--notes       Use this text file in place of the saved notes for this run.',
  '--format      Choose the report format. The default is txt.',
  '--open        Export only notes that are still unfinished.',
  '',
  'Output goes to stdout. Use a new filename when redirecting it.'
].join('\n');

function read(path) {
  const info = statSync(path);
  if (!info.isFile() || info.size > MAX_PROJECT) throw new Error('Expected a file up to 4 MiB.');
  const bytes = readFileSync(path);
  return new TextDecoder(bytes[0] === 255 && bytes[1] === 254 ? 'utf-16le' : 'utf-8').decode(bytes);
}

function main() {
  const { values, positionals } = parseArgs({ options:{
    format:{ type:'string', default:'txt' }, notes:{ type:'string' },
    open:{ type:'boolean' }, help:{ type:'boolean', short:'h' }
  }, allowPositionals:true });
  if (values.help) return console.log(usage);
  if (positionals.length !== 1) throw new Error(usage);
  const project = JSON.parse(read(positionals[0]));
  if (values.notes) project.notes = parseNotes(read(values.notes));
  const { rows, map } = buildProject(project);
  const selected = rows.filter(row => !values.open || !row.done);
  if (!selected.length) throw new Error('No matching notes.');
  switch (values.format) {
    case 'txt': return console.log(updatedText(selected));
    case 'csv': return process.stdout.write(csv(selected));
    case 'json': return console.log(JSON.stringify({ original:map.duration, revised:map.revised, rows:selected }, null, 2));
    case 'srt': {
      const missing = selected.filter(row => !row.parts.length).length;
      if (missing) console.error('Skipped ' + missing + ' notes with no mapped time.');
      const output = subtitles(selected, map);
      if (!output) throw new Error('No mapped timestamps to export.');
      return process.stdout.write(output);
    }
    default: throw new Error('Choose txt, csv, json or srt.');
  }
}

try { main(); }
catch (error) {
  console.error('RecutMap: ' + error.message);
  process.exitCode = 1;
}
