// Physical rules for the original Ward 13 chapter. No browser or renderer dependencies.
export const PHYSICS=Object.freeze({radius:.22,hunterRadius:.27,stand:1.66,crouch:.92,walk:2.55,run:4.65,creep:1.22,step:.22,jump:5.2,gravity:16,grid:.36});
const EPS=1e-5, clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),finite=n=>typeof n==="number"&&Number.isFinite(n),navCaches=new WeakMap();
const live=s=>!s.dead&&!s.completed,body=s=>s.crouched?PHYSICS.crouch:PHYSICS.stand;
export const clone=s=>({...s,flags:{...s.flags},circuits:[...s.circuits],notes:[...s.notes],items:Object.fromEntries(Object.entries(s.items).map(([k,v])=>[k,v?{...v}:null])),doors:Object.fromEntries(Object.entries(s.doors).map(([k,v])=>[k,{...v}])),sound:{...s.sound},hunter:{...s.hunter,path:(s.hunter.path||[]).map(p=>[...p])},mara:s.mara?{...s.mara,path:(s.mara.path||[]).map(p=>[...p])}:null});
const inside=(b,x,z,pad=0)=>x>=b[0]+pad-EPS&&x<=b[1]-pad+EPS&&z>=b[2]+pad-EPS&&z<=b[3]-pad+EPS;
export function floorAt(d,x,z){
 if(!finite(x)||!finite(z)||!inside(d.bounds,x,z))return -Infinity;
 if(inside(d.stairs.bounds,x,z))return -clamp(Math.ceil((z-d.stairs.bounds[2])/(6/d.stairs.steps)-EPS),0,d.stairs.steps)*d.stairs.rise/d.stairs.steps;
 for(const r of d.rooms)if(inside(r.bounds,x,z))return r.floor;
 return -Infinity;
}
export function roomAt(d,s){if(s.y<-.15)return s.z<11?"stairs":"recovery";return d.rooms.find(r=>r.id!=="recovery"&&r.id!=="triage"&&inside(r.bounds,s.x,s.z))?.id||(s.z>=4?"triage":"hall");}
const circle=(o,x,z,r)=>{const dx=x-clamp(x,o.x-o.w/2,o.x+o.w/2),dz=z-clamp(z,o.z-o.d/2,o.z+o.d/2);return dx*dx+dz*dz<(r-EPS)**2;};
export function doorBox(d,s,a){const v=s.doors[a.id]?.amount||0,shift=v*(a.width+.13);return {id:a.id,x:a.x+(a.axis==="x"?shift:0),z:a.z+(a.axis==="z"?shift:0),w:a.axis==="x"?a.width:.13,d:a.axis==="z"?a.width:.13,bottom:a.bottom,top:a.bottom+a.height,door:true};}
export function solids(d,s,nav=false){
 const out=[...d.walls,...d.rooms.filter(a=>a.tone!=="outside").map(a=>({id:"ceiling-"+a.id,x:(a.bounds[0]+a.bounds[1])/2,z:(a.bounds[2]+a.bounds[3])/2,w:a.bounds[1]-a.bounds[0],d:a.bounds[3]-a.bounds[2],bottom:a.ceiling,top:a.ceiling+.12})),...d.furniture.map(a=>({...a,top:a.bottom+a.height})),...d.hides.map(a=>({id:a.id,x:a.x,z:a.z,w:1.25,d:1.2,bottom:a.y,top:a.y+2.2}))];
 for(const a of d.doors){if(nav&&!a.lock)continue;out.push(doorBox(d,s,a));}
 return out;
}
export function blocked(d,s,x,z,y,h=body(s),r=PHYSICS.radius,nav=false){
 if(!inside(d.bounds,x,z,r)||floorAt(d,x,z)===-Infinity)return true;
 return solids(d,s,nav).some(o=>y<o.top-EPS&&y+h>o.bottom+EPS&&circle(o,x,z,r));
}
export function supportAt(d,s,x,z,ceiling=Infinity,r=PHYSICS.radius){
 let y=floorAt(d,x,z);if(y===-Infinity)return y;
 for(const o of d.furniture)if(o.bottom+o.height<=ceiling+EPS&&circle(o,x,z,r))y=Math.max(y,o.bottom+o.height);
 return y;
}
function rayBox(a,b,o){
 let entry=0,leave=1;
 const lo=[o.x-o.w/2,o.bottom,o.z-o.d/2],hi=[o.x+o.w/2,o.top,o.z+o.d/2];
 for(let i=0;i<3;i++){const v=b[i]-a[i];if(Math.abs(v)<EPS){if(a[i]<lo[i]||a[i]>hi[i])return null;}else{let u=(lo[i]-a[i])/v,w=(hi[i]-a[i])/v;if(u>w)[u,w]=[w,u];entry=Math.max(entry,u);leave=Math.min(leave,w);if(entry>leave)return null;}}
 return leave>.002&&entry<.995?entry:null;
}
export function sight(d,s,a,b,ignoreId=null){
 if(solids(d,s).some(o=>o.id!==ignoreId&&rayBox(a,b,o)!==null))return false;
 for(let i=1;i<20;i++){const t=i/20,x=a[0]+(b[0]-a[0])*t,z=a[2]+(b[2]-a[2])*t,y=a[1]+(b[1]-a[1])*t;if(floorAt(d,x,z)>y+.04)return false;}
 return true;
}
export function soundRange(d,s,x=s.sound.x,z=s.sound.z,y=s.sound.y,strength=s.sound.level){
 const h=s.hunter,a=[h.x,h.y+1.4,h.z],b=[x,y+.6,z];
 const crossings=d.walls.reduce((n,o)=>n+(rayBox(a,b,o)!==null?1:0),0)+d.doors.reduce((n,o)=>n+(rayBox(a,b,doorBox(d,s,o))!==null?1:0),0);
 return d.hunter.hearing*strength*(s.difficulty==="story"?.8:1)*Math.max(.16,Math.pow(.64,crossings))*(Math.abs(h.y-y)>1.1?.48:1);
}
export function heardNoise(d,s){return s.time-s.sound.at<.7&&s.sound.level>.1&&Math.hypot(s.hunter.x-s.sound.x,s.hunter.z-s.sound.z)<=soundRange(d,s);}
export function seesPlayer(d,s){
 const h=s.hunter;if(s.hiding||s.dead)return false;
 const dx=s.x-h.x,dz=s.z-h.z,distance=Math.hypot(dx,dz),range=d.hunter.vision*(s.difficulty==="story"?.78:1)+(s.flashlight?1.3:0)-(s.crouched?1.8:0);
 if(distance>range||distance>1.25&&(-Math.sin(h.heading)*dx-Math.cos(h.heading)*dz)/Math.max(distance,EPS)<.52)return false;
 return sight(d,s,[h.x,h.y+1.68,h.z],[s.x,s.y+(s.crouched?.72:1.36),s.z]);
}
function hunterState(d){const [x,z]=d.hunter.spawn;return {x,z,y:floorAt(d,x,z),mode:"patrol",heading:Math.PI/2,route:0,targetX:x,targetZ:z,lastX:x,lastZ:z,lost:0,search:0,alert:0,suspicion:0,heardAt:-10,hesitation:0,seenHide:null,path:[],pathIndex:0,repath:0,stalled:0};}
export function makeState(d,difficulty="standard"){
 const [x,z]=d.spawn;
 return {schema:d.schema,x,z,y:floorAt(d,x,z),vy:0,grounded:true,crouched:false,flashlight:true,held:null,stamina:100,sprinting:false,exhausted:false,runReleased:true,noise:0,sound:{x,z,y:floorAt(d,x,z),level:0,at:-10},time:0,stepClock:0,landings:0,jumps:0,actions:0,deaths:0,dead:false,completed:false,caughtReason:"",hiding:null,returnX:x,returnZ:z,checkpoint:"recovery",difficulty:difficulty==="story"?"story":"standard",flags:{pried:false,cabinetOpen:false,fuseInstalled:false,sterilePowered:false,alarmMuted:false,chainCut:false,freed:false,filmRestored:false,bottleBroken:false},circuits:[false,false,false],notes:[],items:Object.fromEntries(d.items.map(a=>[a.id,{x:a.x,z:a.z,y:a.y}])),doors:Object.fromEntries(d.doors.map(a=>[a.id,{target:a.initial,amount:a.initial?1:0}])),hunter:hunterState(d),mara:null};
}
function emit(s,level,x=s.x,z=s.z,y=s.y){s.noise=Math.max(s.noise,level);s.sound={x,z,y,level,at:s.time};}
const result=(state,kind,message="",extra={})=>({ok:true,state,kind,message,...extra}),fail=(reason,state,kind="denied")=>({ok:false,reason,state,kind});
const reachable=(d,s,a,reach=1.8)=>Math.hypot(s.x-a.x,s.z-a.z)<=reach&&Math.abs(a.y-(s.y+1.1))<2.05&&sight(d,s,[s.x,s.y+(s.crouched?.82:1.55),s.z],[a.x,a.y,a.z],a.id||null);
export function itemVisible(d,s,id){const a=d.items.find(a=>a.id===id);return Boolean(a&&s.items[id]&&(!a.requires||s.flags[a.requires]));}
export function targets(d,s,yaw=0){
 if(!live(s))return [];
 if(s.hiding)return [{id:s.hiding,type:"leave",name:"Leave hiding",x:s.x,z:s.z,y:s.y+1,distance:0}];
 const list=[];
 for(const a of d.items)if(itemVisible(d,s,a.id))list.push({...a,...s.items[a.id],type:"item",name:(s.held?"Swap for ":"Pick up ")+a.name.toLowerCase()});
 for(const a of d.notes)list.push({...a,type:"note",name:(s.notes.includes(a.id)?"Reread ":"Read ")+a.title});
 for(const a of d.stations){if(a.id==="cabinet"&&s.flags.cabinetOpen)continue;list.push({...a,...(a.id==="mara"&&s.mara?{x:s.mara.x,z:s.mara.z,y:s.mara.y+1.3,name:"Speak to Mara"}:{}),type:"station"});}
 for(const a of d.doors)list.push({...a,y:a.bottom+1.1,type:"door",name:a.lock&&!s.flags[a.lock]?a.name:(s.doors[a.id].target?"Close ":"Open ")+a.name.toLowerCase()});
 for(const a of d.hides)list.push({...a,x:a.entryX,z:a.entryZ,y:a.y+1.1,type:"hide"});
 return list.filter(a=>reachable(d,s,a,a.type==="hide"?1.2:1.8)).map(a=>({...a,distance:Math.hypot(s.x-a.x,s.z-a.z)})).filter(a=>{const facing=(-Math.sin(yaw)*(a.x-s.x)-Math.cos(yaw)*(a.z-s.z))/Math.max(a.distance,EPS);return s.mara&&a.id==="mara"?facing>.75:a.distance<.65||facing>.38;}).sort((a,b)=>(s.mara?Number(a.id==="mara")-Number(b.id==="mara"):0)||a.distance-b.distance);
}
export const nearbyTarget=(d,s,yaw=0)=>targets(d,s,yaw)[0]||null;
function placeItem(d,s,id,yaw=0){
 for(const [dx,dz]of [[-Math.sin(yaw)*.48,-Math.cos(yaw)*.48],[0,0],[.4,0],[-.4,0],[0,.4]]){const x=s.x+dx,z=s.z+dz,y=supportAt(d,s,x,z,s.y+.23)+.12;if(finite(y)&&!blocked(d,s,x,z,y,.12,.055)){s.items[id]={x,z,y};return true;}}
 return false;
}
export function drop(d,s,yaw=0){
 if(!live(s)||s.hiding)return fail("Leave hiding before dropping a tool.");if(!s.held)return fail("Your hands are already empty.");if(!s.grounded)return fail("Land before putting a tool down.");
 const n=clone(s),id=n.held;if(!placeItem(d,n,id,yaw))return fail("There is no clear place to set it down. Move away from the wall.");n.held=null;emit(n,.18);n.actions++;return result(n,"drop","Tool placed on the floor. You can pick it up again.");
}
function openLock(s,id,flag){s.flags[flag]=true;s.doors[id].target=true;}
export function interact(d,s,id,yaw=0){
 if(!live(s))return fail("This take has ended.");
 if(s.hiding){if(id!==s.hiding&&id!=="leave")return fail("Leave the locker first.");const n=clone(s);n.hiding=null;n.x=n.returnX;n.z=n.returnZ;n.y=supportAt(d,n,n.x,n.z,n.y+.23);if(n.mara)n.mara.hidden=false;return result(n,"leave","Listen before you step into the corridor.");}
 const item=d.items.find(a=>a.id===id);
 if(item){const p=s.items[id];if(!itemVisible(d,s,id)||!reachable(d,s,{...p,y:p?.y}))return fail("Get closer to the visible tool.");const n=clone(s);if(n.held&&!placeItem(d,n,n.held,yaw))return fail("Move into clear space before swapping tools.");n.held=id;n.items[id]=null;n.actions++;emit(n,.13);return result(n,"pickup",item.name+" in hand."+(s.held?" Your previous tool is on the floor.":""));}
 const note=d.notes.find(a=>a.id===id);
 if(note){if(!reachable(d,s,note))return fail("Read the sheet from this side of the wall.");const n=clone(s);if(!n.notes.includes(id))n.notes.push(id);return result(n,"note","Clue saved in your journal.",{note});}
 const hide=d.hides.find(a=>a.id===id);
 if(hide){if(!reachable(d,s,{x:hide.entryX,z:hide.entryZ,y:hide.y+1.1},1.2))return fail("Stand in front of the locker.");if(s.mara&&Math.hypot(s.x-s.mara.x,s.z-s.mara.z)>2.3)return fail("Wait for Mara to catch up before you hide together.");const n=clone(s),seen=seesPlayer(d,s)||s.hunter.seenHide===id;n.hiding=id;n.returnX=s.x;n.returnZ=s.z;n.x=hide.x;n.z=hide.z;n.y=hide.y;n.crouched=true;n.flashlight=false;n.sprinting=false;n.noise=0;if(n.mara)n.mara.hidden=true;if(seen){n.hunter.seenHide=id;n.hunter.mode="investigate";n.hunter.targetX=hide.entryX;n.hunter.targetZ=hide.entryZ;n.hunter.repath=0;n.hunter.path=[];n.hunter.alert=1;}return result(n,"hide",seen?"He saw you enter. Leave and break his sight!":"Hidden. Mara stays quiet with you. Listen for the footsteps.");}
 const door=d.doors.find(a=>a.id===id);
 if(door){if(!reachable(d,s,{...door,y:door.bottom+1.1},1.85))return fail("Reach the door from a clear side.");const n=clone(s);
  if(door.lock&&!s.flags[door.lock]){
   if(id==="recovery-door"){if(s.held!=="bar")return fail("The latch is jammed. Use the pry bar beside the bed.");openLock(n,id,"pried");n.checkpoint="triage";emit(n,.88);n.actions++;return result(n,"pry","Latch freed. Keep the bar for the seized cabinet upstairs.");}
   if(id==="sterile-door")return fail("The shutter has no power. Install the fuse and feed the 4 A sterilization circuit.");
   if(id==="ward-door"){if(s.held!=="cutters")return fail("The chain needs bolt cutters from sterilization.");if(!s.flags.alarmMuted){emit(n,.62);return fail("The ward alarm is armed. Silence its circuit before cutting the chain.",n,"wrong");}openLock(n,id,"chainCut");emit(n,.95);n.actions++;return result(n,"cut-chain","Chain cut. Enter Observation 13 and help Mara beside the bed.");}
   return fail("The discharge gate is locked by the missing safety film. Restore it in film records.");
  }
  if(door.lock)return result(n,"door",s.doors[id].target?"The release is already open.":"The mechanism is opening this door.");
  n.doors[id].target=!n.doors[id].target;emit(n,.35,door.x,door.z,door.bottom);n.actions++;return result(n,"door",n.doors[id].target?"Door opening.":"Door closing.");
 }
 const baseStation=d.stations.find(a=>a.id===id),station=baseStation&&id==="mara"&&s.mara?{...baseStation,x:s.mara.x,z:s.mara.z,y:s.mara.y+1.3}:baseStation;if(!station||!reachable(d,s,station))return fail("Move closer; walls and closed doors block interactions.");const n=clone(s);
 if(id==="cabinet"){if(s.flags.cabinetOpen)return result(n,"solved","The cabinet is open. Its fuse can be picked up.");if(s.held!=="bar")return fail("The cabinet is seized. Use the same pry bar as the recovery door.");n.flags.cabinetOpen=true;emit(n,.76);n.actions++;return result(n,"pry","Cabinet pried open. Take the ceramic fuse; the bar will stay on the floor when you swap.");}
 if(id==="power"){
  if(!s.flags.fuseInstalled){
   if(s.held!=="fuse")return fail("The panel needs the ceramic fuse from medical stores.");
   n.flags.fuseInstalled=true;n.held=null;n.items.fuse=null;emit(n,.38);n.actions++;
   n.hunter.hesitation=2.4;
   return result(n,"power","Fuse installed. The backup relay clicks; the Orderly pauses to listen. Check the 6 A supply, then move into sterilization.");
  }
  return result(n,"power","Fuse is already seated. Check the 6 A supply before applying the switches.");
 }
 if(id==="splice")return result(n,"film",s.flags.filmRestored?"The missing minute is restored.":"Arrange the three surviving emergency shots.");
 if(id==="mara"){
  if(!s.flags.chainCut)return fail("Cut the observation door chain first.");
  if(!s.flags.freed){n.flags.freed=true;n.checkpoint="rescue";n.mara={x:station.x,z:station.z,y:0,heading:0,hidden:false,crouched:false,path:[],pathIndex:0,repath:0};if(!n.notes.includes("release"))n.notes.push("release");n.actions++;n.hunter.hesitation=2.4;emit(n,s.flags.alarmMuted?.48:1,station.x,station.z,0);return result(n,"rescue","Mara is with you. Her RELEASE shot is in your journal. "+(!s.flags.alarmMuted?"The rearmed ward alarm rings! ":"")+"Restore the missing film in records, then leave together.");}
  return result(n,"note","Mara is following you.",{note:{title:"Mara",text:s.flags.filmRestored?"The ambulance court is through emergency discharge. I’m right behind you. Please wait if I fall behind.":"He took the final minute out of the safety film. I kept the RELEASE shot. Find SILENCE in sterilization and EVACUATE in records. Put us back in the ending."}});
 }
 return fail("There is nothing to operate here.");
}
export function circuitLoad(d,values){return values.reduce((n,v,i)=>n+(v?d.circuits[i].load:0),0);}
export function setCircuits(d,s,values){
 const a=d.stations.find(a=>a.id==="power");if(!live(s)||s.hiding||!reachable(d,s,a)||!s.flags.fuseInstalled)return fail("Operate the fused panel from nearby.");
 if(!Array.isArray(values)||values.length!==3||values.some(v=>typeof v!=="boolean"))return fail("Set the three circuit switches first.");
 const n=clone(s),load=circuitLoad(d,values);n.actions++;
 if(load>6){n.circuits=[false,false,false];n.flags.sterilePowered=false;n.flags.alarmMuted=false;n.doors["sterile-door"].target=false;emit(n,1,a.x,a.z,0);return fail("OVERLOAD: "+load+" A exceeds 6 A. Breaker tripped; the ward backup alarm is armed. Reduce the load and try again.",n,"overload");}
 n.circuits=[...values];n.flags.sterilePowered=values[0];n.flags.alarmMuted=!values[1];n.doors["sterile-door"].target=values[0];if(values[0])n.checkpoint=s.flags.freed?"rescue":"circuits";emit(n,.62,a.x,a.z,0);
 return result(n,"power-set",values[0]&&!values[1]?"Safe supply: "+load+" / 6 A. Sterilization is open. The ward alarm is silent.":"Supply: "+load+" / 6 A. "+(!values[0]?"Sterilization is unpowered. ":"")+(values[1]?"The ward alarm is ARMED.":"The ward alarm is silent."));
}
export function splice(d,s,order){
 const a=d.stations.find(a=>a.id==="splice");if(!live(s)||s.hiding||!reachable(d,s,a))return fail("Use the splicer from nearby.");if(s.flags.filmRestored)return result(clone(s),"solved","The emergency film is already playing.");
 if(!s.flags.freed)return fail("Find Mara in Observation 13. She has the missing RELEASE shot.");
 if(d.notes.filter(a=>a.clip!==undefined).some(a=>!s.notes.includes(a.id)))return fail("Collect the surviving shots from sterilization, Mara and film records. Your journal shows what is missing.");
 if(!Array.isArray(order)||order.length!==3||new Set(order).size!==3||order.some(v=>!Number.isInteger(v)||v<0||v>2))return fail("Choose each of the three shots once.");
 const n=clone(s);n.actions++;if(order.some((v,i)=>v!==d.filmSolution[i])){emit(n,.8,a.x,a.z,0);return fail("The safety sequence runs out of order. Read the surviving instructions: silence, release, then evacuate.",n,"wrong");}
 n.flags.filmRestored=true;n.doors["exit-door"].target=true;n.checkpoint="discharge";n.hunter.hesitation=3.2;emit(n,.94,a.x,a.z,0);return result(n,"restored","The restored announcement interrupts his routine. He pauses to listen. Bring Mara through discharge to the ambulance.");
}
export function toggleCrouch(d,s){
 if(!live(s)||s.hiding)return fail("Leave hiding before changing stance.");const n=clone(s);if(s.crouched&&blocked(d,s,s.x,s.z,s.y,PHYSICS.stand))return fail("Low ceiling. Stay crouched until you clear the service opening.");n.crouched=!s.crouched;n.sprinting=false;return result(n,"crouch",n.crouched?"Crouching: quieter footsteps.":"Standing.");
}
export function toggleLight(d,s){if(!live(s)||s.hiding)return fail("Keep the light off while hiding.");const n=clone(s);n.flashlight=!s.flashlight;return result(n,"light",n.flashlight?"Flashlight on. Its beam makes you easier to spot.":"Flashlight off.");}
export function jump(d,s){if(!live(s)||s.hiding||!s.grounded)return fail("You need clear ground to jump.");const n=clone(s);n.grounded=false;n.vy=PHYSICS.jump;n.jumps++;emit(n,.68);return result(n,"jump");}
export function throwBottle(d,s,yaw=0){
 if(!live(s)||s.hiding||s.held!=="bottle")return fail("Hold the glass bottle to throw a distraction.");const n=clone(s);let x=s.x,z=s.z;
 for(let distance=.4;distance<=6;distance+=.15){const tx=s.x-Math.sin(yaw)*distance,tz=s.z-Math.cos(yaw)*distance;if(floorAt(d,tx,tz)===-Infinity||!sight(d,s,[s.x,s.y+1.4,s.z],[tx,s.y+1.0,tz]))break;x=tx;z=tz;}
 n.held=null;n.items.bottle=null;n.flags.bottleBroken=true;emit(n,1,x,z,floorAt(d,x,z));n.actions++;return result(n,"throw","Glass breaks where it lands. Move quietly while he investigates.",{landing:[x,z]});
}
function graph(d,s,r,h){
 let cache=navCaches.get(d);if(!cache){cache=new Map();navCaches.set(d,cache);}const key=[r,h,...d.doors.filter(a=>a.lock).map(a=>Math.round(s.doors[a.id].amount*4))].join(":");if(cache.has(key))return cache.get(key);
 const cell=PHYSICS.grid,x0=d.bounds[0]+r,z0=d.bounds[2]+r,nx=Math.floor((d.bounds[1]-d.bounds[0]-2*r)/cell)+1,nz=Math.floor((d.bounds[3]-d.bounds[2]-2*r)/cell)+1,pass=new Uint8Array(nx*nz),floors=new Float32Array(nx*nz);
 for(let iz=0;iz<nz;iz++)for(let ix=0;ix<nx;ix++){const x=x0+ix*cell,z=z0+iz*cell,y=floorAt(d,x,z),k=iz*nx+ix;floors[k]=y;if(finite(y)&&!blocked(d,s,x,z,y,h,r,true))pass[k]=1;}
 const g={cell,x0,z0,nx,nz,pass,floors};cache.set(key,g);if(cache.size>14)cache.delete(cache.keys().next().value);return g;
}
function nearest(g,x,z){const ix=clamp(Math.round((x-g.x0)/g.cell),0,g.nx-1),iz=clamp(Math.round((z-g.z0)/g.cell),0,g.nz-1);for(let ring=0;ring<12;ring++){let found=-1,best=Infinity;for(let dz=-ring;dz<=ring;dz++)for(let dx=-ring;dx<=ring;dx++){if(ring&&Math.abs(dx)!==ring&&Math.abs(dz)!==ring)continue;const a=ix+dx,b=iz+dz;if(a<0||b<0||a>=g.nx||b>=g.nz)continue;const k=b*g.nx+a,v=(g.x0+a*g.cell-x)**2+(g.z0+b*g.cell-z)**2;if(g.pass[k]&&v<best){found=k;best=v;}}if(found>=0)return found;}return -1;}
export function pathTo(d,s,x,z,tx,tz,r=PHYSICS.hunterRadius,h=1.85){
 const g=graph(d,s,r,h),a=nearest(g,x,z),b=nearest(g,tx,tz);if(a<0||b<0)return [];
 const prev=new Int32Array(g.pass.length);prev.fill(-2);prev[a]=-1;const q=new Int32Array(g.pass.length);q[0]=a;let read=0,write=1;
 while(read<write&&prev[b]===-2){const k=q[read++],ix=k%g.nx,iz=Math.floor(k/g.nx);for(const [dx,dz]of [[0,-1],[-1,0],[1,0],[0,1]]){const px=ix+dx,pz=iz+dz;if(px<0||pz<0||px>=g.nx||pz>=g.nz)continue;const t=pz*g.nx+px;if(g.pass[t]&&prev[t]===-2&&Math.abs(g.floors[t]-g.floors[k])<=PHYSICS.step+.015){prev[t]=k;q[write++]=t;}}}
 if(prev[b]===-2)return [];const path=[];for(let p=b;p!==a&&p>=0;p=prev[p])path.push([g.x0+(p%g.nx)*g.cell,g.z0+Math.floor(p/g.nx)*g.cell]);path.reverse();if(!path.length)path.push([tx,tz]);return path;
}
function actorMove(d,s,a,tx,tz,amount,r,h){
 const dx=tx-a.x,dz=tz-a.z,length=Math.hypot(dx,dz);if(length<EPS)return 0;const v=Math.min(length,amount),ox=a.x,oz=a.z;
 for(const [mx,mz]of [[dx/length*v,0],[0,dz/length*v]]){const x=a.x+mx,z=a.z+mz,y=floorAt(d,x,z);if(finite(y)&&Math.abs(y-a.y)<=PHYSICS.step+.015&&!blocked(d,s,x,z,y,h,r)){a.x=x;a.z=z;a.y=y;}}
 if(Math.hypot(a.x-ox,a.z-oz)>EPS)a.heading=Math.atan2(-(a.x-ox),-(a.z-oz));return Math.hypot(a.x-ox,a.z-oz);
}
function setHunterMode(h,mode){if(h.mode!==mode){h.mode=mode;h.path=[];h.pathIndex=0;h.repath=0;h.stalled=0;}}
function capture(s,reason){if(s.dead)return;s.dead=true;s.deaths++;s.caughtReason=reason;s.sprinting=false;}
function hunterTick(d,s,dt){
 const h=s.hunter;if(h.hesitation>0){h.hesitation=Math.max(0,h.hesitation-dt);h.heading+=dt*.16;if(h.hesitation===0){h.repath=0;h.path=[];}return;}const visible=seesPlayer(d,s);h.repath-=dt;
 if(visible){h.suspicion=Math.min(1,h.suspicion+dt*2.2);h.alert=h.suspicion;h.lastX=s.x;h.lastZ=s.z;h.lost=0;if(h.suspicion>=.55||h.mode==="chase"){setHunterMode(h,"chase");h.targetX=s.x;h.targetZ=s.z;h.seenHide=null;}}
 else {h.suspicion=Math.max(0,h.suspicion-dt*.5);if(h.mode==="chase"){h.lost+=dt;if(h.lost>.7){setHunterMode(h,"investigate");h.targetX=h.lastX;h.targetZ=h.lastZ;}}}
 if(!visible&&s.sound.at>h.heardAt&&heardNoise(d,s)){h.heardAt=s.sound.at;setHunterMode(h,"investigate");h.targetX=s.sound.x;h.targetZ=s.sound.z;h.alert=Math.max(.55,h.alert);}
 if(h.mode==="patrol"){const route=d.hunter.route;let p=route[h.route%route.length];if(Math.hypot(h.x-p[0],h.z-p[1])<.55){h.route=(h.route+1)%route.length;p=route[h.route];h.repath=0;}h.targetX=p[0];h.targetZ=p[1];h.alert=Math.max(0,h.alert-dt*.2);}
 if(h.mode==="search"){h.search-=dt;h.heading+=dt*.68;h.alert=Math.max(.1,h.alert-dt*.09);if(h.search<=0){if(s.hiding&&h.seenHide===s.hiding){capture(s,"He saw which locker you entered.");return;}h.seenHide=null;setHunterMode(h,"patrol");}return;}
 // Ordinary hospital doors can be opened by the Orderly, but locked mechanisms cannot.
 for(const a of d.doors)if(!a.lock&&!s.doors[a.id].target&&Math.hypot(h.x-a.x,h.z-a.z)<1.05)s.doors[a.id].target=true;
 if(h.repath<=0||h.pathIndex>=h.path.length){h.path=pathTo(d,s,h.x,h.z,h.targetX,h.targetZ);h.pathIndex=0;h.repath=h.mode==="chase"?.45:1.05;}
 let p=h.path[h.pathIndex];if(p&&Math.hypot(h.x-p[0],h.z-p[1])<.09){h.pathIndex++;p=h.path[h.pathIndex];}
 const speed=(h.mode==="chase"?d.hunter.chaseSpeed:d.hunter.patrolSpeed)*(s.difficulty==="story"?.64:1);const moved=p?actorMove(d,s,h,p[0],p[1],speed*dt,PHYSICS.hunterRadius,1.85):0;h.stalled=moved<.0005?h.stalled+dt:0;
 if(!s.hiding&&Math.hypot(h.x-s.x,h.z-s.z)<.66&&Math.abs(h.y-s.y)<.65&&sight(d,s,[h.x,h.y+1.4,h.z],[s.x,s.y+1.2,s.z])){capture(s,"The Orderly reached you.");h.alert=1;return;}
 if(h.mode==="investigate"&&(Math.hypot(h.x-h.targetX,h.z-h.targetZ)<.65||h.stalled>2.5)){setHunterMode(h,"search");h.search=h.seenHide?1.65:5.8;}
 if(h.mode==="patrol"&&h.stalled>2.5){h.route=(h.route+1)%d.hunter.route.length;h.stalled=0;h.repath=0;}
}
function maraTick(d,s,dt){
 const a=s.mara;if(!a||a.hidden||s.hiding)return;const crouched=s.crouched||a.crouched&&blocked(d,s,a.x,a.z,a.y,1.66,.22);if(a.crouched!==crouched){a.crouched=crouched;a.repath=0;}const h=a.crouched?.92:1.66,distance=Math.hypot(a.x-s.x,a.z-s.z);a.repath-=dt;if(distance<1.25){a.path=[];return;}
 if(a.repath<=0||!a.path.length){a.path=pathTo(d,s,a.x,a.z,s.x,s.z,.22,h);a.pathIndex=0;a.repath=.65;}
 let p=a.path[a.pathIndex];if(p&&Math.hypot(a.x-p[0],a.z-p[1])<.09){a.pathIndex++;p=a.path[a.pathIndex];}if(p)actorMove(d,s,a,p[0],p[1],(s.sprinting?3.85:2.9)*dt,.22,h);
}
function updateDoors(d,s,dt){
 for(const a of d.doors){const v=s.doors[a.id];if(a.lock)v.target=Boolean(s.flags[a.lock]);const next=clamp(v.amount+(v.target?1:-1)*dt*2.8,0,1);if(next===v.amount)continue;
  if(next<v.amount){const probe={...s,doors:{...s.doors,[a.id]:{...v,amount:next}}},o=doorBox(d,probe,a),bodies=[s.hiding?null:s,s.hunter,s.mara?.hidden?null:s.mara].filter(Boolean);if(bodies.some(b=>b.y<o.top&&b.y+1.7>o.bottom&&circle(o,b.x,b.z,.3)))continue;}
  v.amount=next;
 }
}
function playerMove(d,s,mx,mz,speed,dt){
 const distance=Math.hypot(mx,mz)*speed*dt,count=Math.max(1,Math.ceil(distance/.075)),ox=s.x,oz=s.z;
 for(let i=0;i<count;i++)for(const [dx,dz]of [[mx*speed*dt/count,0],[0,mz*speed*dt/count]]){const x=s.x+dx,z=s.z+dz,ground=supportAt(d,s,x,z,s.y+PHYSICS.step),y=s.grounded&&ground>s.y?ground:s.y;if(ground!==-Infinity&&ground>s.y+PHYSICS.step)continue;if(!blocked(d,s,x,z,y,body(s))){s.x=x;s.z=z;if(s.grounded&&ground>=s.y-.22)s.y=ground;}}
 return Math.hypot(s.x-ox,s.z-oz);
}
function movementTick(d,s,input,dt){
 let mx=finite(input.moveX)?input.moveX:0,mz=finite(input.moveZ)?input.moveZ:0,length=Math.hypot(mx,mz);if(length>1){mx/=length;mz/=length;}const requested=Boolean(input.sprint)&&length>.025&&!s.hiding;
 if(!input.sprint)s.runReleased=true;
 if(s.exhausted&&s.stamina>=100-EPS&&s.runReleased)s.exhausted=false;
 if(requested&&s.crouched&&!blocked(d,s,s.x,s.z,s.y,PHYSICS.stand))s.crouched=false;
 const running=requested&&!s.crouched&&!s.exhausted&&s.stamina>EPS,speed=s.crouched?PHYSICS.creep:running?PHYSICS.run:PHYSICS.walk;
 let moved=0;if(!s.hiding){
  if(!s.grounded){const old=s.y,vy=s.vy;s.vy-=PHYSICS.gravity*dt;let ny=s.y+s.vy*dt;if(s.vy>0&&blocked(d,s,s.x,s.z,ny,body(s))){s.vy=0;ny=old;}const ground=supportAt(d,s,s.x,s.z,old+.04);if(s.vy<=0&&finite(ground)&&ny<=ground&&old>=ground-EPS){s.y=ground;s.vy=0;s.grounded=true;s.landings++;emit(s,clamp(.24+Math.abs(vy)*.055,.24,.82));}else s.y=ny;}
  moved=playerMove(d,s,mx,mz,speed,dt);const ground=supportAt(d,s,s.x,s.z,s.y+.02);if(s.grounded&&(!finite(ground)||ground<s.y-.22)){s.grounded=false;s.vy=0;}
 }
  s.sprinting=running&&moved>PHYSICS.walk*dt+EPS;
 if(s.sprinting){const fraction=clamp(moved/(PHYSICS.run*dt),0,1);s.stamina=Math.max(0,s.stamina-(s.difficulty==="story"?9:13)*dt*fraction);if(s.stamina<=EPS){s.stamina=0;s.exhausted=true;s.runReleased=false;s.sprinting=false;}}
 else s.stamina=Math.min(100,s.stamina+(moved>.0005?11:17)*dt);
 if(moved>.0005&&s.grounded){s.stepClock+=moved;if(s.stepClock>(s.crouched?.85:s.sprinting?1.1:1.05)){s.stepClock=0;emit(s,s.crouched?.065:s.sprinting?.86:.27);}}
 if(s.y<-3.4)capture(s,"You fell below the recovery stairs.");
}
export function atExit(d,s){return live(s)&&s.flags.filmRestored&&s.flags.freed&&s.mara&&!s.hiding&&s.grounded&&Math.abs(s.y)<.2&&s.z<d.ending.z&&Math.abs(s.x-d.ending.x)<d.ending.radius&&Math.hypot(s.mara.x-s.x,s.mara.z-s.z)<=2.2;}
export function step(d,s,input={},dt=0){
 const n=clone(s);if(!live(s)||!finite(dt)||dt<=0)return n;const elapsed=Math.min(dt,.12),count=Math.ceil(elapsed/.025),slice=elapsed/count;
 for(let i=0;i<count&&live(n);i++){n.time+=slice;n.noise*=Math.exp(-slice*4.2);updateDoors(d,n,slice);movementTick(d,n,input,slice);if(!n.dead){hunterTick(d,n,slice);maraTick(d,n,slice);if(atExit(d,n))n.completed=true;}}
 return n;
}
export function objective(d,s){
 if(!s.flags.pried)return s.held==="bar"?{id:"recovery-door",text:"Pry open the recovery door. Keep the bar.",position:[-3,11]}:{id:"bar",text:"Find the pry bar. Mara is upstairs in Observation 13.",position:s.items.bar?[s.items.bar.x,s.items.bar.z]:[-6.3,13.05]};
 if(!s.flags.cabinetOpen)return s.held==="bar"?{id:"cabinet",text:"Use the same pry bar on the seized medical stores cabinet.",position:[7.1,9.08]}:{id:"bar",text:"Retrieve the pry bar for the seized medical stores cabinet.",position:s.items.bar?[s.items.bar.x,s.items.bar.z]:[-6.3,13.05]};
 if(!s.flags.fuseInstalled)return {id:s.held==="fuse"?"power":"fuse",text:s.held==="fuse"?"Install the ceramic fuse in the emergency circuit panel.":"Take the fuse from the opened cabinet.",position:s.held==="fuse"?[-.88,3.72]:s.items.fuse?[s.items.fuse.x,s.items.fuse.z]:[7.1,9.1]};
 if(!s.flags.freed){if(s.flags.chainCut)return {id:"mara",text:"Enter Observation 13 and help Mara beside the bed.",position:[5.8,-7.45]};if(!s.flags.sterilePowered||!s.flags.alarmMuted)return {id:"power",text:"Power sterilization (4 A). Silence the ward alarm. Limit: 6 A.",position:[-.88,3.72]};if(s.held!=="cutters")return {id:"cutters",text:"Get the bolt cutters from the sterilization bench.",position:s.items.cutters?[s.items.cutters.x,s.items.cutters.z]:[-7,2.1]};return {id:"ward-door",text:"Cut the observation chain and help Mara.",position:[1.6,-6.45]};}
 if(!s.flags.filmRestored){const missing=d.notes.find(a=>a.clip!==undefined&&!s.notes.includes(a.id));if(missing)return {id:missing.id,text:"Find the surviving "+["SILENCE","RELEASE","EVACUATE"][missing.clip]+" shot. Mara follows you.",position:[missing.x,missing.z]};return {id:"splice",text:"Restore the missing safety film in records.",position:[5.8,1.84]};}
 if(s.x>1.6&&s.z>-3)return {id:"patient-transfer",text:"Crouch back through patient transfer to Observation 13. Mara can follow.",position:[3.8,-4.1]};
 return {id:"exit-door",text:s.mara&&Math.hypot(s.mara.x-s.x,s.mara.z-s.z)>2.2?"Wait for Mara, then leave through emergency discharge.":"Bring Mara through emergency discharge to the ambulance.",position:[0,-16.7]};
}
export function hint(d,s){
 const a=objective(d,s);return ({bar:"The steel bar rests on the wooden crate near your recovery bed. Aim toward it and interact.","recovery-door":"The jammed latch is beside Mara’s letter. Hold the pry bar and interact with the door.",cabinet:"Go up the stairs, then enter medical stores on the right. Open its ordinary door. Keep the pry bar and use the tall cabinet at the back.",fuse:"An open drawer holds the white ceramic fuse. Swapping tools leaves the bar on the floor.",power:"Sterilization ON, ward alarm OFF. Lights can be OFF (4 A) or ON (6 A). Apply the switches. An overload trips the supply.",cutters:"Sterilization is the left doorway beside the panel. The red-handled cutters sit on its workbench. Read the retained shot on the far wall too.","ward-door":"The chained door is in the east wing beyond the linen room. Hold the cutters and confirm the ward alarm is silent.",mute:"Read the retained shot on the west wall of sterilization. It shows the first emergency action: silence the alarm.",release:"Mara has the RELEASE shot. Help her through the chained observation door.",evacuate:"Read the sheet on the back wall of film records. It shows the final emergency action.",splice:"Use the film splicer on the records desk. Choose SILENCE → RELEASE → EVACUATE, then play the restored minute.","exit-door":"The gate at the far end of the central corridor is now open. Mara follows the walkable route; pause for her before reaching the ambulance."})[a.id]||a.text;
}
export function retry(d,s){
 const n=clone(s),p=d.checkpoints[s.checkpoint]||d.spawn;n.x=p[0];n.z=p[1];n.y=floorAt(d,n.x,n.z);n.vy=0;n.grounded=true;n.dead=false;n.completed=false;n.hiding=null;n.returnX=n.x;n.returnZ=n.z;n.crouched=false;n.flashlight=true;n.stamina=100;n.exhausted=false;n.runReleased=true;n.sprinting=false;n.noise=0;n.sound={x:n.x,z:n.z,y:n.y,level:0,at:n.time-10};n.hunter=hunterState(d);
 for(const a of d.doors){const v=n.doors[a.id];if(a.lock)v.target=Boolean(n.flags[a.lock]);v.amount=v.target?1:0;}
 if(n.flags.freed){let x=n.x+.8,z=n.z;if(blocked(d,n,x,z,n.y,1.66))x=n.x-.8;n.mara={x,z,y:floorAt(d,x,z),heading:0,hidden:false,path:[],pathIndex:0,repath:0};}
 return n;
}
export function serialize(d,s){
 const n=clone(s);n.hunter=hunterState(d);if(n.mara){n.mara.path=[];n.mara.pathIndex=0;n.mara.repath=0;}return JSON.stringify({schema:d.schema,version:1,state:n});
}
export function load(d,raw){
 try {const data=typeof raw==="string"?JSON.parse(raw):raw,s=data?.state;if(data?.schema!==d.schema||data.version!==1||!s||s.schema!==d.schema)return null;
  const initial=makeState(d);for(const k of ["x","z","y","vy","time","stamina","noise","returnX","returnZ","stepClock"])if(!finite(s[k]))return null;
  for(const k of ["dead","completed","grounded","crouched","flashlight","sprinting","exhausted","runReleased"])if(typeof s[k]!=="boolean")return null;
  if(s.stamina<0||s.stamina>100||s.noise<0||s.noise>1||s.time<0||s.time>1e7||s.y<-3.4||s.y>3.5||Math.abs(s.vy)>40||!d.checkpoints[s.checkpoint]||!["standard","story"].includes(s.difficulty))return null;
  for(const k of ["jumps","actions","deaths","landings"])if(!Number.isSafeInteger(s[k])||s[k]<0||s[k]>1e6)return null;
  if(!s.flags||Object.keys(s.flags).length!==Object.keys(initial.flags).length||Object.keys(initial.flags).some(k=>typeof s.flags[k]!=="boolean"))return null;
  if(!Array.isArray(s.circuits)||s.circuits.length!==3||s.circuits.some(v=>typeof v!=="boolean")||circuitLoad(d,s.circuits)>6)return null;
  if(s.flags.sterilePowered!==Boolean(s.flags.fuseInstalled&&s.circuits[0])||s.flags.alarmMuted!==Boolean(s.flags.fuseInstalled&&!s.circuits[1])){
   // A tripped breaker leaves the backup alarm armed despite all switches being off.
   if(!(s.flags.fuseInstalled&&!s.circuits.some(Boolean)&&!s.flags.sterilePowered&&!s.flags.alarmMuted))return null;
  }
  if(s.flags.cabinetOpen&&!s.flags.pried||s.flags.fuseInstalled&&!s.flags.cabinetOpen||s.flags.chainCut&&!s.flags.fuseInstalled||s.flags.freed&&!s.flags.chainCut||s.flags.filmRestored&&!s.flags.freed||s.completed&&!s.flags.filmRestored)return null;
  if(s.checkpoint==="triage"&&!s.flags.pried||s.checkpoint==="circuits"&&!s.flags.fuseInstalled||s.checkpoint==="rescue"&&!s.flags.freed||s.checkpoint==="discharge"&&!s.flags.filmRestored)return null;
  const known=new Set(d.notes.map(a=>a.id));if(!Array.isArray(s.notes)||s.notes.length>known.size||new Set(s.notes).size!==s.notes.length||s.notes.some(id=>!known.has(id)))return null;
  if(s.flags.filmRestored&&d.notes.filter(a=>a.clip!==undefined).some(a=>!s.notes.includes(a.id)))return null;
  if(s.held!==null&&!d.items.some(a=>a.id===s.held)||!s.items||Object.keys(s.items).length!==d.items.length)return null;
  for(const a of d.items){const p=s.items[a.id];if(p===null){if(s.held!==a.id&&!(a.id==="fuse"&&s.flags.fuseInstalled)&&!(a.id==="bottle"&&s.flags.bottleBroken))return null;}else{if(s.held===a.id||![p.x,p.y,p.z].every(finite)||floorAt(d,p.x,p.z)===-Infinity||p.y<floorAt(d,p.x,p.z)||p.y>floorAt(d,p.x,p.z)+2.6||blocked(d,s,p.x,p.z,p.y,.06,.04))return null;}}
  if(s.flags.fuseInstalled&&(s.held==="fuse"||s.items.fuse!==null)||s.flags.bottleBroken&&(s.held==="bottle"||s.items.bottle!==null))return null;
  if(s.held==="fuse"&&!s.flags.cabinetOpen)return null;
  if(!s.doors||Object.keys(s.doors).length!==d.doors.length||d.doors.some(a=>typeof s.doors[a.id]?.target!=="boolean"||!finite(s.doors[a.id].amount)||s.doors[a.id].amount<0||s.doors[a.id].amount>1||a.lock&&s.doors[a.id].target!==Boolean(s.flags[a.lock])))return null;
  if(s.hiding!==null&&!d.hides.some(a=>a.id===s.hiding))return null;
  if(floorAt(d,s.x,s.z)===-Infinity||!s.hiding&&blocked(d,s,s.x,s.z,s.y,body(s)))return null;
  if(!s.sound||![s.sound.x,s.sound.y,s.sound.z,s.sound.level,s.sound.at].every(finite)||s.sound.level<0||s.sound.level>1)return null;
  if(s.flags.freed&&(!s.mara||![s.mara.x,s.mara.z,s.mara.y,s.mara.heading].every(finite)||floorAt(d,s.mara.x,s.mara.z)===-Infinity)||!s.flags.freed&&s.mara!==null)return null;
  const n=clone({...s,hunter:hunterState(d)});if(n.dead||n.hiding||!n.grounded)return retry(d,n);return n;
 }catch{return null;}
}
