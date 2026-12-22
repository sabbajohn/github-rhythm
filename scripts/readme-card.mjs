import { writeFile, rename, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { collect, validation } from '../public/github.js';
import { stats, demo } from '../public/stats.js';
import { svgCard, filename } from '../public/collector.js';
const [login,y,zone='UTC',kind='ritmo',out]=process.argv.slice(2),year=Number(y);
if(!validation(login==='--demo'?'exemplo':login,year,zone)||!['ritmo','selos'].includes(kind)){
 console.error('Uso: node scripts/readme-card.mjs USUARIO ANO [FUSO=UTC] [ritmo|selos] [destino.svg]. Use --demo no lugar do usuário para um exemplo.');process.exit(2);
}
try {
 const d=login==='--demo'?demo(year,zone):await collect(login,year,zone,{interval:6500,maxRequests:18});
 if(d.partial)throw Error('Consulta parcial: cartão anterior preservado. Tente novamente mais tarde.');
 const target=resolve(out||filename(d,kind)),tmp=target+'.'+randomUUID()+'.tmp';
 try{await writeFile(tmp,svgCard(d,stats(d.records,year),kind),{flag:'wx'});await rename(tmp,target);}finally{await unlink(tmp).catch(()=>{});}
 console.log('SVG salvo:',target);
}catch(e){console.error(e.message);process.exitCode=1;}
