/** Public Last.fm scrobble analysis and optional GitRhythm UI. */
const MIN = 60_000;
const digits = (n, width=2) => String(n).padStart(width, '0');
const modern = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.(\d{1,3}))?Z$/;
const legacy = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)$/;
function utc(value, re) {
  const p = typeof value === 'string' && re.exec(value);
  if (!p) return null;
  const label=p[1]+'-'+p[2]+'-'+p[3]+'T'+p[4]+':'+p[5]+':'+(p[6]||'00')+'.'+(p[7]||'').padEnd(3,'0')+'Z';
  const d = new Date(label);
  return Number.isFinite(+d) && d.toISOString() === label ? +d : null;
}

function localParts(zone) {
  const f=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'});
  return instant => {
    const p=Object.fromEntries(f.formatToParts(instant).map(({type,value})=>[type,value]));
    return {date:p.year+'-'+p.month+'-'+p.day,hour:Number(p.hour)};
  };
}
function validDay(date) { return typeof date==='string' && utc(date+' 00:00',legacy)!=null; }
function nearby(sorted, instant, window) {
  let lo=0, hi=sorted.length;
  while (lo<hi) {
    const mid=lo+((hi-lo)>>1);
    if (sorted[mid]<instant-window)lo=mid+1;else hi=mid;
  }
  return lo<sorted.length&&sorted[lo]<=instant+window;
}
function top(records, field) {
  const items=new Map();
  for (const r of records) {
    const key=field==='track'?JSON.stringify([r.artist,r.track]):r.artist;
    const item=items.get(key)??{name:r[field],artist:field==='track'?r.artist:null,count:0};
    item.count++;items.set(key,item);
  }
  return [...items.values()].sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'pt-BR')||(a.artist??'').localeCompare(b.artist??'','pt-BR')).slice(0,5);
}
/** Compare scrobble timestamp (not inferred listening time) with observed commit author times.
 * If any in-scope commit lacks an exact instant, use only local dates for the whole comparison. */
export function analyzeSoundtrack(records,{year,zone,range=null,commits=[],windowMinutes=30,partial=false}={}) {
  if (!Number.isInteger(year)||year<1||year>9999) throw new RangeError('Ano inválido.');
  if (!Number.isInteger(windowMinutes)||windowMinutes<1||windowMinutes>120) throw new RangeError('Janela inválida.');
  const local=localParts(zone), prefix=digits(year,4)+'-', days=new Set(), times=[];
  const contains=d=>range?d>=range.from&&d<=range.to:d.startsWith(prefix);
  let withoutTime=0, observedCommits=0;
  for (const r of commits) {
    if (!r || typeof r!=='object') continue;
    const instant=utc(r.authoredAt,modern);
    const date=instant==null?r.date:local(instant).date;
    if (!validDay(date)||!contains(date)) continue;
    days.add(date); observedCommits++;
    if (instant==null) withoutTime++;else times.push(instant);
  }
  times.sort((a,b)=>a-b);
  const mode=!observedCommits?'none':withoutTime?'day':'window';
  const lateTimes=mode==='window'?times.filter(instant=>local(instant).hour<5):[];
  const plays=[], matches=[], late=[], lateMatches=[], playDays=new Set(), matchedDays=new Set();
  for (const r of records) {
    if (!Number.isSafeInteger(r?.scrobbledAtMs)||r.scrobbledAtMs<0||r.scrobbledAtMs>8.64e15||typeof r.artist!=='string'||typeof r.track!=='string') continue;
    const {date,hour}=local(r.scrobbledAtMs);
    if (!contains(date)) continue;
    plays.push(r); playDays.add(date);
    if (hour<5) late.push(r);
    if (mode==='window' && nearby(lateTimes,r.scrobbledAtMs,windowMinutes*MIN)) lateMatches.push(r);
    if (mode==='window' ? nearby(times,r.scrobbledAtMs,windowMinutes*MIN) : days.has(date)) {
      matches.push(r);matchedDays.add(date);
    }
  }
  const dates=[...playDays].sort();
  return {mode,windowMinutes,year,zone,partial,observedCommits,commitDays:days.size,total:plays.length,
    matched:matches.length,matchedDays:matchedDays.size,daysWithMusic:playDays.size,madrugada:late.length,
    lateMatched:mode==='window'?lateMatches.length:null,lateMatchedArtists:top(lateMatches,'artist'),lateMatchedTracks:top(lateMatches,'track'),
    coverageStart:dates[0]??null,coverageEnd:dates.at(-1)??null,
    artists:top(plays,'artist'),tracks:top(plays,'track'),matchedArtists:top(matches,'artist'),matchedTracks:top(matches,'track')};
}

function node(doc,type,text,klass) {
  const e=doc.createElement(type);
  if(text)e.textContent=text;
  if(klass)e.className=klass;
  return e;
}
const num=new Intl.NumberFormat('pt-BR');
const showNumber=n=>num.format(n);

export const soundtrackErrors=Object.freeze({
  disabled:'A consulta ao Last.fm não está habilitada nesta instalação.',
  invalid:'Confira o nome de usuário do Last.fm.',
  unavailable:'Perfil inexistente ou histórico não disponível publicamente no Last.fm.',
  rate:'O serviço atingiu o limite temporário de consultas. Tente novamente mais tarde.',
  upstream:'O Last.fm não respondeu como esperado. Tente novamente.',
  forbidden:'Este site não está autorizado a consultar o serviço.'
});

/** apiURL must come from trusted application configuration, never query parameters/user input. */
export function mountSoundtrack(host,{apiURL='/api/soundtrack',year,zone,range=null,commits=[],partial=false,enabled=true}={}) {
  const doc=host.ownerDocument, section=node(doc,'section',null,'soundtrack');
  const disclosure=node(doc,'details');
  disclosure.append(node(doc,'summary',null,'soundtrack-title'));
  disclosure.firstChild.append(node(doc,'span','FAIXA EXTRA · OPCIONAL','soundtrack-kicker'),node(doc,'strong','Sua trilha sonora'));
  const panel=node(doc,'div',null,'soundtrack-body');
  panel.append(node(doc,'p','Digite seu usuário público do Last.fm para cruzar os scrobbles com os commits observados no período. A consulta não exige login e não entra nos cartões públicos.'));
  disclosure.append(panel);section.append(disclosure);host.replaceChildren(section);
  if(!apiURL||!enabled){panel.append(node(doc,'p',soundtrackErrors.disabled));return ()=>section.remove();}
  const form=node(doc,'form'),label=node(doc,'label','Usuário do Last.fm');
  const input=node(doc,'input');
  input.type='text';input.required=true;input.maxLength=32;input.autocomplete='off';input.spellcheck=false;input.autocapitalize='none';
  input.placeholder='Seu usuário no Last.fm';input.pattern='[A-Za-z0-9][A-Za-z0-9_\\-]{0,31}';
  label.append(input);
  const submit=node(doc,'button','Buscar trilha','soundtrack-clear');submit.type='submit';
  const reset=node(doc,'button','Limpar','soundtrack-clear');reset.type='button';reset.hidden=true;
  const attribution=node(doc,'a','Dados do Last.fm');attribution.href='https://www.last.fm/';attribution.rel='noopener noreferrer';attribution.target='_blank';
  const actions=node(doc,'div',null,'soundtrack-actions');actions.append(submit,reset,attribution);
  const status=node(doc,'p',null,'soundtrack-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const output=node(doc,'div',null,'soundtrack-output');
  form.append(label,actions);panel.append(form,status,output);
  let pending;
  const day=d=>d?.split('-').reverse().join('/');
  function showList(rows,title) {
    const box=node(doc,'div',null,'soundtrack-ranking'), list=node(doc,'ol');
    box.append(node(doc,'h4',title));
    for(const r of rows)list.append(node(doc,'li',(r.artist?r.name+' · '+r.artist:r.name)+' — '+showNumber(r.count)));
    box.append(list);return box;
  }
  function show(data) {
    const s=analyzeSoundtrack(data.records,{year,zone,range,commits,partial});
    const text=s.mode==='window'?'Scrobbles até '+s.windowMinutes+' min antes ou depois de um commit':
      s.mode==='day'?'Scrobbles no mesmo dia local de um commit observado':'Sem commits datados para comparar';
    const stats=node(doc,'dl',null,'soundtrack-metrics');
    for(const [title,value] of [[range?'Scrobbles no intervalo':'Scrobbles no ano',s.total],['Escutas na madrugada · 00h–04h59',s.madrugada],[text,s.mode==='none'?null:s.matched],...(s.mode==='window'?[['Perto de commits da madrugada',s.lateMatched]]:[])]) {
      const card=node(doc,'div');card.append(node(doc,'dt',title),node(doc,'dd',value==null?'—':showNumber(value)));stats.append(card);
    }
    output.append(stats);
    const coverage=s.coverageStart?'Registros encontrados de '+day(s.coverageStart)+' a '+day(s.coverageEnd)+'. Isso não garante cobertura entre as datas.':'Nenhum scrobble público encontrado no período e fuso selecionados.';
    const detail=s.mode==='day'?' Mesmo dia não significa escuta simultânea.':s.mode==='window'?' A comparação usa o horário de início informado ao Last.fm; madrugada se refere à hora local do commit (00h–04h59).':'';
    output.append(node(doc,'p',coverage+detail+' O recorte não mede duração da escuta ou jornada de trabalho.'+(s.partial?' A coleta do GitHub está parcial.':'')));
    if(s.total) {
      const lists=node(doc,'div',null,'soundtrack-rankings');
      lists.append(showList(s.artists,'Artistas mais ouvidos'),showList(s.tracks,'Faixas mais ouvidas'));
      if(s.matched)lists.append(showList(s.matchedArtists,'Artistas no recorte cruzado'),showList(s.matchedTracks,'Faixas no recorte cruzado'));
      if(s.lateMatched)lists.append(showList(s.lateMatchedArtists,'Artistas perto de commits da madrugada'),showList(s.lateMatchedTracks,'Faixas perto de commits da madrugada'));
      output.append(lists);
    }
    status.textContent=data.partial?'Coleta parcial do Last.fm. O limite, paginação instável ou uma interrupção impediu a consulta completa.':'Consulta ao Last.fm concluída.';
  }
  function clear() {
    pending?.abort();pending=null;input.value='';submit.disabled=false;reset.hidden=true;status.textContent='';output.replaceChildren();
  }
  reset.addEventListener('click',()=>{clear();status.textContent='Trilha limpa.';input.focus();});
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    const login=input.value.trim();
    if(!/^[a-z0-9][a-z0-9_-]{0,31}$/i.test(login)){status.textContent=soundtrackErrors.invalid;return;}
    pending?.abort();const current=new AbortController();pending=current;
    reset.hidden=false;submit.disabled=true;output.replaceChildren();status.textContent='Consultando histórico público no Last.fm…';
    try {
      const response=await fetch(apiURL,{method:'POST',body:JSON.stringify({login,year,...(range?{range}:{})}),headers:{'content-type':'application/json'},cache:'no-store',credentials:'omit',signal:current.signal});
      const data=await response.json();
      if(current!==pending)return;
      if(!response.ok||!Array.isArray(data.records)) {
        status.textContent=Object.hasOwn(soundtrackErrors,data.code)?soundtrackErrors[data.code]:soundtrackErrors.upstream;
        return;
      }
      show(data);
    } catch {if(current===pending)status.textContent=soundtrackErrors.upstream;}
    finally {if(current===pending){pending=null;submit.disabled=false;}}
  });
  return ()=>{clear();section.remove();};
}
