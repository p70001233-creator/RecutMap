import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseTime, clock, parseNotes, timeline, mapNote, buildProject, updatedText, csv, subtitles } from '../src/core.mjs';

const ex = JSON.parse(readFileSync(new URL('../examples/studio.json', import.meta.url)));
const report = buildProject(ex);
const {rows,map} = report;
const cut = (at,end) => ({type:'cut',at,end});
const ins = (at,length) => ({type:'insert',at,length});
const note = (start,end=null) => mapNote({ start,end }, map);

test('timestamps round-trip without floating-point drift', () => {
  for (const n of [0,7,100,1500,59999,3600023,86400000]) assert.equal(parseTime(clock(n)),n);
  assert.equal(parseTime('1:02,8'),62800);
  for (const bad of ['1:60','00:01:02:12','-1','2:3','']) assert.throws(() => parseTime(bad));
});
test('untimed text and invalid ranges survive parsing', () => {
  const batch = parseNotes('[01:02] Headline\n00:06-00:05 bad\nWhat about the logo?');
  assert.deepEqual(batch.map(n=>n.start),[62000,null,null]);
  assert.equal(batch[1].text,'00:06-00:05 bad');
});
test('edits share the old clock regardless of entry order', () => {
  assert.deepEqual(timeline(ex.duration,ex.edits.slice().reverse()), map);
  assert.equal(map.revised,81000);
});
test('cuts have exclusive ends', () => {
  assert.equal(note(12000).status,'Removed');
  assert.equal(note(19999).status,'Removed');
  assert.equal(note(20000).parts[0].start,12000);
  assert.equal(note(90000).status,'Outside');
});
test('inserted material separates ranges', () => {
  assert.deepEqual(note(49000,55000).parts,[{start:41000,end:44000},{start:49000,end:52000}]);
  assert.equal(note(52000).parts[0].start,49000);
});
test('a trim joins adjacent survivors', () => {
  assert.equal(note(10000,22000).status,'Trimmed');
  assert.deepEqual(note(10000,22000).parts,[{start:10000,end:14000}]);
  assert.equal(note(10000,55000).status,'Trimmed + split');
});
test('ambiguous edits are rejected', () => {
  for (const changes of [[cut(1,5),cut(4,6)],[cut(1,5),ins(2,4)],[cut(0,10)],[cut(2,2)],[ins(1,0)]]) {
    assert.throws(()=>timeline(10,changes));
  }
  assert.equal(timeline(10,[cut(2,5),ins(2,4)]).revised,11);
});
test('project validation rejects inconsistent input', () => {
  assert.throws(()=>buildProject({...ex,format:'unknown'}));
  assert.throws(()=>buildProject({...ex,notes:[{start:null,end:10,text:'x',done:false}]}));
});
test('text keeps notes that cannot be mapped', () => {
  const result = updatedText(rows);
  assert.match(result,/00:20 Soften/);
  assert.match(result,/Removed/);
  assert.match(result,/Untimed/);
});
test('CSV includes both split rows and protects formula-like strings', () => {
  assert.equal(csv(rows).trim().split('\n').length,9);
  assert.ok(csv([{...rows[0],text:'=1+1'}]).includes("'=1+1"));
});
test('SRT omits deleted material and avoids inserts', () => {
  const text = subtitles(rows,map);
  assert.ok(text.includes('00:00:41,000 --> 00:00:44,000'));
  assert.ok(!text.includes('Shorten the close-up'));
  assert.ok(text.includes('00:00:49,000 --> 00:00:52,000'));
});
test('simultaneous feedback shares one SRT cue', () => {
  const x=buildProject({...ex,notes:parseNotes('00:02 First\n00:02 Second')});
  assert.equal(subtitles(x.rows,x.map),'1\n00:00:02,000 --> 00:00:05,000\nFirst\nSecond\n');
});
