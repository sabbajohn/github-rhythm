import { milestones, snapshot, readSnapshot, storageKey, svgCard, filename, markdown } from './collector.js';
export function collection(data,stats){
 const mk=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt)n.textContent=txt;return n;};
 const button=(cls,txt)=>{const b=mk('button',cls,txt);b.type='button';return b;};
 const root=mk('section','collection'), shelf=mk('div','shelf'), wall=mk('div','stamp-wall'), studio=mk('section','card-studio');
 const m=milestones(stats),key=storageKey(data),cur=snapshot(m);
 let saved=null,store;
 try{store=window.localStorage;saved=readSnapshot(store.getItem(key),m);}catch{}
 const heading=mk('h3','','Marcos do GitRhythm.'),count=m.filter(x=>x.earned).length;
 shelf.append(mk('p','track','BÔNUS  /  CLUBE DO DISCO'),heading,mk('p','sub',count+' de '+m.length+' selos observados. Estes marcos são calculados pelo GitRhythm. Não são conquistas oficiais do GitHub nem medem produtividade.'));
 if(data.partial)shelf.append(mk('p','sub','Amostra parcial: o que ainda não apareceu pode estar fora da coleta.'));
 for(const x of m){
  const tile=mk('article','seal '+(x.earned?'earned':'locked'));
  tile.append(mk('span','serial','Nº '+x.serial+'  /  '+(x.earned?'OBSERVADO':'EM ANDAMENTO')),mk('h4','',x.name),mk('p','',Math.min(x.current,x.target)+' de '+x.target+' · '+x.unit));
  const meter=mk('progress');meter.max=x.target;meter.value=Math.min(x.current,x.target);meter.setAttribute('aria-label',x.name);tile.append(meter);wall.append(tile);
 }
 const tracker=mk('div','tracker'),note=mk('p','sub'),tracking=button('transport',''),feedback=mk('p','sub');feedback.setAttribute('role','status');
 // Opt-in local baseline; only update a tracked collection after a complete, real lookup.
 const labels=newly=>newly.map(x=>x.name).join(', ');
 if(data.source==='demo'){note.textContent='Coleção de demonstração. Consulte um usuário real para acompanhar os selos neste navegador.';tracking.hidden=true;}
 else{
  if(!store){tracking.hidden=true;note.textContent='Armazenamento local indisponível; os selos continuam visíveis.';}
  else if(saved){
   const newly=m.filter((x,i)=>x.earned&&saved[i]<x.target);
   note.textContent=newly.length?'Novos em relação à última consulta salva: '+labels(newly)+'.':'Nenhum selo novo em relação à última consulta salva.';
   if(!data.partial){try{store.setItem(key,JSON.stringify(cur));saved=cur;}catch{note.textContent+=' Não foi possível atualizar o registro local.';}}
   else{note.textContent+=' O recorte parcial não substituiu a referência salva.';}
  }else note.textContent='Opcional: acompanhe mudanças neste navegador, apenas para este usuário, ano e fuso. Não há monitoramento em segundo plano.';
  const refresh=()=>{tracking.textContent=saved?'Esquecer acompanhamento':'Acompanhar neste navegador';tracking.disabled=!saved&&Boolean(data.partial);};
  refresh();
  tracking.onclick=()=>{try{if(saved){store.removeItem(key);saved=null;feedback.textContent='Acompanhamento apagado deste navegador.';}else{store.setItem(key,JSON.stringify(cur));saved=cur;feedback.textContent='Referência salva. Consulte o mesmo perfil, ano e fuso para ver novos selos.';}note.textContent='Somente este navegador, usuário, ano e fuso.';refresh();}catch{feedback.textContent='Este navegador não permitiu salvar a preferência.';}};
 }
 tracker.append(note,tracking,feedback);shelf.append(wall,tracker);
 studio.id='estudio-readme';studio.tabIndex=-1;
 studio.append(mk('p','track','ENCARTE  /  EXPORTAÇÃO'),mk('h3','','Leve para o seu README.'),mk('p','sub','Escolha a capa, baixe o SVG e coloque o arquivo ao lado do README.md no seu repositório de perfil. Depois cole o Markdown. É uma foto deste recorte, sem rastreamento nem atualização automática.'));
 const options=mk('div','card-options');options.setAttribute('role','group');options.setAttribute('aria-label','Capa do cartão');
 const img=mk('img','svg-preview');img.width=720;img.height=310;
 const field=mk('textarea','embed-code');field.rows=2;field.readOnly=true;field.setAttribute('aria-label','Markdown para incluir o cartão no README');
 const actions=mk('div','card-options'),dl=mk('a','primary','Baixar SVG'),copy=button('transport','Copiar Markdown'),msg=mk('span','sub');msg.setAttribute('role','status');let url;
 const choose=kind=>{if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(new Blob([svgCard(data,stats,kind)],{type:'image/svg+xml;charset=utf-8'}));
  img.src=url;img.alt=kind==='selos'?'Cartão com '+count+' de 6 selos neste recorte':'Cartão com '+stats.total+' commits e '+stats.active+' dias ativos';
  dl.href=url;dl.download=filename(data,kind);field.value=markdown(data,stats,kind);
  for(const b of options.children)b.setAttribute('aria-pressed',String(b.dataset.kind===kind));msg.textContent='';
 };
 for(const [kind,label] of [['ritmo','Perfil sonoro'],['selos','Coleção de selos']]){const b=button('transport',label);b.dataset.kind=kind;b.onclick=()=>choose(kind);options.append(b);}
 copy.onclick=async()=>{try{await navigator.clipboard.writeText(field.value);msg.textContent='Markdown copiado.';}catch{field.focus();field.select();msg.textContent='Markdown selecionado. Use a opção Copiar do navegador.';}};
 actions.append(dl,copy,msg);studio.append(options,img,field,actions);choose('ritmo');root.append(shelf,studio);
 return {root,dispose:()=>URL.revokeObjectURL(url)};
}
