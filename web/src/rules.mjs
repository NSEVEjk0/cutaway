// Browser-independent capsule movement, puzzles, saved campaign and hunter simulation.
export const PHYSICS=Object.freeze({radius:.22,standHeight:1.65,crouchHeight:.94,hunterRadius:.25,hunterHeight:1.85,walkSpeed:2.55,sprintSpeed:4.65,crouchSpeed:1.25,jumpVelocity:6,gravity:18,grid:.65});
const EPS=.0001,MODES=new Set(["dormant","patrol","investigate","search","chase","stunned"]),navCaches=new WeakMap();
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),finite=v=>typeof v==="number"&&Number.isFinite(v),height=s=>s.crouched?PHYSICS.crouchHeight:PHYSICS.standHeight,alive=s=>!s.dead&&!s.completed,active=(o,t)=>!o.takes||o.takes.includes(t);
const clone=s=>({...s,flags:{...s.flags},notes:[...(s.notes||[])],hunter:{...s.hunter,path:(s.hunter?.path||[]).map(p=>[...p])}});
const tuning=s=>s.difficulty==="story"?{speed:.72,sight:.75,hearing:.85,grace:1.4,drain:8}:{speed:1,sight:1,hearing:1,grace:1,drain:13};
export const sceneFor=(d,s)=>d.scenes[s.scene];
export const worldFor=(d,s)=>sceneFor(d,s).world||d.world;
export function objectInfo(d,s,id){const b=d.objects[id];return b?{...b,position:sceneFor(d,s).objectPositions?.[id]||b.position}:null;}
export function makeState(d,index=0,setting="standard"){
 const scene=clamp(Number.isInteger(index)?index:0,0,d.scenes.length-1),spec=d.scenes[scene],w=spec.world||d.world,spawn=spec.hunter?.spawn||[w.halfWidth-1,-w.halfLength+2];
 const s={scene,take:0,kept:spec.initialKept||null,x:w.start[0],z:w.start[1],y:0,vy:0,grounded:true,crouched:false,flashlight:true,stamina:100,sprinting:false,exhausted:false,noise:0,noiseX:w.start[0],noiseZ:w.start[1],time:0,cuts:0,completed:false,dead:false,hiding:null,returnX:w.start[0],returnZ:w.start[1],flags:{},notes:[],deaths:0,difficulty:setting==="story"?"story":"standard",jumps:0,landingCount:0,lastImpact:0,lastCutAt:-100,caughtReason:""};
 s.hunter={x:spawn[0],z:spawn[1],mode:"dormant",heading:0,alert:0,routeIndex:0,targetX:spawn[0],targetZ:spawn[1],timer:0,wakeAt:spec.hunter?.wakeFlag?-1:(spec.hunter?.graceTime||20)*tuning(s).grace,lastSeenX:spawn[0],lastSeenZ:spawn[1],lostTime:0,repath:0,path:[],pathIndex:0,noiseCooldown:0,seenHide:null,stunUntil:0,stalled:0};
 return s;
}
export function nativeObject(d,s,id,take=s.take){const a=sceneFor(d,s);return Boolean(a.native[id]?.includes(take))&&(a.objectUnlocks?.[id]||[]).every(f=>s.flags?.[f]===true)&&!(a.objectRemovals?.[id]||[]).some(f=>s.flags?.[f]===true);}
export const hasObject=(d,s,id,take=s.take,kept=s.kept)=>Boolean(d.objects[id])&&(kept===id||nativeObject(d,s,id,take));
export const objectOnSet=(d,s,id)=>hasObject(d,s,id)&&!(s.kept===id&&d.objects[id].portable);
export function inGap(d,x,z,s={scene:0}){const w=worldFor(d,s);return Math.abs(z)<w.gapHalfLength&&Math.abs(x)<w.halfWidth;}
function bounds(d,s,x,z,r=PHYSICS.radius){const w=worldFor(d,s);return finite(x)&&finite(z)&&Math.abs(x)<=w.halfWidth-r+EPS&&Math.abs(z)<=w.halfLength-r+EPS;}
function base(d,s,x,z,r=PHYSICS.radius){if(!bounds(d,s,x,z,r))return -Infinity;const w=worldFor(d,s);return Math.abs(z)>=w.gapHalfLength||hasObject(d,s,"bridge")&&Math.abs(x)<=w.bridgeHalfWidth-r+EPS?0:-Infinity;}
const overlaps=(o,x,z,r)=>Math.abs(x-o.x)<o.w/2+r-EPS&&Math.abs(z-o.z)<o.d/2+r-EPS;
function blocked(d,s,x,z,y,h,r=PHYSICS.radius){
 if(!bounds(d,s,x,z,r))return true;
 for(const o of sceneFor(d,s).obstacles||[])if(active(o,s.take)&&overlaps(o,x,z,r)&&y<o.height-EPS&&y+h>(o.minY||0)+EPS)return true;
 return !exitOpen(d,s)&&Math.abs(x)<1.42+r&&z<worldFor(d,s).exitZ-.65&&y<3.3;
}
function support(d,s,x,z,ceiling=Infinity,r=PHYSICS.radius){
 let floor=base(d,s,x,z,r);
 for(const o of sceneFor(d,s).obstacles||[])if(active(o,s.take)&&(o.minY||0)<=EPS&&o.height<=ceiling+EPS&&overlaps(o,x,z,r))floor=Math.max(floor,o.height);
 return floor;
}
export const walkable=(d,s,x,z)=>base(d,s,x,z)>-Infinity&&!blocked(d,s,x,z,s.y||0,height(s));
function canMove(d,s,x,z){return !blocked(d,s,x,z,s.y,height(s))&&(!s.grounded||base(d,s,x,z)>-Infinity||support(d,s,x,z,s.y+.03)>-Infinity);}
function emit(s,v){s.noise=Math.max(s.noise,clamp(v,0,1));s.noiseX=s.x;s.noiseZ=s.z;}
export function editingMark(d,s){
 if(s.hiding||s.dead||!s.grounded)return null;const w=worldFor(d,s);
 if(s.z>w.gapHalfLength&&Math.hypot(s.x-w.nearMark[0],s.z-w.nearMark[1])<=w.markRadius)return "near";
 if(sceneFor(d,s).farEditingMark&&s.z<-w.gapHalfLength&&Math.hypot(s.x-w.farMark[0],s.z-w.farMark[1])<=w.markRadius)return "far";
 return null;
}
export function cut(d,s,take){
 if(!alive(s))return {ok:false,reason:"This scene is no longer active."};
 if(s.hiding)return {ok:false,reason:"Leave your hiding place before making a cut."};
 if(!Number.isInteger(take)||take<0||take>=sceneFor(d,s).takeCount)return {ok:false,reason:"That take is not part of this scene."};
 if(take===s.take)return {ok:false,reason:"You are already in this take."};
 if(!s.grounded)return {ok:false,reason:"Land before changing the take."};
 if(s.time-s.lastCutAt<2.5)return {ok:false,reason:"Let the film settle before cutting again."};
 if(!editingMark(d,s))return {ok:false,reason:Math.abs(s.z)<worldFor(d,s).gapHalfLength?"Step off the bridge before cutting.":"Stand near a gold editing mark to change takes."};
 const n=clone(s);n.take=take;n.cuts++;n.lastCutAt=s.time;
 if(!canMove(d,n,n.x,n.z))return {ok:false,reason:"That cut would remove your footing."};
 emit(n,1);
 if(n.hunter.mode!=="dormant"){n.hunter.mode="stunned";n.hunter.stunUntil=s.time+2.2;n.hunter.targetX=n.x;n.hunter.targetZ=n.z;n.hunter.path=[];n.hunter.pathIndex=0;n.hunter.repath=0;}
 return {ok:true,state:n,message:"The cut buys a moment, but the Cutter heard it."};
}
export function objectDistance(d,s,id){
 const o=objectInfo(d,s,id);if(!o)return Infinity;
 if(id==="bridge"){const w=worldFor(d,s);return Math.hypot(s.x-clamp(s.x,-w.bridgeHalfWidth,w.bridgeHalfWidth),s.z-clamp(s.z,-w.gapHalfLength,w.gapHalfLength));}
 return Math.hypot(s.x-o.position[0],s.z-o.position[1]);
}
export function nearbyObjects(d,s){return s.hiding||!alive(s)?[]:Object.keys(sceneFor(d,s).native).filter(id=>objectOnSet(d,s,id)&&id!==s.kept&&objectDistance(d,s,id)<=objectInfo(d,s,id).reach).sort((a,b)=>objectDistance(d,s,a)-objectDistance(d,s,b));}
export function keep(d,s,id){
 if(!alive(s))return {ok:false,reason:"This scene is no longer active."};
 if(s.hiding)return {ok:false,reason:"Leave your hiding place before anchoring a prop."};
 if(!d.objects[id]||!Object.hasOwn(sceneFor(d,s).native,id))return {ok:false,reason:"That prop is not part of this location."};
 if(!objectOnSet(d,s,id)&&s.kept!==id)return {ok:false,reason:"That prop is not available in this take yet."};
 if(s.kept!==id&&objectDistance(d,s,id)>objectInfo(d,s,id).reach)return {ok:false,reason:"Walk closer to the prop first."};
 const n=clone(s);n.kept=s.kept===id?null:id;
 if(s.kept==="mara"&&n.kept!=="mara"&&!nativeObject(d,s,"mara"))return {ok:false,reason:"Mara would disappear in this take. Keep her until you both reach the exit."};
 if(!canMove(d,n,n.x,n.z)||inGap(d,n.x,n.z,n)&&base(d,n,n.x,n.z)===-Infinity)return {ok:false,reason:"Step off the bridge before letting it go."};
 if(s.scene===0&&s.z<-worldFor(d,s).gapHalfLength&&s.take===1&&n.kept!=="bridge")return {ok:false,reason:"Keep the bridge until you leave this location; the far side has no editing mark."};
 emit(n,.12);return {ok:true,state:n,kind:"prop",message:n.kept==="mara"?"Mara kept. Choose A at the gold circle, then leave together.":n.kept?objectInfo(d,s,id).name+" anchored. It survives the next cut.":"Anchor cleared."};
}
export function exitOpen(d,s){const a=sceneFor(d,s);return s.take===a.goalTake&&(!a.required||s.kept===a.required)&&(a.exitFlags||[]).every(f=>s.flags?.[f]===true);}
export function exitReason(d,s){
 const a=sceneFor(d,s);
 if((a.exitFlags||[]).some(f=>!s.flags?.[f]))return s.scene===0?"The projector has no power. Restore its breaker.":s.scene===1?"The ward's cabinet is still flooded.":"Mara's escape film is still incomplete.";
 if(s.take!==a.goalTake)return "The exit opens in Take "+d.takes[a.goalTake].id+".";
 if(a.required&&s.kept!==a.required)return a.required==="lamp"?"The night exit needs the lantern's battery.":a.required==="mara"?"Keep Mara beside the projector in C. Leave together.":"The final projector needs the anchored reel.";
 return "The exit is open. Keep your anchor and reach the light.";
}
export const atExit=(d,s)=>!s.dead&&!s.hiding&&s.grounded&&s.y<.25&&s.z<worldFor(d,s).exitZ&&Math.abs(s.x)<1.15&&exitOpen(d,s);
export function move(d,s,dx,dz){
 const n=clone(s);if(!alive(s)||s.hiding||!finite(dx)||!finite(dz))return n;
 const max=Math.max(worldFor(d,s).halfLength,worldFor(d,s).halfWidth)*4,len=Math.hypot(dx,dz);if(len>max){dx*=max/len;dz*=max/len;}
 const count=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.09));
 for(let i=0;i<count;i++){if(canMove(d,n,n.x+dx/count,n.z))n.x+=dx/count;if(canMove(d,n,n.x,n.z+dz/count))n.z+=dz/count;}
 if(atExit(d,n))n.completed=true;return n;
}
export function jump(d,s){
 if(!alive(s)||s.hiding)return {ok:false,reason:"You cannot jump from here."};if(!s.grounded)return {ok:false,reason:"You are already in the air."};
 const n=clone(s);n.vy=PHYSICS.jumpVelocity;n.grounded=false;n.jumps++;emit(n,.72);return {ok:true,state:n,kind:"jump"};
}
export function crouch(d,s,on=undefined){
 if(!alive(s))return {ok:false,reason:"This scene is no longer active."};const wanted=on===undefined?!s.crouched:Boolean(on);
 if(s.hiding&&!wanted)return {ok:false,reason:"Leave the cabinet before standing up."};
 if(!wanted&&blocked(d,s,s.x,s.z,s.y,PHYSICS.standHeight))return {ok:false,reason:"The ceiling is too low. Stay crouched until you clear the passage."};
 const n=clone(s);n.crouched=wanted;n.sprinting=false;return {ok:true,state:n,kind:"crouch"};
}
export function toggleLight(d,s){
 if(!alive(s))return {ok:false,reason:"This scene is no longer active."};if(s.hiding)return {ok:false,reason:"Keep your light off while hiding."};
 const n=clone(s);n.flashlight=!s.flashlight;emit(n,.04);return {ok:true,state:n,kind:"flashlight"};
}
function stationAvailable(d,s,a){return active(a,s.take)&&s.y+EPS>=(a.minPlayerY||0)&&Math.hypot(s.x-a.position[0],s.z-a.position[1])<=(a.reach||1.6);}
export function nearbyTarget(d,s){
 if(!alive(s))return null;if(s.hiding)return {type:"leave",id:s.hiding,label:"Leave the hiding place"};
 const list=nearbyObjects(d,s).map(id=>({type:"prop",id,label:id==="mara"?"Keep Mara":"Anchor "+objectInfo(d,s,id).name.toLowerCase(),distance:objectDistance(d,s,id)}));
 for(const a of sceneFor(d,s).stations||[])if(stationAvailable(d,s,a))list.push({type:"station",id:a.id,label:a.label,distance:Math.hypot(s.x-a.position[0],s.z-a.position[1])});
 for(const a of sceneFor(d,s).hidingSpots||[]){const dist=Math.hypot(s.x-a.position[0],s.z-a.position[1]);if(dist<=(a.reach||1.6))list.push({type:"hide",id:a.id,label:a.label,distance:dist});}
 list.sort((a,b)=>a.distance-b.distance);return list[0]||null;
}
export function interact(d,s,id){
 if(!alive(s))return {ok:false,reason:"This scene is no longer active."};
 if(s.hiding){if(id!==s.hiding&&id!=="leave")return {ok:false,reason:"Leave your hiding place first."};const n=clone(s);n.hiding=null;n.x=s.returnX;n.z=s.returnZ;return {ok:true,state:n,kind:"leave",message:"Stay low. Check the corridor before moving."};}
 if(d.objects[id])return keep(d,s,id);
 const scene=sceneFor(d,s),spot=(scene.hidingSpots||[]).find(a=>a.id===id);
 if(spot){
  if(!s.grounded||Math.hypot(s.x-spot.position[0],s.z-spot.position[1])>(spot.reach||1.6))return {ok:false,reason:"Walk closer to the hiding place."};
  const seen=canSeePlayer(d,s)||s.hunter.seenHide===id,n=clone(s);n.hiding=id;n.returnX=s.x;n.returnZ=s.z;n.x=spot.position[0];n.z=spot.position[1];n.crouched=true;n.flashlight=false;n.noise=0;n.sprinting=false;
  if(seen&&n.hunter.mode!=="dormant"&&n.hunter.mode!=="stunned"){n.hunter.seenHide=id;n.hunter.mode="investigate";n.hunter.targetX=n.x;n.hunter.targetZ=n.z;n.hunter.timer=3.2;n.hunter.path=[];n.hunter.repath=0;n.hunter.alert=1;}
  return {ok:true,state:n,kind:"hide",message:seen?"It saw you enter. This hiding place will not keep you safe.":"Hidden. Listen for the Cutter to move away."};
 }
 const a=(scene.stations||[]).find(a=>a.id===id);
 if(!a||!stationAvailable(d,s,a))return {ok:false,reason:"Move closer to that station in its active take."};
 if((a.requires||[]).some(f=>!s.flags[f]))return {ok:false,reason:"Another mechanism must be restored first."};
 if(a.kind==="note"&&a.requiredProp&&s.kept!==a.requiredProp&&!s.notes.includes(id))return {ok:false,reason:a.propHint||"Bring the required prop to inspect this clue."};
 const n=clone(s);
 if(a.kind==="note"){if(!n.notes.includes(id))n.notes.push(id);return {ok:true,state:n,kind:"note",message:"Clue added to your journal.",content:a.text};}
 if(a.grants?.length&&a.grants.every(f=>s.flags[f]))return {ok:true,state:n,kind:"solved",message:"Already working. "+(a.successText||"Continue to the exit.")};
 if(a.kind==="switch")return solve(d,s,id,[]);
 return {ok:true,state:n,kind:a.kind,content:a.text};
}
export function solve(d,s,id,values){
 if(!alive(s)||s.hiding)return {ok:false,reason:"You cannot use the mechanism from here."};
 const a=(sceneFor(d,s).stations||[]).find(a=>a.id===id);
 if(!a||a.kind==="note"||!stationAvailable(d,s,a))return {ok:false,reason:"Use the mechanism from nearby in its active take."};
 if((a.requires||[]).some(f=>!s.flags[f]))return {ok:false,reason:"Restore the preceding mechanism first."};
 if(a.grants?.length&&a.grants.every(f=>s.flags[f]))return {ok:true,state:clone(s),kind:"solved",message:"This mechanism is already restored."};
 if((a.requiredNotes||[]).some(id=>!s.notes.includes(id)))return {ok:false,reason:"Collect all three film fragments before editing the ending."};
 if(a.requiredProp&&s.kept!==a.requiredProp)return {ok:false,reason:"Keep the film reel from B before playing the ending."};
 const correct=a.solution||[],allowed=a.choices?new Set(a.choices.map(c=>c.value)):new Set([0,1,2,3,4,5,6,7,8,9]);
 if(!Array.isArray(values)||values.length!==correct.length||values.some(v=>!Number.isInteger(v)||!allowed.has(v)))return {ok:false,reason:"Set all three controls before confirming."};
 const n=clone(s);
 if(correct.some((v,i)=>values[i]!==v)){emit(n,.85);return {ok:false,state:n,reason:a.wrongText||"That order did not work. Check the instructions and try again.",kind:"wrong"};}
 if((a.grants||[]).length&&(a.grants||[]).every(f=>n.flags[f]))return {ok:true,state:n,kind:"solved",message:"This mechanism is already restored."};
 for(const f of a.grants||[])n.flags[f]=true;
 if(a.consumesProp&&n.kept===a.consumesProp)n.kept=null;
 emit(n,.9);
 const h=sceneFor(d,s).hunter;if(h?.wakeFlag&&n.flags[h.wakeFlag]&&n.hunter.wakeAt<0)n.hunter.wakeAt=s.time+(h.graceTime||20)*tuning(n).grace;
 if(n.hunter.mode!=="dormant"){n.hunter.mode="stunned";n.hunter.stunUntil=s.time+3.2;n.hunter.path=[];n.hunter.pathIndex=0;n.hunter.repath=0;}
 return {ok:true,state:n,kind:"solved",message:a.successText||"Mechanism restored. Continue to the exit."};
}
export function lineOfSight(d,s,ax,az,bx,bz,ay=1.7,by=(s.y||0)+height(s)){
 const start=[ax,ay,az],end=[bx,by,bz];
 for(const o of sceneFor(d,s).obstacles||[]){
  if(!active(o,s.take))continue;const lo=[o.x-o.w/2,o.minY||0,o.z-o.d/2],hi=[o.x+o.w/2,o.height,o.z+o.d/2];let enter=0,leave=1,hit=true;
  for(let i=0;i<3;i++){const delta=end[i]-start[i];if(Math.abs(delta)<1e-9){if(start[i]<lo[i]||start[i]>hi[i]){hit=false;break;}}else{let a=(lo[i]-start[i])/delta,b=(hi[i]-start[i])/delta;if(a>b)[a,b]=[b,a];enter=Math.max(enter,a);leave=Math.min(leave,b);if(enter>leave){hit=false;break;}}}
  if(hit&&leave>.001&&enter<.999)return false;
 }
 return true;
}
export function canSeePlayer(d,s){
 const h=s.hunter;if(s.hiding||s.dead||h.mode==="dormant"||h.mode==="stunned")return false;
 const dx=s.x-h.x,dz=s.z-h.z,dist=Math.hypot(dx,dz),range=Math.max(2.8,(sceneFor(d,s).hunter.visionRange||8)*tuning(s).sight*(s.take===1?.72:s.take===2?.90:1)+(s.flashlight?2.6:0)-(s.crouched?1.5:0));
 if(dist>range||dist>1.55&&(-Math.sin(h.heading)*dx-Math.cos(h.heading)*dz)/dist<.2)return false;
 return lineOfSight(d,s,h.x,h.z,s.x,s.z);
}
function hunterWalkable(d,s,x,z){return base(d,s,x,z,PHYSICS.hunterRadius)>-Infinity&&!blocked(d,s,x,z,0,PHYSICS.hunterHeight,PHYSICS.hunterRadius);}
function graphFor(d,s){
 let cache=navCaches.get(d);if(!cache){cache=new Map();navCaches.set(d,cache);}const key=s.scene+":"+s.take+":"+Number(hasObject(d,s,"bridge"))+":"+Number(exitOpen(d,s));if(cache.has(key))return cache.get(key);
 const w=worldFor(d,s),r=PHYSICS.hunterRadius,cell=PHYSICS.grid,x0=-w.halfWidth+r,z0=-w.halfLength+r,nx=Math.floor((2*w.halfWidth-2*r)/cell)+1,nz=Math.floor((2*w.halfLength-2*r)/cell)+1,pass=new Uint8Array(nx*nz);
 for(let iz=0;iz<nz;iz++)for(let ix=0;ix<nx;ix++)if(hunterWalkable(d,s,x0+ix*cell,z0+iz*cell))pass[iz*nx+ix]=1;
 const g={x0,z0,nx,nz,pass,cell};cache.set(key,g);return g;
}
function nearest(g,x,z){
 const ix=clamp(Math.round((x-g.x0)/g.cell),0,g.nx-1),iz=clamp(Math.round((z-g.z0)/g.cell),0,g.nz-1);let best=-1,dist=Infinity;
 for(let r=0;r<=7;r++){for(let dz=-r;dz<=r;dz++)for(let dx=-r;dx<=r;dx++){if(r&&Math.abs(dx)!==r&&Math.abs(dz)!==r)continue;const px=ix+dx,pz=iz+dz;if(px<0||px>=g.nx||pz<0||pz>=g.nz)continue;const n=pz*g.nx+px;if(!g.pass[n])continue;const d2=(g.x0+px*g.cell-x)**2+(g.z0+pz*g.cell-z)**2;if(d2<dist-EPS){dist=d2;best=n;}}if(best>=0)return best;}return -1;
}
function pathTo(d,s,x,z,tx,tz){
 const g=graphFor(d,s),a=nearest(g,x,z),b=nearest(g,tx,tz);if(a<0||b<0)return [];
 const prev=new Int32Array(g.pass.length);prev.fill(-2);prev[a]=-1;const queue=new Int32Array(g.pass.length);queue[0]=a;let read=0,write=1;
 while(read<write&&prev[b]===-2){const n=queue[read++],ix=n%g.nx,iz=Math.floor(n/g.nx);for(const [dx,dz]of [[0,-1],[-1,0],[1,0],[0,1]]){const px=ix+dx,pz=iz+dz;if(px<0||px>=g.nx||pz<0||pz>=g.nz)continue;const k=pz*g.nx+px;if(g.pass[k]&&prev[k]===-2){prev[k]=n;queue[write++]=k;}}}
 if(prev[b]===-2)return [];const path=[];let p=b;while(p!==a&&p>=0){path.push([g.x0+(p%g.nx)*g.cell,g.z0+Math.floor(p/g.nx)*g.cell]);p=prev[p];}path.reverse();if(!path.length)path.push([tx,tz]);return path;
}
function mode(h,value){if(h.mode!==value){h.mode=value;h.path=[];h.pathIndex=0;h.repath=0;h.stalled=0;}}
function capture(s,reason="caught"){if(!s.dead){s.dead=true;s.deaths++;s.caughtReason=reason;s.sprinting=false;}}
function hunterTick(d,s,dt){
 const h=s.hunter,a=sceneFor(d,s).hunter,t=tuning(s);if(!a)return;
 if(a.wakeFlag&&!s.flags[a.wakeFlag]){h.mode="dormant";h.alert=0;return;}
 if(h.wakeAt<0)h.wakeAt=s.time+(a.graceTime||20)*t.grace;if(s.time<h.wakeAt){h.mode="dormant";h.alert=0;return;}
 if(h.mode==="dormant")mode(h,"patrol");h.noiseCooldown=Math.max(0,h.noiseCooldown-dt);h.repath-=dt;
 if(h.mode==="stunned"){if(s.time<h.stunUntil){h.alert=Math.max(0,h.alert-dt*.15);return;}mode(h,"investigate");h.timer=7;}
 const visible=canSeePlayer(d,s);
 if(visible){mode(h,"chase");h.lastSeenX=s.x;h.lastSeenZ=s.z;h.targetX=s.x;h.targetZ=s.z;h.lostTime=0;h.timer=8;h.seenHide=null;h.alert=Math.min(1,h.alert+dt*1.6);}
 else if(h.mode==="chase"){h.lostTime+=dt;if(h.lostTime>.65){mode(h,"investigate");h.targetX=h.lastSeenX;h.targetZ=h.lastSeenZ;h.timer=8;}}
 const hearing=(a.hearingRange||8)*t.hearing*s.noise*1.2*(lineOfSight(d,s,h.x,h.z,s.noiseX,s.noiseZ,1.7,.6)?1:.65);
 if(!visible&&!s.hiding&&h.noiseCooldown<=0&&s.noise>.1&&Math.hypot(h.x-s.noiseX,h.z-s.noiseZ)<=hearing){mode(h,"investigate");h.targetX=s.noiseX;h.targetZ=s.noiseZ;h.timer=8;h.noiseCooldown=.9;h.alert=Math.max(h.alert,.55);h.repath=0;}
 if(h.mode==="patrol"){const route=a.route||[a.spawn],target=route[h.routeIndex%route.length];h.targetX=target[0];h.targetZ=target[1];if(Math.hypot(h.x-h.targetX,h.z-h.targetZ)<.8){h.routeIndex=(h.routeIndex+1)%route.length;h.targetX=route[h.routeIndex][0];h.targetZ=route[h.routeIndex][1];h.repath=0;}h.alert=Math.max(0,h.alert-dt*.2);}
 if(h.mode==="search"){h.timer-=dt;h.heading+=dt*.55;h.alert=Math.max(.1,h.alert-dt*.065);if(h.timer<=0){if(h.seenHide&&s.hiding===h.seenHide){capture(s);return;}h.seenHide=null;mode(h,"patrol");}return;}
 if(h.repath<=0||h.pathIndex>=h.path.length){h.path=pathTo(d,s,h.x,h.z,h.targetX,h.targetZ);h.pathIndex=0;h.repath=h.mode==="chase"?.6:h.mode==="patrol"?1.7:.9;}
 let point=h.path[h.pathIndex];if(point&&Math.hypot(h.x-point[0],h.z-point[1])<.16){h.pathIndex++;point=h.path[h.pathIndex];}
 const ox=h.x,oz=h.z;
 if(base(d,s,h.x,h.z,PHYSICS.hunterRadius)===-Infinity&&Math.abs(h.z)<worldFor(d,s).gapHalfLength){const goal=(h.z<0?-1:1)*(worldFor(d,s).gapHalfLength+.35),dz=clamp(goal-h.z,-a.patrolSpeed*dt,a.patrolSpeed*dt);h.z+=dz;h.heading=dz<0?0:Math.PI;h.repath=0;}
 else if(point){const dx=point[0]-h.x,dz=point[1]-h.z,len=Math.hypot(dx,dz),v=(h.mode==="chase"?a.chaseSpeed:a.patrolSpeed)*t.speed,amount=Math.min(len,v*dt);if(len>EPS){h.heading=Math.atan2(-dx,-dz);const mx=dx/len*amount,mz=dz/len*amount;if(hunterWalkable(d,s,h.x+mx,h.z))h.x+=mx;if(hunterWalkable(d,s,h.x,h.z+mz))h.z+=mz;}}
 h.stalled=Math.hypot(h.x-ox,h.z-oz)<.002?h.stalled+dt:0;
 if(h.mode==="patrol"&&h.stalled>1.5){h.routeIndex=(h.routeIndex+1)%(a.route||[a.spawn]).length;h.repath=0;h.stalled=0;}
 if(!s.hiding&&Math.hypot(h.x-s.x,h.z-s.z)<.68&&lineOfSight(d,s,h.x,h.z,s.x,s.z)){capture(s);h.alert=1;return;}
 if(h.mode==="investigate"&&(Math.hypot(h.x-h.targetX,h.z-h.targetZ)<.8||h.stalled>1)){mode(h,"search");h.timer=h.seenHide?3.2:7;}
}
function moveTick(d,s,input,dt){
 const ox=s.x,oz=s.z;let mx=finite(input.moveX)?input.moveX:0,mz=finite(input.moveZ)?input.moveZ:0,len=Math.hypot(mx,mz);if(len>1){mx/=len;mz/=len;}const moving=len>.025&&!s.hiding;
 if(input.sprint&&moving&&s.crouched&&!blocked(d,s,s.x,s.z,s.y,PHYSICS.standHeight))s.crouched=false;
 if(s.stamina<=1)s.exhausted=true;if(s.stamina>=22)s.exhausted=false;s.sprinting=Boolean(input.sprint)&&moving&&!s.crouched&&!s.exhausted&&s.stamina>1;
 const speed=s.crouched?PHYSICS.crouchSpeed:s.sprinting?PHYSICS.sprintSpeed:PHYSICS.walkSpeed;
 s.stamina=s.sprinting?Math.max(0,s.stamina-tuning(s).drain*dt):Math.min(100,s.stamina+(moving?10:16)*dt);
 if(!s.hiding){
  if(!s.grounded){const oy=s.y,ov=s.vy;s.vy-=PHYSICS.gravity*dt;let ny=s.y+s.vy*dt;if(s.vy>0&&blocked(d,s,s.x,s.z,ny,height(s))){s.vy=0;ny=s.y;}const f=support(d,s,s.x,s.z,oy+.02);if(s.vy<=0&&f>-Infinity&&ny<=f&&oy>=f-EPS){s.y=f;s.vy=0;s.grounded=true;s.landingCount++;s.lastImpact=Math.abs(ov);emit(s,Math.min(.85,.25+s.lastImpact*.07));}else s.y=ny;}
  if(canMove(d,s,s.x+mx*speed*dt,s.z))s.x+=mx*speed*dt;if(canMove(d,s,s.x,s.z+mz*speed*dt))s.z+=mz*speed*dt;
  const f=support(d,s,s.x,s.z,s.y+.02);if(s.grounded&&(f===-Infinity||f<s.y-.05)){s.grounded=false;s.vy=0;}
  if(Math.hypot(s.x-ox,s.z-oz)>EPS)emit(s,s.crouched?.065:s.sprinting?.82:.28);
 }
 if(s.y<-1.1)capture(s,"fall");
}
export function step(d,s,input={},dt=0){
 const n=clone(s);if(!alive(s)||!finite(dt)||dt<=0)return n;const elapsed=Math.min(dt,.12),count=Math.max(1,Math.ceil(elapsed/.04)),slice=elapsed/count;
 for(let i=0;i<count&&alive(n);i++){n.time+=slice;n.noise*=Math.exp(-slice*4.5);moveTick(d,n,input,slice);if(!n.dead)hunterTick(d,n,slice);if(atExit(d,n))n.completed=true;}return n;
}
export function retry(d,s){
 const n=makeState(d,s.scene,s.difficulty);n.flags={...s.flags};n.notes=[...(s.notes||[])];n.kept=s.kept;n.cuts=s.cuts;n.deaths=s.deaths;n.jumps=s.jumps;n.hunter.wakeAt=sceneFor(d,s).hunter?.wakeFlag&&!n.flags[sceneFor(d,s).hunter.wakeFlag]?-1:12*tuning(n).grace;return n;
}
export function objectiveText(d,s){
 if(s.dead)return s.caughtReason==="fall"?"The pit swallowed that take. Retry from the checkpoint.":"The Cutter found you. Retry; your solved mechanisms are safe.";
 if(s.hiding)return s.hunter.seenHide===s.hiding?"It saw you enter. Leave before it searches this cabinet.":"Hidden. Listen and wait for the hunt to pass.";
 if(s.scene===0){if(!s.flags.power)return s.take!==0?"Choose A at the gold circle to reach the exit power panel.":s.notes.includes("projection-poster")?"Power the projector and door release within the 6-unit limit.":"Restore the exit power. Read the wiring diagram on the left.";if(s.kept!=="bridge")return s.take!==0?"Switch back to A and keep its bridge before returning to Blackout.":"Keep the bridge beside the gap. It will stay when the room changes.";if(s.take!==1)return "Stand on the gold circle and choose B: Blackout.";return "Cross your kept bridge and walk through the green EXIT.";}
 if(s.scene===1){if(!s.flags.drained)return s.notes.includes("valve-note")?"Stop the incoming water, drain the cabinet, then open its latch.":"Crouch through the right service passage for the plumbing instructions.";if(s.kept!=="lamp")return "Keep the released lantern on the left in A.";if(s.z>0)return "Carry the lantern across the bridge in A. Keep it, not the bridge.";if(s.take!==2)return "At the gold circle across the gap, choose C: Night ward.";return "Carry the lantern to the night exit's battery connector.";}
 if(s.flags.aligned&&s.flags.reelLoaded){if(s.kept!=="mara")return "Mara is beside the restored projector in C. Keep her through the final cut.";if(s.take!==0)return "Keep Mara and choose A at the gold circle. The exit home is there.";return "The missing seconds are restored. Take Mara through the green EXIT.";}
 if(!s.notes.includes("carrier-note"))return s.kept!=="lamp"?"Keep B's backup lantern to power A's inspection lightbox.":"Use your lantern on A's lightbox. Jump onto the left platform.";
 if(!s.notes.includes("interval-note")&&!s.flags.aligned)return "Collect the next film fragment on the right in B.";
 if(s.kept!=="reel")return "Keep the film reel on the right in B.";
 if(s.z>0)return "Switch to A and carry the reel across its bridge.";
 if(s.take!==2)return "Choose C at the far gold circle to find the last fragment.";
 if(!s.flags.aligned)return s.notes.includes("echo-note")?"Use the editing desk. Arrange the escape scene from beginning to end.":"Collect the last film fragment on the far left.";
 return "Load the restored reel, then keep Mara through the last cut.";
}
export function nextObjective(d,s){
 if(!alive(s)||s.hiding)return null;
 const w=worldFor(d,s),scene=sceneFor(d,s),near=s.z>=0;
 const circle=take=>({label:"Gold circle → choose "+d.takes[take].id,position:near?w.nearMark:w.farMark});
 const locate=(id,take,label)=>{
  const position=scene.stations.find(a=>a.id===id)?.position||objectInfo(d,s,id)?.position;
  if(!position)return null;
  // Reach the correct side on A's bridge before changing a version that removes it.
  if(s.scene>0&&(position[1]>=0)!==near){if(s.take!==0)return circle(0);return {label:"Cross bridge to "+(near?"far":"near")+" gold circle",position:near?w.farMark:w.nearMark};}
  return s.take!==take?circle(take):{label,position};
 };
 if(s.scene===0){
  if(!s.flags.power)return s.notes.includes("projection-poster")?locate("projection-breaker",0,"Exit power panel"):locate("projection-poster",0,"Wiring diagram");
  if(s.kept!=="bridge")return s.take!==0?circle(0):{label:"Keep the bridge",position:[0,4.5]};
  return s.take!==1?circle(1):{label:"Cross bridge to EXIT",position:[0,w.exitZ]};
 }
 if(s.scene===1){
  if(!s.flags.drained)return s.notes.includes("valve-note")?locate("drain-controls",0,"Lamp cabinet controls"):locate("valve-note",0,"Instructions · crouch through duct");
  if(s.kept!=="lamp")return locate("lamp",0,"Keep the emergency lantern");
  if(near)return s.take!==0?circle(0):{label:"Cross bridge with the lantern",position:w.farMark};
   return s.take!==2?circle(2):{label:"Battery connector at EXIT",position:[0,w.exitZ]};
 }
 if(s.flags.aligned&&s.flags.reelLoaded){if(s.kept!=="mara")return locate("mara",2,"Keep Mara beside the projector");return s.take!==0?circle(0):{label:"Exit together with Mara",position:[0,w.exitZ]};}
 if(!s.notes.includes("carrier-note"))return s.kept!=="lamp"?locate("lamp",1,"Backup lantern for the lightbox"):locate("carrier-note",0,"Inspection lightbox · jump onto platform");
 if(!s.notes.includes("interval-note")&&!s.flags.aligned)return locate("interval-note",1,"Door film fragment");
 if(s.kept!=="reel")return locate("reel",1,"Keep the film reel");
 if(near)return s.take!==0?circle(0):{label:"Cross bridge with the reel",position:w.farMark};
 if(s.take!==2)return circle(2);
 if(!s.flags.aligned)return s.notes.includes("echo-note")?locate("transmitter",2,"Film editing desk"):locate("echo-note",2,"Escape film fragment");
 return {label:"Final EXIT",position:[0,w.exitZ]};
}
export function nextHint(d,s){if(s.scene===0)return !s.flags.power?(s.notes.includes("projection-poster")?1:0):s.kept!=="bridge"||s.take!==1?2:3;if(s.scene===1)return !s.flags.drained?(s.notes.includes("valve-note")?1:0):s.kept!=="lamp"||s.z>0?2:3;if(s.flags.aligned)return 4;if(!s.notes.includes("carrier-note"))return 0;if(!s.notes.includes("interval-note")||s.kept!=="reel")return 1;return s.z>0||s.take!==2?2:3;}
export const serializeProgress=(d,s,finished=false)=>JSON.stringify({version:3,scene:s.scene,finished:Boolean(finished||s.completed&&s.scene===d.scenes.length-1),state:clone(s)});
export function loadProgress(d,raw){
 try{
  if(typeof raw!=="string"||raw.length>100000)return null;const p=JSON.parse(raw);if(!p||!Number.isInteger(p.scene)||p.scene<0||p.scene>=d.scenes.length)return null;
  if(p.version===1)return {scene:0,finished:false,state:makeState(d)};
   if(![2,3].includes(p.version)||!p.state||typeof p.state!=="object"||Array.isArray(p.state))return null;const s=p.state,a=d.scenes[p.scene];
  if(s.scene!==p.scene||!Number.isInteger(s.take)||s.take<0||s.take>=a.takeCount||s.kept!==null&&(!d.objects[s.kept]||!Object.hasOwn(a.native,s.kept)))return null;
  for(const k of ["x","z","y","vy","stamina","noise","noiseX","noiseZ","time","lastCutAt","lastImpact","returnX","returnZ"])if(!finite(s[k]))return null;
  for(const k of ["cuts","deaths","jumps","landingCount"])if(!Number.isSafeInteger(s[k])||s[k]<0||s[k]>1000000)return null;
  for(const k of ["grounded","crouched","flashlight","sprinting","exhausted","completed","dead"])if(typeof s[k]!=="boolean")return null;
  if(!["standard","story"].includes(s.difficulty)||s.stamina<0||s.stamina>100||s.noise<0||s.noise>1||s.time<0||s.time>10000000||s.y<-1.5||s.y>5||Math.abs(s.vy)>40)return null;
  if(!s.flags||typeof s.flags!=="object"||Array.isArray(s.flags))return null;const flags=new Set((a.stations||[]).flatMap(x=>x.grants||[]));if(Object.entries(s.flags).some(([f,v])=>!flags.has(f)||typeof v!=="boolean"))return null;
  if(s.kept&&(!(a.native[s.kept]||[]).length||p.version===2&&s.kept==="mara"))return null;
  if(p.version===3&&s.kept&&((a.objectUnlocks?.[s.kept]||[]).some(f=>!s.flags[f])||(a.objectRemovals?.[s.kept]||[]).some(f=>s.flags[f])))return null;
   if(p.version===3&&s.scene===2&&Boolean(s.flags.aligned)!==Boolean(s.flags.reelLoaded))return null;
  const notes=new Set((a.stations||[]).filter(x=>x.kind==="note").map(x=>x.id));if(!Array.isArray(s.notes)||s.notes.length>notes.size||s.notes.some(x=>!notes.has(x))||new Set(s.notes).size!==s.notes.length)return null;
  if(s.hiding!==null&&!(a.hidingSpots||[]).some(x=>x.id===s.hiding))return null;
  if(!bounds(d,s,s.x,s.z)||!bounds(d,s,s.returnX,s.returnZ))return null;
  const h=s.hunter;if(!h||!MODES.has(h.mode)||!bounds(d,s,h.x,h.z,PHYSICS.hunterRadius))return null;
  for(const k of ["heading","alert","targetX","targetZ","timer","wakeAt","lastSeenX","lastSeenZ","lostTime","repath","noiseCooldown","stunUntil","stalled"])if(!finite(h[k]))return null;
  if(h.alert<0||h.alert>1||!Number.isInteger(h.routeIndex)||h.routeIndex<0||h.routeIndex>1000000||!Number.isInteger(h.pathIndex)||h.pathIndex<0)return null;
  if(!Array.isArray(h.path)||h.path.length>1000||h.path.some(x=>!Array.isArray(x)||x.length!==2||!bounds(d,s,x[0],x[1],PHYSICS.hunterRadius)))return null;
  if(h.seenHide!==null&&!(a.hidingSpots||[]).some(x=>x.id===h.seenHide))return null;
  if(p.version===2)return {scene:0,finished:false,state:makeState(d,0,s.difficulty)};
  if(blocked(d,s,s.x,s.z,s.y,height(s)))return null;
  if(s.grounded&&(support(d,s,s.x,s.z,s.y+.03)===-Infinity||Math.abs(support(d,s,s.x,s.z,s.y+.03)-s.y)>.05))return null;
  const n=clone(s);n.hunter.path=[];n.hunter.pathIndex=0;n.hunter.repath=0;
  if(n.dead||n.y<-.2)return {scene:p.scene,finished:false,state:retry(d,n)};
  const finished=p.finished===true&&p.scene===d.scenes.length-1&&n.completed&&atExit(d,n);
  return {scene:p.scene,finished,state:n};
 }catch{return null;}
}
