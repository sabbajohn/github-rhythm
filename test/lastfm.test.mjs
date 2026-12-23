import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {collectLastFm,createSoundtrackHandler} from '../lib/lastfm.mjs';
import {analyzeSoundtrack} from '../public/soundtrack.js';

const NOW=new Date('2026-12-23T00:00:00Z');
const track=(date='2026-04-07T01:05:00Z',name='Amp',artist='The Synthetic')=>({name,artist:{'#text':artist},date:{uts:String(Date.parse(date)/1000)},album:{'#text':'Not needed'},image:[]});
const payload=(page,pages,total,track)=>Response.json({recenttracks:{'@attr':{page:String(page),totalPages:String(pages),total:String(total),user:'opaque-not-returned'},track}});
const args={login:'sample_user',year:2026}, options={apiKey:'only-server-test-key',now:NOW};

test('queries a fixed endpoint, date bounds and pages; preserves repeated tracks and drops now playing',async()=>{
  const urls=[]; const t=track();
  const result=await collectLastFm(args,{...options,fetchImpl:async(url,init)=>{
    urls.push(url);
    assert.equal(url.origin,'https://ws.audioscrobbler.com');
    assert.equal(url.searchParams.get('user'),args.login);
    assert.equal(url.searchParams.get('api_key'),options.apiKey);
    assert.equal(url.searchParams.get('limit'),'200');
    assert.equal(+url.searchParams.get('from'),Date.parse('2025-12-31T00:00:00Z')/1000);
    assert.equal(+url.searchParams.get('to'),+NOW/1000);
    assert.equal(init.redirect,'error');
    return urls.length===1?payload(1,2,3,[{...t,'@attr':{nowplaying:'true'}},t,t]):payload(2,2,3,[track('2026-04-07T01:08:00Z')]);
  }});
  assert.equal(urls.length,2);
  assert.equal(result.partial,false);
  assert.equal(result.records.length,3);
  assert.deepEqual(result.records[0],result.records[1]);
  assert.deepEqual(Object.keys(result.records[0]).sort(),['artist','scrobbledAtMs','track']);
  assert.doesNotMatch(JSON.stringify(result),/only-server-test-key|sample_user|opaque-not-returned|Not needed/);
});

test('empty public history is different from private, invalid, unconfigured and rate limited',async()=>{
  assert.deepEqual(await collectLastFm(args,{...options,fetchImpl:async()=>payload(1,0,0,[])}),{records:[],partial:false,reasons:[]});
  await assert.rejects(collectLastFm(args,{...options,fetchImpl:async()=>Response.json({error:17})}),{code:'unavailable'});
  await assert.rejects(collectLastFm(args,{...options,fetchImpl:async()=>Response.json({error:29})}),{code:'rate'});
  await assert.rejects(collectLastFm({...args,login:'x.example&api_key=x'},options),{code:'invalid'});
  await assert.rejects(collectLastFm(args,{...options,apiKey:''}),{code:'disabled'});
});

test('page cap, transient later failure and changing totals report partial instead of zero or complete',async()=>{
  const capped=await collectLastFm(args,{...options,maxPages:1,fetchImpl:async()=>payload(1,2,2,[track()])});
  assert.deepEqual(capped.reasons,['cap']);
  let calls=0;
  const interrupted=await collectLastFm(args,{...options,fetchImpl:async()=>++calls===1?payload(1,2,2,[track()]):Response.json({error:29})});
  assert.equal(interrupted.records.length,1);assert.deepEqual(interrupted.reasons,['rate']);
  calls=0;
  const drift=await collectLastFm(args,{...options,fetchImpl:async()=>++calls===1?payload(1,2,3,[track()]):payload(2,2,2,[track()])});
  assert.deepEqual(drift.reasons,['unstable']);
});

const row=(iso,artist='The Synthetic',name='Amp')=>({scrobbledAtMs:Date.parse(iso),artist,track:name});
test('exact correlation is inclusive, not double-counted; day fallback handles timezone and midnight',()=>{
  const records=[row('2026-04-07T02:29:59Z'),row('2026-04-07T02:30:00Z'),row('2026-04-07T03:20:00Z'),row('2026-04-07T04:01:01Z')];
  const opts={year:2026,zone:'America/Sao_Paulo',commits:[{authoredAt:'2026-04-07T03:00:00Z'},{authoredAt:'2026-04-07T03:10:00Z'}]};
  const s=analyzeSoundtrack(records,opts);
  assert.equal(s.mode,'window');assert.equal(s.matched,2);assert.equal(s.madrugada,2);assert.equal(s.matchedTracks[0].count,2);
  const fallback=analyzeSoundtrack(records,{...opts,commits:[{date:'2026-04-06',minute:1400}]});
  assert.equal(fallback.mode,'day');assert.equal(fallback.matched,2);assert.equal(fallback.coverageStart,'2026-04-06');
  assert.equal(analyzeSoundtrack(records,{...opts,commits:[]}).mode,'none');
});

test('uses the local year, including UTC timestamps in adjacent year, and does not interpret timestamps as work duration',()=>{
  const s=analyzeSoundtrack([row('2027-01-01T02:59:00Z'),row('2027-01-01T03:00:00Z')],{year:2026,zone:'America/Sao_Paulo',commits:[{date:'2026-12-31',minute:1439}],partial:true});
  assert.equal(s.total,1);assert.equal(s.matched,1);assert.equal(s.partial,true);assert.equal(s.durationMs,undefined);
});

test('HTTP CORS, no username in URL or output, no cache, body caps and abuse guard',async t=>{
  const origin='https://example.test';let calls=0;
  const handler=createSoundtrackHandler({apiKey:'only-server-test-key',allowedOrigins:[origin],maxStartsPerMinute:3,now:()=>+NOW,fetchImpl:async()=>{calls++;return payload(1,1,1,[track()]);}});
  const server=createServer(handler).listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>server.close());
  const url='http://127.0.0.1:'+server.address().port+'/api/soundtrack';
  const req=(body=JSON.stringify(args),host=origin)=>fetch(url,{method:'POST',body,headers:{origin:host,'content-type':'application/json'}});
  const cors=await fetch(url,{method:'OPTIONS',headers:{origin,'access-control-request-method':'POST','access-control-request-headers':'content-type'}});
  assert.equal(cors.status,204);assert.equal(cors.headers.get('access-control-allow-origin'),origin);assert.equal(cors.headers.get('access-control-allow-credentials'),null);
  const forbidden=await req(undefined,'https://other.test');
  assert.equal(forbidden.status,403);assert.equal(forbidden.headers.get('access-control-allow-origin'),null);
  const ok=await req();
  assert.equal(ok.status,200);assert.equal(ok.headers.get('cache-control'),'no-store');assert.doesNotMatch(await ok.text(),/only-server-test-key|sample_user/);
  assert.equal((await req('x'.repeat(1025))).status,413);
  assert.equal((await req('null')).status,400);
  const rate=await req();
  assert.equal(rate.status,429);assert.equal(rate.headers.get('retry-after'),'60');assert.equal(calls,1);
});


test('upstream HTTP errors distinguish app key, unavailable history and opaque 403',async()=>{
  for(const code of [10,26]) await assert.rejects(collectLastFm(args,{...options,fetchImpl:async()=>Response.json({error:code},{status:403})}),{code:'disabled'});
  await assert.rejects(collectLastFm(args,{...options,fetchImpl:async()=>Response.json({error:17},{status:403})}),{code:'unavailable'});
  await assert.rejects(collectLastFm(args,{...options,fetchImpl:async()=>new Response('forbidden',{status:403})}),{code:'upstream'});
  await assert.rejects(collectLastFm(args,{...options,fetchImpl:async()=>new Response('too many',{status:429})}),{code:'rate'});
});

test('late commit soundtrack uses local commit hour across midnight, not unrelated night plays',()=>{
  const records=[row('2026-04-07T02:50:00Z','Synthetic','Near'),row('2026-04-07T06:00:00Z','Synthetic','Unrelated')];
  const opts={year:2026,zone:'America/Sao_Paulo',commits:[{authoredAt:'2026-04-07T03:05:00Z'},{authoredAt:'2026-04-07T03:10:00Z'}]};
  const s=analyzeSoundtrack(records,opts);
  assert.equal(s.madrugada,1);assert.equal(s.matched,1);assert.equal(s.lateMatched,1);assert.equal(s.lateMatchedTracks[0].name,'Near');
  const fallback=analyzeSoundtrack(records,{...opts,commits:[{date:'2026-04-07'}]});
  assert.equal(fallback.lateMatched,null);assert.deepEqual(fallback.lateMatchedTracks,[]);
  assert.equal(analyzeSoundtrack(records,{...opts,commits:[]}).lateMatched,null);
});
