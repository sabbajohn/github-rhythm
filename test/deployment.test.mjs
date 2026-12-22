import test from 'node:test';import assert from 'node:assert/strict';
import {createServer} from '../server.mjs';
test('Node static and basic routes work without a music key; public health check only checks the process',async t=>{
 const oldKey=process.env.LASTFM_API_KEY,oldOrigin=process.env.GITRHYTHM_APP_ORIGIN;
 delete process.env.LASTFM_API_KEY;process.env.GITRHYTHM_APP_ORIGIN='https://test.example';
 const s=createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));
 t.after(async()=>{if(oldKey===undefined)delete process.env.LASTFM_API_KEY;else process.env.LASTFM_API_KEY=oldKey;if(oldOrigin===undefined)delete process.env.GITRHYTHM_APP_ORIGIN;else process.env.GITRHYTHM_APP_ORIGIN=oldOrigin;await new Promise(r=>s.close(r));});
 const base='http://127.0.0.1:'+s.address().port;
 assert.deepEqual(await (await fetch(base+'/healthz')).json(),{status:'ok'});
 for(const file of ['soundtrack.css','soundtrack.js','profile-panel.js','profile-card.js','collector.js','stage.js'])assert.equal((await fetch(base+'/'+file)).status,200);
 for(const file of ['.env','.env.example','profile-calendar.mjs','lib/lastfm.mjs'])assert.equal((await fetch(base+'/'+file)).status,404);
 const noKey=await fetch(base+'/api/soundtrack',{method:'POST',headers:{origin:'https://test.example','content-type':'application/json'},body:JSON.stringify({login:'demo',year:2024})});
 assert.equal(noKey.status,503);assert.deepEqual(await noKey.json(),{code:'disabled'});
});
