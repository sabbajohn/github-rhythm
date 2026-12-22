// Unauthenticated public view only. Never fetch achievement detail/event links.
const user=/^[a-z\d]+(?:-[a-z\d]+)*$/i, slug=/^[a-z\d]+(?:-[a-z\d]+)*$/;
export const validLogin=s=>typeof s==='string'&&s.length<=39&&user.test(s);
const attr=(s,k)=>s.match(new RegExp('(?:^|\\s)'+k+'="([^"]*)"','i'))?.[1];
export function parseAchievements(html,login){
 const bad=()=>{throw Error('markup');};
 if(!validLogin(login)||typeof html!=='string'||html.length>1500000)bad();
 const meta=new Map([...html.matchAll(/<meta\b[^>]{0,700}>/gi)].map(([tag])=>[attr(tag,'name'),attr(tag,'content')]));
 if(meta.get('octolytics-dimension-user_login')?.toLowerCase()!==login.toLowerCase())bad();
 if(['profiles','users'].includes(meta.get('route-controller')))return {state:'unavailable',badges:[]};
 if(meta.get('route-controller')!=='profiles_achievements')bad();
 const heading=/<h2\b[^>]*>\s*Earned achievements\s*<\/h2>/i.exec(html);if(!heading)bad();
 // Only inspect the official card grid, not biography/sidebar/details.
 const tail=html.slice(heading.index+heading[0].length).trimStart();
 const start=/^<div\b[^>]*>/i.exec(tail);if(!start||!attr(start[0],'class')?.split(/\s+/).includes('flex-wrap'))bad();
 let grid=tail.slice(start[0].length).trimStart(),badges=[],seen=new Set();
 while(!/^<\/div\s*>/i.test(grid)){
  const body=/^<details\b([^>]*)>([\s\S]*?)<\/details\s*>/i.exec(grid);if(!body||/<details(?:\s|>)/i.test(body[2])||!attr(body[1],'class')?.split(/\s+/).includes('js-achievement-card-details'))bad();
  const id=attr(body[1],'data-achievement-slug');if(!slug.test(id||'')||id.length>80||seen.has(id)||badges.length>=50)bad();
  const summary=/^\s*<summary\b[^>]*>([\s\S]*?)<\/summary>/i.exec(body[2])?.[1];if(!summary)bad();
  const name=summary.match(/<h3\b[^>]*>\s*([^<]+?)\s*<\/h3>/i)?.[1];
  const img=summary.match(/<img\b[^>]*>/i)?.[0]||'';
  if(!name||name.length>100||!/^[-A-Za-z0-9 ’'!.:]+$/.test(name)||attr(img,'alt')!=='Achievement: '+name)bad();
  let tier=null;if(summary.includes('achievement-tier-label')){
   const labels=[...summary.matchAll(/<span\b([^>]*?)>\s*([^<]*)\s*<\/span>/gi)].filter(m=>attr(m[1],'class')?.split(/\s+/).includes('achievement-tier-label'));
   if(labels.length!==1||!/^x[1-9]\d{0,2}$/.test(labels[0][2]))bad();tier=labels[0][2];
  }
  badges.push({slug:id,name,tier});seen.add(id);grid=grid.slice(body[0].length).trimStart();
 }
 return {state:badges.length?'visible':'empty',badges};
}
export async function getAchievements(login,fetchImpl=fetch){
 if(!validLogin(login))throw Error('invalid');
 const r=await fetchImpl('https://github.com/'+login+'?tab=achievements',{headers:{accept:'text/html','accept-language':'en','user-agent':'GitRhythm-public-achievements'},credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(8500)});
 if([301,302,303,307,308,401,404].includes(r.status)){await r.body?.cancel();return {state:'unavailable',badges:[]};}
 if(!r.ok||!r.headers.get('content-type')?.includes('text/html')||Number(r.headers.get('content-length'))>1500000){await r.body?.cancel();throw Error('upstream');}
 const rd=r.body.getReader(),buf=[];let bytes=0;try{while(true){const {done,value}=await rd.read();if(done)break;if((bytes+=value.length)>1500000)throw Error('upstream');buf.push(value);}}finally{await rd.cancel().catch(()=>{});}
 return parseAchievements(Buffer.concat(buf).toString('utf8'),login);
}
export function achievementHandler(provider=getAchievements){
 const cache=new Map(),pending=new Map();let requests=[];
 return async (req,res,u,headers)=>{
  const json=(status,value)=>{res.writeHead(status,{...headers,'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(value));};
  const login=u.searchParams.get('login')?.toLowerCase();if(!validLogin(login))return json(400,{state:'invalid'});
  const hit=cache.get(login);if(hit&&hit.until>Date.now())return json(200,hit.value);
  if(!pending.has(login)){
   requests=requests.filter(t=>Date.now()-t<60000);
   if(pending.size>=3||requests.length>=24)return json(429,{state:'error'});
   requests.push(Date.now());pending.set(login,Promise.resolve().then(()=>provider(login)).then(data=>{
    if(cache.size>=100)cache.delete(cache.keys().next().value);cache.set(login,{value:data,until:Date.now()+60000});return data;
   }).finally(()=>pending.delete(login)));
  }
  try{return json(200,await pending.get(login));}catch{return json(503,{state:'error'});}
 };
}
