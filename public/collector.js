// Pure, monotonic milestones. Progress is calculated from observations, never time spent.
import { format, time } from './stats.js';
const count=a=>a.filter(n=>n>0).length;
export function milestones(s) {
 const quarters=Array.from({length:4},(_,i)=>s.months.slice(i*3,i*3+3).some(Boolean)).filter(Boolean).length;
 return [
  ['single','Primeiro single','commit registrado',s.total,1,'01'],
  ['ep','Lado A, lado B','dias distintos com registros',s.active,2,'02'],
  ['sessions','Sessões de estúdio','dias distintos com registros',s.active,10,'03'],
  ['tour','Em turnê','meses com registros',count(s.months),3,'04'],
  ['seasons','Quatro estações','trimestres com registros',quarters,4,'05'],
  ['album','Álbum completo','meses com registros',count(s.months),12,'06']
 ].map(([id,name,unit,current,target,serial])=>({id,name,unit,current,target,serial,earned:current>=target}));
}
export const storageKey=d=>['gitrhythm','collection','v1',d.source==='demo'?'demo':'public',d.login.toLowerCase(),d.year,d.zone].join(':');
export const snapshot=m=>m.map(x=>Math.min(x.current,x.target));
export function readSnapshot(raw,m){
 try {const a=JSON.parse(raw);return Array.isArray(a)&&a.length===m.length&&a.every((v,i)=>Number.isInteger(v)&&v>=0&&v<=m[i].target)?a:null;}
 catch{return null;}
}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const badgeInfo=d=>d.source==='demo'?'DEMONSTRAÇÃO SINTÉTICA':d.partial?'AMOSTRA PARCIAL · COMMITS PÚBLICOS':'COMMITS PÚBLICOS INDEXADOS';
export function filename(d,kind='ritmo'){return 'gitrhythm-'+(kind==='selos'?'selos':'ritmo')+'-'+d.year+'.svg';}
export function markdown(d,s,kind){
 const alt=kind==='selos'?milestones(s).filter(m=>m.earned).length+' de 6 selos observados':format(s.total)+' commits, '+format(s.active)+' dias ativos';
 return '!['+('GitRhythm '+d.year+' de @'+d.login+': '+alt+' ('+badgeInfo(d).toLowerCase()+')').replace(/[\[\]\\\r\n]/g,'')+'](./'+filename(d,kind)+')';
}
export function svgCard(d,s,kind='ritmo'){
 const seals=milestones(s),earned=seals.filter(x=>x.earned).length, stamp=kind==='selos';
 const title='GitRhythm '+d.year+' · @'+d.login;
 const desc=badgeInfo(d)+' · '+d.zone+' · '+(stamp?earned+' de 6 selos. '+seals.filter(x=>x.earned).map(x=>x.name).join(', '):s.total+' commits; '+s.active+' dias ativos; pico '+(s.hour===null?'indisponível':time(s.hour*60)))+'. Retrato de registros públicos, não de horas trabalhadas.';
 const t=(x,y,txt,size=14,fill='#f6f0e1',bold=600)=>'<text x="'+x+'" y="'+y+'" fill="'+fill+'" font-family="Arial,sans-serif" font-size="'+size+'" font-weight="'+bold+'">'+esc(txt)+'</text>';
 const rect=(x,y,w,h,r,fill)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+fill+'"/>';
 const line=rect(30,72,660,1,0,'#526258'), overlay=rect(0,0,720,310,14,'#1b2b24')+rect(0,0,11,310,4,'#f76b3e');
 let art='';
 if(stamp){
  seals.forEach((m,i)=>{const x=30+(i%3)*224,y=110+Math.floor(i/3)*59;
   art+=rect(x,y,212,51,7,m.earned?'#c5e9ab':'#37463b')+t(x+9,y+20,m.serial+' / '+(m.earned?'OBSERVADO':'EM ANDAMENTO'),10,m.earned?'#345138':'#cad2c4',750)+t(x+9,y+39,m.name,16,m.earned?'#192f24':'#f4f4dc',700);
  });
 } else {
  const max=Math.max(1,...s.hours);
  s.hours.forEach((v,h)=>{const ht=v?Math.max(3,Math.round(v/max*67)):1;art+=rect(31+h*27.1,195-ht,22,ht,2,h===s.hour?'#ffac73':v?'#b5e394':'#637568');});
  art+=t(30,218,'00h',12)+t(193,218,'06h',12)+t(358,218,'12h',12)+t(522,218,'18h',12)+t(649,218,'23h',12);
 }
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 310" width="720" height="310" role="img" aria-labelledby="title desc"><title id="title">'+esc(title)+'</title><desc id="desc">'+esc(desc)+'</desc>'+overlay+
 t(30,32,'GITRHYTHM RECORDS   /   '+(stamp?'MARCOS DO GITRHYTHM':'PERFIL SONORO'),14,'#bfe79d',800)+t(30,58,'@'+d.login+'  /  '+d.year,20)+line+
 t(30,98,stamp?earned+' de 6 selos neste recorte':format(s.total)+' commits   /   '+format(s.active)+' dias ativos',21)+art+
 t(30,257,badgeInfo(d)+'  ·  '+d.zone,12,'#c2d2bd')+t(30,283,'Retrato dos registros, não das horas trabalhadas.',13,'#c2d2bd')+'</svg>';
}
