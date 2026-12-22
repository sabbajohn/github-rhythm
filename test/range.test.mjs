import test from 'node:test';import assert from 'node:assert/strict';
import {period,yearsOf,sliceProfile,monthPeak} from '../public/period.js';
import {stats} from '../public/stats.js';import {collect} from '../public/github.js';
import {collectLastFm} from '../lib/lastfm.mjs';import {analyzeSoundtrack} from '../public/soundtrack.js';
const now=new Date('2026-12-22T12:00Z'),r=period('2024-12-31','2025-01-01',now);
test('inclusive civil ranges, YYYY-MM, boundaries, no out-of-range dates or unsupported spans',()=>{
 for(const a of [['2025-02-29','2025-03-01'],['2020-01-02','2020-01-01'],['2022-01-01','2026-12-23'],['2010-01-01','2015-01-01'],[null,'2025-01-01']])assert.throws(()=>period(...a,now));
 assert.equal(period('2020-01-01','2024-12-31',now).to,'2024-12-31');
 assert.deepEqual(yearsOf(r),[2024,2025]);
 const s=stats([['2024-12-30',0],['2024-12-31',60],['2025-01-01',60],['2025-01-01',65]].map(([date,minute])=>({date,minute})),2024,r);
 assert.equal(s.total,3);assert.equal(s.longest,2);assert.equal(s.days.length,2);assert.equal(s.hour,1);assert.deepEqual(monthPeak(s.days),['2025-01',2]);
 assert.equal(stats([],2024,period('2024-02-29','2024-02-29',now)).days.length,1);
});
test('public profile sums clipped days only; missing or duplicate dates fail closed',()=>{
 const a={days:[{date:'2024-12-30',count:101},{date:r.from,count:17}]},b={days:[{date:r.to,count:3},{date:'2025-01-02',count:4}]};
 assert.equal(sliceProfile([a,b],r).total,20);assert.throws(()=>sliceProfile([a],r));assert.throws(()=>sliceProfile([a,a],r));
});
test('range search pads UTC and retains only in-range authored local days, capped fetches are partial',async()=>{
 const dates=['2024-12-31T02:59:00Z','2024-12-31T03:00:00Z','2025-01-02T02:59:00Z','2025-01-02T03:00:00Z'];
 const res=await collect('tester',2024,'America/Sao_Paulo',{now,range:r,interval:0,maxRequests:1,fetchImpl:async u=>{
 if(u.pathname.startsWith('/users'))return Response.json({login:'tester'});
 assert.match(u.searchParams.get('q'),/2024-12-29\.\.2025-01-03/);
 return Response.json({total_count:101,items:dates.map((date,i)=>({sha:String(i).padStart(40,'0'),author:{login:'tester'},repository:{private:false},commit:{author:{date}}}))});}});
 assert.deepEqual(res.records,[{date:r.from,minute:0,authoredAt:'2024-12-31T03:00:00.000Z'},{date:r.to,minute:1439,authoredAt:'2025-01-02T02:59:00.000Z'}]);assert.equal(res.partial,true);assert.deepEqual(res.range,r);
 const music=[{artist:'A',track:'Perto',scrobbledAtMs:Date.parse('2024-12-31T03:25:00Z')},{artist:'A',track:'Distante',scrobbledAtMs:Date.parse('2024-12-31T05:00:00Z')}];
 const result=analyzeSoundtrack(music,{year:2024,range:r,zone:'America/Sao_Paulo',commits:res.records});
 assert.equal(result.mode,'window');assert.equal(result.matched,1);
});
test('Last.fm request bound to selected dates and locally filtered with midnight padding',async()=>{
 const raw=['2024-12-31T02:59:00Z','2024-12-31T03:00:00Z','2025-01-02T02:59:00Z','2025-01-02T03:00:00Z'];
 const sc=await collectLastFm({login:'demo',year:2024,range:r},{apiKey:'fixture',now,fetchImpl:async u=>{
 assert.equal(+u.searchParams.get('from'),Date.parse('2024-12-30')/1000);assert.equal(+u.searchParams.get('to'),Date.parse('2025-01-03')/1000);
 return Response.json({recenttracks:{'@attr':{total:4,page:1,totalPages:1},track:raw.map(t=>({artist:{'#text':'A'},name:'T',date:{uts:Date.parse(t)/1000}}))}});}});
 const m=analyzeSoundtrack(sc.records,{year:2024,range:r,zone:'America/Sao_Paulo',commits:[{date:r.from,minute:0},{date:'2024-12-29',minute:20}]});
 assert.equal(m.total,2);assert.equal(m.observedCommits,1);assert.equal(m.matched,1);assert.equal(m.coverageStart,r.from);assert.equal(m.coverageEnd,r.to);
 await assert.rejects(collectLastFm({login:'demo',year:2024,range:{from:'2023-01-01'}},{apiKey:'fixture',now}),/invalid/);
});
