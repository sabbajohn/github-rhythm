import {validateLocal} from './local-summary.js';
import {mountStage} from './stage.js';
import {format,WEEK} from './stats.js';
export function localPanel(root){
 const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt)n.textContent=txt;if(cls)n.className=cls;return n;};
 const details=el('details'),head=el('summary','Analisar um resumo dos meus repositórios selecionados'),intro=el('p','Opcional e local: o arquivo não é enviado ao GitRhythm. Escolha somente o resumo agregado gerado pelo exportador. Não carregue um histórico Git, credencial ou relatório que identifique projetos.','sub');
 const commands=el('details'),code=el('code','node scripts/local-export.mjs --year 2026 --zone America/Sao_Paulo --repo /caminho/do/clone --author-email seu@email --out resumo.json');
 commands.append(el('summary','Como gerar o arquivo?'),code,el('p','Execute no checkout do GitRhythm. Repita --repo para outros clones; o modo opcional --gh-repo DONO/REPO consulta somente repositórios listados, usando a sessão pré-existente do gh. Não é necessário conectar contas ao site.','sub'));
 const label=el('label','Resumo agregado JSON'),picker=el('input');picker.type='file';picker.accept='.json,application/json';label.append(picker);
 const clear=el('button','Descartar resumo','transport');clear.type='button';clear.hidden=true;
 const outcome=el('p','','sub');outcome.setAttribute('role','status');const panel=el('div');let revision=0,unmount=()=>{};
 function reset(){revision++;unmount();unmount=()=>{};panel.replaceChildren();clear.hidden=true;picker.value='';outcome.textContent='';}
 clear.onclick=()=>{reset();outcome.textContent='Resumo removido desta página.';};
 picker.onchange=async()=>{
  const file=picker.files[0];reset();if(!file)return;const seq=revision;
  try{
   if(file.size>128*1024)throw Error();const {summary:s,total,active}=validateLocal(JSON.parse(await file.text()));if(seq!==revision)return;
   clear.hidden=false;outcome.textContent='Resumo em memória: não enviado, não salvo, não incluído nos cartões públicos.';
   const stage=el('section','','stage local-stage');stage.append(el('p','LOCAL  /  FONTES ESCOLHIDAS','track'),el('h3',format(total)+' commits observados'),el('p',s.year+' · '+s.zone+' · '+active+' dias ativos. '+(s.partial?'Cobertura parcial nas fontes selecionadas.':'Somente o histórico disponível nas fontes selecionadas.')+' Este recorte não é somado ao calendário do perfil.','sub'));
   const scene=el('div','','scene'),canvas=el('canvas');canvas.tabIndex=0;canvas.setAttribute('aria-label','Mapa de horários importado. Use as setas para percorrer dias e horas.');const foot=el('div','','stage-foot'),tip=el('span','Gire o mapa ou toque em uma coluna.','readout');tip.setAttribute('aria-live','polite');const camera=el('div','','camera');
   for(const [k,t] of [['left','Girar à esquerda'],['reset','Restaurar vista'],['right','Girar à direita']]){const b=el('button',k==='left'?'↶':k==='right'?'↷':'⌖');b.setAttribute('aria-label',t);b.type='button';b.dataset.cam=k;camera.append(b);}
   foot.append(tip,camera);scene.append(canvas,foot);stage.append(scene);
   const flat=el('details'),area=el('div','','chart-scroll'),table=el('table','','hour-table');table.setAttribute('aria-label','Resumo local, commits por dia e hora');const tr=table.createTHead().insertRow();tr.append(el('th','Dia'));for(let h=0;h<24;h++){const th=el('th',String(h).padStart(2,'0'));th.scope='col';tr.append(th);}
   const tb=table.createTBody();s.matrix.forEach((row,d)=>{const r=tb.insertRow(),th=el('th',WEEK[d]);th.scope='row';r.append(th);for(const c of row)r.append(el('td',format(c)));});area.append(table);flat.append(el('summary','Ler os dados em uma tabela 2D'),area);stage.append(flat);panel.append(stage);unmount=mountStage(stage,s);
  }catch{if(seq===revision)outcome.textContent='Arquivo recusado. Gere um resumo compatível; nenhum dado foi enviado.';}
 };
 // Closing the disclosure explicitly discards the private view, separate from the public session.
 details.ontoggle=()=>{if(!details.open)reset();};
 details.append(head,intro,commands,label,clear,outcome,panel);root.append(details);return reset;
}
