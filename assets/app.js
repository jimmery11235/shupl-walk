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
function followURL(){
 const [id,y,p,z]=location.hash.slice(1).split(',');
 const pt=Object.prototype.hasOwnProperty.call(nodes,id)?nodes[id]:nodes[net.start];
 visit(pt.id,{yaw:isFinite(+y)?wrap(+y):pt.yaw,pitch:isFinite(+p)?clamp(+p,-75,79):pt.pitch,zoom:isFinite(+z)?clamp(+z,.74,2.1):1});
}
addEventListener('hashchange',followURL);
const fov=()=>clamp((innerHeight>innerWidth?79:64)/magnify,29,97);
function focusLength(){return Math.max(innerHeight/(2*Math.tan(fov()*rad/2)),innerWidth/(2*Math.tan(57*rad)))}
function vectors(){
 const y=yaw*rad,p=pitch*rad,sy=Math.sin(y),cy=Math.cos(y),sp=Math.sin(p),cp=Math.cos(p);
 return [[sy*cp,cy*cp,sp],[cy,-sy,0],[-sy*sp,-cy*sp,cp]];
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
 const program=gl.createProgram();
 function compile(type,source){
  const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);
  if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
  gl.attachShader(program,shader);
 }
 compile(gl.VERTEX_SHADER,'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}');
 compile(gl.FRAGMENT_SHADER,[
 'precision highp float;uniform vec3 f,r,u;uniform vec2 res;uniform vec2 lens;uniform sampler2D sphere;',
 'void main(){vec2 q=(gl_FragCoord.xy-res*.5)/lens;vec3 v=normalize(f+r*q.x+u*q.y);',
 'vec2 uv=vec2(.5+atan(v.x,v.y)*.15915494309,.5-asin(clamp(v.z,-1.,1.))*.31830988618);',
 'gl_FragColor=texture2D(sphere,uv);}'].join('\n'));
 gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 gl.useProgram(program);
 const buf=gl.createBuffer(),pos=gl.getAttribLocation(program,'p');
 gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
 gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
 gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
 for(const key of ['TEXTURE_MIN_FILTER','TEXTURE_MAG_FILTER'])gl.texParameteri(gl.TEXTURE_2D,gl[key],gl.LINEAR);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
 const [uf,ur,uu,size,lens]=['f','r','u','res','lens'].map(n=>gl.getUniformLocation(program,n));
 return {upload(img){
   const max=gl.getParameter(gl.MAX_TEXTURE_SIZE);
   if(img.width>max){let tmp=document.createElement('canvas');tmp.width=max;tmp.height=max/2;tmp.getContext('2d').drawImage(img,0,0,max,max/2);img=tmp}
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
 },draw(){
   if(!stableBuffer)resize(cv,Math.min(2,devicePixelRatio,2640/Math.max(innerWidth,innerHeight)));
   gl.viewport(0,0,cv.width,cv.height);
   [uf,ur,uu].forEach((v,i)=>gl.uniform3fv(v,vectors()[i]));
   gl.uniform2f(size,cv.width,cv.height);gl.uniform2f(lens,focusLength()*cv.width/innerWidth,focusLength()*cv.height/innerHeight);
   gl.drawArrays(gl.TRIANGLES,0,3);
 }};
}
// On devices without WebGL project a reduced-resolution sphere on the CPU.
function makeCPU(){
 const ctx=cv.getContext('2d',{alpha:false}),tmp=document.createElement('canvas');let pixels,W,H;
 return {upload(img){W=tmp.width=img.width;H=tmp.height=img.height;const c=tmp.getContext('2d',{willReadFrequently:true});c.drawImage(img,0,0);pixels=new Uint32Array(c.getImageData(0,0,W,H).data.buffer)},
 draw(){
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
  }ctx.putImageData(out,0,0);
 }};
}
function resize(el,d){
 const w=Math.max(1,Math.round(el.clientWidth*d)),h=Math.max(1,Math.round(el.clientHeight*d));
 if(el.width!==w||el.height!==h){el.width=w;el.height=h}
}
let engine=makeGL()||makeCPU();
cv.addEventListener('webglcontextlost',e=>{e.preventDefault();toast('正在恢复全景')});
cv.addEventListener('webglcontextrestored',()=>{engine=makeGL();if(here)visit(here.id,{yaw,pitch,zoom:magnify})});
const cache=new Map();
function photo(id,priority='high'){
 if(cache.has(id)){const p=cache.get(id);cache.delete(id);cache.set(id,p);return p}
 const task=new Promise((resolve,reject)=>{
  const img=new Image();let expired=false;
  const fail=()=>{expired=true;clearTimeout(deadline);if(cache.get(id)===task)cache.delete(id);reject(Error(id))};
  const deadline=setTimeout(()=>{fail();img.removeAttribute('src')},30000);
  img.onload=()=>{clearTimeout(deadline);if(!expired)resolve(img)};
  img.onerror=fail;
  img.fetchPriority=priority;img.decoding='async';img.src='assets/views/'+id+'.webp?v=49r2';
 });
 cache.set(id,task);
 while(cache.size>5)cache.delete(cache.keys().next().value);
 return task;
}

async function visit(id,view){
 hideTip();const tag=++token;turnToken++;wanted={id,view};clearTimeout(saveTimer);togglePicker(false);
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
  const from=here;let still;
  if(here&&!reduced&&typeof scene.animate==='function'){
   all('.freeze').forEach(c=>c.remove());
   still=document.createElement('canvas');still.width=cv.width;still.height=cv.height;still.className='freeze';
   still.getContext('2d').drawImage(cv,0,0);scene.append(still);
  }
  engine.upload(img);
  if(view){yaw=view.yaw;pitch=view.pitch;magnify=view.zoom??1}
  else if(from) {
   const angle=bearing(from,nodes[id]);yaw=angle;
   const next=links[id].filter(x=>x!==from.id).map(x=>bearing(nodes[id],nodes[x])).sort((a,b)=>Math.abs(wrap(a-angle))-Math.abs(wrap(b-angle)))[0];
   if(next!==undefined&&Math.abs(wrap(next-angle))<57)yaw=wrap(angle+.66*wrap(next-angle));
   pitch=clamp(pitch,-6,6);
   if(id==='i1')pitch=Math.min(pitch,nodes.i1.pitch);
  }
  here=nodes[id];$('#name').textContent=here.name;
  document.title=here.name+' · 云游 SHUPL';
  makeSteps();requestDraw();persist();$('#loader').hidden=true;
  if(still){
   const anim=still.animate([{opacity:1,transform:'scale(1)'},{opacity:0,transform:view?'scale(1)':'scale(1.18)'}],{duration:view?310:370,easing:'ease-out'});
   steps.animate([{opacity:0},{opacity:0,offset:.62},{opacity:1}],{duration:view?310:370});
   anim.onfinish=()=>still.remove();
  }
  if(first&&!location.hash.startsWith('#i'))intro();
  if(!navigator.connection?.saveData&&!/2g/.test(navigator.connection?.effectiveType||'')){
   setTimeout(()=>{
    if(tag!==token||document.hidden)return;
    const next=ranked().slice(0,2);
    for(const n of next)photo(n.id,'low').catch(()=>{});
   },620);
  }
 }catch(err){
  if(tag!==token)return;
  all('.freeze').forEach(c=>c.remove());$('#loader').hidden=false;$('#retry').hidden=false;$('#loader i').hidden=true;
  announce(location.protocol==='file:'?'请从本地预览入口打开':'这张全景没加载出来');
  console.warn('panorama',id,err.message);
 }finally{clearTimeout(wait);clearTimeout(slow)}
}
$('#retry').onclick=()=>visit(wanted.id,wanted.view);
function intro(){
 try{if(sessionStorage.getItem('walk-tip'))return;sessionStorage.setItem('walk-tip','1')}catch(e){}
 if(here.id===net.start&&!large)toast('拖动画面看四周，点白箭头往前走',3400);
}
addEventListener('online',()=>{if(!$('#retry').hidden&&wanted)visit(wanted.id,wanted.view)});
function teleport(id){const t=nodes[id];if(large)toggleMap();visit(id,{yaw:t.yaw,pitch:t.pitch,zoom:1})}
function face(a,p=0){
 const t=++turnToken,y0=yaw,d=wrap(a-yaw),p0=pitch,start=performance.now();
 function tick(now){if(turnToken!==t)return;const x=reduced?1:clamp((now-start)/470,0,1),s=x*x*(3-2*x);
  yaw=wrap(y0+s*d);pitch=p0+(p-p0)*s;requestDraw();if(x<1)requestAnimationFrame(tick);
 }requestAnimationFrame(tick);
}
function ranked(back=false){
 return links[here.id].map(id=>({id,angle:bearing(here,nodes[id])})).sort((a,b)=>Math.abs(wrap(a.angle-yaw-(back?180:0)))-Math.abs(wrap(b.angle-yaw-(back?180:0))));
}
function label(id){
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
 if(!back&&links[here.id].length===1&&delta>80)return visit(next.id);
 if(delta>80)return face(next.angle-(back?180:0));
 if(back){const y=yaw,p=pitch;visit(next.id,{yaw:y,pitch:p,zoom:magnify})}else visit(next.id);
}
// Surface samples in model metres [distance from the viewpoint, floor Z].
// Use the pavement on either side of steps, not the interpolated camera height.
const landings={
 'b1>b0':[6.3,.045], 'fork>b0':[5.6,.045], 'b0>fork':[6.3,.132], 'b7>b8':[5.625,.096],
 'b8>e0':[4.6,.098], 'e0>b8':[5.8,.098], 'e0>e1':[5.575,.133473], 'e1>e0':[3.725,.142286],
 'e1>e2':[5.875,.069], 'e2>e1':[5.875,.069], 'e3>e2':[5.225,.0845],
 'e3>e4':[5.575,.073748], 'e4>e5':[5.6,.0812], 'e5>e6':[5.575,.078839],
 'e5>e4':[5.6,.0737], 'e6>e5':[5.6,.0812], 'e6>e7':[5.075,.078839],
 'b3>i1':[3.55,-.291506], 'i1>b3':[4,.045], 'i1>i2':[3.43,-.305],
 'i2>i1':[3.43,-.2828], 'b3>i3':[4.9,-.282974], 'i3>b3':[4.6,.045]
};
const rim=Array.from({length:48},(_,i)=>[Math.cos(i*Math.PI/24),Math.sin(i*Math.PI/24)]);
const chevron=[[-.72,-.22],[0,.64],[.72,-.22],[.53,-.51],[0,.1],[-.53,-.51]];
function groundMark(from,to){
 const len=dist(from,to),dx=(to.x-from.x)/len,dy=(to.y-from.y)/len;
 const level=from.id[0]==='b' ? .045 : from.id[0]==='e' ? (+from.id[1] < 5 ? .0737 : .0788) : .132;
 const [d,z]=landings[from.id+'>'+to.id]||[Math.min(5.6,len-.55),level];
 const center=[dx*d,dy*d,z-from.z],radius=Math.max(.275,d*.075);
 // Construct the whole disk and its arrow on the ground once. Both keep
 // the same position and heading even near a viewport edge or behind UI.
 function vertex([side,ahead]){
  return [center[0]+radius*(dy*side+dx*ahead),center[1]+radius*(dy*ahead-dx*side),center[2]];
 }
 return {center,rim:rim.map(vertex),arrow:chevron.map(vertex)};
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
  return [x,y];
 }
 const ring=m.rim.map(project),arrow=m.arrow.map(project);
 rx=Math.ceil(rx);ry=Math.ceil(ry);
 function path(pts){return 'M'+pts.map(([x,y])=>(x+rx).toFixed(2)+' '+(y+ry).toFixed(2)).join('L')+'Z'}
 const svg=b.firstElementChild;
 svg.children[0].setAttribute('d',path(ring));
 svg.children[1].setAttribute('d',path(arrow));
 b.style.left=X+'px';b.style.top=Y+'px';
 b.style.width=rx*2+'px';b.style.height=ry*2+'px';
 b.hidden=false;
}
function makeSteps(){
 steps.replaceChildren();$('#branches').replaceChildren();
 const islands=$('#islands');islands.replaceChildren();islands.hidden=here.id!=='b3';
 if(!islands.hidden){
  for(const [text,id] of [['去长椅','i1'],['去柳树下','i3']]){
   if(!links[here.id].includes(id))continue;
   const button=document.createElement('button');button.textContent=text;button.onclick=()=>visit(id);islands.append(button);
  }
 }
 if(here.id==='fork'){
  for(const [dir,target] of [['南岸','s1'],['北岸','n1'],['上桥','b0']]){
   if(!links[here.id].includes(target))continue;
   const node=document.createElement('button');node.innerHTML=icon('forward')+dir;node.onclick=()=>visit(target);$('#branches').append(node);
  }
 }
 for(const id of links[here.id]){
  const b=document.createElement('button');b.dataset.node=id;b.className='step';b.setAttribute('aria-label',label(id)+'，'+nodes[id].name);
  b.ground=groundMark(here,nodes[id]);
  b.innerHTML='<svg aria-hidden="true"><path fill="#05293791" stroke="#ffffffdf" stroke-width="1.6"/><path fill="white"/></svg><small>'+label(id)+' · '+Math.round(dist(here,nodes[id]))+' m</small>';
  b.onclick=e=>{if(!b.dragged||e.detail===0)visit(id)};
  steps.append(b);
 }
}
function positionSteps(){
 const axes=vectors(),fl=focusLength(),w=innerWidth,h=innerHeight;
 const first=ranked()[0];
 const branch=here.id==='fork'&&Math.abs(wrap(yaw+90))<48;
 $('#walk').classList.toggle('junction',here.id==='b3');
 $('#branches').hidden=!branch;$('#back').hidden=$('#forward').hidden=branch;
 const dest=Math.abs(wrap(first.angle-yaw))>80?(links[here.id].length===1?'往回走':'转个身'):label(first.id);
 if($('#destination').textContent!==dest)$('#destination').textContent=dest;
 const panels=large?[]:all('#mapbox,.right > *,#dock,.head > *,#credit').map(el=>el.getBoundingClientRect());
 for(const b of steps.children)projectMark(b,axes,fl,w,h,panels);
}
function requestDraw(){
 if(drawQueued)return;drawQueued=true;
 requestAnimationFrame(()=>{
  drawQueued=false;if(!here)return;
  engine.draw();positionSteps();drawMap();
  all('#compass svg,#compass i').forEach(e=>e.style.transform='rotate('+(-yaw)+'deg)');
  $('#plus').disabled=magnify>=2.1;$('#minus').disabled=magnify<=.74;
  clearTimeout(saveTimer);saveTimer=setTimeout(persist,280);
 });
}


// The illustrated map comes from a separate top-down render. No GPS or tile service.
const plan=new Image(),mapHands=new Map();let large=false,mapZoom=1,mapCenter=[340,440],mp,dragMap;
let planFailed=false,planSerial=0;
const planUrl='assets/views/map.webp?v=49r2';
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
 if(!large||!mp)return;
 const ratio=clamp(mapZoom*multiplier,1,4)/mapZoom;
 mapCenter=[mp.cx+dx*(1-1/ratio)/mp.scale,mp.cy-dy*(1-1/ratio)/mp.scale];
 mapZoom*=ratio;drawMap()
}
plan.onload=()=>{planFailed=false;if(here)drawMap()};loadPlan();
function drawMap(){
 if(!here)return;resize(map,Math.min(2.5,devicePixelRatio));
 const c=map.getContext('2d'),w=map.clientWidth,h=map.clientHeight;
 const x0=large?mapCenter[0]:here.x,y0=large?mapCenter[1]:here.y;
 const scale=large?Math.max(w/226,h/242)*mapZoom:Math.max(w/172,h/132);
 const cx=clamp(x0,130+.5*w/scale,530-.5*w/scale),cy=clamp(y0,314+.5*h/scale,564-.5*h/scale);
 const X=x=>w/2+(x-cx)*scale,Y=y=>h/2-(y-cy)*scale;
 mp={X,Y,scale,cx,cy};
 c.setTransform(map.width/w,0,0,map.height/h,0,0);c.clearRect(0,0,w,h);
 if(plan.naturalWidth)c.drawImage(plan,X(130),Y(564),400*scale,250*scale);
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
 const labels=[[246,440,'图书馆'],[323,403,'明镜湖'],[319,454,'崇文桥'],[417,461,'明文苑'],[272,486,'北岸'],[264,393,'南岸']];
 c.textAlign='center';c.textBaseline='middle';c.font=(large?'600 14px':'600 11px')+' "PingFang SC","Microsoft YaHei",sans-serif';
 for(const [x,y,text] of labels.slice(0,large?6:4)){
  if(X(x)<19||X(x)>w-19||Y(y)<9||Y(y)>h-10||(!large&&Y(y)>h-38&&X(x)<82))continue;
  if(Math.hypot(X(x)-X(here.x),Y(y)-Y(here.y))<23||points.some(t=>Math.abs(X(t.x)-X(x))<23&&Math.abs(Y(t.y)-Y(y))<(large?13:9)))continue;
  c.strokeStyle='#ffffffDF';c.lineWidth=3.2;c.strokeText(text,X(x),Y(y));
  c.fillStyle=text==='明镜湖'?'#126c82':'#385655';c.fillText(text,X(x),Y(y));
 }
 const xx=X(here.x),yy=Y(here.y),angle=yaw*rad-Math.PI/2,len=large?58:35;
 let g=c.createRadialGradient(xx,yy,1,xx,yy,len);g.addColorStop(0,'#006affbc');g.addColorStop(1,'#006aff10');
 c.beginPath();c.moveTo(xx,yy);let half=Math.atan(innerWidth/(2*focusLength()));c.arc(xx,yy,len,angle-half,angle+half);c.closePath();c.fillStyle=g;c.fill();
 dot(here.id,large?9:6.6,'#1b71f0','#fff',2.25);
 if(large){
  c.font='700 12px Arial';c.fillStyle='#1d4745';c.fillText('N',w-22,18);
  c.beginPath();c.moveTo(w-22,27);c.lineTo(w-27,42);c.lineTo(w-22,39);c.lineTo(w-17,42);c.closePath();c.fill();
  $('#mapout').disabled=mapZoom<=1;$('#mapin').disabled=mapZoom>=4;
 }
}
function toggleMap(){
 if(!here)return;
 hideTip();
 mapHands.clear();dragMap=null;
 togglePicker(false);large=!large;box.classList.toggle('large',large);
 if(large&&planFailed)loadPlan();
 $('#tools').hidden=!large;$('#maptoggle b').textContent=large?'收起地图':'路线图';
 $('#maptoggle').setAttribute('aria-expanded',large);
 mapZoom=1;mapCenter=[340,440];drawMap();positionSteps();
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
 const t=points.slice().sort((a,b)=>distance(a)-distance(b))[0];
 if(distance(t)<25)teleport(t.id);else toast('点选绿线上的圆点');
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
function results(){
 const metres=distancesFrom(here.id);
 const term=$('#search').value.trim().toLowerCase(),r=$('#results');r.replaceChildren();
 const titles={b1:'崇文桥西 · 看图书馆',fork:'图书馆东平台',s4:'明镜湖南岸',n4:'明镜湖北岸',b3:'崇文桥 · 小岛入口',i2:'小岛 · 湖边长椅',i3:'小岛 · 柳树下',e0:'东岸台阶',e2:'明文苑西口',e8:'明文苑 · 中庭喷泉'};
 let arr=net.landmarks.slice();
 if(term){
  const aliases={e8:'水池 喷水池',b1:'起点 首页',i2:'椅子 湖心岛',i3:'柳荫 湖心岛',fork:'图书馆门口'};
  arr=[...new Set([...arr,...Object.keys(nodes)])].filter(k=>(nodes[k].name+' '+(titles[k]||'')+' '+(aliases[k]||'')+' '+k).toLowerCase().includes(term));
 }
 for(const k of arr){
  const b=document.createElement('button'),t=nodes[k];b.setAttribute('aria-current',k===here.id);
  b.innerHTML='<span data-icon="pin">'+icon('pin')+'</span><b></b><small></small>';
  b.querySelector('b').textContent=titles[k]||t.name;
  b.querySelector('small').textContent=k===here.id?'你在这里':metres[k]==null?'直接去':'沿路约 '+Math.round(metres[k])+' 米';
  b.onclick=()=>teleport(k);r.append(b);
 }
 if(!arr.length)r.innerHTML='<p>没找到这个地方，试试搜“图书馆”或“长椅”。</p>';
}
function togglePicker(open=picker.hidden){
 if(open&&large)toggleMap();
 picker.hidden=!open;$('#place').setAttribute('aria-expanded',open);
 if(open){$('#search').value='';results();if(matchMedia('(pointer:fine)').matches)$('#search').focus()}
}
$('#place').onclick=()=>{if(here)togglePicker()};$('#search').oninput=results;
$('#search').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('#results button')?.click()};
function hideTip(){clearTimeout(timer);$('#hint').classList.remove('show')}
document.addEventListener('pointerdown',e=>{
 hideTip();
 if(!e.target.closest('#picker,#place'))togglePicker(false);
 if(large&&!e.target.closest('#mapbox'))toggleMap();
});
function zoom(amount){magnify=clamp(amount,.74,2.1);requestDraw()}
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
 ++turnToken;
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
 const url=location.protocol==='file:'||['localhost','127.0.0.1','::1'].includes(location.hostname)?'https://jimmery11235.github.io/shupl-walk/#'+locationKey():location.origin+location.pathname+'#'+locationKey();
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
 if(large&&k!=='m'){
  if(k==='+'||k==='=')mapScale(1.35);else if(k==='-')mapScale(.74);
  else if(k.startsWith('arrow')){mapCenter=[mp.cx+({'arrowleft':-1,'arrowright':1}[k]||0)*48/mp.scale,mp.cy+({'arrowdown':-1,'arrowup':1}[k]||0)*48/mp.scale];drawMap()}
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
addEventListener('resize',requestDraw);followURL();
