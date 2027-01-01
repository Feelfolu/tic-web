// Boundary and eligibility regressions for the browser calendar scripts.
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
function read(file, exports) {
 const ctx = {Intl, Date, URL, window: {setInterval() {}, setTimeout() {}}, document: {readyState:'loading', addEventListener() {}}};
 let src = fs.readFileSync(file, 'utf8').replace('  function init() {', `  window.test = {${exports}};\n  function init() {`);
 vm.runInNewContext(src, ctx); return ctx.window.test;
}
const c = read('assets/kiirasok.js', 'state,visibleCalls,dateValue,card,T');
const ev = read('assets/esemenyek.js', 'visible,dateValue');
const at = s => new Date(s);
const base = {status:'open', deadlines:['2027-01-11T14:00:00+01:00'],langs:['hu','ro','en'],title:{hu:'Teszt',ro:'Test',en:'Test'}};
assert.equal(c.state(base, at('2027-01-11T12:59:59Z')).kind, 'open');
assert.equal(c.state(base, at('2027-01-11T13:00:00Z')).kind, 'closed');
assert.equal(c.state(base, at('2027-01-13T12:59:59Z')).kind, 'closed');
assert.equal(c.state(base, at('2027-01-13T13:00:00Z')), null);
const future = {...base,status:'expected',opensAt:'2026-12-01T12:00:00+02:00',openingConfirmed:true};
assert.equal(c.state(future, at('2026-12-01T09:59:59Z')).kind, 'expected');
assert.equal(c.state(future, at('2026-12-01T10:00:00Z')).kind, 'open');
assert.equal(c.state({...future,openingConfirmed:false},at('2026-11-11')),null);
assert.equal(c.state({...base,publication:'excluded'},at('2026-11-11')),null);
assert.equal(c.state({...base,publication:'review'},at('2026-11-11')),null);
assert.equal(c.state({...base,status:'withdrawn'},at('2026-11-11')),null);
assert.equal(c.state({...base,stages:[{deadline:'2027-06-16T14:00:00+02:00',invitationOnly:true}]},at('2027-06-01')),null);
assert.equal(c.state({...base,deadlines:['2027-01-11T14:00:00+01:00','2027-02-11T14:00:00+01:00']},at('2027-01-12')).kind,'open');
assert.equal(c.state({...base,deadlines:[],rolling:true},at('2026-11-11')).kind,'open');
assert.equal(c.dateValue('2027-03-28','Europe/Bucharest',true).toISOString(),'2027-03-28T21:00:00.000Z');
assert.equal(c.dateValue('2027-10-31','Europe/Bucharest',true).toISOString(),'2027-10-31T22:00:00.000Z');
assert.equal(ev.visible({start:'2026-11-17T14:00:00+01:00',end:'2026-11-17T16:00:00+01:00'},at('2026-11-19T14:59:59Z')),true);
assert.equal(ev.visible({start:'2026-11-17T14:00:00+01:00',end:'2026-11-17T16:00:00+01:00'},at('2026-11-19T15:00:00Z')),false);
// Calls without a deadline must not show a fabricated relative countdown.
for (const lang of ['hu','ro','en']) {
 for (const flags of [{rolling:true},{deadlinePending:true}]) {
  const call={...base,...flags,deadlines:[]};
  const html=c.card({call,st:c.state(call,at('2026-12-28'))},lang,{tags:{}});
  assert.ok(!html.includes('Infinity'));
  assert.ok(!html.includes('class="rel"'));
  assert.ok(html.includes(flags.rolling?c.T[lang].rolling:c.T[lang].pending));
 }
 const call={...base,deadlines:[new Date(Date.now()+14*86400000).toISOString()]};
 assert.ok(c.card({call,st:c.state(call,new Date())},lang,{tags:{}}).includes('class="rel"'));
}
const data = JSON.parse(fs.readFileSync('data/kiirasok.json'));
assert.equal(new Set(data.calls.map(x=>x.id)).size,data.calls.length);
const events = JSON.parse(fs.readFileSync('data/esemenyek.json'));
assert.equal(new Set(events.events.map(x=>x.id)).size,events.events.length);
for (const item of [...data.calls,...events.events]) {
 if(item.publication==='review'||item.publication==='excluded')continue;
 if((item.tags||[]).includes('hu')) assert.deepEqual(item.langs,['hu']);
 else assert.deepEqual([...item.langs].sort(),['en','hu','ro']);
 for(const lang of item.langs)for(const key of (item.start?['title','organizer','desc']:['title','funder','who']))assert.ok(item[key][lang],`${item.id} ${key} ${lang}`);
}
for(const lang of ['hu','ro','en']) {
 const items=c.visibleCalls(data,lang,at('2026-11-11T16:00:00Z'));
 assert.ok(items.some(x=>x.st.kind==='expected'));
 assert.ok(!items.some(x=>x.call.publication==='excluded'));
 for(const item of items) assert.ok(c.card(item,lang,data).includes('<article'));
 console.log(lang, items.length, 'visible;', items.filter(x=>x.st.kind==='open').slice(0,3).map(x=>x.call.id).join(', '));
}
console.log('Calendar boundary, language, archive and stage checks passed.');

// Date-only openings must not invent a clock time; timed deadlines retain it.
const dateOpening={...base,status:'expected',openingConfirmed:true,opensAt:'2027-03-16',timeZone:'Europe/Kyiv',deadlines:['2027-06-14T23:59:00+03:00']};
for(const lang of ['hu','ro','en']) {
 const before=c.card({call:dateOpening,st:c.state(dateOpening,at('2027-01-01'))},lang,{tags:{}});
 assert.ok(!before.includes('00:00'));
 const after=c.card({call:dateOpening,st:c.state(dateOpening,at('2027-03-17'))},lang,{tags:{}});
 assert.ok(after.includes('23:59'));
}
for(const call of data.calls.filter(x=>/^(mittelyoung|zmina-resilience-showcasing)/.test(x.id))) {
 const end=Date.parse(call.deadlines[0]);
 assert.equal(c.state(call,new Date(end-1)).kind,'open');
 assert.equal(c.state(call,new Date(end)).kind,'closed');
 assert.equal(c.state(call,new Date(end+48*3600000)),null);
 if(call.status==='expected') {
  const start=+c.dateValue(call.opensAt,call.timeZone,false);
  assert.equal(c.state(call,new Date(start-1)).kind,'expected');
  assert.equal(c.state(call,new Date(start)).kind,'open');
 }
}
for(const lang of ['hu','ro','en']) console.log('January 1',lang,c.visibleCalls(data,lang,at('2027-01-01T00:50:00Z')).length);
console.log('New call and date-only opening checks passed.');
