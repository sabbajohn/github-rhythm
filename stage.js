// Orthographic camera over a 24 × 7 field of cuboids; no GPU, engine or remote assets required.
import { WEEK, time, format } from './stats.js';
const C=['#365853','#61a391','#86cbb1','#c1f38b','#fcac73'];
const FACE=['#213c37','#395f55','#496f60','#698253','#9c6955'];
const SIDE=['#2d4540','#4b8270','#699a82','#91af67','#ca8561'];
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
export function project(x,y,z,yaw,pitch){
 const across=x*Math.cos(yaw)-z*Math.sin(yaw),depth=x*Math.sin(yaw)+z*Math.cos(yaw);
 return [across,depth*Math.sin(pitch)-y*Math.cos(pitch),depth*Math.cos(pitch)+y*Math.sin(pitch)];
}
export function height(count,max){return count? .12+4.5*Math.log1p(count)/Math.log1p(Math.max(1,max)):.065;}
export function mountStage(host,s){
 const canvas=host.querySelector('canvas'), tip=host.querySelector('.readout'), controls=host.querySelector('.camera'), max=Math.max(1,...s.matrix.flat());
 const ctx=canvas.getContext('2d'); if(!ctx){canvas.hidden=true;controls.hidden=true;tip.textContent='Visualização 3D indisponível. Use a tabela 2D.';return ()=>{};}
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 let yaw=-.53,pitch=.57,selected=null,hover=null,hit=[],raf=0,alive=true,start=performance.now(),intro=!reduce.matches,drag=null,observer;
 
 function polygon(points,color,edge){
  ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fillStyle=color;ctx.fill();if(edge){ctx.strokeStyle=edge;ctx.lineWidth=.6;ctx.stroke();}
 }
 const pointInside=(px,py,P)=>{let inside=false;for(let i=0,j=P.length-1;i<P.length;j=i++){const [x,y]=P[i],[a,b]=P[j];if((y>py)!==(b>py)&&px<(a-x)*(py-y)/(b-y)+x)inside=!inside;}return inside;};
 function render(now){
  raf=0;if(!alive)return;const box=canvas.getBoundingClientRect(),w=box.width,h=box.height;if(!w||!h)return;
  const dpr=Math.min(2,devicePixelRatio||1);if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);}ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
  const progress=intro?clamp((now-start)/690,0,1):1;
  const corners=[];for(const x of [-12,12])for(const z of [-3.5,3.5])for(const y of [0,4.7])corners.push(project(x,y,z,yaw,pitch));
  const lo=Math.min(...corners.map(p=>p[0])),hi=Math.max(...corners.map(p=>p[0])),top=Math.min(...corners.map(p=>p[1])),bottom=Math.max(...corners.map(p=>p[1]));
  const scale=Math.min((w-62)/(hi-lo),(h-44)/(bottom-top)),cx=w/2-(lo+hi)*scale/2,cy=h/2-(bottom+top)*scale/2;
  const pos=(x,y,z)=>{const p=project(x,y,z,yaw,pitch);return [cx+p[0]*scale,cy+p[1]*scale];};
  const bars=[];
  s.matrix.forEach((row,day)=>row.forEach((v,hour)=>{const x=hour-11.5,z=day-3,y=height(v,max)*(1-(1-progress)**3);bars.push({x,z,y,v,day,hour,depth:project(x,0,z,yaw,pitch)[2]});}));
  bars.sort((a,b)=>a.depth-b.depth);hit=[];const focus=hover||selected;
  for(const b of bars){
   const {x,z,y,v,day,hour}=b, r=.427, lvl=v?Math.max(1,Math.min(4,Math.ceil(4*Math.log1p(v)/Math.log1p(max)))):0;
   const foot=[pos(x-r,0,z-r),pos(x+r,0,z-r),pos(x+r,0,z+r),pos(x-r,0,z+r)], head=[pos(x-r,y,z-r),pos(x+r,y,z-r),pos(x+r,y,z+r),pos(x-r,y,z+r)];
   const east=Math.sin(yaw)>=0?[1,2]:[3,0],south=Math.cos(yaw)>=0?[2,3]:[0,1], active=focus&&focus.day===day&&focus.hour===hour;
   const faces=[east,south].map(([a,c])=>[foot[a],foot[c],head[c],head[a]]);faces.forEach((p,i)=>polygon(p,i?SIDE[lvl]:FACE[lvl]));polygon(head,active?'#fff4d5':C[lvl],active?'#fff4d5':null);
   hit.push({day,hour,faces:[...faces,head]});
  }
  // Anchor axes to the leading visible edges in world space, so labels travel with the camera.
  ctx.fillStyle='#d3decd';ctx.font=(w<430?'9':'11')+'px ui-monospace,monospace';ctx.textAlign='center';
  const nearZ=Math.cos(yaw)>=0?1:-1,nearX=Math.sin(yaw)>=0?1:-1;
  for(const hour of [0,6,12,18,23]){const p=pos(hour-11.5,0,nearZ*3.95);ctx.fillText(String(hour).padStart(2,'0')+'h',p[0],p[1]+9);}
  for(const day of [0,3,6]){const p=pos(nearX*12.85,0,day-3);ctx.fillText(WEEK[day],p[0],p[1]);}
  if(progress<1&&!reduce.matches)request();else intro=false;
 }
 function request(){if(alive&&!raf)raf=requestAnimationFrame(render);}
 function tag(pt){return pt?WEEK[pt.day].toUpperCase()+' · '+time(pt.hour*60)+' · '+format(s.matrix[pt.day][pt.hour])+' commits':'Gire o mapa ou toque em uma coluna.';}
 function fromPos(e){const box=canvas.getBoundingClientRect(),x=e.clientX-box.left,y=e.clientY-box.top;return hit.findLast(b=>b.faces.some(p=>pointInside(x,y,p)));}
 function select(pt){selected=pt;hover=null;tip.textContent=tag(pt);request();}
 canvas.onpointerdown=e=>{if(e.button!==0)return;drag={x:e.clientX,y:e.clientY,yaw,pitch,moved:false};canvas.setPointerCapture(e.pointerId);};
 canvas.onpointermove=e=>{if(drag){const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.abs(dx)+Math.abs(dy)>5)drag.moved=true;if(drag.moved){yaw=drag.yaw+dx*.009;pitch=clamp(drag.pitch+dy*.003,.24,1.03);hover=null;request();}}else if(e.pointerType==='mouse'){hover=fromPos(e);tip.textContent=tag(hover||selected);request();}};
 canvas.onpointerup=e=>{if(drag&&!drag.moved)select(fromPos(e));drag=null;};
 canvas.onpointercancel=()=>drag=null;
 canvas.onpointerleave=()=>{hover=null;tip.textContent=tag(selected);request();};
 canvas.onkeydown=e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(e.key))return;e.preventDefault();const p=selected||{day:0,hour:0};select(e.key==='Home'?{day:0,hour:0}:{day:clamp(p.day+(e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0),0,6),hour:clamp(p.hour+(e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0),0,23)});};
 controls.onclick=e=>{const action=e.target.closest('button')?.dataset.cam;if(!action)return;if(action==='reset'){yaw=-.53;pitch=.57;select(null);}else yaw+=action==='left'?-.32:.32;request();};
 const off=()=>{intro=false;request();};reduce.addEventListener('change',off);
 observer=new ResizeObserver(()=>request());observer.observe(canvas);request();
 return ()=>{alive=false;observer.disconnect();reduce.removeEventListener('change',off);cancelAnimationFrame(raf);};
}
