import {period} from "../public/period.js";
const PAGE=200;
const WINDOW_PADDING=24*60*60;
const endpoint='https://ws.audioscrobbler.com/2.0/';
const loginPattern=/^[a-z0-9][a-z0-9_-]{0,31}$/i;
const trim=value=>typeof value==='string'?value.trim().replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g,'').slice(0,300):'';
const integer=value=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value:typeof value==='string'&&/^\d{1,12}$/.test(value)?Number(value):null;
const statusFor={invalid:400,unavailable:404,rate:429,disabled:503,upstream:502,forbidden:403};
class LastFmError extends Error {
  constructor(code){super(code);this.code=code;}
}
function upstreamCode(status, code) {
  if (code===29||status===429) return 'rate';
  if ([4,7,17,20].includes(code)||status===404||status===403) return 'unavailable';
  if ([10,26].includes(code)) return 'disabled';
  return 'upstream';
}
async function parseResponse(response) {
  if(!response.body)throw new LastFmError('upstream');
  const reader=response.body.getReader();
  const decoder=new TextDecoder();
  let bytes=0, raw='';
  try {
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      bytes+=value.byteLength;
      if(bytes>1_500_000)throw new LastFmError('upstream');
      raw+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(raw+decoder.decode());
  } finally { await reader.cancel().catch(()=>{}); }
}
function normalize(track) {
  if(!track||track['@attr']?.nowplaying===true||track['@attr']?.nowplaying==='true') return null;
  const at=integer(track.date?.uts), artist=trim(track.artist?.['#text']??track.artist?.name), name=trim(track.name);
  if(at===null||!artist||!name)return null;
  return { scrobbledAtMs:at*1000,artist,track:name };
}

/** Fixed API endpoint, no auth/session for user. Date range is padded around UTC year;
 * chosen local year is applied in the browser. Duplicate scrobbles are kept as returned. */
export async function collectLastFm({login,year,range=null},{apiKey,fetchImpl=fetch,now=new Date(),maxPages=30,timeoutMs=25_000,requestSlot=()=>true}={}) {
  if(typeof login!=='string'||!loginPattern.test(login)||!Number.isInteger(year)||year<2002||year>now.getUTCFullYear()+1)throw new LastFmError('invalid');
  if (typeof apiKey!=='string'||!apiKey.trim())throw new LastFmError('disabled');
  if(range!==null)try{range=period(range.from,range.to,now);}catch{throw new LastFmError('invalid');}
  const from=(range?Date.parse(range.from):Date.UTC(year,0,1))/1000-WINDOW_PADDING,to=Math.min((range?Date.parse(range.to)+864e5:Date.UTC(year+1,0,1))/1000+WINDOW_PADDING,Math.floor(+now/1000));
  const records=[], reasons=new Set();
  if (from>=to)return {records,partial:false,reasons:[]};
  const deadline=Date.now()+timeoutMs;
  let initialTotal=null, previousPages=null;
  for(let page=1; page<=maxPages; page++){
    try{
      const remaining=deadline-Date.now();
      if(remaining<=0)throw new LastFmError('upstream');
      if(!requestSlot())throw new LastFmError('rate');
      const url=new URL(endpoint);
      url.search=new URLSearchParams({method:'user.getRecentTracks',user:login,api_key:apiKey,format:'json',limit:PAGE,page,from,to});
      const r=await fetchImpl(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(Math.min(remaining,7_000))});
      if(!r.ok) {await r.body?.cancel().catch(()=>{});throw new LastFmError(upstreamCode(r.status,null));}
      const payload=await parseResponse(r);
      const code=integer(payload?.error);
      if(code===6&&typeof payload.message==='string'&&/user not found|no such user|private profile/i.test(payload.message))throw new LastFmError('unavailable');
      if(code)throw new LastFmError(upstreamCode(r.status,code));
      const raw=payload?.recenttracks, attr=raw?.['@attr'];
      const pages=integer(attr?.totalPages), current=integer(attr?.page), total=integer(attr?.total);
      const batch=raw?.track;
      if (pages===null||current!==page||total===null||!Array.isArray(batch)||batch.length>PAGE+1)
        throw new LastFmError('upstream');
      if (previousPages!==null&&(previousPages!==pages||initialTotal!==total))reasons.add('unstable');
      previousPages=pages;initialTotal??=total;
      for (const track of batch) {
        const item=normalize(track);
        if(!item)continue;
        if(item.scrobbledAtMs<from*1000||item.scrobbledAtMs>to*1000)continue;
        records.push(item);
      }
      if(page>=pages){
        if (records.length!==total) reasons.add('coverage');
        break;
      }
      if(page===maxPages)reasons.add('cap');
    }catch(e){
      const code=e instanceof LastFmError ? e.code:'upstream';
      if(!records.length||code==='disabled'||code==='unavailable')throw new LastFmError(code);
      reasons.add(code);
      break;
    }
  }
  return {records,partial:reasons.size>0,reasons:[...reasons]};
}

/** Same-process abuse protection deliberately stores no IP, username, or fetched history.
 * Configure ingress rate limits too, especially for replicas, and disable request-body logs. */
export function createSoundtrackHandler({
  apiKey=process.env.LASTFM_API_KEY,allowedOrigins=[],fetchImpl=fetch,maxActive=2,maxRequestsPerMinute=80,maxStartsPerMinute=8,
  now=()=>Date.now()
}={}){
  const origins=new Set(allowedOrigins.filter(value=>{
    try {const u=new URL(value);return value===u.origin&&['https:','http:'].includes(u.protocol)&&value!=='null';}catch{return false;}
  }));
  let active=0,starts=[],requests=[];
  function take(list,max){
    const current=now();
    while(list.length&&current-list[0]>=60_000)list.shift();
    if(list.length>=max)return false;
    list.push(current);return true;
  }
  async function handle(req,res){
    const origin=req.headers.origin;
    const headers={'cache-control':'no-store','content-type':'application/json; charset=utf-8','x-content-type-options':'nosniff',vary:'Origin'};
    const allowed=typeof origin==='string'&&origins.has(origin);
    if(allowed)headers['access-control-allow-origin']=origin;
    function reply(status,data,extra={}) {
      res.writeHead(status,{...headers,...extra});res.end(data===null?undefined:JSON.stringify(data));
    }
    if(!allowed)return reply(403,{code:'forbidden'});
    if(req.method==='OPTIONS'){
      if(req.headers['access-control-request-method']!=='POST')return reply(403,{code:'forbidden'});
      return reply(204,null,{'access-control-allow-methods':'POST','access-control-allow-headers':'Content-Type','access-control-max-age':'600'});
    }
    if(req.method!=='POST')return reply(405,{code:'invalid'}, {allow:'POST, OPTIONS'});
    if(!apiKey?.trim())return reply(503,{code:'disabled'});
    if(req.url?.includes('?')||!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']??''))return reply(400,{code:'invalid'});
    if(active>=maxActive||!take(starts,maxStartsPerMinute))return reply(429,{code:'rate'},{'retry-after':'60'});
    active++;
    try{
      const len=integer(req.headers['content-length']);
      if(len!==null&&len>1024){req.resume();return reply(413,{code:'invalid'});}
      const chunks=[];
      let bytes=0;
      const body=await new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>finish(new LastFmError('invalid')),4000);
        function finish(error){
          clearTimeout(timer);req.off('data',onData);req.off('end',onEnd);req.off('error',onError);
          if(error){req.resume();reject(error);}else resolve(Buffer.concat(chunks).toString('utf8'));
        }
        function onData(chunk){bytes+=chunk.length;if(bytes>1024)finish(new LastFmError('invalid'));else chunks.push(chunk);}
        function onEnd(){finish();}
        function onError(){finish(new LastFmError('invalid'));}
        req.on('data',onData);req.once('end',onEnd);req.once('error',onError);
      });
      let args;try{args=JSON.parse(body);}catch {throw new LastFmError('invalid');}
      if(!args||Array.isArray(args)||typeof args!=='object')throw new LastFmError('invalid');
      const data=await collectLastFm(args,{apiKey,fetchImpl,now:new Date(now()),requestSlot:()=>take(requests,maxRequestsPerMinute)});
      return reply(200,data);
    }catch(error){
      const code=error instanceof LastFmError?error.code:'upstream';
      return reply(statusFor[code],{code},code==='rate'?{'retry-after':'60'}:{});
    }finally{active--;}
  }
  return handle;
}
