const DAY=864e5;
export const WEEK=['seg','ter','qua','qui','sex','sáb','dom'];
export const MONTH=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
export const time=minute=>minute==null?'—':String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0');
export const format=n=>new Intl.NumberFormat('pt-BR').format(n);
const median=a=>{if(!a.length)return null;const s=a.toSorted((a,b)=>a-b),i=Math.floor(s.length/2);return s.length%2?s[i]:Math.round((s[i-1]+s[i])/2);};
const peak=a=>a.some(Boolean)?a.indexOf(Math.max(...a)):null;
export function stats(records,year,range=null) {
 const daysByDate=new Map(), hours=Array(24).fill(0), week=Array(7).fill(0), months=Array(12).fill(0), matrix=Array.from({length:7},()=>Array(24).fill(0));
 for(const {date,minute} of records) {
  if(typeof date!=='string'||(range?date<range.from||date>range.to:!date.startsWith(year+'-'))||!Number.isInteger(minute)||minute<0||minute>1439)continue;
  const d=new Date(date+'T00:00:00Z');if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==date)continue;
  const weekday=(d.getUTCDay()+6)%7, h=Math.floor(minute/60);
  hours[h]++;week[weekday]++;months[d.getUTCMonth()]++;matrix[weekday][h]++;
  const cur=daysByDate.get(date)??{count:0, first:minute,last:minute};
  cur.count++;cur.first=Math.min(cur.first,minute);cur.last=Math.max(cur.last,minute);daysByDate.set(date,cur);
 }
 const total=hours.reduce((a,b)=>a+b,0), weekends=week[5]+week[6], active=daysByDate.size, groups=[hours.slice(5,12),hours.slice(12,18),hours.slice(18,24),hours.slice(0,5)].map(a=>a.reduce((x,y)=>x+y,0));
 const first=median([...daysByDate.values()].map(d=>d.first)),last=median([...daysByDate.values()].map(d=>d.last));
 const title=['Modo manhã','Modo tarde','Modo noite','Modo madrugada'];
 const highest=peak(groups), share=total?groups[highest]/total:0;
 const mode=!total?'Sem padrão observado':total<20||active<5?'Amostra pequena':share<.40?'Ritmo variado':title[highest];
 const start=range?Date.parse(range.from):Date.UTC(year,0,1), end=range?Date.parse(range.to)+DAY:Date.UTC(year+1,0,1), days=[], offset=(new Date(start).getUTCDay()+6)%7;
 let streak=0,longest=0;
 for(let t=start;t<end;t+=DAY){
  const d=new Date(t).toISOString().slice(0,10), count=daysByDate.get(d)?.count??0;
  days.push({date:d,count});streak=count?streak+1:0;longest=Math.max(longest,streak);
 }
 const hour=peak(hours), day=peak(week), month=peak(months);
 return {total,weekends,active,first,last,mode,share,hour,day,month,days,offset,hours,week,months,matrix,longest};
}
export function demo(year,zone) {
 const records=[];
 let seed=151;
 function rand(){seed=(seed*16807)%2147483647; return seed/2147483647;}
 const now=new Date();
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(({type,value})=>[type,value]));
 const today=p.year+'-'+p.month+'-'+p.day;
 for(let t=Date.UTC(year,0,1);t<Date.UTC(year+1,0,1);t+=DAY){
  const d=new Date(t), date=d.toISOString().slice(0,10); if(date>today)break;
  const weekday=d.getUTCDay(), month=d.getUTCMonth();
  if(rand()>(weekday===0||weekday===6?.29:.72))continue;
  const amount=1+Math.floor(rand()*rand()*(month===7?16:10));
  for(let i=0;i<amount;i++){
    const h=rand()<.68?15+Math.floor(rand()*7):8+Math.floor(rand()*7);
    records.push({date,minute:h*60+Math.floor(rand()*60)});
  }
 }
 return {login:'exemplo',year,zone,records,partial:false,warnings:[],source:'demo',asOf:now.toISOString()};
}
