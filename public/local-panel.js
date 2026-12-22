import {validateLocal} from './local-summary.js';
import {mountStage} from './stage.js';
import {format,WEEK} from './stats.js';
export function localPanel(root){
 const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt)n.textContent=txt;if(cls)n.className=cls;return n;};
 const details=el('details'),head=el('summary','Analisar um resumo dos meus repositórios selecionados'),intro=el('p','Opcional e local: o arquivo não é enviado ao GitRhythm. Escolha somente o resumo agregado gerado pelo exportador. Não carregue um histórico Git, credencial ou relatório que identifique projetos.','sub');
 const commands=el('details',null,'local-guide');
 commands.append(el('summary','Passo a passo: exportar e importar meus horários'));
 const steps=el('ol',null,'guide-steps');
 const step=(title,body)=>{const row=el('li');row.append(el('h3',title),el('p',body,'sub'));steps.append(row);return row;};
 const copyStatus=el('p',null,'guide-status');copyStatus.setAttribute('role','status');
 function snippet(parent,title,cmd){
  const block=el('div',null,'guide-command'),line=el('div',null,'guide-command-head');
  const copy=el('button','Copiar');copy.type='button';copy.setAttribute('aria-label','Copiar: '+title);
  const code=el('code',cmd);code.tabIndex=0;
  copy.onclick=async()=>{try{await navigator.clipboard.writeText(cmd);copyStatus.textContent='Copiado: '+title+'.';}catch{
   const selection=window.getSelection(),range=document.createRange();range.selectNodeContents(code);code.focus();selection.removeAllRanges();selection.addRange(range);copyStatus.textContent='Comando selecionado. Use Ctrl+C, ⌘C ou a opção Copiar do aparelho.';
  }};
  line.append(el('strong',title),copy);block.append(line,code);parent.append(block);
 }
 const setup=step('Abra o terminal no computador','Você precisa de Node.js 20 ou superior. Com Git instalado, execute as duas linhas abaixo. Não é preciso instalar pacotes com npm.');
 snippet(setup,'Baixar o GitRhythm e entrar na pasta','git clone https://github.com/sabbajohn/github-rhythm.git\ncd github-rhythm');
 setup.append(el('p','Já baixou o GitRhythm? Abra o terminal na pasta que contém scripts/local-export.mjs. Para conferir a versão do Node, use node --version.','sub'));
 const select=step('Escolha de onde ler','As opções abaixo são alternativas. Copie apenas o comando que se aplica a você. Ele funciona no Terminal (macOS/Linux) e no PowerShell (Windows).');
 const year=new Date().getUTCFullYear(),prefix='node scripts/local-export.mjs --year '+year+' --zone America/Sao_Paulo',dest=' --out "../meu-ritmo.json"';
 const sources=(title,body)=>{const d=el('details');d.append(el('summary',title),el('p',body,'sub'));select.append(d);return d;};
 const local=sources('Tenho clones no meu computador (sem login)','Substitua o caminho pela pasta do projeto e o e-mail pelo usado na autoria dos commits. No Windows também pode usar "C:/Projetos/Meu App". Mantenha as aspas em caminhos com espaços.');
 local.open=true;
 snippet(local,'Um clone',prefix+' --repo "../meu-projeto" --author-email "dev@example.org"'+dest);
 const several=sources('Tenho vários clones ou mais de um e-mail','Repita --repo para cada clone e --author-email para cada e-mail seu, inclusive o noreply, se usado. Um mesmo commit presente em dois clones só conta uma vez.');
 snippet(several,'Dois clones e duas identidades de autoria',prefix+' --repo "../projeto-a" --repo "../projeto-b" --author-email "dev@example.org" --author-email "dev2@example.org"'+dest);
 const remote=sources('Prefiro usar o GitHub CLI (gh)','Use somente se o gh já estiver autenticado no GitHub.com neste computador. Troque DONO/PROJETO pelos repositórios que deseja consultar. O gh consulta o GitHub; o site não recebe seu login, token ou lista de projetos.');
 snippet(remote,'Repositórios selecionados pelo gh',prefix+' --gh-repo DONO/PROJETO --gh-repo DONO/OUTRO'+dest);
 const save=step('Ajuste o ano, o fuso e a saída; execute','O arquivo é anual. Troque --year e --zone se necessário (ex.: UTC). O caminho de --out aponta para o arquivo que será criado ou substituído. No exemplo, meu-ritmo.json fica na pasta acima de github-rhythm, fora do repositório.');
 const limits=el('details');limits.append(el('summary','O que entra na contagem?'),el('p','Nos clones, entram commits do HEAD atual e seus ancestrais, dos e-mails escolhidos; outras branches isoladas ficam de fora. Em cada clone, histórico raso ou mais de 100 mil commits indica cobertura parcial. No gh, são commits atribuídos à sua conta na branch padrão; há limite de 2 mil por projeto e a cobertura é parcial se houver mais páginas. Até 32 fontes por execução. São contagens de commits, não horas trabalhadas.','sub'));save.append(limits);
 step('Escolha o JSON nesta página','Em “Resumo agregado JSON”, logo abaixo, selecione meu-ritmo.json. O mapa e a tabela usam o ano e o fuso do arquivo. No celular, transfira apenas esse JSON para Arquivos ou Downloads. “Descartar resumo”, fechar o painel ou recarregar a página limpa a visualização, não apaga o arquivo do aparelho.');
 commands.append(steps,el('p','Antes de importar: o JSON contém ano, fuso, indicador de cobertura e contagens por data e por dia da semana × hora. Não contém código, nomes de repositórios, e-mails, mensagens, SHAs nem horários individuais. Mesmo agregado, pode revelar sua rotina. Não o adicione a um repositório público.','sub'),copyStatus);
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
 details.append(head,intro,commands,label,clear,outcome,panel);root.append(details);
 const guideLink=document.querySelector('[data-local-guide]');
 const openGuide=()=>{details.open=true;commands.open=true;commands.querySelector('summary').focus();};
 guideLink?.addEventListener('click',openGuide);if(location.hash==='#local-analysis')openGuide();
 return reset;
}
