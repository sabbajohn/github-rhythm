import {readFile,writeFile,rename,unlink,stat} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {profileCalendar} from '../profile-calendar.mjs';
import {validateProfile,publicProfileSVG,profileFilename} from '../public/profile-card.js';
const [login,yearText,kind='calendario',out,file]=process.argv.slice(2),year=Number(yearText);
try{
 if(!['calendario','temporadas'].includes(kind))throw Error('Modelo: calendario ou temporadas.');
 let raw;if(file){if((await stat(file)).size>100000)throw Error('JSON muito grande.');raw=JSON.parse(await readFile(file,'utf8'));}
 else raw=await profileCalendar(login,year,{token:process.env.GITRHYTHM_PROFILE_TOKEN});
 const d=validateProfile(raw,login,year),target=resolve(out||profileFilename(year,kind)),tmp=target+'.'+randomUUID()+'.tmp';
 try{await writeFile(tmp,publicProfileSVG(d,kind),{flag:'wx'});await rename(tmp,target);}finally{await unlink(tmp).catch(()=>{});}
 console.log('SVG de perfil salvo:',target);
}catch(e){console.error('Não foi possível verificar o perfil ou gravar o cartão:',e.message);process.exitCode=1;}
