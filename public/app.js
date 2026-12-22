import {badgePanel} from './achievements.js';
import {period,yearsOf,monthPeak,iso} from './period.js';
import { localPanel } from './local-panel.js';
import { mountSoundtrack } from './soundtrack.js';
import { createProfilePanel } from './profile-panel.js';
import { collection } from './collection-ui.js';
import { mountStage } from './stage.js';
import { collect,validation } from './github.js';
import { stats,demo,format,time,WEEK,MONTH } from './stats.js';
const el=id=>document.getElementById(id);
const make=(tag,cls='',text='')=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e;};
const n=new Date().getFullYear(), form=el('search'), year=el('year'), zone=el('zone'), results=el('results'), status=el('status'), submit=el('submit');
for(let y=n;y>=2008;y--)year.add(new Option(y,y));
const requestedMode=new URLSearchParams(location.search).get('mode');
const staticMode=requestedMode==='static'||(requestedMode!=='server'&&document.querySelector('meta[name=gitrhythm-runtime]')?.content!=='server');
function configuredSoundtrack() {
 if(!staticMode)return './api/soundtrack';
 const cfg=document.querySelector('meta[name=gitrhythm-soundtrack-api]')?.content;
 if(cfg)try{const u=new URL(cfg);if(u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash)return u.href;}catch{}
 return null;
}
const mode=el('period-mode'),from=el('from'),to=el('to');
from.value=n+'-01-01';to.value=from.max=to.max=iso(Date.now());
function selectPeriod(){const custom=mode.value==='range';el('year-label').hidden=custom;for(const x of [from,to]){x.parentElement.hidden=!custom;x.required=custom;x.disabled=!custom;}year.disabled=custom;}
mode.onchange=selectPeriod;selectPeriod();
function selected(){return mode.value==='range'?period(from.value,to.value):null;}
const periodName=d=>d.range?d.range.from+' a '+d.range.to:String(d.year);
localPanel(el('local-analysis'));
const badges=badgePanel(el('official-badges'),staticMode);
const profile=createProfilePanel(el('profile-calendar'),staticMode);
const localZone=Intl.DateTimeFormat().resolvedOptions().timeZone;
const zones=[...new Set(['America/Sao_Paulo',localZone,'UTC',...(Intl.supportedValuesOf?.('timeZone')||[])])];
for(const z of zones)zone.add(new Option(z.replaceAll('_',' '),z));
zone.value='America/Sao_Paulo';
const describe=(n,label)=>format(n)+' '+label;
const lvl=(c,max)=>c?Math.min(4,Math.ceil(4*Math.log1p(c)/Math.log1p(max))):0;
function cell(count,max,label,{show=false}={}) {
 const e=make('div','cell m'+lvl(count,max),show&&count?format(count):'');
 e.title=label;e.setAttribute('aria-label',label);e.setAttribute('role','img');return e;
}
function chart(title,caption,cls='') {
 const card=make('section','panel chart '+cls);card.append(make('h3','',title),make('small','',caption));return card;
}
const titleDate=new Intl.DateTimeFormat('pt-BR',{dateStyle:'medium',timeZone:'UTC'});
let dispose=()=>{};
function render(data) {
 dispose();
 const s=stats(data.records,data.year,data.range), isDemo=data.source==='demo';
 const summary=make('div','panel summary'), copy=make('div'), label=make('span','badge'+(data.partial?' warn':''),isDemo?'◆ Dados sintéticos':data.partial?'◉ Coleta parcial':'◉ Commits públicos indexados');
 const popular=monthPeak(s.days),monthName=popular?MONTH[+popular[0].slice(5)-1]+'/'+popular[0].slice(0,4):'';
 copy.append(label,make('h2','',data.login+' · '+periodName(data)),make('p','',data.zone+' · '+s.mode));
 const share=make('button','share','Baixar cartão PNG');share.type='button';share.addEventListener('click',()=>download(data,s));
 const shares=make('div','card-options'), link=make('a','share','Cards para README');link.href='#estudio-readme';shares.append(share);if(!data.range)shares.append(link);summary.append(copy,shares);
 const metrics=make('section','metric-grid');
 const p=s.total?Math.round(100*s.weekends/s.total):0;
 [
 ['Commits observados',format(s.total),'sem duplicatas por SHA'],
 ['Dias ativos',format(s.active),'com pelo menos um commit'],
 ['Fim de semana',p+'%',describe(s.weekends,'commits observados')],
 ['Sequência',s.longest===1?'1 dia':format(s.longest)+' dias','dias ativos consecutivos']
 ].forEach(([label,value,sub])=>{const c=make('div','panel metric');c.append(make('div','eyeline',label),make('div','value',value),make('small','',sub));metrics.append(c);});
 const calendar=chart('Cada dia conta','Um quadrado por dia. Do verde ao laranja, a cor indica mais registros.');
 const maxDay=Math.max(1,...s.days.map(d=>d.count));
 for(const cy of new Set(s.days.map(d=>d.date.slice(0,4)))){
 const days=s.days.filter(d=>d.date.startsWith(cy+'-')),offset=(new Date(days[0].date).getUTCDay()+6)%7;
 calendar.append(make('h4','year-mark',cy));
 const cw=make('div','chart-scroll'), cm=make('div','grid calendar-months');
 const columns=Math.ceil((offset+days.length)/7);
 for(let col=0;col<columns;col++){
  const point=days[Math.max(0,col*7-offset)], prev=days[Math.max(0,(col-1)*7-offset)];
  cm.append(make('span','',col===0||point.date.slice(5,7)!==prev.date.slice(5,7)?MONTH[+point.date.slice(5,7)-1]:''));
 }
 const cg=make('div','grid calendar');
 for(let i=0;i<offset;i++)cg.append(make('div','cell blank'));
 days.forEach(({date,count})=>cg.append(cell(count,maxDay,titleDate.format(new Date(date+'T00:00:00Z'))+' · '+describe(count,'commits'))));
 cw.append(cm,cg);calendar.append(cw);}
 const hours=chart('Em que horas o código aparece?','Contagem por dia da semana × hora local. Deslize para explorar.');
 const hw=make('div','chart-scroll'), hg=make('table','hour-table');hg.setAttribute('aria-label','Commits por dia da semana e hora de autoria');
 const hr=hg.createTHead().insertRow();hr.append(make('th','','Dia'));
 for(let h=0;h<24;h++){const header=make('th','',String(h).padStart(2,'0'));header.scope='col';hr.append(header);}
 const maxGrid=Math.max(1,...s.matrix.flat()),body=hg.createTBody();
 s.matrix.forEach((row,d)=>{const r=body.insertRow(),name=make('th','',WEEK[d]);name.scope='row';r.append(name);row.forEach((count,h)=>{const c=make('td','m'+lvl(count,maxGrid),format(count));c.title=WEEK[d]+' '+time(h*60)+' · '+describe(count,'commits');r.append(c);});});
 hw.tabIndex=0;hw.setAttribute('aria-label','Tabela de horários, role horizontalmente para ver mais');hw.append(hg);hours.append(hw);
 const twin=make('div','charts-row'), histogram=chart('As 24 horas','Distribuição agregada por hora local.'), bars=make('div','bars'), maxHour=Math.max(1,...s.hours);
 s.hours.forEach((c,h)=>{
  const slot=make('div','bar-slot'+(h===s.hour?' peak':''));slot.title=time(h*60)+' · '+describe(c,'commits');
  const ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg'), rect=document.createElementNS(ns,'rect');
  svg.setAttribute('viewBox','0 0 10 108');svg.setAttribute('preserveAspectRatio','none');svg.setAttribute('role','img');svg.setAttribute('aria-label',slot.title);
  const height=c?Math.max(2,c/maxHour*104):0;
  for(const [k,v] of Object.entries({x:0,y:108-height,width:10,height,rx:2}))rect.setAttribute(k,v);
  svg.append(rect);slot.append(svg,make('span','',h%3===0?String(h).padStart(2,'0'):''));bars.append(slot);
 });
 histogram.append(bars);
 const pattern=chart('Sua assinatura',s.mode), pills=make('div','pills');
 for(const value of [
  s.hour==null?'Sem hora de pico':'Pico às '+time(s.hour*60),
  s.day==null?'Sem dia de pico':'Dia de pico: '+WEEK[s.day],
  s.month==null?'Sem mês de pico':'Mês de pico: '+monthName,
  'Primeiro: '+time(s.first),'Último: '+time(s.last)
 ]) pills.append(make('span','pill',value));
 pattern.append(pills,make('p','note','Primeiro e último são medianas entre dias ativos. O padrão descreve horários de registro, não cronotipo, produtividade ou jornada.'));
 twin.append(histogram,pattern);
 const method=make('details','panel method');
 method.append(make('summary','','Escopo e como interpretar'),make('p','',isDemo?'Exemplo gerado localmente, sem dados de uma conta real.':'Busca REST do GitHub: commits públicos indexados na branch padrão, atribuídos ao usuário e agrupados pelo horário de autoria. A deduplicação é por SHA. Não inclui branches paralelas, repositórios privados, contribuições anônimas, PRs, issues ou revisões.'),make('p','','Empates de pico selecionam a primeira categoria em ordem cronológica. O modo exige pelo menos 20 commits e 5 dias ativos; uma faixa com menos de 40% do total resulta em ritmo variado. Números não representam horas trabalhadas e não comparam você com outras pessoas.'));
 const stage=make('section','stage'), stageHead=make('div','stage-head'), stageText=make('div');
 stageText.append(make('p','track','FAIXA 01  /  MAPA DE ATIVIDADE'),make('h3','','A paisagem dos seus commits.'),make('p','sub','24 horas × 7 dias. Cada coluna soma os registros daquele dia da semana e horário. A altura usa escala logarítmica.'));
 const toggle=make('button','switch','Ver em 2D');toggle.type='button';toggle.setAttribute('aria-pressed','false');
 stageHead.append(stageText,toggle);stage.append(stageHead);
 const scene=make('div','scene'),canvas=make('canvas');canvas.tabIndex=0;canvas.setAttribute('aria-label','Mapa 3D de commits. Use as setas para explorar dias e horas e Início para voltar ao começo.');
 const info=make('div','stage-foot'),readout=make('span','readout','Gire o mapa ou toque em uma coluna.'),cam=make('div','camera');readout.setAttribute('aria-live','polite');
 for(const [key,txt,label] of [['left','↶','Girar à esquerda'],['reset','⌖','Restaurar vista'],['right','↷','Girar à direita']]){const b=make('button','',txt);b.type='button';b.dataset.cam=key;b.setAttribute('aria-label',label);b.title=label;cam.append(b);}
 info.append(readout,cam);scene.append(canvas,info);stage.append(scene,hours);hours.hidden=true;
 toggle.onclick=()=>{const flat=hours.hidden;scene.hidden=flat;hours.hidden=!flat;toggle.textContent=flat?'Ver em 3D':'Ver em 2D';toggle.setAttribute('aria-pressed',String(flat));};
 const chapter2=make('section','spread'),chartTitle=make('div','chapter-title');chartTitle.append(make('p','track','FAIXA 02  /  LADO B'),make('h3','','O calendário da turnê.'),make('p','sub',s.month==null?'Sem registros no período.':'Seu mês mais movimentado foi '+monthName+', com '+describe(popular[1],'commits')+'.'));
 chapter2.append(chartTitle,calendar,metrics);
 const chapter3=make('section','spread'),endTitle=make('div','chapter-title');endTitle.append(make('p','track','FAIXA 03  /  ENCARTE'),make('h3','','Sua assinatura sonora.'),make('p','sub','O perfil abaixo vem do horário de autoria de cada commit.'));
 chapter3.append(endTitle,twin);
 const tabs=make('nav','chapters');tabs.setAttribute('aria-label','Faixas da retrospectiva');
 const player=make('div','player'),prev=make('button','transport','← Anterior'),counter=make('span','counter'),next=make('button','transport','Próxima →');counter.setAttribute('aria-live','polite');prev.type=next.type='button';player.append(prev,counter,next);
 const panes=[stage,chapter2,chapter3],names=['Pulso','Calendário','Assinatura'];let active=0;
 function select(i){active=i;panes.forEach((p,j)=>{p.hidden=j!==i;tabs.children[j].setAttribute('aria-current',j===i?'step':'false');});prev.disabled=i===0;next.disabled=i===2;counter.textContent='FAIXA 0'+(i+1)+' DE 03';}
 names.forEach((name,i)=>{const b=make('button','','0'+(i+1)+'  /  '+name);b.type='button';b.onclick=()=>select(i);tabs.append(b);});
 prev.onclick=()=>select(active-1);next.onclick=()=>select(active+1);select(0);
 const parts=[summary];
 if(data.partial){const list=make('div','warning','Coleta parcial. '+data.warnings.join(' '));parts.push(list);}
 if(!s.total)parts.push(make('div','warning','Nenhum commit público indexado neste recorte. Isso não significa que a pessoa não trabalhou ou não contribuiu.'));
 const kit=data.range?{root:make('p','note','Selos e cards de README são anuais. O cartão PNG acima compartilha este intervalo.'),dispose:()=>{}}:collection(data,s),sound=make('div','soundtrack-host');
 results.replaceChildren(...parts,tabs,...panes,player,sound,kit.root,method);results.hidden=false;
 const stopStage=mountStage(stage,s);const stopMusic=mountSoundtrack(sound,{apiURL:configuredSoundtrack(),year:data.year,zone:data.zone,range:data.range,commits:data.records,partial:data.partial,enabled:data.source!=='demo'});dispose=()=>{stopStage();kit.dispose();stopMusic();};
}
async function download(data,s) {
 const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=900;
 const c=canvas.getContext('2d'), accent='#c1f38b', muted='#c5c9b9';
 function line(t,x,y,size,color='#f6f1ff',weight='700'){c.fillStyle=color;c.font=weight+' '+size+'px system-ui, sans-serif';c.fillText(t,x,y);}
 function rounded(x,y,w,h,r,color){c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();}
 rounded(0,0,1200,900,0,'#f3efdf');rounded(36,36,1128,828,38,'#1e2b26');
 line('GITRHYTHM RECORDS  /  SEU ANO EM COMMITS',84,117,26,accent,'800');
 line(periodName(data)+' em commits',84,219,data.range?45:80,'#ffffff','900');
 line('@'+data.login+'  ·  '+data.zone,86,268,29,muted,'600');
 line(s.mode,86,361,56,accent,'900');
 const labels=[[format(s.total),'COMMITS OBSERVADOS'],[format(s.active),'DIAS ATIVOS'],[s.hour==null?'—':time(s.hour*60),'HORA DE PICO']];
 labels.forEach(([value,label],i)=>{const x=86+345*i;rounded(x,410,316,130,22,'#36423b');line(value,x+22,477,55,'#fff','900');line(label,x+22,515,17,muted,'800');});
 const max=Math.max(1,...s.matrix.flat());s.matrix.forEach((row,d)=>row.forEach((cnt,h)=>rounded(89+h*42,585+d*20,37,16,4,['#394940','#548e7c','#88b89a','#bcdd93','#fcac73'][lvl(cnt,max)])));
 line(data.source==='demo'?'Dados sintéticos • exemplo':data.partial?'Amostra parcial • autoria pública indexada':'Autoria pública indexada • branch padrão',86,785,23,muted,'600');
 line('Padrão observado de registros, não horas trabalhadas.',86,820,19,muted,'600');
 canvas.toBlob(blob=>{if(!blob)return;const url=URL.createObjectURL(blob),a=make('a');a.href=url;a.download='gitrhythm-'+periodName(data).replaceAll(' ','-')+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);},'image/png');
}
const showDemo=()=>{profile.reset();badges.reset();status.textContent='';status.className='';let range;try{range=selected();}catch(e){status.textContent=e.message;return;}if(!range){render(demo(+year.value,zone.value));return;}const all=yearsOf(range).map(y=>demo(y,zone.value));render({...all[0],range,records:all.flatMap(d=>d.records).filter(d=>d.date>=range.from&&d.date<=range.to)});};
let revision=0;
el('demo').addEventListener('click',()=>{revision++;submit.disabled=false;showDemo();results.scrollIntoView({block:"start"});});
form.addEventListener('submit',async e=>{
 e.preventDefault();dispose();dispose=()=>{};const id=++revision;
 const login=el('login').value.trim();
 let range;try{range=selected();}catch(e){profile.reset();badges.reset();results.hidden=true;submit.disabled=false;status.textContent=e.message;return;}
 const y=range?Number(range.from.slice(0,4)):+year.value;
 if(validation(login,y,zone.value)){void profile.load(login,y,range);void badges.load(login);}else{profile.reset();badges.reset();}
 status.className='';status.textContent='Consultando o GitHub. Se houver muitos commits, a paginação pode levar até alguns minutos.';
 submit.disabled=true;results.hidden=true;
 try {
  let data;
  if(staticMode){
   if(!validation(login,y,zone.value))throw new Error('Informe um usuário GitHub, ano e fuso horário válidos.');
   data=await collect(login,y,zone.value,{range,browser:true,maxRequests:18,interval:6500});
  } else {
   const res=await fetch('./api/activity?'+new URLSearchParams({login,year:y,zone:zone.value,...(range||{})}));
   data=await res.json();
   if(!res.ok)throw new Error(data.error||'Não foi possível concluir a consulta.');
  }
  if(id!==revision)return;
  status.textContent='';render(data);results.scrollIntoView({block:'start'});
 } catch(error){if(id!==revision)return;status.className='error';status.textContent=error.message;}
 finally {if(id===revision)submit.disabled=false;}
});
showDemo();
