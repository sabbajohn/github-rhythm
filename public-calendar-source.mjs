// Anonymous public contribution-calendar fragment, no cookies or credentials.
// Fail closed on layout/language changes: join each tooltip to its dated cell,
// validate its printed day and year, require every day and reconcile the heading.
import {validateProfile} from './public/profile-card.js';
const months='January February March April May June July August September October November December'.split(' ');
const attr=(tag,k)=>tag.match(new RegExp('(?:^|\\s)'+k+'="([^"]+)"'))?.[1];
export function parsePublicCalendar(html,login,year){
 const hdr=html.match(/<h2\b[^>]*id="js-contribution-activity-description"[^>]*>\s*([\d,]+)\s+contributions?\s+in\s+(\d{4})\s*<\/h2>/i);
 if(!hdr||+hdr[2]!==year)throw Error('upstream');
 const byId=new Map(),days=[];
 for(const [tag] of html.matchAll(/<td\b[^>]+>/gi)){
  const date=attr(tag,'data-date'),id=attr(tag,'id');
  if(date?.startsWith(year+'-')&&id){if(byId.has(id))throw Error('upstream');byId.set(id,date);}
 }
 for(const [,attributes,label] of html.matchAll(/<tool-tip\b([^>]*)>([^<]+)<\/tool-tip>/gi)){
  const date=byId.get(attr(attributes,'for'));if(!date)continue;
  const m=label.trim().match(/^(No|[\d,]+) contributions? on ([A-Za-z]+) (\d+)(?:st|nd|rd|th)\.$/);
  if(!m||+date.slice(5,7)!==months.indexOf(m[2])+1||+date.slice(8)!==+m[3])throw Error('upstream');
  days.push({date,count:m[1]==='No'?0:Number(m[1].replaceAll(',',''))});
 }
 const expected=(Date.UTC(year+1,0,1)-Date.UTC(year,0,1))/86400000;
 if(days.length!==expected||byId.size!==expected)throw Error('upstream');
 return validateProfile({login,year,source:'github-profile',total:Number(hdr[1].replaceAll(',','')),restricted:null,days},login,year);
}
export async function anonymousCalendar(login,year,fetchImpl){
 const u=new URL('https://github.com/users/'+encodeURIComponent(login)+'/contributions');u.search=new URLSearchParams({from:year+'-01-01',to:year+'-12-31'});
 const r=await fetchImpl(u,{headers:{accept:'text/html','accept-language':'en','user-agent':'GitRhythm public profile calendar'},redirect:'error',credentials:'omit',signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error(r.status===404?'missing':'upstream');
 if(!r.headers.get('content-type')?.includes('text/html')||Number(r.headers.get('content-length'))>1500000)throw Error('upstream');
 const reader=r.body.getReader(),chunks=[];let size=0;for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>1500000){await reader.cancel();throw Error('upstream');}chunks.push(value);}
 return parsePublicCalendar(Buffer.concat(chunks).toString('utf8'),login,year);
}
