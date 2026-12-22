import test from 'node:test';
import assert from 'node:assert/strict';
import { demo,stats } from '../public/stats.js';
import { milestones,readSnapshot,storageKey,snapshot,svgCard,markdown,filename } from '../public/collector.js';
const d=demo(2024,'UTC'),s=stats(d.records,d.year);
test('milestone cutoffs are observed, monotonic and safe at zero',()=>{
 const empty=milestones(stats([],2024));assert(empty.every(m=>!m.earned));
 const records=[{date:'2024-01-01',minute:30},{date:'2024-01-01',minute:90},{date:'2024-03-01',minute:90}];
 const m=milestones(stats(records,2024));assert.deepEqual(m.map(x=>x.earned),[true,true,false,false,false,false]);assert.equal(m[4].current,1);
 assert.deepEqual(milestones(s).map(x=>x.earned),[true,true,true,true,true,true]);
});
test('local reference isolates login, year, source and zone; malformed states ignored',()=>{
 const m=milestones(s),arr=snapshot(m);assert.deepEqual(readSnapshot(JSON.stringify(arr),m),arr);
 for(const raw of ['{}','[]','null','[1,2,3,3,4,-1]','[1,2,10,3,4,13]'])assert.equal(readSnapshot(raw,m),null);
 assert.equal(storageKey(d),storageKey({...d,login:d.login.toUpperCase()}));
 for(const change of [{zone:'Europe/Paris'},{year:2025},{source:'public'},{login:'xyz'}])assert.notEqual(storageKey(d),storageKey({...d,...change}));
});
test('both SVGs accessible and inert; scope & partial labels preserved; Markdown relative',()=>{
 for(const kind of ['ritmo','selos']){
 const hostile={...d,source:'search',partial:true,login:'Bad<x>&'};const xml=svgCard(hostile,s,kind);
 for(const bit of ['<title','<desc','AMOSTRA PARCIAL','UTC','Bad&lt;x&gt;&amp;'])assert(xml.includes(bit));
 assert(!/<script|<foreignObject|<image|\shref=/.test(xml));assert(!xml.includes('Bad<x>'));
 assert(markdown(d,s,kind).endsWith('(./'+filename(d,kind)+')'));assert(markdown(d,s,kind).includes('sintética'));
 }
});
