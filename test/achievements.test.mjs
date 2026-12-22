import test from 'node:test';import assert from 'node:assert/strict';import {getAchievements,parseAchievements} from '../lib/achievements.mjs';import {badgeSVG,validateBadgeList} from '../public/achievements.js';
const header='<meta name="octolytics-dimension-user_login" content="fixture"><meta name="route-controller" content="profiles_achievements"><h2>Earned achievements</h2><div class="flex-wrap">';
const card=(name,id,tier='')=>'<details class="js-achievement-card-details" data-achievement-slug="'+id+'"><summary><img alt="Achievement: '+name+'"><div><h3>'+name+'</h3>'+tier+'</div></summary><details-dialog src="/users/fixture/achievements/never-fetch/detail"><a href="/secret-organization/project"></a></details-dialog></details>';
const tier='<span class="achievement-tier-label">x2</span>',html=header+card('Pull Shark','pull-shark',tier)+card('YOLO','yolo')+'</div>';
test('public achievements restrict parsing to visible badges, leave unshown tiers unknown and omit event details',()=>{
 const a=parseAchievements(html,'Fixture');assert.deepEqual(a,{state:'visible',badges:[{name:'Pull Shark',slug:'pull-shark',tier:'x2'},{name:'YOLO',slug:'yolo',tier:null}]});
 const svg=badgeSVG('fixture',a.badges);assert.match(svg,/Pull Shark · x2/);assert(!/href=|<script|secret-organization|x1|earnedAt/i.test(svg));assert.match(svg,/<title/);
});
test('distinguish confirmed empty recognized section, unavailable and unexpected markup',()=>{
 assert.equal(parseAchievements(header+'</div>','fixture').state,'empty');assert.equal(parseAchievements(html.replace('profiles_achievements','profiles'),'fixture').state,'unavailable');
 for(const x of [html.replace('Earned achievements','Unknown pane'),html.replace('Pull Shark','Unknown'),html.replace('x2','?'),html.replace('data-achievement-slug','other'),html.replace('</details-dialog></details>',''),html.replace('data-achievement-slug="yolo"','data-achievement-slug="pull-shark"')])assert.throws(()=>parseAchievements(x,'fixture'));
 assert.throws(()=>parseAchievements('<html>Failure</html>','fixture'));assert.throws(()=>validateBadgeList({state:'empty',badges:[{}]}));
});
test('requests one fixed public URL only, no authentication or redirected probes, capped body',async()=>{
 let calls=0;const d=await getAchievements('fixture',async(url,opts)=>{calls++;assert.equal(url,'https://github.com/fixture?tab=achievements');assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'manual');assert(!opts.headers.authorization);return new Response(html,{headers:{'content-type':'text/html'}});});
 assert.equal(calls,1);assert.equal(d.badges.length,2);
 for(const code of [302,404])assert.equal((await getAchievements('fixture',async()=>new Response('',{status:code}))).state,'unavailable');
 await assert.rejects(getAchievements('fixture',async()=>new Response('',{status:429})));
 await assert.rejects(getAchievements('fixture',async()=>new Response(' '.repeat(1500001),{headers:{'content-type':'text/html'}})));
 await assert.rejects(getAchievements('some/user',()=>{throw Error('network unexpected');}),/invalid/);
});
