// This format contains only aggregates: no identities, repos, SHAs, commit messages or exact moments.
const keys=(o,list)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===list.length&&list.every(k=>Object.hasOwn(o,k));
const nat=x=>Number.isSafeInteger(x)&&x>=0&&x<=10000000;
export function validateLocal(s){
 const fail=()=>{throw Error('Arquivo inválido: use o resumo agregado exportado pelo GitRhythm.');};
 if(!keys(s,['schema','year','zone','partial','days','matrix'])||s.schema!=='gitrhythm.local/1'||!Number.isInteger(s.year)||s.year<1970||s.year>9999||typeof s.zone!=='string'||!s.zone||s.zone.length>64||typeof s.partial!=='boolean')fail();
 try{new Intl.DateTimeFormat('en',{timeZone:s.zone});}catch{fail();}
 if(!Array.isArray(s.days)||s.days.length>366||!Array.isArray(s.matrix)||s.matrix.length!==7||s.matrix.some(row=>!Array.isArray(row)||row.length!==24||row.some(n=>!nat(n))))fail();
 const byDay=Array(7).fill(0),seen=new Set();let active=0;
 for(const p of s.days){if(!Array.isArray(p)||p.length!==2)fail();const [date,n]=p;if(typeof date!=='string'||!/^\d{4}-\d\d-\d\d$/.test(date)||!date.startsWith(s.year+'-')||seen.has(date)||!nat(n)||n===0)fail();
  const dt=new Date(date+'T00:00:00Z');if(!Number.isFinite(+dt)||dt.toISOString().slice(0,10)!==date)fail();seen.add(date);byDay[(dt.getUTCDay()+6)%7]+=n;active++;
 }
 if(s.matrix.some((r,j)=>r.reduce((a,b)=>a+b,0)!==byDay[j]))fail();
 const total=byDay.reduce((a,b)=>a+b,0);if(!nat(total))fail();
 return {summary:s,total,active};
}
export function aggregator(year,zone){
 const f=new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23',timeZone:zone}),days=new Map(),seen=new Set(),matrix=Array.from({length:7},()=>Array(24).fill(0));
 function add(sha,iso){if(typeof sha!=='string'||!/^([0-9a-f]{40}|[0-9a-f]{64})$/i.test(sha)||typeof iso!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(iso))throw Error('Metadado de commit inválido.');
  const t=new Date(iso);if(!Number.isFinite(+t))throw Error('Data de autoria inválida.');
  const p=Object.fromEntries(f.formatToParts(t).map(x=>[x.type,x.value]));if(Number(p.year)!==year||seen.has(sha.toLowerCase()))return;
  seen.add(sha.toLowerCase());const date=p.year+'-'+p.month+'-'+p.day,d=(new Date(date+'T00:00:00Z').getUTCDay()+6)%7;
  days.set(date,(days.get(date)||0)+1);matrix[d][+p.hour]++;
 }
 function finish(partial=false){return validateLocal({schema:'gitrhythm.local/1',year,zone,partial,days:[...days].sort(),matrix}).summary;}
 return {add,finish};
}
