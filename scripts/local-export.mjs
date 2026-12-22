// Never loads a token into this process. Local Git reads explicitly chosen clones.
// Optional gh mode uses its own authenticated session only for repos supplied on this invocation.
import {execFileSync} from 'node:child_process';
import {writeFile,rename,unlink} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {aggregator} from '../public/local-summary.js';
const arg=process.argv.slice(2),repos=[],remote=[],emails=new Set();let year,zone,out;
const usage='Uso: node scripts/local-export.mjs --year 2026 --zone America/Sao_Paulo --repo /caminho/clone --author-email EMAIL --out resumo.json. Opcional: --gh-repo DONO/REPO via gh já autenticado. Repita --repo, --gh-repo e --author-email conforme necessário.';
const ghQuery='query RhythmSelected($owner:String!,$repo:String!,$user:ID!,$cursor:String){repository(owner:$owner,name:$repo){defaultBranchRef{target{... on Commit{history(author:{id:$user},first:100,after:$cursor){pageInfo{hasNextPage endCursor} nodes{oid authoredDate}}}}}}}';
const run=(bin,args)=>execFileSync(bin,args,{encoding:'utf8',maxBuffer:64*1024*1024,timeout:30000,stdio:['ignore','pipe','pipe']});
try{
 for(let i=0;i<arg.length;i+=2){const k=arg[i],v=arg[i+1];if(!v)throw Error(usage);
  if(k==='--year')year=Number(v);else if(k==='--zone')zone=v;else if(k==='--out')out=v;
  else if(k==='--repo')repos.push(resolve(v));else if(k==='--gh-repo')remote.push(v);else if(k==='--author-email')emails.add(v.trim().toLowerCase());else throw Error(usage);
 }
 if(!Number.isInteger(year)||year<1970||year>new Date().getUTCFullYear()||!zone||!out||!repos.length&&!remote.length||repos.length&&!emails.size||repos.length+remote.length>32)throw Error(usage);
 if(remote.some(r=>!/^[-a-zA-Z0-9]+\/[A-Za-z0-9_.-]+$/.test(r)))throw Error(usage);
 const a=aggregator(year,zone);let partial=false;
 for(const p of repos){
  if(run('git',['-C',p,'rev-parse','--is-shallow-repository']).trim()==='true')partial=true;
  const log=run('git',['--no-pager','-C',p,'log','HEAD','--no-notes','--no-show-signature','--max-count=100001','--format=%H%x00%ae%x00%aI']);
  const rows=log.trimEnd().split('\n').filter(Boolean);if(rows.length>100000)partial=true;
  for(const row of rows.slice(0,100000)){const [sha,email,iso]=row.split('\0');if(emails.has(email.trim().toLowerCase()))a.add(sha,iso);}
 }
 if(remote.length){
  const viewer=JSON.parse(run('gh',['api','--hostname','github.com','graphql','-f','query={viewer{id}}']))?.data?.viewer?.id;if(!viewer)throw Error('Sem sessão autorizada do gh.');
  for(const ref of remote){
   const [owner,repo]=ref.split('/');let cursor=null;
   for(let p=0;p<20;p++){
    const vars=['-f','query='+ghQuery,'-f','owner='+owner,'-f','repo='+repo,'-f','user='+viewer];if(cursor)vars.push('-f','cursor='+cursor);
    const r=JSON.parse(run('gh',['api','--hostname','github.com','graphql',...vars]));
    if(r.errors||!r.data?.repository)throw Error('Repositório selecionado não acessível.');
    if(!r.data.repository.defaultBranchRef)break;
    const h=r.data.repository.defaultBranchRef.target?.history;
    if(!h||!Array.isArray(h.nodes)||typeof h.pageInfo?.hasNextPage!=='boolean')throw Error('Resposta do GitHub inválida.');
    for(const n of h.nodes)a.add(n.oid,n.authoredDate);if(!h.pageInfo.hasNextPage)break;
    if(p===19){partial=true;break;}cursor=h.pageInfo.endCursor;if(!cursor)throw Error('Paginação do GitHub indisponível.');
   }
  }
 }
 const dest=resolve(out),tmp=dest+'.'+randomUUID()+'.tmp',summary=a.finish(partial);
 try{await writeFile(tmp,JSON.stringify(summary)+'\n',{mode:0o600,flag:'wx'});await rename(tmp,dest);}finally{await unlink(tmp).catch(()=>{});}
 console.log('Resumo salvo localmente. '+(partial?'Cobertura parcial.':'Apenas fontes selecionadas.')+' Nenhum dado foi enviado ao GitRhythm.');
}catch(e){console.error(e.message===usage?usage:'Não foi possível concluir a exportação. Verifique fontes, autor, fuso e acesso; o arquivo anterior foi preservado.');process.exitCode=1;}
