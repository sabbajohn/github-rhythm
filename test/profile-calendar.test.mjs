import test from 'node:test';import assert from 'node:assert/strict';
import {profileCalendar} from '../profile-calendar.mjs';import {createServer} from '../server.mjs';
const sample=()=>({viewer:{login:'public-reader',repositories:{totalCount:0}},user:{contributionsCollection:{restrictedContributionsCount:7,contributionCalendar:{totalContributions:11,weeks:[{contributionDays:[{date:'2024-01-02',contributionCount:11},{date:'2023-12-31',contributionCount:0}]}]}}}});
const opts=(data,headers={})=>({token:'synthetic',fetchImpl:async(url,options)=>{
 assert.equal(url,'https://api.github.com/graphql');const {query,variables}=JSON.parse(options.body);
 assert.equal(variables.login,'demo');assert.equal(variables.from,'2024-01-01T00:00:00Z');assert(!query.includes('commitContributionsByRepository'));
 assert.equal(options.headers.authorization,'Bearer synthetic');return new Response(JSON.stringify({data}),{headers});}});
test('returns distinct daily profile totals; does not add the anonymized private subset or return repository identity',async()=>{
 const x=await profileCalendar('demo',2024,opts(sample()));assert.deepEqual(x,{source:'github-profile',login:'demo',year:2024,total:11,restricted:7,days:[{date:'2024-01-02',count:11}]});
 assert(!JSON.stringify(x).includes('public-reader'));
});
test('missing, misconfigured, overprivileged and ambiguous upstream snapshots fail closed',async()=>{
 await assert.rejects(profileCalendar('demo',2024,{fetchImpl:async()=>new Response('layout changed',{headers:{'content-type':'text/html'}})}),/upstream/);
 for(const data of [null,{...sample(),viewer:{login:'demo',repositories:{totalCount:0}}},{...sample(),viewer:{login:'reader',repositories:{totalCount:1}}}]){
 await assert.rejects(profileCalendar('demo',2024,opts(data)),/unsafe_viewer/);}
 await assert.rejects(profileCalendar('demo',2024,opts(sample(),{'x-oauth-scopes':'read:user, repo'})),/unsafe_viewer/);
 const bad=sample();bad.user.contributionsCollection.contributionCalendar.weeks[0].contributionDays[0].date='2024-02-31';await assert.rejects(profileCalendar('demo',2024,opts(bad)),/upstream/);
});
test('profile endpoint validates exact origin, scopes cache per login/year, and does not touch timestamped commits',async t=>{
 let calls=0;const s=createServer(()=>{throw Error('wrong provider');},async()=>{calls++;return {source:'github-profile',year:2024,total:11,restricted:7,days:[]};});
 const previous=process.env.GITRHYTHM_FRONTEND_ORIGIN;process.env.GITRHYTHM_FRONTEND_ORIGIN='https://example.test';
 await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(async()=>{if(previous)process.env.GITRHYTHM_FRONTEND_ORIGIN=previous;else delete process.env.GITRHYTHM_FRONTEND_ORIGIN;await new Promise(r=>s.close(r));});
 const url='http://127.0.0.1:'+s.address().port+'/api/profile-calendar?login=demo&year=2024';
 const deny=await fetch(url,{headers:{origin:'https://example.test.attacker.invalid'}});assert.equal(deny.status,403);assert.equal(calls,0);
 const ok=await fetch(url,{headers:{origin:'https://example.test'}});assert.equal(ok.status,200);assert.equal(ok.headers.get('access-control-allow-origin'),'https://example.test');
 assert.equal((await ok.json()).total,11);await fetch(url);assert.equal(calls,1);
});
import {validateProfile,publicProfileSVG} from '../public/profile-card.js';
test('official-profile exports validate year, identity and daily sum; no timestamp analysis or repo data',async()=>{
 const d=await profileCalendar('demo',2024,opts(sample()));for(const kind of ['calendario','temporadas']){const xml=publicProfileSVG(d,kind);assert(xml.includes('11 contribuições'));assert(!xml.includes('pico'));assert(!/<script|<foreignObject|\shref=/.test(xml));}
 assert.throws(()=>validateProfile(d,'another',2024));assert.throws(()=>validateProfile({...d,total:700},'demo',2024));assert.throws(()=>validateProfile({...d,days:[...d.days,...d.days]},'demo',2024));
});
import {parsePublicCalendar} from '../public-calendar-source.mjs';
test('anonymous public view pairs cells to tooltips, cross-checks a full leap year and never infers restricted totals',()=>{
 const m=new Intl.DateTimeFormat('en',{month:'long',timeZone:'UTC'});
 const days=Array.from({length:366},(_,i)=>{const dt=new Date(Date.UTC(2024,0,1+i)),date=dt.toISOString().slice(0,10);return '<td id="d'+i+'" data-date="'+date+'"></td><tool-tip for="d'+i+'">'+(i?'No contributions':'1 contribution')+' on '+m.format(dt)+' '+dt.getUTCDate()+'th.</tool-tip>';}).join('');
 const html='<h2 id="js-contribution-activity-description"> 1 contribution in 2024 </h2>'+days;
 const good=parsePublicCalendar(html,'demo',2024);assert.equal(good.total,1);assert.equal(good.days.length,366);assert.equal(good.restricted,null);
 assert.throws(()=>parsePublicCalendar(html.replace('1 contribution in','2 contributions in'),'demo',2024));
 assert.throws(()=>parsePublicCalendar(html.replace('for="d0"','for="d22"'),'demo',2024));
});
