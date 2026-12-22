const root='/private/github-app';
const $=id=>document.getElementById(id);
const say=message=>{$('status').textContent=message;};
const messages={
  invalid:'Confira as datas, o fuso e os repositórios escolhidos.',
  input:'Confira as datas, o fuso e os repositórios escolhidos.',
  csrf:'A solicitação não foi confirmada. Reinicie o fluxo.',
  authorization:'A autorização não foi concluída no GitHub. Confira a instalação e tente de novo.',
  access:'Acesso indisponível ou alterado. Nenhum agregado privado foi exibido.',
  expired:'A sessão expirou. Conecte ao GitHub novamente.',
  rate:'O GitHub limitou a consulta. Tente novamente mais tarde.',
  busy:'A consulta atingiu o limite temporário. Tente novamente.',
  timeout:'A consulta excedeu o tempo limite. Tente um recorte menor.',
  too_many_repos:'A instalação tem mais repositórios que o limite. Restrinja a seleção no GitHub.',
  permission_config:'A instalação não atende às permissões mínimas previstas.',
  upstream:'Não foi possível confirmar os dados com o GitHub.'
};
const phase=location.hash.slice(1);
if(Object.hasOwn(messages,phase))say(messages[phase]);
history.replaceState(null,'',root);
let csrf=null,maxRepos=0,request=null;
async function api(path,payload,signal){
  const r=await fetch(root+path,{method:payload===undefined?'GET':'POST',cache:'no-store',credentials:'same-origin',
    ...(payload===undefined?{}:{headers:{'content-type':'application/json'},body:JSON.stringify(payload)}),signal});
  const data=await r.json();
  if(!r.ok)throw Object.assign(new Error(Object.hasOwn(messages,data?.code)?messages[data.code]:messages.upstream),{revoked:data?.revoked});
  return data;
}
function connected(ready){
  $('connect').hidden=ready;$('choose').hidden=!ready;
  if(!ready){csrf=null;maxRepos=0;$('repos').querySelectorAll('div').forEach(e=>e.remove());}
}
function add(parent,name,text){
  const e=document.createElement(name);if(text!==undefined)e.textContent=text;parent.append(e);return e;
}
function render(data){
  const area=$('results');area.replaceChildren();
  add(area,'h2','Agregados de '+data.start+' a '+data.end);
  add(area,'p','Commits observados: '+data.total+' · '+data.zone);
  add(area,'p',(data.partial?'Cobertura parcial no histórico verificado. ':'')+'Apenas as branches padrão selecionadas. Os números não representam horas trabalhadas.');
  const dateList=add(area,'details');add(dateList,'summary','Contagens por dia');
  const ul=add(dateList,'ul');
  for(const {date,count} of data.days)add(ul,'li',date+' · '+count);
  const hours=add(area,'details');add(hours,'summary','Contagens por dia da semana e hora');
  const table=add(hours,'table');
  add(table,'caption','Horários no fuso selecionado');
  const head=add(add(table,'thead'),'tr');add(head,'th','Dia').scope='col';
  for(let i=0;i<24;i++)add(head,'th',String(i).padStart(2,'0')+'h').scope='col';
  const body=add(table,'tbody');
  for(const [i,day] of ['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'].entries()){
    const row=add(body,'tr');add(row,'th',day).scope='row';
    for(const n of data.matrix[i])add(row,'td',String(n));
  }
  const clear=add(area,'button','Limpar resultado');
  clear.type='button';clear.addEventListener('click',()=>area.replaceChildren());
}
$('connect').addEventListener('submit',async e=>{
  e.preventDefault();if(!$('consent').checked)return;
  e.submitter.disabled=true;$('results').replaceChildren();say('Preparando a autorização…');
  try{
    const data=await api('/start',{consent:true});
    const auth=new URL(data.authorizeURL);
    if(auth.origin!=='https://github.com'||auth.pathname!=='/login/oauth/authorize')throw new Error(messages.authorization);
    location.assign(auth.href);
  }catch(e){say(e.message);e.submitter.disabled=false;}
});
const revokeHint=' A revogação não foi confirmada; revise o acesso em configurações do GitHub.';
$('choose').addEventListener('submit',async e=>{
  e.preventDefault();
  const selected=[...$('repos').querySelectorAll('input:checked')].map(x=>x.value);
  if(!selected.length||selected.length>maxRepos){say('Selecione entre 1 e '+maxRepos+' repositórios.');return;}
  if(request)return;
  request=new AbortController();const r=request;
  $('analyze').disabled=true;$('results').replaceChildren();say('Analisando apenas os repositórios escolhidos…');
  try{
    const result=await api('/analyze',{csrf,selected,start:$('start').value,end:$('end').value,zone:$('zone').value.trim()},r.signal);
    if(r!==request)return;
    connected(false);render(result);say('Análise concluída.'+(result.revoked?'':revokeHint));
  }catch(e){
    if(r!==request)return;
    if(e.revoked!==undefined||e.message===messages.expired)connected(false);
    say(e.message+(e.revoked===false?revokeHint:''));
  }finally{if(request===r){request=null;$('analyze').disabled=false;}}
});
$('disconnect').addEventListener('click',async()=>{
  const current=csrf;if(!current)return;
  const hadRun=!!request;request?.abort();request=null;
  connected(false);$('analyze').disabled=false;$('results').replaceChildren();
  try{const result=await api('/disconnect',{csrf:current});say('Sessão encerrada.'+(result.revoked?'':revokeHint));}
  catch(e){say(hadRun?'A análise foi cancelada.'+revokeHint:e.message+revokeHint);}
});
$('zone').value=Intl.DateTimeFormat().resolvedOptions().timeZone??'UTC';
const today=new Date().toISOString().slice(0,10);
$('start').value=today.slice(0,4)+'-01-01';$('end').value=today;
try{
  const config=await api('/info');
  if(config.installURL){
    const u=new URL(config.installURL);
    if(u.origin==='https://github.com'&&/^\/apps\/[a-z0-9-]+\/installations\/new$/.test(u.pathname)){
      $('install-link').href=u.href;$('install').hidden=false;
    }
  }
}catch{/* Installation can still be managed in GitHub. */}
try{
  const data=await api('/choices');csrf=data.csrf;maxRepos=data.maxRepos;connected(true);
  for(const c of data.choices){
    const label=add(add($('repos'),'div'),'label'),input=add(label,'input');
    input.type='checkbox';input.value=c.key;label.append(' '+c.label);
  }
  $('analyze').disabled=data.choices.length===0;
  if(!data.choices.length)say('Nenhum repositório privado elegível. Instale o app no GitHub escolhendo somente repositórios específicos.');
}catch(e){if(e.message!==messages.expired)say(e.message);}
