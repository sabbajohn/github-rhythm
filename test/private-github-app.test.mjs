import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {createServer as createPublicServer} from '../server.mjs';
import {createPrivateGithubHandler} from '../experimental/github-app/handler.mjs';
const clientId='fakeClient123',appOrigin='https://app.test', appId=1;
const mount='/private/github-app';
const date=Date.parse('2026-12-22T12:00:00Z');
const token='ghu_fakeUserToken123456789123';
const options={start:'2026-01-01',end:'2026-12-22',zone:'America/Sao_Paulo'};
const installations=[{id:2,app_id:1,permissions:{metadata:'read',contents:'read'},repository_selection:'selected',events:[]},
  {id:3,app_id:1,repository_selection:'all',permissions:{metadata:'read',contents:'read'},events:[]}];
const repo=(id,name)=>({id,name,owner:{login:'synthetic-owner'},default_branch:'main',private:true,permissions:{pull:true}});
const repos=[repo(11,'one-safe-repo'),repo(12,'two-safe-repo'),{...repo(13,'public-ignore'),private:false}];
const sha='e'.repeat(40),unique='a'.repeat(40);
const commit=(hash,author,timestamp)=>({sha:hash,author:{id:author,email:'never-read@example.test'},commit:{
  author:{date:timestamp,email:'do-not-leak@example.test'},message:'SYNTHETIC MESSAGE MUST NEVER LEAK'}});
function stub({badPermissions=false,revocationDrift=false,partial=false,tokenExpiry=28800,revocationFailure=false,holdCommits}={}){
  const calls=[];let listed=0,startVerifier;
  return {calls,get verifier(){return startVerifier;},fetchImpl:async(url,req)=>{
    const u=new URL(url);calls.push([req.method??'GET',u.pathname,u.searchParams.toString()]);
    assert.equal(req.redirect,'error');
    assert.equal(req.cache,'no-store');
    if(u.pathname==='/login/oauth/access_token'){
      assert.equal(u.origin,'https://github.com');
      assert.equal(u.search,'');
      assert.equal(req.body.get('client_id'),clientId);
      assert.equal(req.body.get('redirect_uri'),appOrigin+mount+'/callback');
      startVerifier=req.body.get('code_verifier');
      return Response.json({access_token:token,token_type:'bearer',expires_in:tokenExpiry,refresh_token:'ignore'});
    }
    assert.equal(u.origin,'https://api.github.com');
    if(req.method==='DELETE'){
      assert.equal(u.pathname,'/applications/'+clientId+'/token');
      assert.deepEqual(JSON.parse(req.body),{access_token:token});
      assert.match(req.headers.authorization,/^Basic /);
      return new Response(null,{status:revocationFailure?500:204});
    }
    assert.equal(req.headers.authorization,'Bearer '+token);
    if(u.pathname==='/user')return Response.json({login:'synthetic-user',id:9,email:'never-read@example.test'});
    if(u.pathname==='/user/installations')return Response.json({installations:badPermissions?
      [{...installations[0],permissions:{...installations[0].permissions,issues:'write'}}]:installations});
    if(u.pathname==='/user/installations/2/repositories'){
      listed++;
      return Response.json({repositories:revocationDrift&&listed>=3?[repos[1]]:repos});
    }
    if(u.pathname.endsWith('/branches/main'))return Response.json({commit:{sha}});
    if(u.pathname.endsWith('/commits')){
      if(holdCommits) {
        holdCommits();
        return await new Promise((_,reject)=>req.signal.addEventListener('abort',()=>reject(new Error('cancelled')),{once:true}));
      }
      assert.equal(u.searchParams.get('author'),'synthetic-user');
      assert.equal(u.searchParams.get('sha'),sha);
      const records=[commit(sha,9,'2026-02-02T03:30:00Z'),commit(sha,9,'2026-02-02T03:30:00Z'),
        commit(unique,8,'2026-02-02T02:40:00Z'),commit(unique,9,'2026-01-01T01:30:00Z')];
      return Response.json(records,{headers:partial?{link:'<https://invalid.example/>; rel="next"'}:{}});
    }
    throw new Error(u.pathname);
  }};
}
async function server(t,config={}){
  const fake=stub(config); let now=date;
  const protocol=createPrivateGithubHandler({appOrigin,clientId,appId,clientSecret:'fake-server-secret',fetchImpl:fake.fetchImpl,clock:()=>now,flowTtl:config.flowTtl??300_000});
  const listener=createServer(protocol.handler).listen(0,'127.0.0.1');await once(listener,'listening');
  t.after(async()=>{listener.close();await protocol.shutdown();});
  const url='http://127.0.0.1:'+listener.address().port+mount;
  function request(path,{cookie,body,origin=appOrigin,...init}={}){
    const headers={...(cookie?{cookie}:{}),...(body!==undefined?{origin,'content-type':'application/json'}:{})};
    return fetch(url+path,{redirect:'manual',...init,headers,...(body!==undefined?{method:'POST',body:JSON.stringify(body)}:{})});
  }
  async function begin(){
    const resp=await request('/start',{body:{consent:true}});
    assert.equal(resp.status,200);
    assert.match(resp.headers.get('cache-control'),/private.*no-store/);
    const set=resp.headers.get('set-cookie');assert.match(set,/__Host-.*HttpOnly; Secure; SameSite=Lax/);
    const {authorizeURL}=await resp.json();
    return {authorizeURL:new URL(authorizeURL),cookie:set.split(';')[0]};
  }
  async function connect(){
    const flow=await begin(),state=flow.authorizeURL.searchParams.get('state');
    const result=await request('/callback?state='+state+'&code=synthetic-code',{cookie:flow.cookie});
    const cookie=result.headers.get('set-cookie')?.split(';')[0], choiceResp=await request('/choices',{cookie});
    return {flow,result,cookie,choiceResp,choices:await choiceResp.json()};
  }
  return {request,begin,connect,fake,tick:ms=>{now+=ms;}};
}
test('public app still has no private route; separate consent page has privacy copy',async t=>{
  const {request,fake}=await server(t);
  const page=await request('');
  assert.match(await page.text(),/Contents: read/);
  assert.match(page.headers.get('referrer-policy'),/no-referrer/);
  assert.equal((await request('/start',{body:{consent:false}})).status,400);
  assert.equal((await request('/start',{body:{consent:true},origin:'https://untrusted.test'})).status,403);
  assert.equal((await request('/choices')).status,401);
  assert.deepEqual(fake.calls,[]);
  const publicServer=createPublicServer().listen(0,'127.0.0.1');await once(publicServer,'listening');
  t.after(()=>publicServer.close());
  const pubURL='http://127.0.0.1:'+publicServer.address().port;
  assert.equal((await fetch(pubURL+mount)).status,404);
  assert.equal((await fetch(pubURL+'/healthz')).status,200);
});
test('state bound to cookie, single-use, S256 verifier, rotated session and no token to client',async t=>{
  const {request,begin,connect,fake}=await server(t);
  const x=await begin(),y=await connect();
  const st=x.authorizeURL.searchParams.get('state');
  const wrong=await request('/callback?state='+st+'&code=synthetic-code',{cookie:y.cookie});
  assert.equal(wrong.status,403);
  const yState=y.flow.authorizeURL.searchParams.get('state');
  const reuse=await request('/callback?state='+yState+'&code=synthetic-code',{cookie:y.flow.cookie});
  assert.equal(reuse.status,403);
  assert.notEqual(y.cookie,y.flow.cookie);
  assert.equal(y.result.status,303);
  assert.equal(y.result.headers.get('location'),mount);
  assert.equal(y.flow.authorizeURL.searchParams.get('code_challenge_method'),'S256');
  assert.equal(y.flow.authorizeURL.searchParams.get('scope'),null);
  assert.equal(y.flow.authorizeURL.searchParams.get('code_challenge'),createHash('sha256').update(fake.verifier).digest('base64url'));
  assert.doesNotMatch(JSON.stringify(y.choices),/ghu_|fake-server-secret|never-read|refresh_token|public-ignore/);
  assert.equal(y.choices.choices.length,2);
  assert.ok(!fake.calls.some(c=>c[1].includes('/installations/3/')));
});
test('short authorization expiry rejects old callback without exchanging credentials',async t=>{
  const {request,begin,tick,fake}=await server(t,{flowTtl:1000});
  const b=await begin();tick(1001);
  assert.equal((await request('/callback?state='+b.authorizeURL.searchParams.get('state')+'&code=synthetic-code',{cookie:b.cookie})).status,403);
  assert.equal(fake.calls.length,0);
});
test('selection is opaque and session-bound, unrelated repo excluded and output only aggregates',async t=>{
  const {request,connect,fake}=await server(t);
  const a=await connect(),b=await connect();
  const selected=a.choices.choices[0].key,csrf=a.choices.csrf;
  const body={...options,selected:[selected],csrf};
  assert.equal((await request('/analyze',{cookie:b.cookie,body})).status,403);
  assert.equal((await request('/analyze',{cookie:a.cookie,body:{...body,selected:[b.choices.choices[0].key]}})).status,400);
  const r=await request('/analyze',{cookie:a.cookie,body});
  assert.equal(r.status,200);assert.match(r.headers.get('set-cookie'),/Max-Age=0/);
  const d=await r.json();
  assert.equal(d.total,1);assert.equal(d.matrix[0][0],1);assert.equal(d.revoked,true);
  assert.deepEqual(d.days,[{date:'2026-02-02',count:1}]);
  assert.doesNotMatch(JSON.stringify(d),/safe-repo|synthetic-owner|MESSAGE|ghu_|never-read|eeeeeeee/);
  assert.equal(fake.calls.filter(c=>c[1].endsWith('/commits')).length,1);
  assert.ok(!fake.calls.some(c=>c[1].includes('two-safe-repo')));
  assert.equal((await request('/analyze',{cookie:a.cookie,body})).status,401);
});
test('access loss after scanning releases no result; credentials revoked',async t=>{
  const {request,connect,fake}=await server(t,{revocationDrift:true});
  const a=await connect(),selected=[a.choices.choices[0].key];
  const r=await request('/analyze',{cookie:a.cookie,body:{...options,selected,csrf:a.choices.csrf}});
  assert.equal(r.status,403);assert.deepEqual(await r.json(),{code:'access',revoked:true});
  assert.equal(fake.calls.filter(c=>c[0]==='DELETE').length,1);
});
test('caps pagination locally and never follows an upstream Link URL',async t=>{
  const {request,connect,fake}=await server(t,{partial:true});
  const a=await connect(),selected=[a.choices.choices[0].key];
  const r=await request('/analyze',{cookie:a.cookie,body:{...options,selected,csrf:a.choices.csrf}});
  assert.equal(r.status,200);
  const d=await r.json();assert.equal(d.partial,true);assert.equal(d.total,1);
  assert.equal(fake.calls.filter(c=>c[1].endsWith('/commits')).length,4);
});
test('unsafe installation permissions block private collection and revoke token',async t=>{
  const {connect,fake}=await server(t,{badPermissions:true});
  const a=await connect();
  assert.equal(a.result.headers.get('location'),mount+'#permission_config');
  assert.equal(a.choiceResp.status,401);
  assert.equal(fake.calls.filter(c=>c[0]==='DELETE').length,1);
});
test('cancel revocation failure is disclosed, access token dropped; non-expiring token rejected',async t=>{
  const first=await server(t,{revocationFailure:true}), a=await first.connect();
  const r=await first.request('/disconnect',{cookie:a.cookie,body:{csrf:a.choices.csrf}});
  assert.equal(r.status,200);assert.deepEqual(await r.json(),{revoked:false});
  assert.equal((await first.request('/choices',{cookie:a.cookie})).status,401);
  const second=await server(t,{tokenExpiry:null}),b=await second.connect();
  assert.equal(b.result.headers.get('location'),mount+'#authorization');
  assert.equal(second.fake.calls.filter(c=>c[0]==='DELETE').length,1);
});

test('disconnect during collection aborts upstream and returns no private aggregate',async t=>{
  let scanning;
  const began=new Promise(resolve=>{scanning=resolve;});
  const {request,connect,fake}=await server(t,{holdCommits:scanning});
  const a=await connect(),selected=[a.choices.choices[0].key];
  const result=request('/analyze',{cookie:a.cookie,body:{...options,selected,csrf:a.choices.csrf}});
  await began;
  const disconnect=await request('/disconnect',{cookie:a.cookie,body:{csrf:a.choices.csrf}});
  assert.equal(disconnect.status,200);assert.deepEqual(await disconnect.json(),{revoked:true});
  const r=await result,d=await r.json();
  assert.ok(r.status>=400);assert.equal(d.matrix,undefined);
  assert.equal(fake.calls.filter(c=>c[0]==='DELETE').length,1);
});
