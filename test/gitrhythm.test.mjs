import test from 'node:test';
import assert from 'node:assert/strict';
import { collect, validation } from '../public/github.js';
import { createServer } from '../server.mjs';
import { demo,stats } from '../public/stats.js';

const now = new Date('2026-12-25T00:00:00Z');
const opts = {pause:async()=>{}, now, token:null};
const res = (data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json',...headers}});
const item = (n,date,{privateRepo=false,login='Octocat'}={})=>({sha:n.toString(16).padStart(40,'0'),repository:{private:privateRepo,full_name:'never/expose'},author:{login,email:'never@example.com'},commit:{author:{date,email:'never@example.com'},message:'Never collect'}});

test('validates username without query injection, year, and timezone',()=>{
 assert(validation('Octo-cat',2026,'America/Sao_Paulo',now));
 for(const bad of ['a repo:test','-a','a-','ab--cd','a'.repeat(40),null])assert(!validation(bad,2026,'UTC',now));
 assert(!validation('ok',2026,'Mars/Olympus',now)); assert(!validation('ok',2028,'UTC',now));
});
test('only attributed public commits; de-duplicates SHA; local author dates respect boundaries; strips private metadata',async()=>{
 const values=[item(1,'2026-01-01T02:59:59Z'),item(2,'2026-01-01T03:03:00Z'),item(2,'2026-01-01T03:03:00Z'),item(3,'2026-10-11T04:06:00+03:00'),item(4,'2026-06-02T22:10:00Z',{privateRepo:true}),item(5,'2026-06-02T22:10:00Z',{login:'stranger'}),item(6,'2027-01-01T02:30:00Z')];
 const r=await collect('octocat',2026,'America/Sao_Paulo',{...opts, now:new Date('2027-02-01'),fetchImpl:async url=>{
  assert.equal(url.origin,'https://api.github.com');
  if (url.pathname==='/users/octocat')return res({login:'Octocat'});
  assert.match(url.searchParams.get('q'),/author:Octocat is:public author-date:/);
  return res({total_count:values.length,items:values,incomplete_results:false});
 }});
 assert.deepEqual(r.records,[{date:'2026-01-01',minute:3,authoredAt:'2026-01-01T03:03:00.000Z'},{date:'2026-10-10',minute:1326,authoredAt:'2026-10-11T01:06:00.000Z'},{date:'2026-12-31',minute:1410,authoredAt:'2027-01-01T02:30:00.000Z'}]);
 assert.equal(r.partial,false); assert(!JSON.stringify(r).includes('never'));assert(!JSON.stringify(r).includes('sha'));
});
test('splits searches hitting the 1,000 cap and handles pagination',async()=>{
 let requests=0;
 const r=await collect('octocat',2026,'UTC',{...opts,fetchImpl:async url=>{
  if(url.pathname.startsWith('/users/'))return res({login:'Octocat'});
  requests++;
  if(requests===1)return res({total_count:1001,items:[],incomplete_results:false});
  if(requests===2)return res({total_count:101,items:Array.from({length:100},(_,i)=>item(i+1,'2026-03-02T09:00:00Z')),incomplete_results:false});
  if(requests===3){assert.equal(url.searchParams.get('page'),'2');return res({total_count:101,items:[item(101,'2026-03-02T10:00:00Z')],incomplete_results:false});}
  return res({total_count:1,items:[item(102,'2026-11-01T12:10:00Z')],incomplete_results:false});
 }});
 assert.equal(requests,4);assert.equal(r.records.length,102);assert.equal(r.partial,false);
});
test('returns partial retained data on rate limit, no fake zero on hard failure',async()=>{
 const r=await collect('octocat',2026,'UTC',{...opts,fetchImpl:async url=>{
  if(url.pathname.startsWith('/users/'))return res({login:'Octocat'});
  if(url.searchParams.get('page')==='1')return res({total_count:101,items:[item(1,'2026-03-02T09:00:00Z')],incomplete_results:false});
  return res({},429,{'retry-after':'92'});
 }});
 assert(r.partial);assert.equal(r.retryAfter,92);assert.equal(r.records.length,1);
 await assert.rejects(collect('missing',2026,'UTC',{...opts,fetchImpl:async()=>res({},404)}),/Não encontrei/);
});
test('computes aggregates with Monday start, calendar leap year, median and longest streak',()=>{
 const data=[{date:'2024-01-01',minute:0},{date:'2024-01-01',minute:60},{date:'2024-01-02',minute:120},{date:'2024-01-06',minute:1080}];
 const s=stats(data,2024);assert.equal(s.days.length,366);assert.equal(s.offset,0);assert.equal(s.total,4);assert.equal(s.active,3);assert.equal(s.weekends,1);assert.equal(s.first,120);assert.equal(s.last,120);assert.equal(s.longest,2);assert.equal(s.matrix[0][0],1);assert.equal(s.mode,'Amostra pequena');
 assert.equal(stats([],2026).first,null);assert(demo(2025,'UTC').records.length>250);
});
test('HTTP entry point serves the app, validates input, coalesces duplicate requests and rejects writes',async t=>{
 let calls=0;
 const server=createServer(async(login,year,zone)=>{calls++;return {login,year,zone,records:[],partial:false,warnings:[]};});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base='http://127.0.0.1:'+server.address().port;
 const html=await fetch(base);assert.match(await html.text(),/Seu código/);assert.match(html.headers.get('content-security-policy'),/connect-src 'self'/);
 for(const path of ['/github.js','/stage.js','/app.js','/style.css'])assert.equal((await fetch(base+path)).status,200);
 assert.equal((await fetch(base+'/api/activity?login=octocat&year=No')).status,400);
 const a=await fetch(base+'/api/activity?login=octocat&year=2024&zone=UTC');assert.equal(a.status,200);assert.equal((await a.json()).login,'octocat');
 await fetch(base+'/api/activity?login=octocat&year=2024&zone=UTC');assert.equal(calls,1);
 assert.equal((await fetch(base+'/api/activity',{method:'POST'})).status,405);
 assert.equal((await fetch(base+'/.env')).status,404);
});
