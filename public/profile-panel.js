import { validateProfile, publicProfileSVG, profileFilename } from './profile-card.js';
import {yearsOf,sliceProfile} from './period.js';
import {format} from './stats.js';
export function createProfilePanel(root,isStatic){
 const node=(tag,txt,cls)=>{const n=document.createElement(tag);n.textContent=txt;if(cls)n.className=cls;return n;};
 const cfg=document.querySelector('meta[name=gitrhythm-profile-api]')?.content.trim();
 let api=isStatic?null:new URL('./api/profile-calendar',location.href);
 if(isStatic&&cfg){try{const u=new URL(cfg);if(u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash)api=u;}catch{}}
 let revision=0,abort=null,links=[];
 const expl='O calendário do GitHub pode incluir commits, PRs, issues e revisões, além de atividade privada anônima quando a pessoa a exibe no perfil. Não é uma contagem de commits. O mapa de horários usa somente commits públicos com data de autoria.';
 function reset(){revision++;abort?.abort();links.forEach(x=>URL.revokeObjectURL(x));links=[];root.hidden=true;root.replaceChildren();}
 async function load(login,year,range=null){
  reset();const seq=revision;root.hidden=false;
  root.append(node('p','SEM LOGIN  /  PERFIL PÚBLICO','track'),node('h2','Contribuições do perfil'),node('p',expl,'sub'));
  const status=node('p',api?'Consultando o calendário oficial…':'Nesta versão, o calendário oficial não está conectado. O número de commits públicos não é o total do seu perfil.','profile-state');status.setAttribute('role','status');root.append(status);
  const profile=document.createElement('a');profile.textContent='Ver perfil no GitHub ↗';profile.href='https://github.com/'+encodeURIComponent(login)+'?tab=overview&from='+(range?.from||year+'-01-01')+'&to='+(range?.to||year+'-12-31');root.append(profile);
  if(!api)return;
  try{
   abort=new AbortController();const getYear=async y=>{const u=new URL(api);u.search=new URLSearchParams({login,year:y});
   const response=await fetch(u,{signal:abort.signal,credentials:'omit',referrerPolicy:'no-referrer'});
   if(!response.ok)throw Error();const raw=await response.json();return validateProfile(raw,login,y);};
   let d;if(range){const years=[];for(const y of yearsOf(range)){if(seq!==revision)return;years.push(await getYear(y));}d={...sliceProfile(years,range),restricted:null};}else d=await getYear(year);if(seq!==revision)return;
   status.textContent=format(d.total)+' contribuições no calendário de '+(range?range.from+' a '+range.to:year)+'.';
   root.append(node('p',d.restricted===null?'O calendário público não separa contribuições públicas e privadas. Não estimamos essa divisão.':d.restricted?format(d.restricted)+' contribuições restritas informadas pelo GitHub (não somar ao total).':'Nenhuma contribuição restrita foi informada para este observador. Isso não prova ausência de trabalho privado.','sub'));
   const details=node('details','');details.append(node('summary','Ver dias com contribuições'));
   const dl=node('dl','','profile-days');
   d.days.filter(x=>x.count>0).forEach(x=>{dl.append(node('dt',String(x.date)),node('dd',format(x.count)));});details.append(dl);root.append(details);
   if(range)return;
   const box=node('div','','card-options');for(const kind of ['calendario','temporadas']){
    const href=URL.createObjectURL(new Blob([publicProfileSVG(d,kind)],{type:'image/svg+xml'}));links.push(href);
    const a=node('a','SVG: '+(kind==='calendario'?'calendário':'temporadas'),'share');a.href=href;a.download=profileFilename(year,kind);box.append(a);
   }root.append(box,node('p','Ao baixar, você escolhe compartilhar o agregado visível no perfil. Os arquivos não contêm horários nem nomes de projetos.','sub'));
  }catch(e){if(seq!==revision)return;status.textContent='Calendário oficial indisponível. O mapa de commits continua separado. Consulte o perfil no GitHub.';}
 }
 return {reset,load};
}
