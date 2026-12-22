// Civil YYYY-MM-DD values: never parse them in the machine's local timezone.
export const DAY=86400000, iso=t=>new Date(t).toISOString().slice(0,10);
export function period(from,to,now=new Date()){
 const valid=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&iso(Date.parse(d))===d;
 if(!valid(from)||!valid(to)||from<'2008-01-01'||to>iso(now)||from>to)throw Error('Escolha datas válidas, de 2008 até hoje (UTC), com o início antes ou igual ao fim.');
 const anniversary=new Date(from);anniversary.setUTCFullYear(anniversary.getUTCFullYear()+5);
 if(Date.parse(to)>=+anniversary)throw Error('Divida a consulta em intervalos de até cinco anos.');
 return {from,to};
}
export function yearsOf({from,to}){return Array.from({length:+to.slice(0,4)-Number(from.slice(0,4))+1},(_,i)=>+from.slice(0,4)+i);}
export function sliceProfile(yearly,range){
 const days=yearly.flatMap(d=>d.days.filter(x=>x.date>=range.from&&x.date<=range.to)).sort((a,b)=>a.date.localeCompare(b.date));
 const start=Date.parse(range.from),expected=(Date.parse(range.to)-start)/DAY+1;
 if(days.length!==expected||days.some((d,i)=>d.date!==iso(start+i*DAY)))throw Error('Cobertura diária incompleta.');
 return {days,total:days.reduce((n,d)=>n+d.count,0)};
}
export function monthPeak(days){const buckets=new Map();for(const {date,count} of days){const k=date.slice(0,7);buckets.set(k,(buckets.get(k)||0)+count);}return [...buckets].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).find(x=>x[1]>0);}
