import {randomBytes,timingSafeEqual} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {githubClient,policy,PrivateError} from './github.mjs';

const root='/private/github-app';
const cookieName='__Host-gitrhythm-private';
const cookie=(value,age)=>cookieName+'='+value+'; Max-Age='+age+'; Path=/; HttpOnly; Secure; SameSite=Lax';
const opaque=()=>randomBytes(32).toString('base64url');
const nonce=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{43}$/.test(s);
const equal=(a,b)=>nonce(a)&&nonce(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const status={input:400,csrf:403,authorization:401,access:403,expired:401,rate:429,too_many_repos:422,permission_config:422,timeout:504,busy:503,upstream:502};
const headers={
  'cache-control':'private, no-store, max-age=0','referrer-policy':'no-referrer',
  'x-content-type-options':'nosniff','x-frame-options':'DENY','x-robots-tag':'noindex, nofollow, noarchive',
  'cross-origin-resource-policy':'same-origin',
  'content-security-policy':"default-src 'none'; script-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"
};
const assets=new Map([[root,['index.html','text/html']],[root+'/browser.js',['browser.js','text/javascript']]]);
const fail=code=>{throw new PrivateError(code);};
const seconds=ms=>Math.max(1,Math.floor(ms/1000));
const read=async req=>{
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']??''))fail('input');
  const chunks=[];let received=0;
  const body=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>done('input'),4000);
    const onData=chunk=>{received+=chunk.length;if(received>2048)done('input');else chunks.push(chunk);};
    const onEnd=()=>done();
    const onError=()=>done('input');
    function done(code){
      clearTimeout(timer);
      req.off('data',onData); req.off('end',onEnd);req.off('error',onError);
      if(code){req.resume();reject(new PrivateError(code));}else resolve(Buffer.concat(chunks));
    }
    req.on('data',onData);req.once('end',onEnd);req.once('error',onError);
  });
  let result;try{result=JSON.parse(body);}catch{fail('input');}
  if(!result||typeof result!=='object'||Array.isArray(result))fail('input');
  return result;
};
function query(body,now){
  const {start,end,zone}=body;
  const date=s=>{
    if(typeof s!=='string'||!/^\d{4}-\d\d-\d\d$/.test(s))fail('input');
    const ms=Date.parse(s+'T00:00:00Z');
    if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==s)fail('input');
    return ms;
  };
  const a=date(start),b=date(end),limit=366*864e5;
  if(b<a||b-a>=limit||a<Date.UTC(2008,0,1)||b>now+864e5||typeof zone!=='string'||!zone||zone.length>64)fail('input');
  try{new Intl.DateTimeFormat('en',{timeZone:zone});}catch{fail('input');}
  return {start,end,zone};
}
/** Separate opt-in HTTP handler. Not mounted in production. A trusted reverse proxy must
 * terminate HTTPS and suppress callback URLs/headers in all logging. Throws if misconfigured. */
export function createPrivateGithubHandler({appOrigin,clientId,clientSecret,appId,appSlug,fetchImpl=fetch,
  clock=()=>Date.now(),flowTtl=300_000,sessionTtl=600_000,runTimeout=policy.runTimeout}={}){
  if(!/^https:\/\//.test(appOrigin??'')||new URL(appOrigin).origin!==appOrigin||
     !/^[A-Za-z0-9_][A-Za-z0-9_.-]{7,127}$/.test(clientId??'')||typeof clientSecret!=='string'||!clientSecret||
     !Number.isSafeInteger(appId)||appId<1)throw new Error('Missing GitHub App configuration');
  const redirectURI=appOrigin+root+'/callback';
  if(appSlug!==undefined&&!/^[a-z0-9][a-z0-9-]{0,99}$/.test(appSlug))throw new Error('Invalid GitHub App slug');
  const gh=githubClient({clientId,clientSecret,appId,redirectURI,fetchImpl});
  const sessions=new Map(),starts=[];
  let active=0,revocations=0,closed=false;
  async function remove(id){
    const s=sessions.get(id); if(!s)return true;
    sessions.delete(id);s.abort?.abort();
    const token=s.token;s.token=undefined;s.choices?.clear();s.user=undefined;s.verifier=undefined;s.csrf=undefined;s.state=undefined;
    if(!token)return true;
    if(revocations>=16)return false;
    revocations++;try{return await gh.revoke(token);}finally{revocations--;}
  }
  function sweep(){for(const [id,s] of sessions)if(s.expires<=clock())void remove(id);}
  const timer=setInterval(sweep,15_000);timer.unref();
  function lookup(req){
    const ids=(req.headers.cookie??'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(cookieName+'='));
    const id=ids.length===1?ids[0].slice(cookieName.length+1):null;
    if(!nonce(id))return [null,null];
    const s=sessions.get(id);
    if(s&&s.expires<=clock()){void remove(id);return [null,null];}
    return [id,s??null];
  }
  function json(res,code,data,extra={}){
    res.writeHead(code,{...headers,...extra,'content-type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));
  }
  function redirect(res,path,extra={}){
    res.writeHead(303,{...headers,...extra,location:path});res.end();
  }
  async function handler(req,res){
    let id,s;
    try{
      if(closed)return json(res,503,{code:'busy'});
      sweep();
      const url=new URL(req.url,appOrigin);
      if(url.origin!==appOrigin||req.url.length>2048)return json(res,400,{code:'input'});
      const path=url.pathname;
      const document=assets.get(path);
      if(document&&req.method==='GET'){
        const [filename,type]=document;
        const bytes=await readFile(new URL(filename,import.meta.url));
        res.writeHead(200,{...headers,'content-type':type+'; charset=utf-8'});res.end(bytes);return;
      }
      if(req.method==='GET'&&path===root+'/info')return json(res,200,{installURL:appSlug?'https://github.com/apps/'+appSlug+'/installations/new':null});
      if(req.method==='POST'&&req.headers.origin!==appOrigin)fail('csrf');
      [id,s]=lookup(req);
      if(req.method==='POST'&&path===root+'/start'){
        const body=await read(req);
        if(body.consent!==true)fail('input');
        const now=clock();
        while(starts.length&&now-starts[0]>=60_000)starts.shift();
        if(sessions.size>=24||starts.length>=8)fail('busy');
        starts.push(now);
        if(id)void remove(id);
        const next=opaque(),state=opaque(),verifier=opaque();
        sessions.set(next,{phase:'pending',state,verifier,expires:now+flowTtl});
        return json(res,200,{authorizeURL:gh.authorize(state,verifier)},{'set-cookie':cookie(next,seconds(flowTtl))});
      }
      if(req.method==='GET'&&path===root+'/callback'){
        if(!s||s.phase!=='pending'||!equal(url.searchParams.get('state'),s.state))return json(res,403,{code:'csrf'});
        const verifier=s.verifier;s.state=undefined;s.verifier=undefined;s.phase='exchanging';
        const code=url.searchParams.get('code');
        if(url.searchParams.has('error')||typeof code!=='string'||!/^[-A-Za-z0-9_]{8,512}$/.test(code)){
          await remove(id);return redirect(res,root+'#authorization',{'set-cookie':cookie('',0)});
        }
        const abort=new AbortController();s.abort=abort;
        let token;
        try{
          const sig=AbortSignal.any([abort.signal,AbortSignal.timeout(18_000)]);
          const issued=await gh.exchange(code,verifier,sig),usableUntil=clock()+issued.expires*1000;token=issued.token;
          if(sessions.get(id)!==s||s.expires<=clock()||sig.aborted)fail('expired');
          const user=await gh.identity(token,sig),options=await gh.options(token,sig);
          if(sessions.get(id)!==s||s.expires<=clock()||sig.aborted)fail('expired');
          const choices=new Map([...options.values()].map(repo=>[opaque(),repo]));
          const sessionId=opaque();
          const lifetime=Math.min(sessionTtl,usableUntil-clock());
          if(lifetime<1000)fail('expired');
          sessions.delete(id);
          sessions.set(sessionId,{phase:'ready',user,choices,csrf:opaque(),token,expires:clock()+lifetime});
          return redirect(res,root,{'set-cookie':cookie(sessionId,seconds(lifetime))});
        }catch(e){
          await remove(id);if(token)await gh.revoke(token);
          const code=e instanceof PrivateError?e.code:'authorization';
          return redirect(res,root+'#'+code,{'set-cookie':cookie('',0)});
        }
      }
      if(req.method==='GET'&&path===root+'/choices'){
        if(!s||s.phase!=='ready')fail('expired');
        return json(res,200,{csrf:s.csrf,choices:[...s.choices].map(([key,{owner,name}])=>({key,label:owner+'/'+name})),
          maxRepos:policy.maxRepos,expiresIn:seconds(s.expires-clock())});
      }
      if(req.method==='POST'&&[root+'/analyze',root+'/disconnect'].includes(path)){
        if(!s||!['ready','running'].includes(s.phase))fail('expired');
        const body=await read(req);
        if(!equal(body.csrf,s.csrf))fail('csrf');
        if(sessions.get(id)!==s||s.expires<=clock())fail('expired');
        if(path.endsWith('/disconnect')){
          const revoked=await remove(id);
          return json(res,200,{revoked},{'set-cookie':cookie('',0)});
        }
        if(s.phase!=='ready'||active>=2)fail('busy');
        const q=query(body,clock()),keys=body.selected;
        if(!Array.isArray(keys)||!keys.length||keys.length>policy.maxRepos||new Set(keys).size!==keys.length||
           keys.some(k=>!nonce(k)||!s.choices.has(k)))fail('input');
        const chosen=keys.map(key=>s.choices.get(key));
        s.phase='running';
        const abort=new AbortController();s.abort=abort;
        const disconnect=()=>{if(!res.writableEnded)void remove(id);};
        res.once('close',disconnect);
        active++;let outcome,issue,revoked;
        try{
          const signal=AbortSignal.any([abort.signal,AbortSignal.timeout(runTimeout)]);
          outcome=await gh.analyze(s.token,s.user,chosen,q,signal);
          if(signal.aborted||sessions.get(id)!==s||s.expires<=clock())fail('expired');
        }catch(e){issue=e instanceof PrivateError?e.code:'upstream';}
        finally {revoked=await remove(id);active--;res.off('close',disconnect);}
        if(res.destroyed)return;
        const clear={'set-cookie':cookie('',0)};
        return issue?json(res,status[issue]??502,{code:issue,revoked},clear):json(res,200,{...outcome,revoked},clear);
      }
      return json(res,404,{code:'input'});
    }catch(e){
      if(!res.destroyed){const code=e instanceof PrivateError?e.code:'upstream';return json(res,status[code]??502,{code});}
    }
  }
  async function shutdown(){closed=true;clearInterval(timer);await Promise.all([...sessions.keys()].map(remove));}
  return {handler,shutdown,callbackURL:redirectURI,route:root};
}
