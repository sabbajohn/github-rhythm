import {createHash} from 'node:crypto';

const API='https://api.github.com', GH='https://github.com';
const asId=value=>Number.isSafeInteger(value)&&value>0;
const safeLogin=value=>typeof value==='string'&&/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(value);
const safeRepo=value=>typeof value==='string'&&/^[A-Za-z0-9_.-]{1,100}$/.test(value)&&!['.','..'].includes(value);
const sha=value=>typeof value==='string'&&/^[0-9a-f]{40}$/i.test(value);
export const policy=Object.freeze({maxInstalls:15,maxOptions:100,maxRepos:4,maxPages:4,pageSize:25,runTimeout:25_000});
export class PrivateError extends Error {
  constructor(code){super(code);this.code=code;}
}
const error = code=>new PrivateError(code);
const requestJson=async res=>{
  if(!res.body)throw error('upstream');
  const reader=res.body.getReader();const decoder=new TextDecoder();let text='',count=0;
  try{
    for(;;){const {value,done}=await reader.read();if(done)break;
      count+=value.byteLength;if(count>8*1024*1024)throw error('upstream');
      text+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(text+decoder.decode());
  }finally{await reader.cancel().catch(()=>{});}
};
const next=res=>/(?:^|,)\s*<[^>]*>;\s*rel="next"(?:,|$)/.test(res.headers.get('link')??'');
export function githubClient({clientId,clientSecret,redirectURI,appId,fetchImpl=fetch}) {
  const common={accept:'application/vnd.github+json','x-github-api-version':'2022-11-28','user-agent':'GitRhythm-experimental'};
  async function request(url,options={},signal){
    const timed=AbortSignal.timeout(6500);
    try{return await fetchImpl(url,{...options,redirect:'error',cache:'no-store',signal:signal?AbortSignal.any([signal,timed]):timed});}
    catch {throw error(signal?.aborted?'timeout':'upstream');}
  }
  async function get(path,token,signal,conflict='access'){
    const res=await request(API+path,{headers:{...common,authorization:'Bearer '+token}},signal);
    if(!res.ok){
      await res.body?.cancel().catch(()=>{});
      if(res.status===429||(res.status===403&&(res.headers.get('x-ratelimit-remaining')==='0'||res.headers.has('retry-after'))))throw error('rate');
      if([401,403,404].includes(res.status))throw error('access');
      if(res.status===409&&conflict==='empty')return {data:[],more:false};
      throw error('upstream');
    }
    try{return {data:await requestJson(res),more:next(res)};}catch{throw error(signal?.aborted?'timeout':'upstream');}
  }
  function authorize(state,verifier){
    const url=new URL('/login/oauth/authorize',GH);
    url.search=new URLSearchParams({client_id:clientId,redirect_uri:redirectURI,state,
      code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'});
    return url.href;
  }
  async function revoke(token){
    if(typeof token!=='string'||!/^ghu_[a-zA-Z0-9_]{10,500}$/.test(token))return false;
    try{
      const res=await request(API+'/applications/'+encodeURIComponent(clientId)+'/token',
        {method:'DELETE',headers:{...common,authorization:'Basic '+Buffer.from(clientId+':'+clientSecret).toString('base64'),
          'content-type':'application/json'},body:JSON.stringify({access_token:token})});
      await res.body?.cancel().catch(()=>{});
      return res.status===204||res.status===404;
    }catch{return false;}
  }
  async function exchange(code,verifier,signal){
    const res=await request(GH+'/login/oauth/access_token',{method:'POST',headers:{accept:'application/json',
      'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:clientId,client_secret:clientSecret,
        redirect_uri:redirectURI,code,code_verifier:verifier})},signal);
    if(!res.ok){await res.body?.cancel().catch(()=>{});throw error('authorization');}
    let data;try{data=await requestJson(res);}catch{throw error('authorization');}
    const token=data?.access_token,expires=data?.expires_in;
    if(typeof token!=='string'||!/^ghu_[a-zA-Z0-9_]{10,500}$/.test(token)||!Number.isSafeInteger(expires)||expires<1||expires>28800||
       String(data.token_type??'').toLowerCase()!=='bearer') {await revoke(token);throw error('authorization');}
    return {token,expires};
  }
  async function identity(token,signal){
    const {data}=await get('/user',token,signal);
    if(!asId(data?.id)||!safeLogin(data.login))throw error('authorization');
    return {id:data.id,login:data.login};
  }
  async function options(token,signal){
    const gathered=new Map();
    const installs=await get('/user/installations?per_page='+policy.maxInstalls,token,signal);
    if(!Array.isArray(installs.data?.installations)||installs.more||installs.data.installations.length>policy.maxInstalls)
      throw error('too_many_repos');
    for(const i of installs.data.installations){
      if(i?.app_id!==appId||!asId(i.id)||i.repository_selection!=='selected'||i.suspended_at)continue;
      const perms=i.permissions??{};
      if(perms.contents!=='read'||perms.metadata!=='read'||Object.entries(perms).some(([name,val])=>!['contents','metadata'].includes(name)&&val!=='none'))
        throw error('permission_config');
      if(i.events?.length)throw error('permission_config');
      const repoResponse=await get('/user/installations/'+i.id+'/repositories?per_page='+policy.maxOptions,token,signal);
      if(!Array.isArray(repoResponse.data?.repositories)||repoResponse.more||repoResponse.data.repositories.length>policy.maxOptions)
        throw error('too_many_repos');
      for(const r of repoResponse.data.repositories){
        if(!asId(r?.id)||!safeLogin(r.owner?.login)||!safeRepo(r.name)||r.private!==true||
           typeof r.default_branch!=='string'||r.default_branch.length>255||!r.default_branch||r.permissions?.pull===false) continue;
        gathered.set(i.id+':'+r.id,{key:i.id+':'+r.id,owner:r.owner.login,name:r.name,branch:r.default_branch});
      }
      if(gathered.size>policy.maxOptions)throw error('too_many_repos');
    }
    return gathered;
  }
  function checkSelection(expected,newOptions){
    for(const old of expected){
      const current=newOptions.get(old.key);
      if(!current||current.owner!==old.owner||current.name!==old.name||current.branch!==old.branch)throw error('access');
    }
  }
  async function analyze(token,user,repos,{start,end,zone},signal){
    if(!repos.length||repos.length>policy.maxRepos)throw error('input');
    checkSelection(repos,await options(token,signal));
    const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'});
    const matrix=Array.from({length:7},()=>new Array(24).fill(0)),daily=new Map(),seen=new Set();
    let partial=false,total=0;
    for(const repo of repos){
      const root='/repos/'+encodeURIComponent(repo.owner)+'/'+encodeURIComponent(repo.name);
      try{
        const {data:branch}=await get(root+'/branches/'+encodeURIComponent(repo.branch),token,signal);
        const anchor=branch?.commit?.sha;
        if(!sha(anchor))throw error('upstream');
        for(let page=1;page<=policy.maxPages;page++){
          const q=new URLSearchParams({sha:anchor,author:user.login,per_page:policy.pageSize,page});
          const {data,more}=await get(root+'/commits?'+q,token,signal,'empty');
          if(!Array.isArray(data)||data.length>policy.pageSize)throw error('upstream');
          for(const row of data){
            if(row?.author?.id!==user.id||!sha(row.sha)||seen.has(row.sha.toLowerCase()))continue;
            const stamp=row.commit?.author?.date;if(typeof stamp!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(stamp))continue;
            const ms=Date.parse(stamp);if(!Number.isFinite(ms))continue;
            const p=Object.fromEntries(fmt.formatToParts(ms).map(x=>[x.type,x.value]));
            const d=p.year+'-'+p.month+'-'+p.day;if(d<start||d>end)continue;
            const day=(new Date(d+'T00:00:00Z').getUTCDay()+6)%7;
            seen.add(row.sha.toLowerCase());total++;daily.set(d,(daily.get(d)??0)+1);matrix[day][Number(p.hour)]++;
          }
          if(!more) break;
          if(page===policy.maxPages)partial=true;
        }
      }catch(e){
        if(e.code==='access')throw e;
        if(e.code!=='rate'||!total)throw e;
        partial=true;break;
      }
    }
    // If access cannot be revalidated, no private aggregate is released.
    checkSelection(repos,await options(token,signal));
    return {source:'explicitly-selected-private-default-branches',start,end,zone,partial,total,matrix,
      days:[...daily].sort(([a],[b])=>a.localeCompare(b)).map(([date,count])=>({date,count}))};
  }
  return {authorize,revoke,exchange,identity,options,analyze};
}
