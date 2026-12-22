// Public-profile daily contributions only. No commit, repository, message or email queries.
import {anonymousCalendar} from './public-calendar-source.mjs';
import {validation} from './public/github.js';
const query='query RhythmProfile($login:String!,$from:DateTime!,$to:DateTime!){viewer{login repositories(first:1,privacy:PRIVATE,affiliations:[OWNER,COLLABORATOR,ORGANIZATION_MEMBER]){totalCount}} user(login:$login){contributionsCollection(from:$from,to:$to){restrictedContributionsCount contributionCalendar{totalContributions weeks{contributionDays{date contributionCount}}}}}}';
export async function profileCalendar(login,year,{token,fetchImpl=fetch,now=new Date()}={}){
 if(!validation(login,year,'UTC',now)||year>now.getUTCFullYear())throw Error('bad_request');
 if(!token)return anonymousCalendar(login,year,fetchImpl);
 const from=year+'-01-01T00:00:00Z',to=new Date(Math.min(Date.UTC(year+1,0,1)-1,+now)).toISOString();
 const response=await fetchImpl('https://api.github.com/graphql',{method:'POST',redirect:'error',headers:{authorization:'Bearer '+token,'content-type':'application/json','user-agent':'GitRhythm'},body:JSON.stringify({query,variables:{login,from,to}}),signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Error('upstream');
 const scopes=(response.headers.get('x-oauth-scopes')||'').split(',').map(x=>x.trim());
 if(scopes.some(x=>x==='repo'||x==='user'||x.includes('org')||x.startsWith('admin:')))throw Error('unsafe_viewer');
 const r=await response.json(),v=r?.data?.viewer;
 if(r?.errors?.length||!v?.login||v.repositories?.totalCount!==0||v.login.toLowerCase()===login.toLowerCase())throw Error('unsafe_viewer');
 if(!r.data.user)throw Error('missing');
 const c=r.data.user.contributionsCollection,cal=c?.contributionCalendar;
 const natural=n=>Number.isSafeInteger(n)&&n>=0;
 if(!cal||!natural(cal.totalContributions)||!natural(c.restrictedContributionsCount)||!Array.isArray(cal.weeks)||cal.weeks.length>54)throw Error('upstream');
 const days=[],seen=new Set();
 for(const w of cal.weeks){
  if(!Array.isArray(w.contributionDays)||w.contributionDays.length>7)throw Error('upstream');
  for(const d of w.contributionDays){
   if(!/^\d{4}-\d\d-\d\d$/.test(d.date)||!natural(d.contributionCount))throw Error('upstream');
   if(d.date<from.slice(0,10)||d.date>to.slice(0,10))continue;
   if(seen.has(d.date)||!Number.isFinite(Date.parse(d.date))||new Date(d.date).toISOString().slice(0,10)!==d.date)throw Error('upstream');
   seen.add(d.date);days.push({date:d.date,count:d.contributionCount});
  }
 }
 return {source:'github-profile',login,year,total:cal.totalContributions,restricted:c.restrictedContributionsCount,days:days.sort((a,b)=>a.date.localeCompare(b.date))};
}
