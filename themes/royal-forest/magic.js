/* Royal Magic & Wildlife 4.3.1. Presentation only; no independent RAF or player API. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.RoyalMagic43=api})(typeof globalThis!=='undefined'?globalThis:this,()=>{'use strict';
const clamp=x=>Math.max(0,Math.min(1,x)),smooth=x=>{x=clamp(x);return x*x*(3-2*x)},wrap=(x,n)=>((x%n)+n)%n;
const intersect=(a,b)=>a[0]<b[0]+b[2]&&a[0]+a[2]>b[0]&&a[1]<b[1]+b[3]&&a[1]+a[3]>b[1];
// Validate projected coordinates, collapse duplicate vertices, and conservatively
// test the swept sprite rectangle (including bobbing) against every exclusion.
function plan(path,C,g,w,h,holes,radius){
 if(!Array.isArray(path)||path.length<2||path.length>24||!g||![g.x,g.y,g.w,g.h,w,h,radius].every(Number.isFinite)||Math.min(g.w,g.h,w,h,radius)<=0)return null;
 if(!path.every(pt=>Array.isArray(pt)&&pt.length===2&&pt.every(v=>Number.isFinite(v)&&v>=0&&v<=1)))return null;
 const pts=[],lens=[0];let total=0;for(const pt of path){const v=C.project(pt,g),prev=pts[pts.length-1];if(!prev){pts.push(v);continue}const len=Math.hypot(v[0]-prev[0],v[1]-prev[1]);if(len<1e-7)continue;total+=len;pts.push(v);lens.push(total)}
 const short=Math.min(g.w,g.h);if(pts.length<2||total<short*.015||total>short*.22)return null;
 for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],x=Math.min(a[0],b[0])-radius,y=Math.min(a[1],b[1])-radius,box=[x,y,Math.abs(a[0]-b[0])+2*radius,Math.abs(a[1]-b[1])+2*radius];if(x<0||y<0||x+box[2]>w||y+box[3]>h||holes.some(r=>intersect(box,r)))return null}
 return {pts,lens,total,short};
}
// Keep animation time continuous when a user changes motion intensity. The caller
// supplies foreground animation time; decoding/blocked periods do not advance it.
function advance(state,t,m,ready){if(!ready)return {phase:0,last:null};if(!state||state.last===null||t<state.last)return {phase:0,last:t};return {phase:state.phase+Math.max(0,t-state.last)*(.35+.65*clamp(m)),last:t}}
function clipRects(rects,w,h){return rects.filter(r=>Array.isArray(r)&&r.length===4&&r.every(Number.isFinite)&&r[2]>0&&r[3]>0).map(([x,y,rw,rh])=>[Math.max(0,x),Math.max(0,y),Math.min(w,x+rw)-Math.max(0,x),Math.min(h,y+rh)-Math.max(0,y)]).filter(r=>r[2]>0&&r[3]>0)}
// Fade before crossing a protected rectangle or viewport edge. A hard clip is
// still applied as a last line of defence.
function clearance(x,y,r,w,h,holes){let d=Math.min(x,w-x,y,h-y);for(const q of holes){const dx=Math.max(q[0]-x,0,x-q[0]-q[2]),dy=Math.max(q[1]-y,0,y-q[1]-q[3]);d=Math.min(d,Math.hypot(dx,dy))}return smooth((d-r)/Math.max(1,r*2))}
function pose(route,t,kind){const velocity=route.short*(kind==='squirrel'?.003:.005),travel=Math.max(18,route.total/velocity),inTime=3,rest=kind==='squirrel'?9:5,end=3,hidden=kind==='squirrel'?28:16;const z=wrap(t,inTime+rest+travel+rest+end+hidden);let frac=0,alpha=1,moving=false;if(z<inTime)alpha=smooth(z/inTime);else if(z<inTime+rest){}else if(z<inTime+rest+travel){frac=smooth((z-inTime-rest)/travel);moving=true}else{frac=1;if(z>inTime+2*rest+travel)alpha=1-smooth((z-inTime-2*rest-travel)/end)}if(alpha<=0)return null;const d=route.total*frac;let i=1;while(i<route.lens.length-1&&route.lens[i]<d)i++;const u=(d-route.lens[i-1])/Math.max(.00001,route.lens[i]-route.lens[i-1]),a=route.pts[i-1],b=route.pts[i];return {x:a[0]+(b[0]-a[0])*u,y:a[1]+(b[1]-a[1])*u,alpha,moving,travel,cycle:inTime+2*rest+travel+end+hidden}}
function flags(a,cfg,local,w){const n=Number(a?.scene?.slice(-3)),warm=n>=9&&n<=32,night=a?.time==='night',calm=['clear','overcast','unknown'].includes(w),nightClear=w==='clear'||w==='aurora';return {aurora:!!(local&&cfg.aurora&&n===8&&a.skyRegion),stars:!!(local&&cfg.stars&&night&&nightClear&&a.skyRegion),firefly:!!(local&&cfg.firefly&&warm&&calm&&['night','twilight','dawn'].includes(a.time)&&!a.fixedAnimals),squirrel:!!(local&&cfg.squirrel&&warm&&calm&&!night&&!a.fixedAnimals&&a.animalPaths?.[0]),butterfly:!!(local&&cfg.butterfly&&warm&&calm&&!night&&!a.fixedAnimals&&a.animalPaths?.[1])}}
function create(){let imgs={},routes={},phases={},key=null,drawn=0,loaded=0,blocked=0,active=0,routeBuilds=0,poses={};
function release(kind){delete imgs[kind];delete phases[kind];delete routes[kind];delete poses[kind]}
function reset(){imgs={};routes={};phases={};poses={};key=null;drawn=loaded=blocked=active=routeBuilds=0}
function cachedRoute(kind,path,C,g,w,h,holes,radius){const sig=JSON.stringify([path,g.x,g.y,g.w,g.h,w,h,holes,radius]);if(routes[kind]?.sig!==sig){const route=plan(path,C,g,w,h,holes,radius);const previous=routes[kind];if(!previous||!route||!previous.route||JSON.stringify(previous.route.pts)!==JSON.stringify(route.pts))delete phases[kind];routes[kind]={sig,route};routeBuilds++}return routes[kind].route}
function sprite(kind){if(!imgs[kind]&&typeof Image!=='undefined'){const uri=globalThis.RoyalWildlifeAssets?.[kind];if(!uri)return null;const i=new Image();i.src=uri;imgs[kind]=i}const i=imgs[kind];return i?.complete&&i.naturalWidth?i:null}
function glow(ctx,x,y,r,alpha,c){if(r<.4||alpha<.001)return;const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,`rgba(${c},${alpha})`);g.addColorStop(.3,`rgba(${c},${alpha*.32})`);g.addColorStop(1,`rgba(${c},0)`);ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2)}
function outside(ctx,w,h,holes){for(const r of holes){ctx.beginPath();ctx.rect(0,0,w,h);ctx.rect(...r);ctx.clip('evenodd')}}
function draw(ctx,C,a,g,t,w,h,p,cfg,extra=[]){const f=p.f,m=clamp(cfg.motion/100),sc=Math.min(g.w,g.h),eco=cfg.quality==='eco';if(key!==a.assetId){reset();key=a.assetId}const holes=clipRects([...(a.subtitleSafeRegion?[C.region(a.subtitleSafeRegion,g)]:[]),...extra],w,h);if(!a.subtitleSafeRegion){reset();return}active=0;blocked=0;poses={};ctx.save();try{outside(ctx,w,h,holes);
 if(f.aurora){const [x,y,rw,rh]=C.region(a.skyRegion,g);ctx.save();try{ctx.beginPath();ctx.rect(x,y,rw,rh);ctx.clip();for(let i=0;i<(eco?2:3);i++){const yy=y+rh*(.35+i*.17),shift=Math.sin(t*.075+i)*rh*.09;const grad=ctx.createLinearGradient(0,yy-rh*.18,0,yy+rh*.28);grad.addColorStop(0,'rgba(100,200,165,0)');grad.addColorStop(.48,`rgba(111,218,176,${m*.042*(.8+.2*Math.sin(t*.11+i))})`);grad.addColorStop(1,'rgba(100,200,165,0)');ctx.fillStyle=grad;ctx.beginPath();ctx.moveTo(x,yy+shift-rh*.12);ctx.bezierCurveTo(x+rw*.3,yy-rh*.26+shift,x+rw*.7,yy+rh*.18+shift,x+rw,yy+shift);ctx.lineTo(x+rw,yy+rh*.25+shift);ctx.bezierCurveTo(x+rw*.7,yy+rh*.38+shift,x+rw*.3,yy+rh*.02+shift,x,yy+rh*.16+shift);ctx.closePath();ctx.fill()}}finally{ctx.restore()}active++}
 if(f.stars){const [x,y,rw,rh]=C.region(a.skyRegion,g);ctx.save();try{ctx.beginPath();ctx.rect(x,y,rw,rh);ctx.clip();for(let i=0;i<(eco?4:8);i++){const u=wrap(.173+i*.618033,1),v=wrap(.41+i*.381966,1),px=x+rw*(.08+.84*u),py=y+rh*(.08+.8*v),r=Math.max(1,sc*.003);glow(ctx,px,py,r,m*.20*(.72+.28*Math.sin(t*(.12+i*.013)+i*2.1))*clearance(px,py,r,w,h,holes),'220,230,246')}}finally{ctx.restore()}active++}
 if(f.firefly){for(let i=0;i<(eco?3:6);i++){const u=wrap(.19+i*.618033,1),side=i%2===0;const x=g.x+g.w*(side?.04+.15*u:.82+.14*u)+sc*.012*Math.sin(t*.18+i),y=g.y+g.h*(.78+.13*wrap(i*.4142,1))+sc*.016*Math.sin(t*.13+i*2);const r=Math.max(1.6,sc*.006);glow(ctx,x,y,r,m*.24*(.64+.36*Math.sin(t*.43+i*1.7))*clearance(x,y,r,w,h,holes),'220,232,135')}active++}
 for(const [kind,idx] of [['squirrel',0],['butterfly',1]]){
  if(!f[kind]){release(kind);continue}
  const height=sc*(kind==='squirrel'?.069:.035),radius=height*1.15;
  const route=cachedRoute(kind,a.animalPaths?.[idx],C,g,w,h,holes,radius);
  if(!route){blocked++;delete imgs[kind];delete phases[kind];continue}
  const im=sprite(kind);phases[kind]=advance(phases[kind],t,m,!!im);if(!im)continue;
  const phase=phases[kind].phase,q=pose(route,phase,kind);if(!q)continue;
  const width=height*im.naturalWidth/im.naturalHeight;poses[kind]={...q,phase};ctx.save();try{ctx.globalAlpha=q.alpha*.96;ctx.translate(q.x,q.y);
  const bob=kind==='butterfly'?Math.sin(phase*1.35)*height*.10:q.moving?Math.sin(phase*2.3)*height*.025:Math.sin(phase*.65)*height*.009;
  const flap=kind==='butterfly'?.76+.24*Math.sin(phase*8):1;ctx.scale(flap,1);ctx.drawImage(im,-width/2,-height+bob,width,height)}finally{ctx.restore()}drawn++;active++}
 }finally{ctx.restore()}loaded=Object.values(imgs).filter(i=>i.complete&&i.naturalWidth).length}
return {draw,reset,stats:()=>({loadedSprites:loaded,spritePixels:Object.values(imgs).reduce((s,i)=>s+(i.naturalWidth||0)*(i.naturalHeight||0),0),drawn,blocked,active,routeBuilds,cachedRoutes:Object.keys(routes).length,poses:{...poses}})}}
return {flags,plan,pose,intersect,advance,clearance,clipRects,create};});
