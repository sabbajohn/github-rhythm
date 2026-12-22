import test from 'node:test';import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';import {mkdtemp,writeFile,readFile,rm,mkdir} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';
import {aggregator,validateLocal} from '../public/local-summary.js';
const sha='ab'.repeat(20);
test('deduplication and local day/hour respect year rollover; exports only aggregates',()=>{
 const a=aggregator(2024,'America/Sao_Paulo');a.add(sha,'2025-01-01T01:15:00Z');a.add(sha.toUpperCase(),'2025-01-01T01:15:00Z');a.add('cd'.repeat(20),'2024-01-01T00:01:00Z');
 const r=a.finish();assert.deepEqual(r.days,[['2024-12-31',1]]);assert.equal(r.matrix[1][22],1);assert(!JSON.stringify(r).includes(sha));
 const bad=structuredClone(r);bad.matrix[0][0]=1;
 for(const obj of [bad,{...r,email:'x'},{...r,days:[['2024-02-31',1]]},{...r,days:[...r.days,...r.days]},{...r,zone:'X/Y'}, {...r,matrix:r.matrix.slice(1)}])assert.throws(()=>validateLocal(obj));
 assert.equal(validateLocal(aggregator(2024,'UTC').finish(true)).total,0);
});
test('CLI uses only explicit fixture clones and authenticated gh metadata; never exports raw identity or repo',async t=>{
 const root=await mkdtemp(join(tmpdir(),'rhythm-synth-')),dir=join(root,'source'),bin=join(root,'bin'),out=join(root,'summary.json');
 await mkdir(dir);await mkdir(bin);t.after(()=>rm(root,{recursive:true,force:true}));
 const git=(...args)=>execFileSync('git',['-C',dir,...args],{env:{...process.env,GIT_AUTHOR_DATE:'2024-02-10T11:22:00Z',GIT_COMMITTER_DATE:'2024-02-10T11:22:00Z'},stdio:'pipe'});
 git('init','-q');git('config','user.name','Synthetic Author');git('config','user.email','only@example.invalid');git('config','commit.gpgsign','false');git('commit','--allow-empty','-qm','Synthetic secret text');const oid=git('rev-parse','HEAD').toString().trim();
 const fake='#!/usr/bin/env node\nconst s=process.argv.join(" "); if(s.includes("auth token")||!s.includes("--hostname github.com graphql"))process.exit(31); if(s.includes("viewer{id}"))console.log(JSON.stringify({data:{viewer:{id:"uid"}}})); else if(s.includes("owner=chosen")&&s.includes("repo=fixture")&&!s.includes("message")&&!s.includes("blob"))console.log(JSON.stringify({data:{repository:{defaultBranchRef:{target:{history:{nodes:[{oid:"'+oid+'",authoredDate:"2024-02-10T11:22:00Z"},{oid:"'+sha+'",authoredDate:"2024-04-01T10:00:00Z"}],pageInfo:{hasNextPage:false}}}}}}}));else process.exit(33);';
 await writeFile(join(bin,'gh'),fake,{mode:0o700});
 const cli=resolve('scripts/local-export.mjs'),args=['--repo',dir,'--author-email','only@example.invalid','--gh-repo','chosen/fixture','--year','2024','--zone','UTC','--out',out],env={...process.env,PATH:bin+':'+process.env.PATH};
 const run=spawnSync(process.execPath,[cli,...args],{env,encoding:'utf8'});assert.equal(run.status,0,run.stderr);
 const raw=await readFile(out,'utf8'),info=validateLocal(JSON.parse(raw));assert.equal(info.total,2);assert.equal(info.active,2);for(const text of [oid,sha,'chosen','fixture','only@','secret','11:22'])assert(!raw.includes(text));
 const issues=spawnSync(process.execPath,[cli,...args,'--gh-repo','not/authorized'],{env,encoding:'utf8'});assert.equal(issues.status,1);assert(!issues.stderr.includes('not/authorized'));assert.equal(await readFile(out,'utf8'),raw);
});
