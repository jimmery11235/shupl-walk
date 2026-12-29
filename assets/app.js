// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const $=s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)];
const icons={
 down:'M6 9l6 6 6-6',share:'M5 10H3v11h18V10h-2M12 15V3m-5 5 5-5 5 5',
 full:'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
 help:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 0 1 19 0M12 11v5m0-9v.5',
 close:'M6 6l12 12M6 18 18 6',plus:'M5 12h14M12 5v14',minus:'M5 12h14',
 search:'M16.5 16.5 21 21M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0',
 locate:'M12 2v3m0 14v3M2 12h3m14 0h3m0 0a7 7 0 1 1-14 0 7 7 0 1 1 14 0M12 11v2',
 map:'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16',
 expand:'M5 19 19 5m-9 0h9v9',turn:'M8 4l-5 5 5 5M4 9h10a6 6 0 0 1 0 12h-1',
 forward:'M5 15l7-7 7 7',pin:'M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 1 1 14 0m-4 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0'
};
function icon(k){return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[k]+'"/></svg>'}
all('[data-icon]').forEach(e=>e.innerHTML=icon(e.dataset.icon));
all('button[title]').forEach(b=>b.setAttribute('aria-label',b.title));
const net=window.WALK, {nodes,lines}=net, points=Object.values(nodes), rad=Math.PI/180;
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b)), wrap=a=>((a+180)%360+360)%360-180;
const bearing=(a,b)=>Math.atan2(b.x-a.x,b.y-a.y)/rad, dist=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y);
const links=Object.fromEntries(points.map(p=>[p.id,[]]));
for(const line of lines)line.slice(1).forEach((id,i)=>{links[id].push(line[i]);links[line[i]].push(id)});
const scene=$('#scene'),cv=$('#view'),steps=$('#steps'),map=$('#map'),box=$('#mapbox'),picker=$('#picker');
let here=null,yaw=0,pitch=0,magnify=1,token=0,turnToken=0,wanted=null,drawQueued=false;
let reduced=matchMedia('(prefers-reduced-motion: reduce)').matches,timer,saveTimer;
function toast(text,time=2100){clearTimeout(timer);$('#hint').textContent=text;$('#hint').classList.add('show');timer=setTimeout(()=>$('#hint').classList.remove('show'),time)}
function locationKey(){return [here.id,Math.round(wrap(yaw)*10)/10,Math.round(pitch*10)/10,magnify.toFixed(2)].join(',')}
function persist(){
 if(here&&location.hash!=='#'+locationKey()){
  try{history.replaceState(null,'','#'+locationKey())}catch(e){/* Some local file viewers block URL updates. */}
 }
}
function initialView(pt){return {...framing(pt),auto:true}}
function framing(pt){
 if(innerHeight>innerWidth){
  if(pt.id==='mingB')return {yaw:-104,pitch:13,zoom:.78};
  if(pt.id==='faculty')return {yaw:0,pitch:22,zoom:.74};
  if(pt.id==='fcEast')return {yaw:1,pitch:18,zoom:.82};
  if(pt.id==='mock')return {yaw:-100,pitch:4,zoom:1.53};
  if(pt.id==='forest')return {yaw:30,pitch:2,zoom:.80};
  if(pt.id==='bamboo')return {yaw:-163,pitch:0,zoom:.94};
  if(pt.id==='yard21')return {yaw:-10,pitch:13,zoom:.82};
  if(pt.id==='ball')return {yaw:-12,pitch:5,zoom:.84};
  if(pt.id==='gate')return {yaw:12.75,pitch:-1.2,zoom:.82};
  if(pt.id==='yong')return {yaw:0,pitch:11,zoom:.85};
  if(pt.id==='lw0')return {yaw:90,pitch:10,zoom:.88};
  if(pt.id==='e6')return {yaw:64,pitch:2,zoom:.96};
 }
 if(['court19','d22','d23','d25','d26','lotw7','w20'].includes(pt.id))return {yaw:pt.yaw,pitch:pt.pitch,zoom:innerHeight>innerWidth ? .78 : .83};
 if(pt.id==='mingB')return {yaw:-103,pitch:19,zoom:.77};
 if(pt.id==='faculty')return {yaw:0,pitch:21,zoom:.78};
 if(pt.id==='fcEast')return {yaw:0,pitch:18,zoom:.88};
 if(pt.id==='mock')return {yaw:-100,pitch:4,zoom:1.50};
 if(pt.id==='lawEast')return {yaw:-40,pitch:3,zoom:.86};
 if(pt.id==='turnS')return {yaw:12,pitch:1,zoom:.88};
 if(pt.id==='hc38')return {yaw:111,pitch:0,zoom:.90};
 if(pt.id==='ln2')return {yaw:3,pitch:6,zoom:.92};
 return {yaw:pt.yaw,pitch:pt.pitch,zoom:1};
}
const oldStops={"a30":"e6","a31":"e6","a32":"e6","a40":"e6","a41":"e6","a42":"e6","a43":"e6","lw2":"lw1","lw3":"lw1","md0":"g19","md1":"g19","md2":"g19","md3":"g19","md4":"g19","md5":"g19","md6":"g19","mn0":"g24","mn1":"g24","mn2":"g24","ms0":"g15","ms1":"g15","ms2":"g15","yf1":"yong"};
function followURL(){
 const [id,y,p,z]=location.hash.slice(1).split(',');
 if(Object.prototype.hasOwnProperty.call(oldStops,id)){
  const dest=nodes[oldStops[id]];
  return visit(dest.id,initialView(dest));
 }
 const pt=Object.prototype.hasOwnProperty.call(nodes,id)?nodes[id]:nodes[net.start];
 const d=initialView(pt);
 visit(pt.id,{auto:y===undefined&&p===undefined&&z===undefined,yaw:isFinite(+y)?wrap(+y):d.yaw,pitch:isFinite(+p)?clamp(+p,-75,79):d.pitch,zoom:isFinite(+z)?clamp(+z,.74,2.1):d.zoom});
}
addEventListener('hashchange',followURL);
const fov=()=>clamp((innerHeight>innerWidth?79:64)/magnify,29,97);
function focusLength(){return Math.max(innerHeight/(2*Math.tan(fov()*rad/2)),innerWidth/(2*Math.tan(57*rad)))}
function vectors(direction=yaw,elevation=pitch){
 const y=direction*rad,p=elevation*rad,sy=Math.sin(y),cy=Math.cos(y),sp=Math.sin(p),cp=Math.cos(p);
 return [[sy*cp,cy*cp,sp],[cy,-sy,0],[-sy*sp,-cy*sp,cp]];
}
// Project the paint onto the pavement in the same framebuffer as the panorama.
// The only moving DOM nodes over the view are transparent, accessible tap targets.
// Reuse the projection ray. Limit the extra shading to the disk's screen bounds.
const paintSource = `
precision highp float;
uniform vec3 f,r,u,center,heading,normal;
uniform vec2 res,lens;
uniform float focal;
vec2 local(vec2 v) {
  return vec2(heading.y*v.x-heading.x*v.y,dot(heading.xy,v))/heading.z;
}
float pixels(vec2 n,vec2 dx,vec2 dy) {
  return max(.00001,length(vec2(dot(n,dx),dot(n,dy))));
}
void main(){
  vec2 q=(gl_FragCoord.xy-res*.5)/lens;
  vec3 v=f+q.x*r+q.y*u;
  float den=dot(normal,v);
  if(den>-.00001)discard;
  float hit=dot(normal,center)/den;
  vec2 p=local(v.xy*hit-center.xy);
  // Local change over one CSS pixel, including foreshortening on a sloped view.
  vec2 dx=local((r.xy-v.xy*(dot(normal,r)/den))*(hit/focal));
  vec2 dy=local((u.xy-v.xy*(dot(normal,u)/den))*(hit/focal));
  float d=length(p);
  float inside=(1.-d)/pixels(p/max(.001,d),dx,dy);
  if(inside< -1.5)discard;
  float edge=1.-smoothstep(.42,1.18,abs(inside));
  float side=p.x<0.?-1.:1.;
  float x=abs(p.x);
  float tip=(.64-p.y-(.86/.72)*x)/pixels(vec2((.86/.72)*side,1.),dx,dy);
  float notch=(p.y-.10+(.61/.53)*x)/pixels(vec2((.61/.53)*side,1.),dx,dy);
  float endCut=(p.y+.51-(.29/.19)*(x-.53))/pixels(vec2(-(.29/.19)*side,1.),dx,dy);
  float arrow=smoothstep(-.39,.39,min(tip,min(notch,endCut)));
  float rim=max(arrow,.875*edge);
  float base=.57*smoothstep(-.44,.44,inside)*(1.-rim);
  float alpha=base+rim;
  vec3 color=(vec3(.01961,.16078,.21569)*base+vec3(rim))/max(alpha,.001);
  gl_FragColor=vec4(color,alpha);
}`;
function drawPaint(ctx,marks){
 ctx.save();
 ctx.scale(cv.width/innerWidth,cv.height/innerHeight);
 function path(pts){
  ctx.beginPath();
  pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();
 }
 for(const {ring,arrow} of marks){
  path(ring);ctx.fillStyle='#05293791';ctx.fill();
  ctx.lineWidth=1.6;ctx.strokeStyle='#ffffffdf';ctx.stroke();
  path(arrow);ctx.fillStyle='#fff';ctx.fill();
 }
 ctx.restore();
}

// The panoramas use a shared orientation. Forward is local +Y, right is +X.
function makeGL(){
 const gl=cv.getContext('webgl',{alpha:false,antialias:false,preserveDrawingBuffer:true});
 if(!gl)return null;
 // On WebKit, resizing an already composited WebGL canvas can blank the
 // page after rotation. Keep its buffer stable and project to both CSS axes.
 const stableBuffer=/AppleWebKit/.test(navigator.userAgent)&&(!/Chrome\/|Chromium\/|Android/.test(navigator.userAgent)||/iP(hone|ad|od)/.test(navigator.userAgent));
 if(stableBuffer){
  const side=Math.min(1728,Math.ceil(Math.max(innerWidth,innerHeight)*Math.min(2,devicePixelRatio)));
  cv.width=side;cv.height=side;
 }
 const source=`
 precision highp float;
 uniform vec3 f,r,u;
 uniform vec2 res,lens;
 uniform sampler2D sphere;
 void main(){
   vec2 q=(gl_FragCoord.xy-res*.5)/lens;
   vec3 v=normalize(f+r*q.x+u*q.y);
   vec2 uv=vec2(.5+atan(v.x,v.y)*.15915494309,.5-asin(clamp(v.z,-1.,1.))*.31830988618);
   gl_FragColor=texture2D(sphere,uv);
 }`;
 function program(fragment){
   const program=gl.createProgram();
   function compile(type,source){
     const shader=gl.createShader(type);
     gl.shaderSource(shader,source);gl.compileShader(shader);
     if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
     gl.attachShader(program,shader);gl.deleteShader(shader);
   }
   compile(gl.VERTEX_SHADER,'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}');
   compile(gl.FRAGMENT_SHADER,fragment);
   gl.bindAttribLocation(program,0,'p');gl.linkProgram(program);
   if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
   const vars={program};
   for(const name of ['f','r','u','res','lens','center','heading','normal','focal'])vars[name]=gl.getUniformLocation(program,name);
   return vars;
 }
 const bg=program(source),paint=program(paintSource);
 const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);
 gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
 gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
 gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
 for(const key of ['TEXTURE_MIN_FILTER','TEXTURE_MAG_FILTER'])gl.texParameteri(gl.TEXTURE_2D,gl[key],gl.LINEAR);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
 return {upload(img){
   if(gl.isContextLost())return;
   const max=gl.getParameter(gl.MAX_TEXTURE_SIZE);
   if(img.width>max){let tmp=document.createElement('canvas');tmp.width=max;tmp.height=max/2;tmp.getContext('2d').drawImage(img,0,0,max,max/2);img=tmp}
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
 },draw(marks=[]){
   if(!stableBuffer)resize(cv,Math.min(2,devicePixelRatio,2640/Math.max(innerWidth,innerHeight)));
   const w=cv.width,h=cv.height,sx=w/innerWidth,sy=h/innerHeight;
   const [f,r,u]=vectors(),fl=focusLength();
   function bind(p){
     gl.useProgram(p.program);
     gl.uniform3fv(p.f,f);gl.uniform3fv(p.r,r);gl.uniform3fv(p.u,u);
     gl.uniform2f(p.res,w,h);gl.uniform2f(p.lens,fl*sx,fl*sy);
   }
   // A full, opaque pass always erases the last point of view and its markers.
   gl.viewport(0,0,w,h);gl.disable(gl.BLEND);gl.disable(gl.SCISSOR_TEST);
   bind(bg);gl.drawArrays(gl.TRIANGLES,0,3);
   if(!marks.length)return;
   bind(paint);gl.uniform1f(paint.focal,fl);
   gl.enable(gl.SCISSOR_TEST);gl.enable(gl.BLEND);
   gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ZERO,gl.ONE);
   for(const {X,Y,rx,ry,ground} of marks){
     const x0=Math.max(0,Math.floor((X-rx)*sx)),x1=Math.min(w,Math.ceil((X+rx)*sx));
     const y0=Math.max(0,Math.floor((Y-ry)*sy)),y1=Math.min(h,Math.ceil((Y+ry)*sy));
     gl.scissor(x0,h-y1,x1-x0,y1-y0);
     gl.uniform3fv(paint.center,ground.center);gl.uniform3fv(paint.heading,ground.heading);gl.uniform3fv(paint.normal,ground.normal);
     gl.drawArrays(gl.TRIANGLES,0,3);
   }
   gl.disable(gl.SCISSOR_TEST);gl.disable(gl.BLEND);
 }};
}
// On devices without WebGL project a reduced-resolution sphere on the CPU.
function makeCPU(){
 const ctx=cv.getContext('2d',{alpha:false}),tmp=document.createElement('canvas');let pixels,W,H;
 return {upload(img){W=tmp.width=img.width;H=tmp.height=img.height;const c=tmp.getContext('2d',{willReadFrequently:true});c.drawImage(img,0,0);pixels=new Uint32Array(c.getImageData(0,0,W,H).data.buffer)},
 draw(marks=[]){
  resize(cv,Math.min(devicePixelRatio,920/Math.max(innerWidth,innerHeight)));
  const w=cv.width,h=cv.height,out=ctx.createImageData(w,h),rgba=new Uint32Array(out.data.buffer);
  const [f,r,u]=vectors(),lens=focusLength()*h/innerHeight,lensX=focusLength()*w/innerWidth;
  for(let j=0,k=0;j<h;j++){
   let t=(h*.5-j-.5)/lens,ax=f[0]+t*u[0],ay=f[1]+t*u[1],az=f[2]+t*u[2];
   for(let i=0;i<w;i++){
    let s=(i+.5-w*.5)/lensX,x=ax+s*r[0],y=ay+s*r[1];
    let a=Math.floor((.5+Math.atan2(x,y)/(2*Math.PI))*W)%W,b=clamp(Math.floor((.5-Math.atan2(az,Math.sqrt(x*x+y*y))/Math.PI)*H),0,H-1);
    rgba[k++]=pixels[b*W+a];
   }
  }ctx.putImageData(out,0,0);drawPaint(ctx,marks);
 }};
}
function resize(el,d){
 const w=Math.max(1,Math.round(el.clientWidth*d)),h=Math.max(1,Math.round(el.clientHeight*d));
 if(el.width!==w||el.height!==h){el.width=w;el.height=h}
}
let engine=makeGL()||makeCPU(),displayedImage=null,viewLost=false;
cv.addEventListener('webglcontextlost',e=>{
 e.preventDefault();viewLost=true;finishFade();toast('正在恢复全景');
});
cv.addEventListener('webglcontextrestored',()=>{
 engine=makeGL();viewLost=false;
 if(displayedImage){engine.upload(displayedImage);requestDraw()}
 if($('#hint').textContent==='正在恢复全景')$('#hint').classList.remove('show');
});
const cache=new Map();
function photo(id,priority='high'){
 if(cache.has(id)){const p=cache.get(id);cache.delete(id);cache.set(id,p);return p}
 const task=new Promise((resolve,reject)=>{
  const img=new Image();let expired=false;
  const fail=()=>{expired=true;clearTimeout(deadline);if(cache.get(id)===task)cache.delete(id);reject(Error(id))};
  const deadline=setTimeout(()=>{fail();img.removeAttribute('src')},30000);
  img.onload=()=>{clearTimeout(deadline);if(!expired)resolve(img)};
  img.onerror=fail;
  img.fetchPriority=priority;img.decoding='async';img.src='assets/views/'+id+'.webp?v=51101';
 });
 cache.set(id,task);
 while(cache.size>5)cache.delete(cache.keys().next().value);
 return task;
}

function finishFade(){
 for(const c of all('.freeze')){c.getAnimations?.().forEach(a=>a.cancel());c.remove()}
}
async function visit(id,view,via){
 hideTip();const tag=++token;turnToken++;wanted={id,view,via};clearTimeout(saveTimer);togglePicker(false);
 const first=!here;
 if(large)toggleMap();
 const announce=message=>{$('#loader span').textContent=message};
 const display=()=>{if(tag!==token)return;$('#loader').hidden=false;announce('正在加载全景…');$('#retry').hidden=true;$('#loader i').hidden=false};
 $('#loader').hidden=true;$('#retry').hidden=true;
 const wait=setTimeout(display,first?0:350);
 const slow=setTimeout(()=>{if(tag===token)announce('有点慢，再等一下…')},6000);
 try{
  const img=await photo(id);
  if(tag!==token)return;
  const from=nodes[via]||here;let still;
  if(here&&!viewLost&&id!==here.id&&!reduced&&!hands.size&&typeof scene.animate==='function'){
   finishFade();engine.draw([]);
   still=document.createElement('canvas');still.width=cv.width;still.height=cv.height;still.className='freeze';
   still.getContext('2d').drawImage(cv,0,0);scene.append(still);
  }
  if(!viewLost)engine.upload(img);
  displayedImage=img;
  if(view){yaw=view.yaw;pitch=view.pitch;magnify=view.zoom??1}
  else if(from) {
   const angle=bearing(from,nodes[id]);yaw=angle;
   const next=links[id].filter(x=>x!==from.id).map(x=>bearing(nodes[id],nodes[x])).sort((a,b)=>Math.abs(wrap(a-angle))-Math.abs(wrap(b-angle)))[0];
   if(next!==undefined){
    const bend=wrap(next-angle);
    if(Math.abs(bend)<57)yaw=wrap(angle+(innerHeight>innerWidth ? .88 : .73)*bend);
    else if((links[id].length===2||id==='libcross')&&Math.abs(bend)<119)yaw=wrap(angle+(innerHeight>innerWidth ? .955 : .88)*bend);
   }
   pitch=clamp(pitch,-6,innerHeight>innerWidth?2:5);
   if(id==='i1')pitch=Math.min(pitch,nodes.i1.pitch);
  }
  here=nodes[id];$('#name').textContent=here.name;
  document.title=here.name+' · 云游 SHUPL';
  makeSteps();positionSteps();frameArrival(view);requestDraw();persist();$('#loader').hidden=true;
  if(still){
   const anim=still.animate([{opacity:1,transform:'scale(1)'},{opacity:0,transform:view?'scale(1)':quick?'scale(1.08)':'scale(1.14)'}],{duration:view?245:quick?195:295,easing:'ease-out'});
   anim.onfinish=anim.oncancel=()=>still.remove();
  }
  if(first&&!location.hash.startsWith('#i'))intro();
  prime(tag);
 }catch(err){
  if(tag!==token)return;
  finishFade();$('#loader').hidden=false;$('#retry').hidden=false;$('#loader i').hidden=true;
  announce(location.protocol==='file:'?'请从本地预览入口打开':'这张全景没加载出来');
  console.warn('panorama',id,err.message);
 }finally{clearTimeout(wait);clearTimeout(slow)}
}
$('#retry').onclick=()=>visit(wanted.id,wanted.view,wanted.via);
function intro(){
 try{if(sessionStorage.getItem('walk-tip'))return;sessionStorage.setItem('walk-tip','1')}catch(e){}
 if(here.id===net.start&&!large)toast('拖动画面看四周，点白箭头往前走',3400);
}
addEventListener('online',()=>{if(!$('#retry').hidden&&wanted)visit(wanted.id,wanted.view,wanted.via)});
function teleport(id){const t=nodes[id];if(large)toggleMap();visit(id,initialView(t))}
function face(a,p=0){
 finishFade();
 const t=++turnToken,y0=yaw,d=wrap(a-yaw),p0=pitch,start=performance.now();
 function tick(now){if(turnToken!==t)return;const x=reduced?1:clamp((now-start)/470,0,1),s=x*x*(3-2*x);
  yaw=wrap(y0+s*d);pitch=p0+(p-p0)*s;requestDraw();if(x<1)requestAnimationFrame(tick);
 }requestAnimationFrame(tick);
}
function ranked(back=false){
 return links[here.id].map(id=>({id,angle:bearing(here,nodes[id])})).sort((a,b)=>Math.abs(wrap(a.angle-yaw-(back?180:0)))-Math.abs(wrap(b.angle-yaw-(back?180:0))));
}
// The marker stays on the measured pavement immediately ahead. Only the
// landing panorama changes. Never skip a junction, staircase, or sharp bend.
const keepStops=new Set('g2 g9 g19 yong hc12 hc25 hc38 libsq lw1 e0 e1 e2 e6 d22 d23 d24 d25 d26 yard21 ball forest g8 hc10 hc27 mingB turnS faculty fcEast courtBridge lawEast mock bamboo'.split(' '));
const paceButton=$('#pace');
let quick=true;
try{quick=localStorage.getItem('shupl-pace')!=='slow'}catch(e){}
function planStep(first,start=here.id,fast=quick){
 let prev=start,id=first;
 const path=[start,first];
 let metres=dist(nodes[start],nodes[first]),curvature=0;
 while(fast&&links[id].length===2&&!keepStops.has(id)&&!id.startsWith('i')&&path.length<4){
  const next=links[id].find(k=>k!==prev);
  if(!next||path.includes(next))break;
  const a=nodes[prev],b=nodes[id],c=nodes[next];
  const angle=Math.abs(wrap(bearing(b,c)-bearing(a,b)));
  const length=metres+dist(b,c);
  if(angle>27||curvature+angle>38||length>22.55||Math.max(Math.abs(b.z-a.z),Math.abs(c.z-b.z))>.235)break;
  curvature+=angle;metres=length;prev=id;id=next;path.push(id);
 }
 return {id,prev,metres,path};
}
function go(first,back=false){
 if(!here||!links[here.id].includes(first))return;
 const t=planStep(first);
 return visit(t.id,back?{yaw,pitch,zoom:magnify}:null,t.prev);
}
function setPace(save=false){
 paceButton.textContent=quick?'快走':'慢走';
 paceButton.setAttribute('aria-pressed',String(quick));
 paceButton.title=quick?'当前快走，切换为慢走':'当前慢走，切换为快走';
 paceButton.setAttribute('aria-label',paceButton.title);
 if(!save)return;
 try{localStorage.setItem('shupl-pace',quick?'quick':'slow')}catch(e){}
 if(here){makeSteps();requestDraw();prime(token)}
 toast(quick?'快走 · 直路走远些，路口停一下':'慢走 · 每次只走一步');
}
paceButton.onclick=()=>{quick=!quick;setPace(true)};
setPace();
let primeTimer;
function prime(tag){
 clearTimeout(primeTimer);
 if(navigator.connection?.saveData||/2g/.test(navigator.connection?.effectiveType||''))return;
 primeTimer=setTimeout(()=>{
  if(tag!==token||!here||document.hidden)return;
  const targets=ranked().slice(0,2).map(v=>planStep(v.id));
  for(const t of targets)photo(t.id,'low').catch(()=>{});
 },quick?240:460);
}
// Directions are local, so both sides of the loop have meaningful names.
const signs=new Map();
for(const [chain,outbound,inbound] of [
 ['gate','往庸夫楼','往南门'],
 ['lwest0','往图书馆','回西广场'],['lw1','往正门','回西广场'],
 ['ln0','绕北面','往西广场'],['hc0','往图书馆','往庸夫楼'],['wc0','往西广场','往南门'],['ls0','沿南岸','往西广场'],
 ['n1','沿北岸','往崇文桥'],['s1','沿南岸','往崇文桥']
]){
 const route=lines.find(p=>p.includes(chain));
 route.slice(1).forEach((v,i)=>{const u=route[i];signs.set(u+'>'+v,outbound);signs.set(v+'>'+u,inbound)});
}
for(const [key,title] of Object.entries({
 'gate>g0':'进校门','g0>g1':'往入口','g1>g2':'进入南门','g2>g3':'进校门','g3>g4':'进校门',
 'g4>g5':'进校门','g5>g6':'往前走','g6>g7':'往前走','g7>g8':'过路口','g8>g9':'进梧桐道',
 'yong>yf0':'往操场','yf0>yong':'往南门','yf0>hc0':'往操场','hc0>yf0':'往庸夫楼',
 'hc10>hc11':'沿操场走','hc11>hc10':'往庸夫楼',
 'hc41>wc0':'往图书馆','wc0>wc1':'往前路口','wc1>wc2':'往图书馆','wc1>wc0':'往南门','wc2>wc1':'往过街口','hc41>hc40':'过桥','hc41>ls0':'走南岸','libsq>wc2':'往大草坪',
 'libcross>lw0':'往正门','lw0>lw1':'到台阶前','lw1>lw0':'回广场',
 'ln24>n6':'往崇文桥','n6>ln24':'绕北面','ls21>s6':'往崇文桥','s6>ls21':'走南岸'
}))signs.set(key,title);
// Station names refer to the next decision on each pavement.
for (const [chain,there,back] of [
 ['wc1 zebra','过街去草坪','回图书馆'],
 ['zebra lawn','去大草坪','过街回图书馆'],
 ['bank lawn','到大草坪','去河边'],
 ['lawn lsw1 rock lsw2 lsw3 lne','往 22 号楼','回大草坪'],
 ['lne spr1 spr2 spr3 spr4 spr5 spr6 r24','往 24 号楼','往大草坪'],
 ['r24 hw1 hw2 hw3 forest','往林荫道','往 24 号楼'],
 ['forest hw4 hw5 hw6 hw7 elm','沿林荫道','回林边'],
 ['r24 lnw1 lnw2 lnw3 d24','往 24 号楼','往东路口'],
 ['d24 lnw4 lnw5 lnw6 lnw7 lnw8 lnw9 lnw10 quad','往篮球场','往 24 号楼'],
 ['quad lnw11 lnw12 lnw13 lnw14 lnw15 lnw16 lnw17 lnw18 w20','往 20 号楼','往篮球场'],
 ['bank brk1 brk2 brk3 brk4 brk5 brk6 brk7 brk8 swl','沿河往西','往图书馆'],
 ['swl brk9 brk10 brk11 brk12 brk13 brk14 brk15 brk16 w19','往西路口','往大草坪'],
 ['lne aln1 aln2 aln3 aln4 d22','往 22 号楼','往草坪东侧'],
 ['d22 aln5 aln6 aln7 aln8 nwl','往西路口','往 22 号楼'],
 ['nwl aln9 aln10 aln11 aln12 court19','往 19 号楼','往大草坪'],
 ['court19 aln13 aln14 aln15 cedar','到西路口','往 19 号楼'],
 ['swl ash1 ash2 ash3 ash4 nwl','往 23 号楼','去河边'],
 ['nwl ash5 ash6 ash7 d23','往 23 号楼','往大草坪'],
 ['d23 ash8 ash9 quad','往篮球场','往 23 号楼'],
 ['quad hoop','往篮球场','往 23 号楼'],
 ['hoop ash10 ash11 d25','往 25 号楼','往篮球场'],
 ['d25 ash12 ash13 d21','往 21 号楼','往 25 号楼'],
 ['d21 ash14 ash15 d26','往 26 号楼','往 21 号楼'],
 ['d26 ash16 n26','去北路口','往 26 号楼'],
 ['hoop cup1 cup2 cup3 ball','往篮球场','回东路口'],
 ['ball cup4 halfcourt','沿场边走','往篮球场'],
 ['w19 elmw1 elmw2 elmw3 elmw4 cedar','往 19 号楼','去河边'],
 ['cedar elmw5 elmw6 elmw7 elmw8 elmw9 elmw10 w20','往 20 号楼','往 19 号楼'],
 ['w20 elmw11 elmw12 elmw13 elmw14 elmw15','往 21 号楼','往 20 号楼'],
 ['elmw15 pine1 p21','往 21 号楼','往 20 号楼'],
 ['p21 pine2 pine3 pine4 west21','绕到楼北','到西路口'],
 ['west21 pine5 pine6 pine7 pine8 pine9 back21','往 26 号楼','去西弯道'],
 ['back21 pine10 pine11 pine12 pine13 pine14 pine15 n26','往 26 号楼','往 21 号楼'],
 ['p21 lotw1 lotw2 lotw3 yard21','到 21 号楼','到西路口'],
 ['yard21 lotw4 lotw5 lotw6 lotw7 d21','去东路口','到 21 号楼'],
 ['g8 mwk1 mwk2 mwk3 mwk4 mwk5 mwk6 mindS mwk7 mwk8 turnS','往操场','回南门'],
 ['turnS mwk9 mwk10 mwk11 mwk12 mwk13 mwk14 mwk15 mwk16 mwk17 mwk18 mwk19 mingB','往明德楼 B 座','回操场南侧'],
 ['mingB mwk20 mwk21 mwk22 mwk23 mwk24 mwk25 mwk26 mwk27 mwk28 hc10','往北路口','往明德楼 B 座'],
 ['hc27 fc1 faculty','教工活动中心','回十字路口'],
 ['faculty fc2 fc3 fcEast','往教职餐厅','回正门'],
 ['fcEast fc4 fcEnd','往东侧','回教职餐厅'],
 ['e2 bm1 bm2 bm3 bamboo','往竹林','回明文苑'],
 ['e1 ce1 ce2 ce3 ce4 ce5 ce6 ce7 ce8 ce9 ce10 ce11 ce12 ce13 eastHead','沿湖往北','往崇文桥'],
 ['eastHead courtBridge','往明法苑','往南桥头'],
 ['courtBridge ce14 ce15 ce16 ce17 ce18 lawEast','沿校道走','往湖边'],
 ['lawEast ce19 ce20 ce21 ce22 ce23 mock','往模拟法庭','回明法苑'],
 ]){
 const path=chain.split(' ');
 path.slice(1).forEach((v,i)=>{const u=path[i];signs.set(u+'>'+v,there);signs.set(v+'>'+u,back)});
}
for (const [way, text] of Object.entries({"g8>g7": "往南门", "g8>g9": "往梧桐道", "g8>mwk1": "往操场", "hc10>hc9": "往庸夫楼", "hc10>hc11": "往图书馆", "hc10>mwk28": "往明德楼 B 座", "hc27>hc26": "往操场", "hc27>hc28": "往图书馆", "hc27>fc1": "往教工活动中心", "e1>e0": "往崇文桥", "e1>e2": "往明文苑", "e1>ce1": "往明法苑", "e2>e1": "往崇文桥", "e2>e3": "往中庭", "e2>bm1": "往竹林"})) signs.set(way,text);
const branchLabels={
 "wc1": {
  "wc0": "往南门",
  "wc2": "图书馆",
  "zebra": "大草坪"
 },
 "lawn": {
  "bank": "河边",
  "lsw1": "22 号楼",
  "zebra": "图书馆"
 },
 "lne": {
  "lsw3": "草坪",
  "spr1": "24 号楼",
  "aln1": "22 号楼"
 },
 "r24": {
  "spr6": "草坪",
  "hw1": "林荫道",
  "lnw1": "24 号楼"
 },
 "quad": {
  "lnw10": "24 号楼",
  "lnw11": "20 号楼",
  "ash9": "23 号楼",
  "hoop": "篮球场"
 },
 "w20": {
  "lnw18": "篮球场",
  "elmw10": "19 号楼",
  "elmw11": "21 号楼"
 },
 "swl": {
  "brk8": "图书馆",
  "brk9": "沿河西行",
  "ash1": "23 号楼"
 },
 "nwl": {
  "aln8": "22 号楼",
  "aln9": "19 号楼",
  "ash4": "河边",
  "ash5": "23 号楼"
 },
 "cedar": {
  "aln15": "19 号楼",
  "elmw4": "河边",
  "elmw5": "20 号楼"
 },
 "hoop": {
  "quad": "23 号楼",
  "ash10": "25 号楼",
  "cup1": "篮球场"
 },
 "d21": {
  "ash13": "25 号楼",
  "ash14": "26 号楼",
  "lotw7": "21 号楼"
 },
 "p21": {
  "pine1": "20 号楼",
  "pine2": "绕到楼北",
  "lotw1": "21 号楼"
 },
 "g8": {
  "g7": "南门",
  "g9": "梧桐道",
  "mwk1": "操场"
 },
 "hc10": {
  "hc9": "庸夫楼",
  "hc11": "图书馆",
  "mwk28": "明德楼 B 座"
 },
 "hc27": {
  "hc26": "操场",
  "hc28": "图书馆",
  "fc1": "教工活动中心"
 },
 "e1": {
  "e0": "崇文桥",
  "e2": "明文苑",
  "ce1": "明法苑"
 },
 "e2": {
  "e1": "崇文桥",
  "e3": "中庭",
  "bm1": "竹林"
 }
};

branchLabels.libsq={lwest0:'图书馆',wc2:'大草坪'};
const sidePaths={
 b3:[['去长椅','i1'],['柳树下','i3']],
 hc41:[['图书馆','wc0'],['沿湖','ls0']],
 libcross:[['正门','lw0'],['绕北侧','ln0']]
};

function label(id){
 const sign=signs.get(here.id+'>'+id);
 if(sign)return sign;
 const x=here.id;
 if(id==='i1')return x==='i2'?'回桥上':'去小岛';
 if(id==='i2')return '去长椅';
 if(id==='i3')return '去柳树下';
 if(id==='b3'&&x.startsWith('i'))return '回桥上';
 if(id[0]==='n'||id[0]==='s')return id[0]===x[0]&&id[1]<x[1]?'往崇文桥':(id[0]==='n'?'往北岸':'往南岸');
 if(id==='fork')return x.startsWith('b')?'往图书馆':'往桥头';
 return nodes[id].x>here.x?(id==='b0'?'上崇文桥':id==='e8'?'去看喷泉':'往明文苑'):(x.startsWith('e')?'往崇文桥':'往图书馆');
}
function walk(back=false){
 if(!here)return;
 const next=ranked(back)[0],delta=Math.abs(wrap(next.angle-yaw-(back?180:0)));
 if(!back&&links[here.id].length===1&&delta>80)return go(next.id);
 if(delta>80)return face(next.angle-(back?180:0));
 go(next.id,back);
}
// Surface samples in model metres [distance from the viewpoint, floor Z].
// Use the pavement on either side of steps, not the interpolated camera height.
const landings={
 'fork>n1':[5.6,0.132],
 'n1>fork':[4.4918,0.132],
 'n1>n2':[5.71313,0.132,-0.00107,-0.00027],
 'n2>n1':[5.88313,0.132],
 'n2>n3':[5.79844,0.132,0.00116,0.00041],
 'n3>n2':[5.6,0.132,3e-05,-0.00026],
 'n3>n4':[5.6,0.132,-0.00081,-0.00079],
 'n4>n3':[5.373,0.132,-0.00034,0.00074],
 'n4>n5':[5.88315,0.132,0.00038,-0.00058],
 'n5>n4':[5.6,0.132,-0.00021,0.00021],
 'n5>n6':[5.62807,0.132,-0.00092,0.0013],
 'n6>n5':[5.62807,0.132,-0.00094,0.00185],
 'fork>s1':[5.08747,0.132],
 's1>fork':[4.49247,0.132],
 's1>s2':[5.79829,0.132,-0.00068,0.00177],
 's2>s1':[5.79829,0.132,0.00046,0.00046],
 's2>s3':[5.45874,0.132,0.00067,-0.00029],
 's3>s2':[5.45874,0.132,0.00159,0.00139],
 's3>s4':[5.62749,0.132,0.00126,0.00105],
 's4>s3':[5.96749,0.132,0.00087,-0.00128],
 's4>s5':[5.5432,0.132,0.00069,-0.0008],
 's5>s4':[5.7982,0.132,0.00048,0.00029],
 's5>s6':[5.54294,0.132,0.00076,3e-05],
 's6>s5':[5.71294,0.132,0.00048,-0.00015],
 'fork>b0':[5.48,0.045],
 'b0>fork':[4.375,0.045],
 'b0>b1':[5.6,0.045],
 'b1>b0':[5.735,0.045],
 'b1>b2':[5.5718,0.045],
 'b2>b1':[5.5718,0.045],
 'b2>b3':[5.1467,0.045],
 'b3>b2':[5.1467,0.045],
 'b3>b4':[5.32692,0.045],
 'b4>b3':[5.6,0.045],
 'b4>b5':[6.415,0.045],
 'b5>b4':[5.31,0.045],
 'b5>b6':[5.6,0.045],
 'b6>b5':[5.055,0.045],
 'b6>b7':[5.905,0.045],
 'b7>b6':[5.82,0.045],
 'b7>b8':[5.6,0.096,-0.00017,0.0],
 'b8>b7':[5.565,0.045],
 'b8>e0':[4.715,0.098],
 'e0>b8':[5.6,0.098],
 'e0>e1':[5.735,0.13279,-0.0045,-2e-05],
 'e1>e0':[3.695,0.14216,-0.0045,0.0],
 'e1>e2':[5.395,0.063,-0.00921,0.00239],
 'e2>e1':[5.735,0.063,-0.00867,0.00225],
 'e2>e3':[5.6,0.07375],
 'e3>e2':[5.6,0.07684,-0.00376,-0.0],
 'e3>e4':[5.6,0.07375,0.0,0.00025],
 'e4>e3':[5.6,0.07375,0.0,0.00025],
 'e4>e5':[5.6,0.08033,0.00173,-0.0],
 'e5>e4':[5.6,0.07375,0.00206,0.00018],
 'e5>e6':[5.6,0.07884],
 'e6>e5':[5.6,0.08118],
 'e6>e7':[5.6,0.07884],
 'e7>e6':[5.6,0.0804,-0.00142,0.0002],
 'e7>e8':[5.6,0.0804,-0.00032,0.0],
 'e8>e7':[5.6,0.0804],
 'b3>i1':[3.52103,-0.29151,-0.01294,-0.00051],
 'i1>b3':[4.296,0.045],
 'i1>i2':[2.9261,-0.305],
 'i2>i1':[2.9161,-0.2791,-0.0,-0.06374],
 'b3>i3':[3.66124,-0.29132,-0.01122,-0.03035],
 'i3>b3':[4.85124,0.045],
 'gate>g0':[5.6,0.053],
 'g0>gate':[5.6,0.053],
 'g0>g1':[5.48,0.053],
 'g1>g0':[5.6,0.053],
 'g1>g2':[3.9048,0.056],
 'g2>g1':[4.2548,0.056],
 'g2>g3':[3.9873,0.081],
 'g3>g2':[3.38227,0.081],
 'g3>g4':[5.6,0.081],
 'g4>g3':[5.6,0.081],
 'g4>g5':[5.6,0.07],
 'g5>g4':[5.6,0.07],
 'g5>g6':[5.6,0.07],
 'g6>g5':[5.6,0.07],
 'g6>g7':[4.9174,0.06682,-0.0,-0.00355],
 'g7>g6':[4.9174,0.06868,-0.0,-0.00164],
 'g7>g8':[4.885,0.069,0.0,0.0107],
 'g8>g7':[5.14,0.069,-0.0,-0.01053],
 'g8>g9':[5.5649,0.04781,0.0,-0.00523],
 'g9>g8':[5.5649,0.05602,-0.00024,-0.00527],
 'g9>g10':[5.6,0.046],
 'g10>g9':[5.6,0.046],
 'g10>g11':[5.6,0.046],
 'g11>g10':[5.6,0.046],
 'g11>g12':[5.6,0.046],
 'g12>g11':[5.6,0.046],
 'g12>g13':[5.6,0.046],
 'g13>g12':[5.6,0.046],
 'g13>g14':[5.6,0.046],
 'g14>g13':[5.6,0.046],
 'g14>g15':[5.6,0.046],
 'g15>g14':[5.6,0.046],
 'g15>g16':[5.6,0.046],
 'g16>g15':[5.6,0.046],
 'g16>g17':[5.6,0.046],
 'g17>g16':[5.6,0.046],
 'g17>g18':[5.6,0.046],
 'g18>g17':[5.6,0.046],
 'g18>g19':[5.6,0.046],
 'g19>g18':[5.6,0.046],
 'g19>g20':[5.6,0.046],
 'g20>g19':[5.6,0.046],
 'g20>g21':[5.6,0.046],
 'g21>g20':[5.6,0.046],
 'g21>g22':[5.6,0.046],
 'g22>g21':[5.6,0.046],
 'g22>g23':[5.6,0.046],
 'g23>g22':[5.6,0.046],
 'g23>g24':[5.6,0.046],
 'g24>g23':[5.6,0.046],
 'g24>g25':[5.6,0.046],
 'g25>g24':[5.6,0.046],
 'g25>g26':[5.6,0.046],
 'g26>g25':[5.6,0.046],
 'g26>g27':[5.6,0.046],
 'g27>g26':[5.6,0.046],
 'g27>yong':[5.6,0.046],
 'yong>g27':[5.6,0.046],
 'libsq>lwest0':[5.6,0.031],
 'lwest0>libsq':[5.6,0.031],
 'lwest0>lwest1':[5.6,0.031],
 'lwest1>lwest0':[5.6,0.031],
 'lwest1>lwest2':[5.6,0.031],
 'lwest2>lwest1':[5.6,0.031],
 'lwest2>libcross':[5.6,0.031],
 'libcross>lwest2':[5.6,0.031],
 'libcross>lw0':[5.6,0.031],
 'lw0>libcross':[5.6,0.031],
 'lw0>lw1':[5.6,0.031],
 'lw1>lw0':[5.6,0.031],
 'libcross>ln0':[5.6,0.031],
 'ln0>libcross':[5.6,0.031],
 'ln0>ln1':[5.6,0.031],
 'ln1>ln0':[5.6,0.031],
 'ln1>ln2':[5.6,0.085],
 'ln2>ln1':[5.6,0.085,-0.0,0.00511],
 'ln2>ln3':[5.6,0.085],
 'ln3>ln2':[5.6,0.085],
 'ln3>ln4':[5.6,0.1231],
 'ln4>ln3':[5.6,0.1231],
 'ln4>ln5':[5.6,0.1231],
 'ln5>ln4':[5.6,0.1231],
 'ln5>ln6':[5.6,0.1231,-0.00032,-0.00023],
 'ln6>ln5':[5.6,0.1231],
 'ln6>ln7':[5.6,0.1231,0.00073,-0.00014],
 'ln7>ln6':[5.6,0.1231],
 'ln7>ln8':[5.6,0.1225],
 'ln8>ln7':[5.6,0.1225],
 'ln8>ln9':[5.6,0.1225],
 'ln9>ln8':[5.6,0.1225],
 'ln9>ln10':[5.6,0.1225],
 'ln10>ln9':[5.6,0.1225],
 'ln10>ln11':[5.6,0.1225],
 'ln11>ln10':[5.6,0.1225],
 'ln11>ln12':[5.6,0.1225],
 'ln12>ln11':[5.6,0.1225],
 'ln12>ln13':[5.6,0.1225],
 'ln13>ln12':[5.6,0.1225],
 'ln13>ln14':[5.3612,0.1225],
 'ln14>ln13':[5.3612,0.1225],
 'ln14>ln15':[5.3576,0.12239,-0.00012,0.00015],
 'ln15>ln14':[5.3576,0.1225],
 'ln15>ln16':[5.6,0.1195,-0.0,0.00051],
 'ln16>ln15':[5.6,0.12131,-0.00016,0.00043],
 'ln16>ln17':[5.6,0.11524,0.0,0.00051],
 'ln17>ln16':[5.6,0.11663,0.0,0.00051],
 'ln17>ln18':[5.6,0.11117,-0.00015,0.00047],
 'ln18>ln17':[5.6,0.11251,-1e-05,0.00042],
 'ln18>ln19':[5.6,0.10638,-0.00035,0.00092],
 'ln19>ln18':[5.6,0.10581,-0.0004,0.00036],
 'ln19>ln20':[5.6,0.13388,0.00054,-0.00354],
 'ln20>ln19':[5.6,0.12198,-0.00249,-0.00421],
 'ln20>ln21':[5.6,0.16031,0.00268,-0.00459],
 'ln21>ln20':[5.6,0.15347,0.00054,-0.00354],
 'ln21>ln22':[5.6,0.1777],
 'ln22>ln21':[5.6,0.1777,0.00016,-0.00148],
 'ln22>ln23':[5.6,0.1753],
 'ln23>ln22':[5.6,0.1753],
 'ln23>ln24':[5.6,0.15],
 'ln24>ln23':[5.6,0.15],
 'ln24>n6':[5.905,0.13781,-0.00078,-0.00188],
 'n6>ln24':[5.055,0.1376,-0.00078,-0.00188],
 'yong>yf0':[5.6,0.063],
 'yf0>yong':[5.6,0.05426,0.0,0.00472],
 'yf0>hc0':[5.6,0.063],
 'hc0>yf0':[5.6,0.063],
 'hc0>hc1':[5.6,0.06357,0.00017,-0.0],
 'hc1>hc0':[5.6,0.06317,0.00017,-0.0],
 'hc1>hc2':[5.6,0.063],
 'hc2>hc1':[5.6,0.063],
 'hc2>hc3':[5.6,0.063],
 'hc3>hc2':[5.6,0.063],
 'hc3>hc4':[4.275,0.063],
 'hc4>hc3':[4.275,0.063],
 'hc4>hc5':[3.255,0.067,-0.00156,0.00049],
 'hc5>hc4':[3.255,0.067,0.0024,0.00032],
 'hc5>hc6':[5.255,0.067,-0.00139,0.00011],
 'hc6>hc5':[5.255,0.063],
 'hc6>hc7':[5.6,0.063,-0.0008,0.0],
 'hc7>hc6':[5.6,0.063,0.00051,-0.0],
 'hc7>hc8':[5.6,0.063],
 'hc8>hc7':[5.6,0.063,-0.00051,0.0],
 'hc8>hc9':[5.6,0.067,-0.0008,0.0],
 'hc9>hc8':[5.6,0.063],
 'hc9>hc10':[5.6,0.063],
 'hc10>hc9':[5.6,0.063,0.0008,0.0],
 'hc10>hc11':[5.6,0.07377,0.0,0.01496],
 'hc11>hc10':[5.6,0.063],
 'hc11>hc12':[5.2555,0.07483,-0.01802,6e-05],
 'hc12>hc11':[5.2555,0.08187,-0.013,2e-05],
 'hc12>hc13':[3.9501,0.069,0.00863,0.0],
 'hc13>hc12':[3.9501,0.063,-0.01364,4e-05],
 'hc13>hc14':[4.4251,0.06991,0.01268,-3e-05],
 'hc14>hc13':[4.33009,0.069,-0.01104,0.0],
 'hc14>hc15':[5.6,0.117],
 'hc15>hc14':[5.6,0.08533,0.00236,0.02608],
 'hc15>hc16':[5.6,0.117],
 'hc16>hc15':[5.6,0.117],
 'hc16>hc17':[5.6,0.117],
 'hc17>hc16':[5.6,0.117],
 'hc17>hc18':[5.6,0.117],
 'hc18>hc17':[5.6,0.117],
 'hc18>hc19':[5.6,0.117],
 'hc19>hc18':[5.6,0.117],
 'hc19>hc20':[5.6,0.117],
 'hc20>hc19':[5.6,0.117],
 'hc20>hc21':[5.6,0.117],
 'hc21>hc20':[5.6,0.117],
 'hc21>hc22':[5.6,0.076,0.00197,0.0],
 'hc22>hc21':[5.6,0.117],
 'hc22>hc23':[3.15878,0.10523,0.02959,-0.02236,1.766193,2.61886],
 'hc23>hc22':[3.85174,0.076,2e-05,0.0,-0.485501,-3.821019],
 'hc23>hc24':[4.06238,0.063,0.0,0.0,1.93,3.574641],
 'hc24>hc23':[3.74538,0.076,0.0,0.0,-2.360215,-2.90813],
 'hc24>hc25':[3.775,0.069,0.0,-0.01391],
 'hc25>hc24':[3.775,0.08908,0.0272,-0.0387],
 'hc25>hc26':[4.02,0.063,0.0,0.00786],
 'hc26>hc25':[4.02,0.063,-0.0,-0.01032],
 'hc26>hc27':[4.42235,0.10545,0.02806,0.01978,-0.641317,4.375606],
 'hc27>hc26':[4.49999,0.063,0.0,0.01062,0.01,-4.499982],
 'hc27>hc28':[4.49365,0.11135,0.00717,0.01276,-1.856427,4.092258],
 'hc28>hc27':[4.45859,0.063,0.0,0.01127,0.338,-4.445762],
 'hc28>hc29':[3.7468,0.11384,0.00144,0.01308],
 'hc29>hc28':[3.7468,0.10432,0.0272,0.0209],
 'hc29>hc30':[5.6,0.117],
 'hc30>hc29':[5.6,0.117],
 'hc30>hc31':[5.6,0.117],
 'hc31>hc30':[5.6,0.117],
 'hc31>hc32':[5.6,0.117],
 'hc32>hc31':[5.6,0.117],
 'hc32>hc33':[5.6,0.117],
 'hc33>hc32':[5.6,0.117],
 'hc33>hc34':[5.6,0.117],
 'hc34>hc33':[5.6,0.117],
 'hc34>hc35':[5.225,0.117],
 'hc35>hc34':[5.6,0.117],
 'hc35>hc36':[5.6,0.117],
 'hc36>hc35':[5.6,0.117],
 'hc36>hc37':[5.31,0.12],
 'hc37>hc36':[5.395,0.12],
 'hc37>hc38':[5.6,0.272],
 'hc38>hc37':[5.6,0.272,-0.00443,-0.00089],
 'hc38>hc39':[5.31,0.272],
 'hc39>hc38':[5.6,0.272,0.0,-0.00171],
 'hc39>hc40':[5.6,0.21645,9e-05,-0.0485],
 'hc40>hc39':[5.6,0.272,-0.00354,0.00147],
 'hc40>hc41':[2.895,0.08785,-0.00235,-0.02435],
 'hc41>hc40':[2.895,0.117],
 'hc41>wc0':[5.6,0.063,0.00015,0.00073],
 'wc0>hc41':[5.6,0.0638,9e-05,0.00046],
 'wc0>wc1':[5.6,0.031],
 'wc1>wc0':[5.6,0.06095,-0.00348,-0.01922],
 'wc1>wc2':[5.6,0.031],
 'wc2>wc1':[5.6,0.031],
 'wc2>libsq':[5.076,0.031],
 'libsq>wc2':[5.076,0.031],
 'hc41>ls0':[5.14,0.117],
 'ls0>hc41':[5.48,0.117],
 'ls0>ls1':[5.6,0.117],
 'ls1>ls0':[5.6,0.117],
 'ls1>ls2':[5.6,0.117],
 'ls2>ls1':[5.6,0.117],
 'ls2>ls3':[4.43462,0.117,0.0,0.0,4.110649,-1.663849],
 'ls3>ls2':[4.49996,0.117,0.0,0.0,-4.341289,1.184406],
 'ls3>ls4':[5.6,0.117],
 'ls4>ls3':[5.6,0.117],
 'ls4>ls5':[5.6,0.117],
 'ls5>ls4':[5.6,0.117],
 'ls5>ls6':[5.6,0.063],
 'ls6>ls5':[4.035,0.063],
 'ls6>ls7':[5.6,0.063],
 'ls7>ls6':[5.6,0.063],
 'ls7>ls8':[5.6,0.063],
 'ls8>ls7':[5.6,0.063],
 'ls8>ls9':[5.6,0.063],
 'ls9>ls8':[5.6,0.063,0.00032,0.00166],
 'ls9>ls10':[5.6,0.063],
 'ls10>ls9':[5.6,0.063],
 'ls10>ls11':[5.6,0.063],
 'ls11>ls10':[5.6,0.063],
 'ls11>ls12':[5.1043,0.063],
 'ls12>ls11':[5.1043,0.063],
 'ls12>ls13':[5.6,0.063],
 'ls13>ls12':[5.6,0.063],
 'ls13>ls14':[5.6,0.063],
 'ls14>ls13':[5.6,0.063],
 'ls14>ls15':[5.6,0.063],
 'ls15>ls14':[5.6,0.063],
 'ls15>ls16':[5.6,0.063],
 'ls16>ls15':[5.6,0.063],
 'ls16>ls17':[5.6,0.063],
 'ls17>ls16':[5.6,0.063],
 'ls17>ls18':[5.6,0.07787,0.00876,0.00873],
 'ls18>ls17':[5.6,0.08388,0.00876,0.00873],
 'ls18>ls19':[5.6,0.15539,0.00161,0.00231],
 'ls19>ls18':[5.6,0.13765,0.00262,0.00364],
 'ls19>ls20':[5.6,0.117],
 'ls20>ls19':[5.6,0.14181,-0.00746,0.00532],
 'ls20>ls21':[5.0764,0.117],
 'ls21>ls20':[5.0764,0.117],
 'ls21>s6':[5.225,0.13073,0.00303,0.00079],
 's6>ls21':[5.6,0.12015,0.00329,0.00033],
 'wc1>zebra':[5.6,0.10495,-0.03431,-0.0],
 'zebra>wc1':[5.6,0.031],
 'zebra>lawn':[4.29,0.069,-0.01045,-0.0],
 'lawn>zebra':[5.65,0.069,0.00993,-0.0],
 'bank>lawn':[5.6,0.09972,-0.02827,0.00011],
 'lawn>bank':[5.6,0.09972,-0.02827,0.00011],
 'lawn>lsw1':[5.6,0.117],
 'lsw1>lawn':[5.6,0.117],
 'lsw1>rock':[5.6,0.117],
 'rock>lsw1':[5.6,0.117],
 'rock>lsw2':[5.6,0.117],
 'lsw2>rock':[5.6,0.117],
 'lsw2>lsw3':[5.6,0.117],
 'lsw3>lsw2':[5.6,0.117],
 'lsw3>lne':[5.6,0.11355,-0.00358,-0.00822],
 'lne>lsw3':[5.6,0.11674,-3e-05,-0.00144],
 'lne>spr1':[5.6,0.11659,-0.00142,0.00282],
 'spr1>lne':[5.6,0.1154,-0.00449,0.0066],
 'spr1>spr2':[5.6,0.117],
 'spr2>spr1':[5.6,0.117],
 'spr2>spr3':[5.6,0.117],
 'spr3>spr2':[5.6,0.117],
 'spr3>spr4':[5.6,0.117],
 'spr4>spr3':[5.6,0.117],
 'spr4>spr5':[5.6,0.117],
 'spr5>spr4':[5.6,0.117],
 'spr5>spr6':[5.6,0.117],
 'spr6>spr5':[5.6,0.117],
 'spr6>r24':[5.6,0.08957,-0.02827,-0.00028],
 'r24>spr6':[5.6,0.08996,-0.02827,-0.00028],
 'r24>hw1':[5.395,0.0679,0.00832,0.00126],
 'hw1>r24':[5.6,0.0679],
 'hw1>hw2':[5.6,0.117],
 'hw2>hw1':[5.6,0.117],
 'hw2>hw3':[5.6,0.117],
 'hw3>hw2':[5.6,0.117],
 'hw3>forest':[5.6,0.117],
 'forest>hw3':[5.6,0.117],
 'forest>hw4':[5.6,0.117],
 'hw4>forest':[5.6,0.117],
 'hw4>hw5':[5.6,0.117],
 'hw5>hw4':[5.6,0.117],
 'hw5>hw6':[5.6,0.117],
 'hw6>hw5':[5.6,0.117],
 'hw6>hw7':[5.6,0.117],
 'hw7>hw6':[5.6,0.117],
 'hw7>elm':[5.6,0.117],
 'elm>hw7':[5.6,0.117],
 'r24>lnw1':[5.6,0.117],
 'lnw1>r24':[5.6,0.117],
 'lnw1>lnw2':[5.6,0.117],
 'lnw2>lnw1':[5.6,0.117],
 'lnw2>lnw3':[5.6,0.117],
 'lnw3>lnw2':[5.6,0.117],
 'lnw3>d24':[5.6,0.117],
 'd24>lnw3':[5.6,0.117],
 'd24>lnw4':[5.6,0.117],
 'lnw4>d24':[5.6,0.117],
 'lnw4>lnw5':[5.6,0.117],
 'lnw5>lnw4':[5.6,0.117],
 'lnw5>lnw6':[5.6,0.117],
 'lnw6>lnw5':[5.6,0.117],
 'lnw6>lnw7':[5.6,0.117],
 'lnw7>lnw6':[5.6,0.117],
 'lnw7>lnw8':[5.6,0.117],
 'lnw8>lnw7':[5.6,0.117],
 'lnw8>lnw9':[5.6,0.117],
 'lnw9>lnw8':[5.6,0.117],
 'lnw9>lnw10':[5.6,0.117],
 'lnw10>lnw9':[5.6,0.117],
 'lnw10>quad':[5.6,0.117],
 'quad>lnw10':[5.6,0.117],
 'quad>lnw11':[5.6,0.117],
 'lnw11>quad':[5.6,0.117],
 'lnw11>lnw12':[5.6,0.117],
 'lnw12>lnw11':[5.6,0.117],
 'lnw12>lnw13':[5.6,0.117],
 'lnw13>lnw12':[5.6,0.117],
 'lnw13>lnw14':[5.6,0.117],
 'lnw14>lnw13':[5.6,0.117],
 'lnw14>lnw15':[5.6,0.117],
 'lnw15>lnw14':[5.6,0.117],
 'lnw15>lnw16':[5.6,0.117],
 'lnw16>lnw15':[5.6,0.117],
 'lnw16>lnw17':[5.6,0.117],
 'lnw17>lnw16':[5.6,0.117],
 'lnw17>lnw18':[5.6,0.117],
 'lnw18>lnw17':[5.6,0.117],
 'lnw18>w20':[5.6,0.11368,0.01406,0.00239],
 'w20>lnw18':[5.6,0.117],
 'bank>brk1':[5.6,0.117],
 'brk1>bank':[5.6,0.117],
 'brk1>brk2':[5.6,0.117],
 'brk2>brk1':[5.6,0.117],
 'brk2>brk3':[5.6,0.117],
 'brk3>brk2':[5.6,0.117],
 'brk3>brk4':[5.6,0.117],
 'brk4>brk3':[5.6,0.117],
 'brk4>brk5':[5.6,0.117],
 'brk5>brk4':[5.6,0.117],
 'brk5>brk6':[5.6,0.117],
 'brk6>brk5':[5.6,0.117],
 'brk6>brk7':[5.6,0.117],
 'brk7>brk6':[5.6,0.117],
 'brk7>brk8':[5.6,0.117],
 'brk8>brk7':[5.6,0.117],
 'brk8>swl':[5.6,0.117],
 'swl>brk8':[5.6,0.117],
 'swl>brk9':[5.6,0.117],
 'brk9>swl':[5.6,0.117],
 'brk9>brk10':[5.6,0.117],
 'brk10>brk9':[5.6,0.117],
 'brk10>brk11':[5.6,0.117],
 'brk11>brk10':[5.6,0.117],
 'brk11>brk12':[5.6,0.117],
 'brk12>brk11':[5.6,0.117],
 'brk12>brk13':[5.6,0.117],
 'brk13>brk12':[5.6,0.117],
 'brk13>brk14':[5.6,0.117],
 'brk14>brk13':[5.6,0.117],
 'brk14>brk15':[5.6,0.117],
 'brk15>brk14':[5.6,0.117],
 'brk15>brk16':[5.6,0.117],
 'brk16>brk15':[5.6,0.117],
 'brk16>w19':[5.6,0.117],
 'w19>brk16':[5.6,0.117],
 'lne>aln1':[5.6,0.1523,0.00124,0.00025],
 'aln1>lne':[5.6,0.1523,-0.00124,-0.00025],
 'aln1>aln2':[5.6,0.1523,0.00124,0.00025],
 'aln2>aln1':[5.6,0.1523,-0.00124,-0.00025],
 'aln2>aln3':[5.6,0.1523,0.00059,0.00012],
 'aln3>aln2':[6.245,0.1523],
 'aln3>aln4':[5.6,0.1523],
 'aln4>aln3':[5.6,0.157,-0.00057,-0.00025],
 'aln4>d22':[5.6,0.1523],
 'd22>aln4':[5.6,0.157,4e-05,-0.00025],
 'd22>aln5':[5.6,0.1523],
 'aln5>d22':[4.97,0.1523],
 'aln5>aln6':[5.6,0.1523],
 'aln6>aln5':[5.6,0.1523,0.00093,0.00012],
 'aln6>aln7':[5.6,0.1523],
 'aln7>aln6':[5.6,0.1523],
 'aln7>aln8':[5.6,0.1523],
 'aln8>aln7':[5.6,0.1523],
 'aln8>nwl':[5.6,0.15224],
 'nwl>aln8':[5.6,0.15224],
 'nwl>aln9':[5.6,0.15224],
 'aln9>nwl':[5.6,0.15224],
 'aln9>aln10':[5.6,0.15224],
 'aln10>aln9':[5.6,0.15224],
 'aln10>aln11':[5.6,0.15224],
 'aln11>aln10':[5.6,0.15224],
 'aln11>aln12':[5.6,0.15224],
 'aln12>aln11':[5.6,0.15224],
 'aln12>court19':[5.6,0.15224],
 'court19>aln12':[5.6,0.15224],
 'court19>aln13':[5.6,0.15224],
 'aln13>court19':[5.6,0.15224],
 'aln13>aln14':[5.6,0.15224],
 'aln14>aln13':[5.6,0.15224],
 'aln14>aln15':[5.6,0.15224],
 'aln15>aln14':[5.6,0.15224],
 'aln15>cedar':[5.6,0.15099,0.00845,0.00155],
 'cedar>aln15':[5.6,0.15224],
 'swl>ash1':[5.6,0.117],
 'ash1>swl':[5.6,0.117],
 'ash1>ash2':[5.6,0.117],
 'ash2>ash1':[5.6,0.117],
 'ash2>ash3':[5.6,0.117],
 'ash3>ash2':[5.6,0.117],
 'ash3>ash4':[5.6,0.117],
 'ash4>ash3':[5.6,0.117],
 'ash4>nwl':[5.6,0.11832,-0.00269,0.01056],
 'nwl>ash4':[5.6,0.117,-0.00017,0.00047],
 'nwl>ash5':[5.6,0.117,7e-05,-0.00074],
 'ash5>nwl':[5.6,0.14578,0.00347,-0.01783],
 'ash5>ash6':[5.6,0.117],
 'ash6>ash5':[5.6,0.117],
 'ash6>ash7':[5.6,0.117],
 'ash7>ash6':[5.6,0.117],
 'ash7>d23':[5.6,0.117],
 'd23>ash7':[5.6,0.117],
 'd23>ash8':[5.6,0.117],
 'ash8>d23':[5.6,0.117],
 'ash8>ash9':[5.6,0.117],
 'ash9>ash8':[5.6,0.117],
 'ash9>quad':[5.6,0.117],
 'quad>ash9':[5.6,0.117],
 'quad>hoop':[5.6,0.117],
 'hoop>quad':[5.6,0.117],
 'hoop>ash10':[5.6,0.117],
 'ash10>hoop':[5.6,0.117],
 'ash10>ash11':[5.6,0.117],
 'ash11>ash10':[5.6,0.117],
 'ash11>d25':[5.6,0.117],
 'd25>ash11':[5.6,0.117],
 'd25>ash12':[5.6,0.117],
 'ash12>d25':[5.6,0.117],
 'ash12>ash13':[5.6,0.117],
 'ash13>ash12':[5.6,0.117],
 'ash13>d21':[5.6,0.117],
 'd21>ash13':[5.6,0.117],
 'd21>ash14':[5.6,0.117],
 'ash14>d21':[5.6,0.117],
 'ash14>ash15':[5.6,0.117],
 'ash15>ash14':[5.6,0.117],
 'ash15>d26':[5.6,0.117],
 'd26>ash15':[5.6,0.117],
 'd26>ash16':[5.6,0.117],
 'ash16>d26':[5.6,0.117],
 'ash16>n26':[5.6,0.117],
 'n26>ash16':[5.6,0.117],
 'hoop>cup1':[5.3153,0.107],
 'cup1>hoop':[5.3153,0.117],
 'cup1>cup2':[5.3153,0.107],
 'cup2>cup1':[5.3153,0.107],
 'cup2>cup3':[5.6,0.107],
 'cup3>cup2':[5.6,0.107],
 'cup3>ball':[5.6,0.107],
 'ball>cup3':[5.6,0.107],
 'ball>cup4':[5.6,0.107],
 'cup4>ball':[5.6,0.107],
 'cup4>halfcourt':[5.6,0.107],
 'halfcourt>cup4':[5.6,0.107],
 'w19>elmw1':[5.6,0.08623,0.02132,0.00446],
 'elmw1>w19':[5.6,0.08596,0.02132,0.00446],
 'elmw1>elmw2':[5.6,0.117],
 'elmw2>elmw1':[5.6,0.117],
 'elmw2>elmw3':[5.6,0.117],
 'elmw3>elmw2':[5.6,0.117],
 'elmw3>elmw4':[5.6,0.117],
 'elmw4>elmw3':[5.6,0.117],
 'elmw4>cedar':[5.6,0.10044,0.01543,-0.01336],
 'cedar>elmw4':[5.6,0.117,0.00026,-0.00152],
 'cedar>elmw5':[5.6,0.117,-4e-05,0.00048],
 'elmw5>cedar':[5.6,0.09007,0.01677,0.01778],
 'elmw5>elmw6':[5.6,0.117],
 'elmw6>elmw5':[5.6,0.117],
 'elmw6>elmw7':[5.6,0.117],
 'elmw7>elmw6':[5.6,0.117],
 'elmw7>elmw8':[5.6,0.117],
 'elmw8>elmw7':[5.6,0.117],
 'elmw8>elmw9':[5.6,0.117],
 'elmw9>elmw8':[5.6,0.117],
 'elmw9>elmw10':[5.6,0.117],
 'elmw10>elmw9':[5.6,0.117],
 'elmw10>w20':[5.6,0.09058,0.02132,0.00446],
 'w20>elmw10':[5.6,0.09034,0.02132,0.00446],
 'w20>elmw11':[5.6,0.09111,0.02131,0.00446],
 'elmw11>w20':[5.6,0.09105,0.02132,0.00446],
 'elmw11>elmw12':[5.6,0.117],
 'elmw12>elmw11':[5.6,0.117],
 'elmw12>elmw13':[5.6,0.117],
 'elmw13>elmw12':[5.6,0.117],
 'elmw13>elmw14':[5.6,0.117],
 'elmw14>elmw13':[5.6,0.117],
 'elmw14>elmw15':[5.6,0.117],
 'elmw15>elmw14':[5.6,0.117],
 'elmw15>pine1':[5.6,0.117],
 'pine1>elmw15':[5.6,0.117],
 'pine1>p21':[5.6,0.07309,0.0092,-0.00662],
 'p21>pine1':[5.6,0.117],
 'p21>pine2':[5.6,0.10873,-0.00249,0.02335],
 'pine2>p21':[5.6,0.07248,0.00871,0.0014],
 'pine2>pine3':[5.6,0.117],
 'pine3>pine2':[5.6,0.117],
 'pine3>pine4':[5.6,0.117],
 'pine4>pine3':[5.6,0.117],
 'pine4>west21':[5.6,0.117],
 'west21>pine4':[5.6,0.117],
 'west21>pine5':[3.5926,0.117],
 'pine5>west21':[3.5926,0.117],
 'pine5>pine6':[3.611,0.117],
 'pine6>pine5':[3.611,0.117],
 'pine6>pine7':[5.6,0.117],
 'pine7>pine6':[5.6,0.117],
 'pine7>pine8':[5.6,0.117],
 'pine8>pine7':[5.6,0.117],
 'pine8>pine9':[5.6,0.117],
 'pine9>pine8':[5.6,0.117],
 'pine9>back21':[5.6,0.117],
 'back21>pine9':[5.6,0.117],
 'back21>pine10':[5.6,0.117],
 'pine10>back21':[5.6,0.117],
 'pine10>pine11':[5.6,0.117],
 'pine11>pine10':[5.6,0.117],
 'pine11>pine12':[5.6,0.117],
 'pine12>pine11':[5.6,0.117],
 'pine12>pine13':[5.6,0.117],
 'pine13>pine12':[5.6,0.117],
 'pine13>pine14':[5.4375,0.117],
 'pine14>pine13':[5.4375,0.117],
 'pine14>pine15':[4.4183,0.117,-0.00022,0.0],
 'pine15>pine14':[4.4183,0.117],
 'pine15>n26':[5.286,0.117],
 'n26>pine15':[5.286,0.11314,-0.01504,-0.00929],
 'p21>lotw1':[5.6,0.0925],
 'lotw1>p21':[5.6,0.093],
 'lotw1>lotw2':[5.6,0.0925],
 'lotw2>lotw1':[5.6,0.0925],
 'lotw2>lotw3':[5.6,0.0925],
 'lotw3>lotw2':[5.6,0.0925],
 'lotw3>yard21':[5.6,0.0925],
 'yard21>lotw3':[5.6,0.0925],
 'yard21>lotw4':[5.6,0.0925],
 'lotw4>yard21':[5.6,0.0925],
 'lotw4>lotw5':[5.6,0.09338,0.00071,-0.00125],
 'lotw5>lotw4':[5.6,0.0925],
 'lotw5>lotw6':[5.6,0.0925],
 'lotw6>lotw5':[5.6,0.0925],
 'lotw6>lotw7':[5.6,0.0925,0.00111,0.00021],
 'lotw7>lotw6':[5.6,0.0925],
 'lotw7>d21':[5.6,0.117],
 'd21>lotw7':[5.6,0.117,0.00017,5e-05],
 'g8>mwk1':[4.97,0.11569,-0.0,0.02041],
 'mwk1>g8':[6.5,0.05723,0.0,-0.0055],
 'mwk1>mwk2':[5.31,0.123,0.0012,0.00019],
 'mwk2>mwk1':[4.205,0.123],
 'mwk2>mwk3':[3.95,0.123],
 'mwk3>mwk2':[5.6,0.123],
 'mwk3>mwk4':[6.33,0.123],
 'mwk4>mwk3':[4.12,0.123],
 'mwk4>mwk5':[4.8,0.123],
 'mwk5>mwk4':[5.65,0.123],
 'mwk5>mwk6':[6.33,0.123],
 'mwk6>mwk5':[5.225,0.123],
 'mwk6>mindS':[5.6,0.123],
 'mindS>mwk6':[4.12,0.123],
 'mindS>mwk7':[5.68059,0.123,0.00046,-0.00034],
 'mwk7>mindS':[4.74559,0.123],
 'mwk7>mwk8':[5.6,0.104],
 'mwk8>mwk7':[5.25559,0.123],
 'mwk8>turnS':[5.2982,0.117],
 'turnS>mwk8':[5.2982,0.104],
 'turnS>mwk9':[5.6,0.104],
 'mwk9>turnS':[5.6,0.117],
 'mwk9>mwk10':[5.6,0.117],
 'mwk10>mwk9':[5.6,0.117],
 'mwk10>mwk11':[5.6,0.117],
 'mwk11>mwk10':[5.6,0.117],
 'mwk11>mwk12':[5.6,0.117],
 'mwk12>mwk11':[5.6,0.117],
 'mwk12>mwk13':[5.6,0.117],
 'mwk13>mwk12':[5.6,0.117],
 'mwk13>mwk14':[5.6,0.117],
 'mwk14>mwk13':[5.6,0.117],
 'mwk14>mwk15':[5.6,0.117],
 'mwk15>mwk14':[5.6,0.117],
 'mwk15>mwk16':[5.6,0.117],
 'mwk16>mwk15':[5.6,0.117],
 'mwk16>mwk17':[5.6,0.117],
 'mwk17>mwk16':[5.6,0.117],
 'mwk17>mwk18':[5.6,0.117],
 'mwk18>mwk17':[5.6,0.117],
 'mwk18>mwk19':[5.6,0.117],
 'mwk19>mwk18':[5.6,0.117],
 'mwk19>mingB':[5.6,0.117],
 'mingB>mwk19':[5.6,0.117],
 'mingB>mwk20':[5.6,0.117],
 'mwk20>mingB':[5.6,0.117],
 'mwk20>mwk21':[5.6,0.117],
 'mwk21>mwk20':[5.6,0.117],
 'mwk21>mwk22':[5.6,0.117],
 'mwk22>mwk21':[5.6,0.117],
 'mwk22>mwk23':[5.6,0.117],
 'mwk23>mwk22':[5.6,0.117],
 'mwk23>mwk24':[5.6,0.117],
 'mwk24>mwk23':[5.6,0.117],
 'mwk24>mwk25':[5.6,0.117,0.00056,-1e-05],
 'mwk25>mwk24':[5.6,0.117],
 'mwk25>mwk26':[5.6,0.11605,0.00988,-0.00023],
 'mwk26>mwk25':[5.6,0.117,0.00456,-0.00012],
 'mwk26>mwk27':[5.6,0.11193,0.01541,-0.00031],
 'mwk27>mwk26':[5.6,0.11308,0.01427,-0.00029],
 'mwk27>mwk28':[5.4963,0.07978,-0.00209,-0.00631],
 'mwk28>mwk27':[5.4963,0.10766,0.01404,-0.00027],
 'mwk28>hc10':[5.4963,0.063],
 'hc10>mwk28':[5.4963,0.07464,-0.00206,-0.00625],
 'hc27>fc1':[5.6,0.117],
 'fc1>hc27':[3.81934,0.09943,9e-05,0.02343],
 'fc1>faculty':[5.6,0.117],
 'faculty>fc1':[5.6,0.117,0.00042,0.00109],
 'faculty>fc2':[5.6,0.117,-6e-05,0.00023],
 'fc2>faculty':[5.6,0.117],
 'fc2>fc3':[5.6,0.117],
 'fc3>fc2':[5.6,0.117],
 'fc3>fcEast':[5.6,0.117],
 'fcEast>fc3':[5.6,0.117],
 'fcEast>fc4':[5.6,0.117],
 'fc4>fcEast':[5.6,0.117],
 'fc4>fcEnd':[5.6,0.117],
 'fcEnd>fc4':[5.6,0.117],
 'e2>bm1':[4.97,0.0806,0.00135,-0.00017],
 'bm1>e2':[5.6,0.0806,0.00084,-0.00012],
 'bm1>bm2':[5.6,0.1168,-0.00028,6e-05],
 'bm2>bm1':[5.6,0.117],
 'bm2>bm3':[5.6,0.1168],
 'bm3>bm2':[5.6,0.1168],
 'bm3>bamboo':[5.315,0.117],
 'bamboo>bm3':[5.315,0.1168],
 'e1>ce1':[5.5259,0.117],
 'ce1>e1':[5.5259,0.12549,-0.00485,0.0005],
 'ce1>ce2':[5.6,0.117],
 'ce2>ce1':[5.6,0.117],
 'ce2>ce3':[5.6,0.117],
 'ce3>ce2':[5.6,0.117],
 'ce3>ce4':[5.6,0.117],
 'ce4>ce3':[5.6,0.117],
 'ce4>ce5':[5.6,0.117],
 'ce5>ce4':[5.6,0.117],
 'ce5>ce6':[5.6,0.117],
 'ce6>ce5':[5.6,0.117],
 'ce6>ce7':[5.557,0.117],
 'ce7>ce6':[5.557,0.117],
 'ce7>ce8':[5.557,0.117],
 'ce8>ce7':[5.557,0.117],
 'ce8>ce9':[5.6,0.117],
 'ce9>ce8':[5.6,0.117],
 'ce9>ce10':[5.2198,0.117],
 'ce10>ce9':[5.2198,0.117],
 'ce10>ce11':[5.2198,0.117],
 'ce11>ce10':[5.2198,0.117],
 'ce11>ce12':[5.6,0.117],
 'ce12>ce11':[5.6,0.117],
 'ce12>ce13':[5.6,0.117],
 'ce13>ce12':[5.6,0.117],
 'ce13>eastHead':[5.6,0.12703,0.01586,0.0136],
 'eastHead>ce13':[5.6,0.117],
 'eastHead>courtBridge':[5.6,0.2685,0.00012,2e-05],
 'courtBridge>eastHead':[5.6,0.2685,0.0002,4e-05],
 'courtBridge>ce14':[5.6,0.2685],
 'ce14>courtBridge':[5.6,0.2685,-0.00062,-0.00012],
 'ce14>ce15':[5.6,0.271,-0.00035,-7e-05],
 'ce15>ce14':[5.6,0.271,0.0008,0.00037],
 'ce15>ce16':[5.6,0.117],
 'ce16>ce15':[5.6,0.117],
 'ce16>ce17':[5.6,0.117],
 'ce17>ce16':[5.6,0.117],
 'ce17>ce18':[5.6,0.117],
 'ce18>ce17':[5.6,0.117],
 'ce18>lawEast':[5.6,0.117],
 'lawEast>ce18':[5.6,0.117],
 'lawEast>ce19':[5.6,0.117],
 'ce19>lawEast':[5.6,0.117],
 'ce19>ce20':[5.6,0.117],
 'ce20>ce19':[5.6,0.117],
 'ce20>ce21':[5.6,0.104],
 'ce21>ce20':[5.6,0.104],
 'ce21>ce22':[5.6,0.117],
 'ce22>ce21':[5.6,0.117],
 'ce22>ce23':[5.6,0.117],
 'ce23>ce22':[5.6,0.117],
 'ce23>mock':[5.6,0.117],
 'mock>ce23':[5.6,0.117],
};
const rim=Array.from({length:48},(_,i)=>[Math.cos(i*Math.PI/24),Math.sin(i*Math.PI/24)]);
const chevron=[[-.72,-.22],[0,.64],[.72,-.22],[.53,-.51],[0,.1],[-.53,-.51]];
// Measured positions are relative to the source station, in metres. At short
// bends the offset can follow the path a little beyond the next panorama.
function groundMark(from,to){
 const [d,z,sx=0,sy=0,ox,oy]=landings[from.id+'>'+to.id];
 const len=dist(from,to),x=ox??(to.x-from.x)*d/len,y=oy??(to.y-from.y)*d/len;
 const dx=x/d,dy=y/d,center=[x,y,z-from.z],radius=Math.max(.275,d*.075);
 function vertex([side,ahead]){
  const ex=radius*(dy*side+dx*ahead),ey=radius*(dy*ahead-dx*side);
  return [x+ex,y+ey,center[2]+ex*sx+ey*sy];
 }
 return {center,heading:[dx,dy,radius],normal:[-sx,-sy,1],rim:rim.map(vertex),arrow:chevron.map(vertex)};
}
const dot3=(p,v)=>p[0]*v[0]+p[1]*v[1]+p[2]*v[2];
function projectMark(b,axes,fl,w,h,panels){
 const [f,r,u]=axes,m=b.ground,depth=dot3(m.center,f);
 if(large||depth<=.5){b.hidden=true;return}
 const X=w*.5+dot3(m.center,r)*fl/depth,Y=h*.5-dot3(m.center,u)*fl/depth;
 // Never pin the mark to the screen. Let the viewport and the HUD occlude it.
 // Omit blocked targets from hit testing and keyboard navigation. The
 // bottom direction button still works when a marker is under the map.
 const covered=panels.some(p=>X>=p.left-2&&X<=p.right+2&&Y>=p.top-2&&Y<=p.bottom+2);
 if(X<0||X>w||Y<0||Y>h||covered){b.hidden=true;return}
 let rx=32,ry=27;
 function project(p){
  const s=fl/dot3(p,f),x=w*.5+dot3(p,r)*s-X,y=h*.5-dot3(p,u)*s-Y;
  rx=Math.max(rx,Math.abs(x)+2);ry=Math.max(ry,Math.abs(y)+2);
  return [x+X,y+Y];
 }
 const ring=m.rim.map(project),arrow=m.arrow.map(project);
 rx=Math.ceil(rx);ry=Math.ceil(ry);
 b.style.left=X+'px';b.style.top=Y+'px';
 b.style.width=rx*2+'px';b.style.height=ry*2+'px';
 b.hidden=false;
 return {X,Y,rx,ry,ground:m,ring,arrow};
}
// Keep the primary direction and the two useful exits distinct. Rebuild
// shortcuts only when a different road becomes the way ahead.
const otherRoads={
 b3:[['回桥头','b2'],['明文苑','b4']],
 hc41:[['庸夫楼','hc40']],libcross:[['西广场','lwest2']]
};
// Looking straight at a facade can put both directions outside a phone's field of view.
function sideView(){
 if(links[here.id].length!==2||!westStops.has(here.id)||Math.abs(wrap(ranked()[0].angle-yaw))<=80)return null;
 const entries=links[here.id].map(id=>[id,label(id).replace(/^(往|去|到|回)/,'')]);
 if(new Set(entries.map(x=>x[1])).size<2)return null;
 return Object.fromEntries(entries);
}
const westStops=new Set('yard21 d22 d23 d24 d25 d26 w20 court19 west21 ball forest mindS mingB turnS faculty fcEast eastHead courtBridge lawEast'.split(' '));
function shortcuts(first){
 const nearby=branchLabels[here.id]||sideView();
 if(nearby){
  const box=$('#islands');
  const blind=!branchLabels[here.id]||Math.abs(wrap(first.angle-yaw))>80;
  const exits=ranked().filter(({id})=>blind||id!==first.id).slice(0,2);
  exits.sort((a,b)=>wrap(a.angle-yaw)-wrap(b.angle-yaw));
  const ids=exits.map(e=>e.id).join(' ');
  if(box.dataset.exits===ids)return;
  box.dataset.exits=ids;box.replaceChildren();box.hidden=!exits.length;
  for(const {id} of exits){
   const b=document.createElement('button');
   b.textContent=nearby[id];b.dataset.exit=id;
   b.setAttribute('aria-label',label(id)+'，'+nodes[planStep(id).id].name);
   b.onclick=()=>go(id);box.append(b);
  }
  return;
 }
 const box=$('#islands'),key=here.id,options=sidePaths[key];
 if(!options){box.hidden=true;box.dataset.exits='';if(box.childElementCount)box.replaceChildren();return}
 const blind=Math.abs(wrap(first.angle-yaw))>80;
 let choices=options;
 if(blind||options.some(([,k])=>k===first.id)){
  const main=otherRoads[key];
  choices=main.concat(options.filter(([,k])=>blind||k!==first.id)).slice(0,2);
 }
 const ids=choices.map(([,id])=>id).join(' ');
 if(box.dataset.exits===ids)return;
 box.dataset.exits=ids;box.replaceChildren();box.hidden=!choices.length;
 for(const [text,id] of choices){
  const b=document.createElement('button');b.textContent=text;b.dataset.exit=id;
  b.onclick=()=>go(id);box.append(b);
 }
}

function makeSteps(){
 steps.replaceChildren();$('#branches').replaceChildren();delete $('#islands').dataset.exits;
 shortcuts(ranked()[0]);
 if(here.id==='fork'){
  for(const [dir,target] of [['南岸','s1'],['北岸','n1'],['上桥','b0']]){
   if(!links[here.id].includes(target))continue;
   const node=document.createElement('button');node.innerHTML=icon('forward')+dir;node.onclick=()=>go(target);$('#branches').append(node);
  }
 }
 for(const id of links[here.id]){
  const b=document.createElement('button');const end=planStep(id);
  b.dataset.node=id;b.dataset.stop=end.id;b.className='step';b.setAttribute('aria-label',label(id)+'，'+nodes[end.id].name);
  b.ground=groundMark(here,nodes[id]);
  const tip=document.createElement('small');
  tip.textContent=label(id)+' · '+Math.round(end.metres)+' m';b.append(tip);
  b.onclick=e=>{if(!b.dragged||e.detail===0)go(id)};
  steps.append(b);
 }
}
// On arrival only, keep the next step clear of the inset map and controls.
// Never move the mark itself or reframe an exact shared bearing, pan or zoom.
function frameArrival(view){
 if((view&&!view.auto)||hands.size||large||magnify>1.3)return;
 const next=ranked()[0];
 if(Math.abs(wrap(next.angle-yaw))>45)return; // a deliberate side view of a building or lake
 const target=$('#steps [data-node="'+next.id+'"]');
 if(!target)return;
 const mark=target.ground,w=innerWidth,h=innerHeight;
 const offset=wrap(Math.atan2(mark.center[0],mark.center[1])/rad-yaw);
 const blockers=all('#mapbox,.right>*,#dock,.head>*,#credit').map(el=>el.getBoundingClientRect());
 const span=focusLength(),start=yaw,tilt=pitch;
 const fits=(direction,elevation)=>{
  const [f,r,u]=vectors(direction,elevation);
  let x1=w,y1=h,x2=0,y2=0;
  for(let i=0;i<mark.rim.length;i+=4){
   const q=mark.rim[i],z=dot3(q,f);
   if(z<=.5)return false;
   const x=w*.5+dot3(q,r)*span/z,y=h*.5-dot3(q,u)*span/z;
   x1=Math.min(x1,x);x2=Math.max(x2,x);y1=Math.min(y1,y);y2=Math.max(y2,y);
  }
  if(x1<6||x2>w-6||y1<6||y2>h-6)return false;
  return !blockers.some(p=>x1<p.right+5&&x2>p.left-5&&y1<p.bottom+5&&y2>p.top-5);
 };
 if(fits(start,tilt))return;
 const tries=[];
 const turns=[0,offset*.25,offset*.5,offset*.75,offset];
 if(w<=440||h<420)turns.push(offset-3,offset+3,offset-6,offset+6,offset-9,offset+9);
 for(const turn of turns){
  if(Math.abs(turn)>27)continue;
  for(const down of [0,1,2,3,4,5,6,7,8,9,10,12,14,16,18,21]){
   if(!turn&&!down||tilt-down< -16)continue;
   tries.push({turn,down,score:Math.hypot(turn,down*1.25)+(Math.abs(offset-turn)>Math.abs(offset)?3:0)});
  }
 }
 tries.sort((a,b)=>a.score-b.score);
 for(const {turn,down} of tries)if(fits(start+turn,tilt-down)){
  yaw=wrap(start+turn);pitch=tilt-down;return;
 }
}

function positionSteps(){
 const axes=vectors(),fl=focusLength(),w=innerWidth,h=innerHeight;
 const first=ranked()[0];
 shortcuts(first);
 const branch=here.id==='fork'&&Math.abs(wrap(yaw+90))<48;
 $('#walk').classList.toggle('junction',!!(sidePaths[here.id]||branchLabels[here.id]||!$('#islands').hidden));
 $('#branches').hidden=!branch;$('#back').hidden=$('#forward').hidden=branch;
 const dest=Math.abs(wrap(first.angle-yaw))>80?(links[here.id].length===1?'往回走':'转个身'):label(first.id);
 if($('#destination').textContent!==dest)$('#destination').textContent=dest;
 const panels=large?[]:all('#mapbox,.right > *,#dock,.head > *,#credit').map(el=>el.getBoundingClientRect());
 const marks=[];
 for(const b of steps.children){
  const mark=projectMark(b,axes,fl,w,h,panels);
  if(mark)marks.push(mark);
 }
 return marks;
}
function requestDraw(){
 if(drawQueued)return;drawQueued=true;
 requestAnimationFrame(()=>{
  drawQueued=false;if(!here)return;
  engine.draw(positionSteps());drawMap();
  all('#compass svg,#compass i').forEach(e=>e.style.transform='rotate('+(-yaw)+'deg)');
  $('#plus').disabled=magnify>=2.1;$('#minus').disabled=magnify<=.74;
  clearTimeout(saveTimer);saveTimer=setTimeout(persist,280);
 });
}


// The illustrated map comes from a separate top-down render. No GPS or tile service.
const plan=new Image(),mapHands=new Map();let large=false,mapZoom=1,mapCenter=[0,0],mp,dragMap;
let planFailed=false,planSerial=0;
const planUrl='assets/views/map.webp?v=51101';
plan.onerror=()=>{
 planFailed=true;
 if(here)requestDraw();
 if(large)toast('底图没加载出来，绿线上的圆点仍然能点。重新打开地图可重试。',3400);
};
function loadPlan(){
 planFailed=false;
 plan.src=planSerial && !planUrl.startsWith('data:')?planUrl+'&retry='+planSerial:planUrl;
 planSerial++;
}
addEventListener('online',()=>{if(planFailed)loadPlan()});
const mapSpan=()=>{const [x,y]=mapHands.values();return Math.max(4,Math.hypot(x.x-y.x,x.y-y.y))};
function mapZoomAt(multiplier,dx,dy){
 if(!large||!mp||whole)return;
 const ratio=clamp(mapZoom*multiplier,mp.minimum,4)/mapZoom;
 mapCenter=[mp.cx+dx*(1-1/ratio)/mp.scale,mp.cy-dy*(1-1/ratio)/mp.scale];
 mapZoom*=ratio;drawMap()
}
plan.onload=()=>{planFailed=false;if(here)drawMap()};loadPlan();
// Full route overview. The same artwork, geometry and camera locations are
// used as in the detailed map. Named stops are also native keyboard targets.
const routeButton=$('#whole'),destinations=$('#destinations');
let whole=false;
const stops=[['lw0','图书馆'],['b3','崇文桥'],['e6','明文苑'],['yong','庸夫楼'],['g19','明德楼'],['gate','南门'],['yard21','21 号楼'],['d24','24 号楼'],['lawn','大草坪'],['mock','模拟法庭'],['fcEast','教职餐厅']];
for(const [id,name] of stops){
 const b=document.createElement('button');
 b.type='button';b.textContent=name;b.dataset.point=id;
 b.onclick=()=>teleport(id);destinations.append(b);
}
function overview(open){
 whole=open&&large;
 destinations.hidden=!whole;
 routeButton.hidden=!large;
 routeButton.setAttribute('aria-pressed',String(whole));
 routeButton.textContent=whole?'回到附近':'看全线';
 box.classList.toggle('whole',whole);
 $('#tools').hidden=!large||whole;
 mapTap=null;dragMap=null;mapHands.clear();
}
routeButton.onclick=()=>{overview(!whole);drawMap()};
function fullRoute(c,w,h){
 const wide=w>h*1.18||h<394;
 const cap=wide&&h<275;
 const side=Math.max(1,wide?Math.min(w-176,h-(cap?49:12)):Math.min(w,h-103));
 const left=(w-side)/2,top=wide?(h-side+(cap?37:0))/2:(h-side)*.49;
 const scale=side/744,X=x=>left+(x+214)*scale,Y=y=>top+(668-y)*scale;
 mp={X,Y,scale,cx:158,cy:296,minimum:1};
 c.setTransform(map.width/w,0,0,map.height/h,0,0);c.clearRect(0,0,w,h);
 c.fillStyle='#e6f0ea';c.fillRect(0,0,w,h);
 c.save();
 if(c.roundRect){
  c.beginPath();c.roundRect(left,top,side,side,12);c.clip();
 }
 if(plan.naturalWidth)c.drawImage(plan,left,top,side,side);
 c.restore();
 c.lineCap='round';c.lineJoin='round';
 for(const [width,color] of [[6,'#ffffff'],[3.5,'#0a786e']]){
  c.beginPath();
  for(const line of lines)line.forEach((id,i)=>{const t=nodes[id];c[i?'lineTo':'moveTo'](X(t.x),Y(t.y))});
  c.strokeStyle=color;c.lineWidth=width;c.stroke();
 }
 // Reserve the two bottom corners for map controls. Each label links to an outdoor stop.
 const pins=[];
 const west=['yard21','lawn','yong','g19','gate'];
 const east=cap?['mock','b3','e6','lw0','fcEast']:['mock','d24','b3','e6','lw0','fcEast'];
 const portrait={
  lawn:[.14,.460],lw0:[.663,.128],e6:[.873,.450],b3:[.639,.480],
  fcEast:[.665,.667],yong:[.138,.615],g19:[.138,.774],gate:[.56,.925]
 };
 const north=['yard21','d24','mock'];
 for(const btn of destinations.children){
  const id=btn.dataset.point,t=nodes[id],px=X(t.x),py=Y(t.y),n=north.indexOf(id);
  let x,y,bend=null;
  btn.style.height='';
  if(cap&&id==='d24'){
   x=left+side*.43;y=21;
  }else if(wide){
   const first=west.includes(id),list=first?west:east;
   const room=h-47,dy=Math.min(room/list.length, (h-78)/(list.length-1));
   x=first?left*.5:w-left*.5;
   y=(room-dy*(list.length-1))*.5+dy*list.indexOf(id);
   if(dy<40)btn.style.height=Math.max(28,Math.floor(dy-3))+'px';
   bend=[first?left-2:left+side+2,y];
  }else if(n>=0){
   x=w*(n+.5)/3;y=Math.max(22,top*.49);
  }else{
   const [u,v]=portrait[id];
   x=left+u*side;y=top+v*side;
   if(id==='b3')bend=[X(nodes.b3.x),y-8];
   if(id==='fcEast')bend=[px+13,y];
  }
  btn.style.left=x+'px';btn.style.top=y+'px';
  btn.setAttribute('aria-current',String(id===here.id));
  for(const [size,ink] of [[4,'#fff'],[1.5,'#126f65']]){
   c.beginPath();c.moveTo(px,py);
   if(bend)c.lineTo(...bend);
   c.lineTo(x,y);c.strokeStyle=ink;c.lineWidth=size;c.stroke();
  }
  pins.push([px,py]);
 }
 for(const [x,y] of pins){
  c.beginPath();c.arc(x,y,4.8,0,2*Math.PI);c.fillStyle='#126f65';c.fill();
  c.strokeStyle='#fff';c.lineWidth=2;c.stroke();
 }
 c.beginPath();c.arc(X(here.x),Y(here.y),6.5,0,2*Math.PI);
 c.fillStyle='#1b71f0';c.fill();c.lineWidth=2.4;c.strokeStyle='#fff';c.stroke();
}

function drawMap(){
 if(!here)return;resize(map,Math.min(2.5,devicePixelRatio));
 const c=map.getContext('2d'),w=map.clientWidth,h=map.clientHeight;
 if(large&&whole)return fullRoute(c,w,h);
 const x0=large?mapCenter[0]:here.x,y0=large?mapCenter[1]:here.y;
 const base=Math.max(w/226,h/242),minimum=Math.max(w,h)/744/base;
 if(large)mapZoom=clamp(mapZoom,minimum,4);
 const scale=large?base*mapZoom:Math.max(w/172,h/132);
 const cx=clamp(x0,-214+.5*w/scale,530-.5*w/scale),cy=clamp(y0,-76+.5*h/scale,668-.5*h/scale);
 const X=x=>w/2+(x-cx)*scale,Y=y=>h/2-(y-cy)*scale;
 mp={X,Y,scale,cx,cy,minimum};
 c.setTransform(map.width/w,0,0,map.height/h,0,0);c.clearRect(0,0,w,h);
 if(plan.naturalWidth)c.drawImage(plan,X(-214),Y(668),744*scale,744*scale);
 c.lineCap='round';c.lineJoin='round';
 function dot(id,r,fill,stroke,lw){
  let {x,y}=nodes[id];c.beginPath();c.arc(X(x),Y(y),r,0,2*Math.PI);c.fillStyle=fill;c.fill();
  if(stroke){c.lineWidth=lw;c.strokeStyle=stroke;c.stroke()}
 }
 for(const [width,color] of [[large?8:6,'#fff'],[large?4.8:3.3,'#087669']]){
  c.beginPath();for(const line of lines)line.forEach((id,i)=>{const t=nodes[id];c[i?'lineTo':'moveTo'](X(t.x),Y(t.y))});
  c.strokeStyle=color;c.lineWidth=width;c.stroke();
 }
 for(const t of points)if(large||net.landmarks.includes(t.id))dot(t.id,large?clamp(scale*1.33,2.9,4.8):2.6,'#fff','#087669',large?1.8:1.5);
 // Visible names lead to the exterior view. Reserve room around each road dot.
 const drawn=[],labels=[
  [215,441,'图书馆','lw0'],[43,123,'明德楼','g19'],[-12,247,'庸夫楼','yong'],[-31,-5,'南门','gate'],
  [-94,599,'21 号楼','yard21'],[-69,465,'19 号楼','court19'],[-75,500,'20 号楼','w20'],
  [12,485,'22 号楼','d22'],[22,521,'23 号楼','d23'],[17,562,'24 号楼','d24'],
  [-6,593,'25 号楼','d25'],[-12,628,'26 号楼','d26'],[35,442,'大草坪','lawn'],
  [-81,544,'篮球场','ball'],[134,590,'青春上政林','forest'],
  [109,465,'天马讲堂','ln1'],[120,171,'操场','hc16'],[323,403,'明镜湖','s4'],[319,454,'崇文桥','b3'],
  [417,461,'明文苑','e6'],[272,486,'北岸','n4'],[264,393,'南岸','s4'],[-66,77,'求实楼'],[124,337,'教工活动中心','faculty'],[344,647,'模拟法庭','mock'],[335,600,'明法苑','lawEast'],[95,129,'B 座','mingB'],[419,538,'桥头','courtBridge'],[402,474,'竹林','bamboo']
 ];
 const hotspots=mp.hotspots=[];
 c.textAlign='center';c.textBaseline='middle';c.font=(large?'600 14px':'600 11px')+' "PingFang SC","Microsoft YaHei",sans-serif';
 for(const [x,y,text,target] of labels){
   const lx=X(x),ly=Y(y),rx=c.measureText(text).width/2+6,ry=large?14:10;
   if(lx<rx||lx>w-rx||ly<ry||ly>h-ry)continue;
   if(large&&((ly>h-67&&lx>w-160-rx)||(lx<107+rx&&ly>h-65)||(lx>w-39-rx&&ly<62)||(lx<88+rx&&ly<53)))continue;
   if(!large&&ly>h-39&&lx<82+rx)continue;
   if(Math.hypot(lx-X(here.x),ly-Y(here.y))<23||points.some(t=>Math.abs(X(t.x)-lx)<rx+3&&Math.abs(Y(t.y)-ly)<ry+3))continue;
   if(drawn.some(([x,y,r])=>Math.abs(x-lx)<rx+r&&Math.abs(y-ly)<ry*2))continue;
   drawn.push([lx,ly,rx]);
   if(large&&target)hotspots.push({x:lx,y:ly,rx,ry,target});
   c.strokeStyle='#ffffffed';c.lineWidth=3.6;c.strokeText(text,lx,ly);
   c.fillStyle=text==='明镜湖'?'#126c82':target?'#174e49':'#546561';c.fillText(text,lx,ly);
 }
 const xx=X(here.x),yy=Y(here.y),angle=yaw*rad-Math.PI/2,len=large?58:35;
 let g=c.createRadialGradient(xx,yy,1,xx,yy,len);g.addColorStop(0,'#006affbc');g.addColorStop(1,'#006aff10');
 c.beginPath();c.moveTo(xx,yy);let half=Math.atan(innerWidth/(2*focusLength()));c.arc(xx,yy,len,angle-half,angle+half);c.closePath();c.fillStyle=g;c.fill();
 dot(here.id,large?9:6.6,'#1b71f0','#fff',2.25);
 if(large){
  c.font='700 12px Arial';c.fillStyle='#1d4745';c.fillText('N',w-22,18);
  c.beginPath();c.moveTo(w-22,27);c.lineTo(w-27,42);c.lineTo(w-22,39);c.lineTo(w-17,42);c.closePath();c.fill();
  $('#mapout').disabled=mapZoom<=minimum+.00001;$('#mapin').disabled=mapZoom>=4;
 }
}
function toggleMap(){
 if(!here)return;
 hideTip();
 mapHands.clear();dragMap=null;
 togglePicker(false);large=!large;box.classList.toggle('large',large);
 if(large&&planFailed)loadPlan();
 overview(false);$('#maptoggle b').textContent=large?'收起地图':'路线图';
 $('#maptoggle').setAttribute('aria-expanded',large);
 mapZoom=1;mapCenter=[here.x,here.y];drawMap();requestDraw();
}
$('#maptoggle').onclick=toggleMap;
function mapScale(multiplier){mapZoomAt(multiplier,0,0)}
$('#mapout').onclick=()=>mapScale(.68);$('#mapin').onclick=()=>mapScale(1.48);
$('#locate').onclick=()=>{mapCenter=[here.x,here.y];mapZoom=2.2;drawMap()};
map.onwheel=e=>{e.preventDefault();if(large)mapZoomAt(Math.exp(-.002*e.deltaY),e.offsetX-map.clientWidth/2,e.offsetY-map.clientHeight/2)};
// Finish a map tap on click. Shrinking it on pointerup can send a mobile
// browser's following click to a route arrow beneath the user's finger.
let mapTap=null;
map.onpointerdown=e=>{
 mapTap=null;
 if(!here||!mp||e.button!==0)return;
 map.setPointerCapture(e.pointerId);mapHands.set(e.pointerId,{x:e.clientX,y:e.clientY});
 dragMap={x:e.clientX,y:e.clientY,...mp,moved:mapHands.size>1}
};
map.onpointermove=e=>{
 if(!dragMap||!mapHands.has(e.pointerId)||!large)return;
 if(whole){
  if(Math.hypot(e.clientX-dragMap.x,e.clientY-dragMap.y)>6)dragMap.moved=true;
  return;
 }
 const before=mapHands.size===2?mapSpan():0;
 mapHands.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(before){
  const [p,q]=mapHands.values(),r=map.getBoundingClientRect();
  return mapZoomAt(mapSpan()/before,(p.x+q.x-r.left-r.right)/2,(p.y+q.y-r.top-r.bottom)/2);
 }
 const d=dragMap,dx=e.clientX-d.x,dy=e.clientY-d.y;
 if(Math.abs(dx)+Math.abs(dy)>6)d.moved=true;
 if(d.moved){mapCenter=[d.cx-dx/d.scale,d.cy+dy/d.scale];drawMap()}
};
map.onpointercancel=()=>{mapHands.clear();dragMap=null;mapTap=null};
map.onpointerup=e=>{
 if(!mapHands.delete(e.pointerId))return;
 if(mapHands.size){dragMap={...mapHands.values().next().value,...mp,moved:true};return}
 const d=dragMap;dragMap=null;if(!d||d.moved)return;
 mapTap={d,x:e.clientX,y:e.clientY,expanded:large};
};
map.onclick=()=>{
 const tap=mapTap;mapTap=null;
 if(!tap||tap.expanded!==large)return;
 if(!large)return toggleMap();
 const {d}=tap;
 const rect=map.getBoundingClientRect(),distance=t=>Math.hypot(tap.x-rect.left-d.X(t.x),tap.y-rect.top-d.Y(t.y));
 const hit=d.hotspots?.find(s=>Math.abs(s.x-(tap.x-rect.left))<=s.rx&&Math.abs(s.y-(tap.y-rect.top))<=s.ry);
 if(hit)return teleport(hit.target);
 const t=points.slice().sort((a,b)=>distance(a)-distance(b))[0];
 if(distance(t)<(whole?13:25))teleport(t.id);else toast(whole?'点地名或绿线，直接去那里':'点地名或绿线上的圆点');
};
map.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggleMap()}};
// Distances follow the walkway, including the two shore branches and island stairs.
function distancesFrom(start){
 const pending=new Set(Object.keys(nodes)),best=Object.create(null);best[start]=0;
 while(pending.size){
  let id,metres=Infinity;
  for(const k of pending)if(best[k]<metres){id=k;metres=best[k]}
  if(id===undefined)break;
  pending.delete(id);
  for(const next of links[id]){
   const sum=metres+dist(nodes[id],nodes[next]);
   if(sum<(best[next]??Infinity))best[next]=sum;
  }
 }
 return best;
}
// Keep human search separate from map keys. “21” must never lead to g21.
const dorms={19:'court19',20:'w20',21:'yard21',22:'d22',23:'d23',24:'d24',25:'d25',26:'d26'};
const dormOrder=Object.values(dorms);
const placeIndex={
 turnS:'操场西南角',mindS:'明德楼南侧',mingB:'明德楼 B 座 · 东门',faculty:'教工活动中心',fcEast:'教职餐厅',fcEnd:'教工活动中心东侧',
 bamboo:'明文苑北侧 · 竹林',courtBridge:'明法苑东南桥',lawEast:'明法苑东侧',mock:'模拟法庭 · 正门外',
 gate:'南门',g19:'明德楼 · 主教西门',yong:'庸夫楼南广场',libsq:'图书馆西广场',lw0:'图书馆正面',ln1:'天马讲堂外',
 hc38:'桥上看明镜湖',ls10:'图书馆南侧',hc16:'操场西侧',e6:'明文苑 · 校史馆与摄影棚外',b1:'崇文桥西 · 看图书馆',
 fork:'图书馆东平台',s4:'明镜湖南岸',n4:'明镜湖北岸',b3:'崇文桥 · 小岛入口',i2:'小岛 · 湖边长椅',i3:'小岛 · 柳树下',
 e0:'东岸台阶',e2:'明文苑西口',e8:'明文苑 · 中庭喷泉',
 court19:'19 号楼 · 南侧校道',w20:'20 号楼 · 西侧路口',yard21:'21 号楼 · 楼前',ball:'21 号楼前篮球场',
 d22:'22 号楼 · 草坪北侧',d23:'23 号楼 · 西侧步道',d24:'24 号楼 · 林荫道',d25:'25 号楼 · 球场东侧',d26:'26 号楼 · 西侧步道',
 lawn:'大草坪 · 图书馆对面',bank:'沿河步道东口',forest:'青春上政林南侧',quad:'河东 · 宿舍区十字路口',
 wc1:'图书馆前路口',lotw3:'21 号楼前停车场',ash2:'大草坪西侧步道',lnw12:'20 号楼北侧步道'
};
const synonyms={
 turnS:'操场 田径场 南操场 跑道 西侧直道',mindS:'明德楼南面 主教南侧',mingB:'主教B 主教B座 B座 明德B 明德楼B 明德楼B座 主教东门 圆筒 玻璃楼梯',
 faculty:'教工活动中心 教师活动中心 教工中心 教工之家 教工餐厅',fcEast:'教职工餐厅 教工食堂 教师食堂 教工餐厅侧门 教职餐厅侧门',
 bamboo:'竹子 竹林 明文苑北 A区停车位 树池',courtBridge:'东南桥 明法苑桥 崇法东路桥 湖边桥',lawEast:'B区 法学院 明法苑 法学楼',mock:'模拟法庭 模庭 模法 法庭 模拟法庭大门',
 gate:'起点 首页 正门 大门 南校门 东大门',g19:'主教 主教学楼 明德楼 明德西门 主教西门 明德楼西门 主教学楼西门',g15:'主教南侧 主教南门',g24:'主教北侧 主教北门',
 yong:'拥富楼 雍福楼 庸富楼 雍富楼 信息楼 庸夫',libsq:'图书馆门口 图书馆正门 图书馆西门 图书馆大门 西门 广场',
 ln1:'讲堂 天马礼堂',hc16:'田径场 体育场 操场西侧',lw1:'图书馆入口',i2:'椅子 湖心岛',i3:'柳荫 湖心岛',
 fork:'图书馆东面 崇文桥西',e6:'A3 A4 南连廊 北连廊 明文苑 孝石馆 校史 纪录片学院 蓝教室 影棚 摄影棚',e8:'水池 喷水池',
 lawn:'大草地 草地 图书馆西侧',bank:'河边 河畔 沿河小路 石板路',forest:'青春上阵林 青春林 情人坡 石板路 林荫小道',
 ball:'篮球架 篮球场 球场 宿舍区篮球场 河东篮球场',lotw3:'停车位 车位 停车场 宿舍停车场 河东停车场',
 quad:'学生公寓 宿舍区 河东宿舍 石板路',r24:'24号楼东口 林荫道',zebra:'图书馆斑马线 过马路'
};
for(const [num,id] of Object.entries(dorms)){
 synonyms[id]=['','河东','宿舍','宿舍楼','公寓','学生公寓','河东宿舍','河东公寓'].flatMap(s=>
  [s+num+'号楼',s+num+'号宿舍',s+num+'号公寓',s+num+'栋',s+num+'楼']).join(' ');
}
const chineseNums=['十九','二十','二十一','二十二','二十三','二十四','二十五','二十六'];
function normalized(word){
 return word.normalize('NFKC').toLowerCase().replace(/[\s·•\-_，。]/g,'').replace(/二十[一二三四五六]?|十九/g,m=>String(19+chineseNums.indexOf(m)));
}
const directory=[...new Set([...net.landmarks,...Object.keys(placeIndex),...Object.keys(synonyms),...Object.keys(nodes)])].map(id=>{
 const title=placeIndex[id]||nodes[id].name;
 const terms=[title,nodes[id].name,...(synonyms[id]||'').split(' ')].filter(Boolean).map(normalized);
 return {id,title,terms};
});
function matches(term){
 if(!term)return net.landmarks;
 const match=term.match(/^(?:河东)?(?:学生)?(?:宿舍区?|宿舍楼|公寓|寝室|寝室楼)?第?(19|2[0-6])(?:号|#|幢|栋)?(?:楼|宿舍楼?|寝室楼?|公寓|学生公寓)?$/);
 if(match)return [dorms[match[1]]];
 if(/^(?:河东)?(?:学生)?(?:宿舍区?|公寓区?|宿舍楼|寝室楼?|寝室区)$/.test(term))return dormOrder;
 if(term==='河东')return ['quad',...dormOrder,'ball','bank','lawn','lotw3'];
 const rank=({terms})=>terms.reduce((p,t)=>Math.min(p,t===term?0:t.startsWith(term)?1:t.includes(term)?2:3),3);
 const seen=new Set();
 return directory.map(item=>({...item,score:rank(item)})).filter(t=>t.score<3)
  .sort((a,b)=>a.score-b.score).filter(({title})=>!seen.has(title)&&seen.add(title)).map(t=>t.id);
}
function results(){
 const metres=distancesFrom(here.id),term=normalized($('#search').value),r=$('#results');
 r.replaceChildren();r.scrollTop=0;
 const arr=matches(term);
 for(const k of arr){
  const b=document.createElement('button'),t=nodes[k];b.setAttribute('aria-current',k===here.id);
  b.dataset.point=k;
  b.innerHTML='<span data-icon="pin">'+icon('pin')+'</span><b></b><small></small>';
  b.querySelector('b').textContent=placeIndex[k]||t.name;
  b.querySelector('small').textContent=k===here.id?'你在这里':metres[k]==null?'直接去':'沿路约 '+Math.round(metres[k])+' 米';
  b.onclick=()=>teleport(k);r.append(b);
 }
 if(!arr.length)r.innerHTML='<p>没找到这个地方，试试搜「21 号楼」或「图书馆」。</p>';
}
function togglePicker(open=picker.hidden){
 if(open&&large)toggleMap();
 picker.hidden=!open;$('#place').setAttribute('aria-expanded',open);
 if(open){$('#search').value='';results();$('#results').scrollTop=0;if(matchMedia('(pointer:fine)').matches)$('#search').focus()}
}
$('#place').onclick=()=>{if(here)togglePicker()};$('#search').oninput=results;
$('#search').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('#results button')?.click()};
function hideTip(){clearTimeout(timer);$('#hint').classList.remove('show')}
document.addEventListener('pointerdown',e=>{
 hideTip();
 if(!e.target.closest('#picker,#place'))togglePicker(false);
 if(large&&!e.target.closest('#mapbox'))toggleMap();
});
function zoom(amount){finishFade();magnify=clamp(amount,.74,2.1);requestDraw()}
$('#plus').onclick=()=>zoom(magnify*1.18);$('#minus').onclick=()=>zoom(magnify/1.18);
$('#compass').onclick=()=>face(0);$('#back').onclick=()=>face(yaw+180);
$('#forward').onclick=()=>walk();
scene.onwheel=e=>{e.preventDefault();zoom(magnify*Math.exp(-e.deltaY*.0014))};
const hands=new Map();
function span(){const [a,b]=hands.values();return Math.max(5,Math.hypot(a.x-b.x,a.y-b.y))}
// A drag or pinch can start on an arrow. Capture the pointer on the
// button for a tap, and transfer to the scene when the gesture becomes a pan.
function grabScene(hand,id){
 if(!hand.button||hand.dragging)return;
 hand.button.dragged=true;hand.dragging=true;
 if(scene.hasPointerCapture(id)===false)scene.setPointerCapture(id);
}
scene.onpointerdown=steps.onpointerdown=e=>{
 if(e.button!==0)return;
 finishFade();++turnToken;
 const button=e.target.closest('.step');
 if(button)button.dragged=false;
 (button||scene).setPointerCapture(e.pointerId);
 scene.style.cursor='grabbing';
 hands.set(e.pointerId,{x:e.clientX,y:e.clientY,button});
 if(hands.size>1)for(const [id,h] of hands)grabScene(h,id);
};
scene.onpointermove=steps.onpointermove=e=>{
 const hand=hands.get(e.pointerId);if(!hand)return;
 const dx=e.clientX-hand.x,dy=e.clientY-hand.y;
 if(hand.button&&!hand.dragging&&Math.hypot(dx,dy)<5)return;
 grabScene(hand,e.pointerId);
 const before=hands.size===2?span():0;
 hand.x=e.clientX;hand.y=e.clientY;
 if(before)return zoom(magnify*span()/before);
 const k=fromPixels();
 yaw=wrap(yaw-dx*k);pitch=clamp(pitch+dy*k,-75,79);requestDraw();
};
function fromPixels(){return 1/focusLength()/rad}
function releaseHand(e){
 hands.delete(e.pointerId);
 if(!hands.size)scene.style.cursor='';
}
scene.onpointerup=scene.onpointercancel=scene.onlostpointercapture=releaseHand;
steps.onpointerup=steps.onpointercancel=releaseHand;
scene.ondblclick=()=>zoom(magnify>1.3?1:1.56);
$('#info').onclick=()=>$('#about').showModal();
all('dialog').forEach(d=>{d.querySelector('button').onclick=()=>d.close();d.onclick=e=>{if(e.target===d)d.close()}});
$('#share').onclick=async()=>{
 if(!here)return;persist();
 const url=location.protocol==='file:'||['localhost','127.0.0.1','::1'].includes(location.hostname)?'https://jimmery11235.github.io/shupl-walk/?v=51101#'+locationKey():location.origin+location.pathname+'?v=51101#'+locationKey();
 try{
  if(navigator.share&&matchMedia('(pointer:coarse)').matches)await navigator.share({title:document.title,url});
  else {await navigator.clipboard.writeText(url);toast('链接已复制，打开就能看到这里')}
 }catch(e){
  if(e.name==='AbortError')return;
  const field=$('#link input');field.value=url;$('#link').showModal();field.select();
 }
};
const full=$('#full');
if(!document.fullscreenEnabled)full.hidden=true;
full.onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{toast('此浏览器暂不支持全屏')}};
document.onfullscreenchange=()=>{full.title=document.fullscreenElement?'退出全屏':'全屏';full.setAttribute('aria-label',full.title);requestDraw()};
addEventListener('keydown',e=>{
 if(document.querySelector('dialog[open]'))return;
 if(e.key==='Escape'){if(large)toggleMap();togglePicker(false);return}
 if(!here||e.target.tagName==='INPUT'||e.metaKey||e.altKey||e.ctrlKey)return;
 hideTip();
 const k=e.key.toLowerCase();
 if(large&&whole&&['+','=','-'].includes(k)){overview(false);drawMap()}
 if(large&&k!=='m'){
  if(k==='+'||k==='=')mapScale(1.35);else if(k==='-')mapScale(.74);
  else if(k.startsWith('arrow')&&!whole){mapCenter=[mp.cx+({'arrowleft':-1,'arrowright':1}[k]||0)*48/mp.scale,mp.cy+({'arrowdown':-1,'arrowup':1}[k]||0)*48/mp.scale];drawMap()}
  else return;e.preventDefault();return;
 }
 if(k==='w'||k==='arrowup')walk();
 else if(k==='s'||k==='arrowdown')walk(true);
 else if(['a','d','arrowleft','arrowright'].includes(k)){++turnToken;yaw=wrap(yaw+(['a','arrowleft'].includes(k)?-12:12));requestDraw()}
 else if(k==='+'||k==='=')zoom(magnify*1.2);
 else if(k==='-')zoom(magnify/1.2);
 else if(k==='m')toggleMap();
 else if(k==='r')face(yaw+180);
 else return;e.preventDefault();
});
addEventListener('resize',()=>{finishFade();requestDraw()});followURL();
