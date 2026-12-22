import {period} from "./period.js";
const DAY = 864e5, PAGE = 100;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const isoDay = ms => new Date(ms).toISOString().slice(0, 10);
export const messages = {
  rate: 'Atingimos o limite temporário do GitHub. Tente novamente mais tarde.',
  upstream: 'O GitHub não respondeu como esperado. Tente novamente.',
  missing: 'Não encontrei esse usuário no GitHub.'
};
export class PublicError extends Error {
  constructor(code, retry = null) { super(messages[code]); this.code = code; this.retry = retry; }
}
export function validation(login, year, zone, now = new Date()) {
  if (!/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i.test(login ?? '') || login.includes('--')) return false;
  if (!/^\d{4}$/.test(String(year)) || year < 2008 || year > now.getUTCFullYear() + 1) return false;
  if (!zone || zone.length > 64) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: zone }); return true; } catch { return false; }
}
function retryDelay(r) {
  const hdr = r.headers.get('retry-after'), reset = r.headers.get('x-ratelimit-reset');
  if (hdr && /^\d+$/.test(hdr)) return Math.max(1, Math.min(3600, +hdr));
  if (reset && r.headers.get('x-ratelimit-remaining') === '0') return Math.max(1, Math.min(3600, Math.ceil(+reset - Date.now() / 1000)));
  return 60;
}
export async function collect(login, year, zone, {
 fetchImpl = fetch, pause = delay, now = new Date(), token = null, maxRequests = 60, interval = 2350, browser = false, range=null
} = {}) {
  if(range)range=period(range.from,range.to,now);
  const observed = new Map();
  const warnings = new Set();
  let requests = 0, windows = 0, stopped = false, retryAfter = null;
  const headers = { accept: 'application/vnd.github+json', 'x-github-api-version':'2022-11-28' };
  if (!browser) headers['user-agent'] = 'GitRhythm';
  if (token) headers.authorization = 'Bearer '+token;
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone:zone, year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
  });
  async function read(path, { search = false } = {}) {
    if (search && requests >= maxRequests) throw new PublicError('rate');
    if (search && requests++) await pause(interval);
    let r;
    try {
      r = await fetchImpl(new URL(path, 'https://api.github.com'), {headers, signal:AbortSignal.timeout(12000), redirect:'error'});
    } catch { throw new PublicError('upstream'); }
    if (r.status === 404 && !search) throw new PublicError('missing');
    if ([403,429].includes(r.status)) throw new PublicError('rate',retryDelay(r));
    if (!r.ok) throw new PublicError('upstream');
    try { return await r.json(); } catch { throw new PublicError('upstream'); }
  }
  const lookup = await read('/users/'+encodeURIComponent(login));
  if (typeof lookup.login !== 'string') throw new PublicError('upstream');
  login = lookup.login;
  function add(items) {
    for (const item of items) {
      if (item?.repository?.private !== false || item?.author?.login?.toLowerCase() !== login.toLowerCase() || !/^[0-9a-f]{40}$/i.test(item.sha ?? '')) continue;
      const dt = new Date(item.commit?.author?.date);
      if (!Number.isFinite(+dt) || +dt > +now) continue;
      const p = Object.fromEntries(formatter.formatToParts(dt).map(({type,value})=>[type,value]));
      const localDay=p.year+'-'+p.month+'-'+p.day;
      if (range?localDay<range.from||localDay>range.to:+p.year!==year) continue;
      observed.set(item.sha, { date:p.year+'-'+p.month+'-'+p.day, minute:+p.hour*60 + +p.minute, authoredAt:dt.toISOString() });
    }
  }
  async function search(start, end, page = 1) {
    const q = 'author:'+login+' is:public author-date:'+isoDay(start)+'..'+isoDay(end);
    const path = '/search/commits?'+new URLSearchParams({ q, sort:'author-date', order:'asc', per_page:PAGE, page });
    const response = await read(path, { search:true });
    if (!Array.isArray(response.items) || !Number.isFinite(response.total_count)) throw new PublicError('upstream');
    return response;
  }
  async function loadWindow(start, end) {
    if (stopped) return;
    const first = await search(start,end);
    if ((first.total_count > 1000 || first.incomplete_results) && end>start) {
      const mid = start+Math.floor((end-start)/(2*DAY))*DAY;
      await loadWindow(start,mid);
      await loadWindow(mid+DAY,end);
      return;
    }
    let cap = Math.min(first.total_count,1000);
    if (first.total_count>1000) warnings.add('Algum dia ultrapassou o teto de 1.000 resultados do GitHub.');
    if (first.incomplete_results) warnings.add('O GitHub sinalizou resultados incompletos em pelo menos uma consulta.');
    add(first.items);
    if (first.items.length < Math.min(cap,PAGE)) warnings.add('Uma página retornou menos resultados do que o GitHub informou.');
    for (let page=2; (page-1)*PAGE<cap; page++) {
      const next = await search(start,end,page);
      if (next.incomplete_results || next.total_count !== first.total_count || next.items.length < Math.min(PAGE,cap-(page-1)*PAGE)) warnings.add('A paginação do índice mudou ou retornou resultados incompletos.');
      add(next.items);
    }
    windows++;
  }
  // Inclui folga nos dois lados; depois retém somente o ano no fuso escolhido.
  const start=(range?Date.parse(range.from):Date.UTC(year,0,1))-2*DAY, end=Math.min((range?Date.parse(range.to)+DAY:Date.UTC(year+1,0,1))+DAY, Math.floor(+now/DAY)*DAY+DAY);
  if (start<=end) {
    try { await loadWindow(start,end); }
    catch (e) {
      if (!observed.size && !windows) throw e;
      retryAfter=e.retry??null; stopped=true;
      warnings.add(e.code==='rate' ? 'A coleta foi interrompida pelo limite de requisições; os números são parciais.' : 'O GitHub ficou indisponível durante a paginação; os números são parciais.');
    }
  }
  return {login,year,zone,...(range?{range}:{}), records:[...observed.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.minute-b.minute), warnings:[...warnings], partial:warnings.size>0, retryAfter, asOf:now.toISOString(), source:'public-default-branch'};
}
