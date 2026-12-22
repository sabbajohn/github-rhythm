// Profile-only: no timestamps, organizations, repo identities, or hourly profiles.
const natural=n=>Number.isSafeInteger(n)&&n>=0;
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
export function validateProfile(d,login,year){
 if(d?.source!=='github-profile'||!/^([a-z0-9]+-)*[a-z0-9]+$/i.test(login)||login.length>39||typeof d.login!=='string'||d.login.toLowerCase()!==login.toLowerCase()||d.year!==year||!Number.isInteger(year)||year<2008||year>9999||!natural(d.total)||(d.restricted!==null&&(!natural(d.restricted)||d.restricted>d.total))||!Array.isArray(d.days)||d.days.length>366)throw Error('Calendário oficial inválido.');
 const checked=[],seen=new Set();let sum=0;
 for(const x of d.days){if(!x||typeof x.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x.date)||!x.date.startsWith(year+'-')||!natural(x.count)||seen.has(x.date)||!Number.isFinite(Date.parse(x.date))||new Date(x.date).toISOString().slice(0,10)!==x.date)throw Error('Data do calendário inválida.');checked.push({date:x.date,count:x.count});sum+=x.count;seen.add(x.date);}
 if(sum!==d.total)throw Error('Total do calendário não confere com os dias.');
 return {login,year,total:d.total,restricted:d.restricted,days:checked.sort((a,b)=>a.date.localeCompare(b.date)),source:d.source};
}
export const profileFilename=(year,kind)=>'gitrhythm-perfil-'+kind+'-'+year+'.svg';
export function publicProfileSVG(raw,kind='calendario'){
 if(!['calendario','temporadas'].includes(kind))throw Error('Modelo inválido.');
 const d=validateProfile(raw,raw.login,raw.year), counts=new Map(d.days.map(x=>[x.date,x.count])),active=d.days.filter(x=>x.count>0),quarters=Array(4).fill(0);
 for(const x of d.days)quarters[Math.floor((+x.date.slice(5,7)-1)/3)]+=x.count;
 const t=(x,y,s,size=15,color='#f5efdf')=>'<text x="'+x+'" y="'+y+'" font-family="Arial,sans-serif" font-weight="700" font-size="'+size+'" fill="'+color+'">'+esc(s)+'</text>';
 const box=(x,y,w,h,c,r=2)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+c+'"/>';
 let plot='';
 if(kind==='calendario'){
 const start=Date.UTC(d.year,0,1),offset=(new Date(start).getUTCDay()+6)%7,max=Math.max(1,...counts.values());
 for(let i=0;start+i*86400000<Date.UTC(d.year+1,0,1);i++){const date=new Date(start+i*86400000).toISOString().slice(0,10),v=counts.get(date)||0;plot+=box(30+Math.floor((i+offset)/7)*12,115+((i+offset)%7)*12,10,10,v===0?'#384d41':['#638d73','#92ba83','#c5df99','#f6ae7f'][Math.min(3,Math.floor(4*Math.log1p(v)/Math.log1p(max)))]);}
 }else quarters.forEach((n,i)=>{const x=30+i*165;plot+=box(x,119,151,74,n?'#c5e9ab':'#899789',8)+t(x+11,145,'T'+(i+1)+'  /  '+(n?'EM ATIVIDADE':'SEM REGISTRO'),10,'#263e2e')+t(x+11,178,n.toLocaleString('pt-BR'),25,'#192b21');});
 const describe=d.total.toLocaleString('pt-BR')+' contribuições · '+active.length+' dias ativos';
 return '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="255" viewBox="0 0 720 255" role="img" aria-labelledby="t d"><title id="t">GitRhythm: '+esc(d.login)+' · '+d.year+'</title><desc id="d">'+esc(describe)+'. Calendário oficial do perfil GitHub, sem identificação de repositórios ou horários privados.</desc>'+box(0,0,720,255,'#1c2c23',12)+box(0,0,9,255,'#ef7350')+t(30,30,'GITRHYTHM RECORDS   /   '+(kind==='calendario'?'CALENDÁRIO DO PERFIL':'QUATRO TEMPORADAS'),14,'#bde598')+t(30,62,'@'+d.login+'  /  '+d.year,23)+t(30,94,describe,18)+plot+t(30,230,'Calendário oficial do GitHub · contribuições de vários tipos, não horas trabalhadas.',13,'#c3d7c3')+'</svg>';
}
