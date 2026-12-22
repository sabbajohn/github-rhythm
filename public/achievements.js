const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
export function validateBadgeList(data){
 if(!['visible','empty','unavailable'].includes(data?.state)||!Array.isArray(data.badges)||data.badges.length>50||(data.state==='visible')!==Boolean(data.badges.length))throw Error();
 const seen=new Set();
 for(const b of data.badges){if(typeof b.slug!=='string'||b.slug.length>80||!/^([a-z0-9]+-)*[a-z0-9]+$/.test(b.slug)||seen.has(b.slug)||typeof b.name!=='string'||b.name.length>100||!/^[-A-Za-z0-9 ’'!.:]+$/.test(b.name)||b.tier!==null&&!/^x[1-9]\d{0,2}$/.test(b.tier))throw Error();seen.add(b.slug);}
 return data;
}
export function badgeSVG(login,badges){
 validateBadgeList({state:'visible',badges});
 const h=153+badges.length*34;
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 '+h+'" width="680" height="'+h+'" role="img" aria-labelledby="t d"><title id="t">Conquistas do GitHub de @'+escape(login)+'</title><desc id="d">Retrato dos badges visíveis no perfil público no momento da consulta, não limitado ao período da retrospectiva.</desc><rect width="680" height="'+h+'" rx="18" fill="#182b23"/><g font-family="system-ui,sans-serif"><text x="26" y="35" fill="#bbdf9e" font-size="13">GITRHYTHM · PERFIL PÚBLICO</text><text x="26" y="70" fill="#fff5e8" font-size="26">Conquistas do GitHub</text><text x="26" y="96" fill="#bbdf9e" font-size="18">@'+escape(login)+'</text>'+badges.map((b,i)=>'<text x="28" y="'+(130+i*34)+'" fill="#f9f7ee" font-size="18">'+escape(b.name)+(b.tier?' · '+escape(b.tier):'')+'</text>').join('')+'<text x="26" y="'+(h-16)+'" fill="#b7c8bd" font-size="12">Fonte: perfil GitHub · retrato estático dos badges visíveis.</text></g></svg>';
}
export function badgePanel(root,staticMode){
 let revision=0,abort,url;
 const el=(s,t,cls)=>{const e=document.createElement(s);e.textContent=t||'';if(cls)e.className=cls;return e;};
 function reset(){revision++;abort?.abort();if(url)URL.revokeObjectURL(url);url=null;root.replaceChildren();root.hidden=true;}
 async function load(login){
  reset();const seq=revision;root.hidden=false;
  root.append(el('p','SEM LOGIN  /  DISTINÇÕES DO PERFIL','track'),el('h2','Conquistas oficiais do GitHub'),el('p','Estes badges vêm do perfil público atual. Não dependem do ano escolhido e não revelam critérios, datas ou atividade privada.','sub'));
  const link=el('a','Conferir no perfil oficial ↗');link.href='https://github.com/'+encodeURIComponent(login)+'?tab=achievements';root.append(link);
  const s=el('p',staticMode?'Consulte o perfil oficial pelo link. Esta edição estática não consulta os badges.':'Consultando os badges públicos…','profile-state');s.setAttribute('role','status');root.append(s);if(staticMode)return;
  try{
   abort=new AbortController();const r=await fetch('./api/achievements?'+new URLSearchParams({login}),{signal:abort.signal,credentials:'omit',referrerPolicy:'no-referrer'});if(!r.ok)throw Error();const {state,badges}=validateBadgeList(await r.json());if(seq!==revision)return;
   if(state!=='visible'){s.textContent=state==='empty'?'Nenhum badge visível na seção pública. Isso não significa que a conta nunca recebeu conquistas.':'A seção de conquistas não está disponível publicamente para esta consulta.';return;}
   s.textContent=badges.length+(badges.length===1?' badge visível.':' badges visíveis.');
   const list=el('ul','','badge-shelf');for(const b of badges){const li=el('li',b.name);if(b.tier)li.append(el('strong',b.tier));list.append(li);}root.append(list);
   const file='gitrhythm-github-achievements.svg',md='![Conquistas públicas de @'+login+' no GitHub](./'+file+')';
   url=URL.createObjectURL(new Blob([badgeSVG(login,badges)],{type:'image/svg+xml'}));
   const download=el('a','Baixar card SVG','share');download.download=file;download.href=url;
   const code=el('code',md),instructions=el('details');instructions.append(el('summary','Colocar no meu README'),el('p','Adicione o SVG na mesma pasta do README e cole este Markdown. O card é estático: baixe de novo para atualizar.'),code);root.append(download,instructions);
  }catch{if(seq===revision)s.textContent='Não foi possível verificar a lista do GitHub agora. Não interpretamos essa falha como zero conquistas.';}
 }
 return {load,reset};
}
