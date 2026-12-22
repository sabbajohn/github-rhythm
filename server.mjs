import {createPrivateGithubHandler} from './experimental/github-app/handler.mjs';
import {period} from "./public/period.js";
import http from 'node:http';
import {profileCalendar} from './profile-calendar.mjs';
import {createSoundtrackHandler} from './lib/lastfm.mjs';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

import { collect, validation, messages } from './public/github.js';
export { collect, validation } from './public/github.js';
const parseMethods = new Set(['GET','HEAD']);
const files = { '/':['index.html','text/html; charset=utf-8'], '/style.css':['style.css','text/css; charset=utf-8'], '/app.js':['app.js','text/javascript; charset=utf-8'], '/stats.js':['stats.js','text/javascript; charset=utf-8'], '/github.js':['github.js','text/javascript; charset=utf-8'] };
for(const js of ['period.js','stage.js','collection-ui.js','collector.js','profile-panel.js','profile-card.js','soundtrack.js','local-panel.js','local-summary.js'])files['/'+js]=[js,'text/javascript; charset=utf-8'];
files['/soundtrack.css']=['soundtrack.css','text/css; charset=utf-8'];
const secureHeaders = {
  'x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-frame-options':'DENY',
  'content-security-policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'self' https://api.github.com; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
};
function privateGithubFromEnv(env=process.env){
  if(env.GITRHYTHM_PRIVATE_GITHUB_APP!=='1')return null;
  try{return createPrivateGithubHandler({
    appOrigin:env.GITRHYTHM_APP_ORIGIN,clientId:env.GITRHYTHM_GITHUB_APP_CLIENT_ID,
    clientSecret:env.GITRHYTHM_GITHUB_APP_CLIENT_SECRET,appId:Number(env.GITRHYTHM_GITHUB_APP_ID),
    appSlug:env.GITRHYTHM_GITHUB_APP_SLUG||undefined
  });}catch{return null;}
}
export function createServer(fetchStats = (login,year,zone,range)=>collect(login,year,zone,{range,token:process.env.GITHUB_TOKEN||null, interval:process.env.GITHUB_TOKEN?2350:6500}), calendarProvider=(login,year)=>profileCalendar(login,year,{token:process.env.GITRHYTHM_PROFILE_TOKEN})) {
  const origins=[process.env.GITRHYTHM_FRONTEND_ORIGIN,process.env.GITRHYTHM_APP_ORIGIN].filter(Boolean);
  const soundtrack=createSoundtrackHandler({allowedOrigins:origins});
  const privateGithub=privateGithubFromEnv();
  const cache = new Map(), inflight = new Map();
  const json=(res,code,data,extra={})=>{res.writeHead(code,{...secureHeaders,'content-type':'application/json; charset=utf-8','cache-control':'no-store',...extra});res.end(JSON.stringify(data));};
  const server=http.createServer(async (req,res)=>{
    try {
      if (req.url.length>2048) return json(res,414,{error:'URL longa demais.'});
      const url = new URL(req.url,'http://localhost');
      if(privateGithub&&(url.pathname===privateGithub.route||url.pathname.startsWith(privateGithub.route+'/')))
        return await privateGithub.handler(req,res);
      if(url.pathname==='/api/soundtrack')return await soundtrack(req,res);
      if (!parseMethods.has(req.method)) return json(res,405,{error:'Método não permitido.'},{allow:'GET, HEAD'});
      if (url.pathname==='/healthz')return json(res,200,{status:'ok'});
      if(url.pathname==='/api/profile-calendar' && req.method==='GET'){
        const origin=req.headers.origin, allowed=process.env.GITRHYTHM_FRONTEND_ORIGIN;
        const sameOrigin=origin&&((origin==='https://'+req.headers.host)||(origin==='http://'+req.headers.host));
        if(origin&&!sameOrigin&&origin!==allowed)return json(res,403,{error:'Origem não permitida.'});
        const cors=origin&&origin===allowed?{'access-control-allow-origin':origin,'vary':'Origin'}:{};
        const login=url.searchParams.get('login'),year=Number(url.searchParams.get('year'));
        if(!validation(login,year,'UTC')||year>new Date().getUTCFullYear())return json(res,400,{error:'Usuário ou ano inválido.'},cors);
        const key='calendar|'+login.toLowerCase()+'|'+year,hit=cache.get(key);
        if(hit&&hit.expires>Date.now())return json(res,200,hit.value,cors);
        if(!inflight.has(key)&&inflight.size>=2)return json(res,503,{error:'Outras consultas estão em andamento.'},cors);
        if(!inflight.has(key))inflight.set(key,Promise.resolve().then(()=>calendarProvider(login,year)).then(value=>{
          if(cache.size>=32)cache.delete(cache.keys().next().value);
          cache.set(key,{value,expires:Date.now()+900000});return value;
        }).finally(()=>inflight.delete(key)));
        try{return json(res,200,await inflight.get(key),cors);}
        catch(e){const msg=e.message==='missing'?'Usuário não encontrado.':'Calendário do perfil indisponível. Nenhum dado privado foi consultado pelo mapa de horários.';return json(res,e.message==='missing'?404:503,{error:msg},cors);}
      }
      if (url.pathname==='/api/activity' && req.method==='GET') {
        const login=url.searchParams.get('login'), rawYear=url.searchParams.get('year'), zone=url.searchParams.get('zone')||'America/Sao_Paulo';
        if (!validation(login,rawYear,zone)) return json(res,400,{error:'Informe um usuário GitHub, ano e fuso horário válidos.'});
        let range=null;
        if(url.searchParams.has('from')||url.searchParams.has('to'))try{range=period(url.searchParams.get('from'),url.searchParams.get('to'));}catch(e){return json(res,400,{error:e.message});}
        const year=+rawYear, key=[login.toLowerCase(),year,zone,range?.from||'',range?.to||''].join('|');
        const hit=cache.get(key);
        if (hit && hit.expires>Date.now()) return json(res,200,hit.value);
        if (!inflight.has(key) && inflight.size>=2) return json(res,503,{error:'Há outras consultas em andamento. Tente novamente em instantes.'},{'retry-after':'10'});
        if (!inflight.has(key)) inflight.set(key,Promise.resolve().then(()=>fetchStats(login,year,zone,range)).then(value=>{
          if (cache.size>=32) cache.delete(cache.keys().next().value);
          cache.set(key,{value,expires:Date.now()+(value.partial?60e3:15*60e3)});
          return value;
        }).finally(()=>inflight.delete(key)));
        return json(res,200,await inflight.get(key));
      }
      const file=files[url.pathname];
      if (!file) return json(res,404,{error:'Página não encontrada.'});
      let bytes=await readFile(new URL('public/'+file[0],import.meta.url));
      if(file[0]==='index.html') bytes=Buffer.from(bytes.toString('utf8').replace('name="gitrhythm-runtime" content="static"','name="gitrhythm-runtime" content="server"'));
      res.writeHead(200,{...secureHeaders,'content-type':file[1],'cache-control':'no-cache'});
      res.end(req.method==='HEAD'?undefined:bytes);
    } catch(e) {
      const status={missing:404,rate:429,upstream:502}[e.code]||500;
      json(res,status,{error:messages[e.code]||'Não foi possível concluir a consulta.',retryAfter:e.retry??null},e.retry?{'retry-after':String(e.retry)}:{});
    }
  });
  if(privateGithub)server.once('close',()=>{void privateGithub.shutdown();});
  return server;
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const port=Number(process.env.PORT ?? 4173), host=process.env.HOST || '127.0.0.1';
  createServer().listen(port,host,()=>console.log('GitHub Rhythm disponível em http://'+host+':'+port));
}
