import * as THREE from "three";
import {FilmSet} from "../world.mjs";
import {floorAt,doorBox,itemVisible,roomAt} from "./rules.mjs";

// Original hospital art, built at human scale. Static meshes are instanced;
// doors, tools and characters retain their own physical simulation positions.
export class Hospital extends FilmSet {
 makeTextures(){
  super.makeTextures();
  // Hospital paint and steel have restrained wear; colour variation is not relief.
  // These maps are painted directly, so browser privacy protections need no readback.
  for(const kind of ["plaster","concrete","metal","rust","tile"]){
   const n=this.lowGraphics?256:512,c=document.createElement("canvas");c.width=c.height=n;const p=c.getContext("2d");
   let seed=8173;const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
   p.fillStyle={plaster:"#e2e0d2",concrete:"#b7b8ae",metal:"#d7ddd5",rust:"#bbc5b7",tile:"#d7dfce"}[kind];p.fillRect(0,0,n,n);
   if(kind==="tile"){for(let y=0;y<4;y++)for(let x=0;x<4;x++){const shade=207+Math.floor(random()*12);p.fillStyle=`rgb(${shade-3},${shade+7},${shade})`;p.fillRect(x*n/4+2,y*n/4+2,n/4-4,n/4-4);}p.strokeStyle="#667768";p.lineWidth=2;for(let i=0;i<=4;i++){p.beginPath();p.moveTo(i*n/4,0);p.lineTo(i*n/4,n);p.moveTo(0,i*n/4);p.lineTo(n,i*n/4);p.stroke();}}
   if(kind==="metal"||kind==="rust"){for(let i=0;i<180;i++){p.fillStyle=i%2?"#ffffff04":"#23332b05";p.fillRect(0,random()*n,n,1);}if(kind==="rust"){for(let i=0;i<14;i++){const x=random()*n,y=random()*n;p.strokeStyle="#594b3723";p.lineWidth=1+random()*2;p.beginPath();p.moveTo(x,y);p.lineTo(x+3+random()*14,y+random()*5);p.stroke();}}}
   if(kind==="plaster"||kind==="concrete"){for(let i=0;i<10;i++){const x=random()*n,y=random()*n,r=10+random()*75,g=p.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,"#514d3910");g.addColorStop(1,"#514d3900");p.fillStyle=g;p.fillRect(x-r,y-r,r*2,r*2);}if(kind==="concrete"){p.strokeStyle="#4a524b22";p.lineWidth=.6;p.beginPath();p.moveTo(n*.16,0);p.lineTo(n*.24,n*.32);p.lineTo(n*.19,n*.54);p.lineTo(n*.35,n);p.stroke();}}
   for(let i=0;i<4500;i++){p.fillStyle=random()>.5?"#ffffff05":"#172a2005";p.fillRect(random()*n,random()*n,1,1);}
   const maps={};for(const name of ["color","bump","rough"]){const source=name==="color"?c:document.createElement("canvas");if(name!=="color"){source.width=source.height=n;const context=source.getContext("2d");context.fillStyle=name==="bump"?"#808080":kind==="metal"?"#b5b5b5":"#dedede";context.fillRect(0,0,n,n);if(name==="bump"&&kind==="tile"){context.strokeStyle="#666666";context.lineWidth=2;for(let i=0;i<=4;i++){context.beginPath();context.moveTo(i*n/4,0);context.lineTo(i*n/4,n);context.moveTo(0,i*n/4);context.lineTo(n,i*n/4);context.stroke();}}}const texture=new THREE.CanvasTexture(source);if(name==="color")texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.anisotropy=2;maps[name]=texture;}
   const previous=this.textures.get(kind);for(const texture of Object.values(previous||{}))texture.dispose();this.textures.set(kind,maps);
  }
 }
 constructor(canvas,data){
  super(canvas,data);this.d=data;this.elapsed=0;this.eyeHeight=1.66;this.bob=0;this.built=false;this.doorMeshes=new Map();this.toolMeshes=new Map();this.handId="";this.nearLights=[];this.lightPool=[];this.signTextures=[];this.lastShadow=0;
  this.scene.background.setHex(0x172125);this.scene.fog=new THREE.FogExp2(0x172125,.012);
  this.renderer.toneMappingExposure=1.18;this.camera.far=75;this.camera.updateProjectionMatrix();
  this.flashlight.intensity=26;this.flashlight.distance=16;this.flashlight.angle=.48;this.flashlight.penumbra=.58;
  this.flashlight.castShadow=!this.lowGraphics&&!this.touch;this.flashlight.shadow.mapSize.set(512,512);this.flashlight.shadow.bias=-.0004;this.flashlight.shadow.normalBias=.025;
  this.makeHospital();
 }
 sign(text,sub,x,y,z,w=1.4,h=.33,rotation=0,paper=false){
  const c=document.createElement("canvas");c.width=768;c.height=256;const p=c.getContext("2d");
  const paint=(title,detail)=>{p.fillStyle=paper?"#d9d3bb":"#183b39";p.fillRect(0,0,768,256);p.fillStyle=paper?"#273e3b":"#dce1c9";p.fillRect(20,20,8,216);p.textAlign="left";p.font="bold 58px Arial";p.fillText(title,48,108,672);p.font="27px monospace";p.fillText(detail,48,184,672);p.strokeStyle=paper?"#647a6955":"#c5dbc255";p.strokeRect(9,9,750,238);};paint(text,sub);
  const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;this.signTextures.push(map);
  const material=new THREE.MeshBasicMaterial({map,side:THREE.DoubleSide});this.materials.set("sign:"+this.signTextures.length,material);
  const geometry=new THREE.PlaneGeometry(w,h);geometry.userData.disposable=true;const m=new THREE.Mesh(geometry,material);m.position.set(x,y,z);m.rotation.y=rotation;m.userData.updateText=(title,detail)=>{paint(title,detail);map.needsUpdate=true;};this.stage.add(m);return m;
 }
 paper(note){
  const c=document.createElement("canvas");c.width=512;c.height=640;const p=c.getContext("2d");p.fillStyle="#d7cfaf";p.fillRect(0,0,512,640);
  for(let i=0;i<1800;i++){p.fillStyle=i%2?"#ffffff08":"#492a140b";p.fillRect((i*173)%512,(i*227)%640,2,3);}
  p.fillStyle="#295951";p.fillRect(24,24,464,100);p.fillStyle="#e6e0c7";p.font="bold 23px monospace";p.fillText("ST. ORISON / FILM RECORD",40,67);p.font="19px monospace";p.fillText(note.clip!==undefined?"RETAINED SHOT / 0"+(note.clip+1):"PATIENT SAFETY / B1",40,99);
  if(note.clip!==undefined){p.strokeStyle="#526855";p.lineWidth=8;p.strokeRect(57,157,398,211);p.fillStyle="#304f49";p.font="bold 40px Arial";p.textAlign="center";p.fillText(["SILENCE","RELEASE","EVACUATE"][note.clip],256,412);
   if(note.clip===0){p.beginPath();p.arc(256,248,45,Math.PI,0);p.lineTo(312,306);p.lineTo(200,306);p.closePath();p.stroke();p.beginPath();p.moveTo(188,183);p.lineTo(325,325);p.stroke();}
   if(note.clip===1){p.strokeRect(232,237,90,76);p.beginPath();p.arc(240,232,35,Math.PI,0);p.stroke();p.beginPath();p.moveTo(212,183);p.lineTo(191,242);p.lineTo(222,258);p.stroke();}
   if(note.clip===2){p.strokeRect(175,186,84,139);p.beginPath();p.moveTo(279,250);p.lineTo(373,250);p.lineTo(342,217);p.moveTo(373,250);p.lineTo(342,284);p.stroke();}
  }else{p.fillStyle="#364a42";p.font="bold 30px Georgia";p.textAlign="left";p.fillText(note.title,40,185,430);}
  p.fillStyle="#485148";p.textAlign="left";p.font="21px monospace";let y=note.clip!==undefined?465:245,line="";for(const word of note.text.split(" ")){if(p.measureText(line+" "+word).width>425){p.fillText(line,42,y);y+=29;line=word;}else line+=(line?" ":"")+word;if(y>610)break;}if(y<=610)p.fillText(line,42,y);
  const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;this.signTextures.push(map);const material=new THREE.MeshBasicMaterial({map,side:THREE.DoubleSide});this.materials.set("paper:"+note.id,material);const g=new THREE.PlaneGeometry(.56,.70);g.userData.disposable=true;const m=new THREE.Mesh(g,material);m.position.set(note.x,note.y,note.z);m.rotation.y=note.rotation||0;this.stage.add(m);
  const root=new THREE.Group();root.position.copy(m.position);root.rotation.y=m.rotation.y;this.stage.add(root);const steel=this.material("metal",0x758b82,.58,.62);this.mesh(root,this.boxGeometry,[0,0,-.018],[.60,.74,.028],steel);this.mesh(root,this.boxGeometry,[0,.34,.014],[.17,.036,.022],steel);
 }
 floorPatch(b,y,tone){
  const w=b[1]-b[0],depth=b[3]-b[2],x=(b[0]+b[1])/2,z=(b[2]+b[3])/2;
  const mat=this.material(tone==="basement"?"concrete":tone==="records"?"wood":"tile",tone==="basement"?0x827465:tone==="records"?0x867e65:0x8eaaa0,tone==="basement"?.96:.7,.015,0,0,[w/1.6,depth/1.6]);
  this.box(x,y-.075,z,w,.15,depth,mat,0,false);
 }
 makeHospital(){
  const d=this.d,metal=this.material("metal",0x5d7771,.65,.56),rust=this.material("rust",0x87755e,.87,.32),paint=this.material("plaster",0x738e80,.9),dark=this.material("metal",0x223f3d,.82,.18);
  for(const r of d.rooms){if(r.id==="supply")continue;const b=r.bounds;if(r.id==="triage"){this.floorPatch([-8,-4.4,4,11],0,r.tone);this.floorPatch([-4.4,-1.6,4,5],0,r.tone);this.floorPatch([-1.6,9,4,11],0,r.tone);}else this.floorPatch(b,r.floor,r.tone);
   if(r.tone!=="outside"){const w=b[1]-b[0],depth=b[3]-b[2];this.box((b[0]+b[1])/2,r.ceiling+.06,(b[2]+b[3])/2,w,.12,depth,this.material("concrete",0x7a8478,.96),0,false);for(let x=b[0]+.1;x<b[1];x+=1.22)this.box(x,r.ceiling-.008,(b[2]+b[3])/2,.026,.02,depth,metal,0,false);for(let z=b[2]+.1;z<b[3];z+=1.22)this.box((b[0]+b[1])/2,r.ceiling-.008,z,w,.02,.026,metal,0,false);}
  }
  for(let i=0;i<15;i++){const y=-(i+1)*.16,z=5+(i+.5)*.4;this.box(-3,y-.08,z,2.8,.16,.4,this.material("concrete",0x999783,.93));this.box(-3,y+.006,z-.19,2.6,.014,.03,metal,0,false);}
  for(const side of [-1,1]){const x=-3+side*1.24;for(let i=0;i<15;i+=2){const y=-(i+1)*.16,z=5+(i+.5)*.4;this.box(x,y+.5,z,.025,.99,.025,rust);}const rail=this.mesh(this.stage,this.cylinderGeometry,[x,-.20,8],[.026,6.46,.026],metal,[1.9513,0,0]);rail.castShadow=false;}
  // All solid wall volumes use the canonical collision dimensions.
  for(const a of d.walls){const height=a.top-a.bottom,basement=a.bottom<-.3,outside=a.z<=-17.8||a.top<=2.1;const wall=this.material(basement?"concrete":"plaster",outside?0x455d55:basement?0x9d9380:0xbdc6b0,.91,0,0,0,[Math.max(a.w,a.d)/2.5,height/2.5]);this.box(a.x,(a.bottom+a.top)/2,a.z,a.w,height,a.d,wall);
   if(!outside){const h=Math.min(1.04,height);this.box(a.x,a.bottom+h/2,a.z,a.w+.012,h,a.d+.012,basement?rust:paint);this.box(a.x,a.bottom+h,a.z,a.w+.024,.045,a.d+.024,metal);this.box(a.x,a.bottom+.055,a.z,a.w+.024,.1,a.d+.024,dark);}
  }
  // A blue wayfinding line connects the stair landing to the discharge wing.
  const blue=this.material("metal",0x417885,.68,.06),cream=this.material("plaster",0xd8d4b7,.9);
  this.box(-1.5,.01,4.53,3.3,.012,.08,blue,0,false);this.box(.12,.01,-4.7,.08,.012,18.5,blue,0,false);
  for(const z of [2,-2,-6,-11]){this.box(.12,.02,z,.42,.012,.08,cream,.55,false);this.box(.12,.02,z+.26,.42,.012,.08,cream,-.55,false);}
  for(const a of d.furniture)this.fixture(a);
  for(const a of d.doors)this.makeDoorLeaf(a);
  for(const a of d.hides)this.locker(a);
  for(const a of d.notes)this.paper(a);
  this.sign("RECOVERY B1","WEST STAIR / TRIAGE ↑",-3,-.35,11.02,1.55,.35,Math.PI);
  this.sign("MEDICAL STORES","LINEN / SPARES",2.86,2.65,7.25,1.5,.31,-Math.PI/2);
  this.sign("STERILIZATION","STAFF ONLY / 4 A",-1.44,2.68,1,1.65,.33,Math.PI/2);
  this.sign("FILM RECORDS","SAFETY REHEARSAL ARCHIVE",1.44,2.68,.8,1.7,.33,-Math.PI/2);
  this.sign("OBSERVATION 13","ISOLATION / NO VISITORS",1.44,2.68,-6.45,1.7,.34,-Math.PI/2);
  this.sign("LINEN","SERVICE ACCESS",-1.44,2.68,-6.45,1.45,.3,Math.PI/2);
  this.sign("EMERGENCY DISCHARGE","AMBULANCE COURT ↑",0,2.94,-14.86,2.5,.37);
  this.sign("LOW SERVICE PASSAGE","LINEN / STERILIZATION",-7,1.55,-2.86,1.2,.25);
  this.sign("PATIENT TRANSFER","LOW PASSAGE / FILM RECORDS",3.8,1.57,-3.14,1.22,.25,Math.PI);
  this.sign("PATIENT TRANSFER","LOW PASSAGE / OBSERVATION",3.8,1.57,-2.86,1.22,.25);
  this.makePower();this.makeLighting();this.makeAmbulance();this.makeWindows();this.flushBatches();
  this.hunter=this.makeOrderly();this.mara=this.makeMara(this.actors,[5.8,0,-7.45]);this.mara.root.traverse(m=>{if(m.isMesh){m.castShadow=true;if(m.material.color?.getHex()===0xb17b47)m.material=this.material("cloth",0x76999d,.92);if(m.material.color?.getHex()===0x587e79)m.material=this.material("cloth",0x637b84,.92);}});
  for(const a of d.items){const root=new THREE.Group();this.actors.add(root);this.tool(root,a.id,1);this.toolMeshes.set(a.id,root);}
  this.chain=new THREE.Group();this.chain.position.set(1.44,1.2,-6.45);this.stage.add(this.chain);
  const link=new THREE.TorusGeometry(.054,.013,6,12);this.meshGeometries.add(link);for(let i=-5;i<=5;i++){const m=this.mesh(this.chain,link,[0,0,i*.091],[1,1,1],rust,[0,Math.PI/2,i%2?Math.PI/2:0]);m.castShadow=true;}
  this.built=true;this.renderer.shadowMap.needsUpdate=true;
 }
 fixture(a){
  const x=a.x,z=a.z,b=a.bottom,y=b+a.height,steel=this.material("rust",0x899b91,.72,.54),dark=this.material("metal",0x2d4543,.78,.33),linen=this.material("cloth",0xc2ccb5,.95),timber=this.material("wood",0x938568,.92),paper=this.material("paper",0xd9c5a0,.91);
  if(a.kind==="bed"){
   for(const sx of [-1,1])for(const sz of [-1,1]){this.cylinder(x+sx*a.w*.39,b+.14,z+sz*a.d*.39,.09,.18,dark,[Math.PI/2,0,0]);this.box(x+sx*a.w*.39,b+.38,z+sz*a.d*.39,.045,.5,.045,steel);}
   this.box(x,b+.39,z,a.w,.12,a.d,steel);this.box(x,b+.62,z,a.w-.05,.24,a.d-.1,linen);this.box(x,b+.825,z+a.d*.31,a.w*.65,.14,.4,linen);this.box(x,b+.46,z,a.w+.016,.53,a.d*.7,this.material("cloth",0x899f93,.94));
   for(const sz of [-1,1]){this.box(x,b+.61,z+sz*a.d*.49,a.w,.035,.035,steel);for(const sx of [-1,1])this.box(x+sx*a.w*.48,b+.43,z+sz*a.d*.49,.035,.6,.035,steel);}
   for(const sx of [-1,1])this.box(x+sx*a.w*.49,b+.63,z,.026,.16,a.d*.58,steel);return;
  }
  if(a.kind==="crate"){this.box(x,b+a.height/2,z,a.w,a.height,a.d,timber);for(const sx of [-1,1])this.box(x+sx*a.w*.35,b+a.height/2,z+.34,.08,a.height,.04,steel);return;}
  if(a.kind==="chairs"){
   this.box(x,b+.38,z,a.w,.76,a.d,dark);const count=Math.round(a.w/.65);for(let i=0;i<count;i++){const px=x-a.w/2+(i+.5)*a.w/count;this.box(px,b+.46,z,a.w/count-.045,.09,a.d,this.material("leather",0x557c70,.77));this.box(px,b+.68,z+a.d*.4,a.w/count-.045,.35,.08,this.material("leather",0x557c70,.77));}return;
  }
  if(a.kind==="cabinet"){
   this.box(x,b+a.height/2,z,a.w,a.height,a.d,steel);this.box(x,b+1.33,z-.38,a.w-.12,1.25,.035,dark);
   const pivot=new THREE.Group();pivot.position.set(x-a.w*.45,b,z-.42);this.stage.add(pivot);this.mesh(pivot,this.boxGeometry,[a.w*.45,1.33,0],[a.w*.90,1.25,.05],this.material("rust",0xb5bcaa,.8,.34));this.mesh(pivot,this.boxGeometry,[a.w*.82,1.2,-.04],[.03,.2,.05],dark);this.cabinetPivot=pivot;
   this.sign("SPARE FUSE","EMERGENCY CIRCUITS / CERAMIC",x,b+.54,z-.397,1.28,.26,Math.PI);return;
  }
  if(["shelves","records"].includes(a.kind)){
   this.box(x,b+a.height/2,z,a.w,a.height,a.d,dark);for(let shelf=0;shelf<4;shelf++){const sy=b+.22+shelf*.51;this.box(x-.02,sy,z,a.w+.04,.045,a.d+.05,steel);for(let i=0;i<Math.floor(a.d/.21);i++){const pz=z-a.d*.43+i*.22;this.box(x-a.w*.46,sy+.20,pz,.16,.38,.16,a.kind==="records"?this.material("paper",i%2?0xa09f83:0x7d8174,.9):linen);}}return;
  }
  if(a.kind==="autoclave"){
   this.box(x,b+a.height/2,z,a.w,a.height,a.d,steel);this.cylinder(x+.68,b+.96,z,.43,.07,dark,[0,0,Math.PI/2]);this.cylinder(x+.73,b+.96,z,.37,.04,steel,[0,0,Math.PI/2]);this.box(x+.77,b+.98,z,.08,.06,.5,dark);this.box(x+.77,b+1.37,z,.055,.12,.24,this.material("glass",0xabc4a7,.4,.1,0x668f7f,.12));return;
  }
  if(a.kind==="monitor"){
   // The bedside screen faces Mara's bed, rather than the rear wall.
   const root=new THREE.Group();root.position.set(x,0,z);root.rotation.y=Math.PI/2;this.stage.add(root);
   this.mesh(root,this.boxGeometry,[0,b+.63,0],[.46,1.26,.4],steel);this.mesh(root,this.boxGeometry,[0,b+1.25,-.11],[.56,.35,.24],dark);
   const screen=this.sign("13 / 72 BPM","PATIENT OBSERVATION",0,b+1.28,-.247,.48,.27,Math.PI);root.add(screen);this.monitorScreen=screen;return;
  }
  this.box(x,b+a.height/2,z,a.w,a.height,a.d,a.kind==="trolley"?linen:timber);this.box(x,y+.024,z,a.w+.09,.045,a.d+.07,steel);
  if(a.kind==="editing"){
   this.box(x,y+.11,z-.21,1.7,.15,.45,dark);for(const sx of [-1,1]){const root=this.makeReel(this.stage,[x+sx*.58,y+.30,z-.20],.56);root.rotation.x=-Math.PI/2;}
   this.box(x,y+.53,z+.08,.83,.7,.12,dark);this.splicerScreen=this.sign("01:00 / REMOVED","SAFETY REHEARSAL / EDIT SUITE",x,y+.55,z+.008,.74,.53,Math.PI);this.sign("CONTINUITY SPLICER","THE LAST MINUTE WAS REMOVED",x,b+.55,z-.446,2.18,.28,Math.PI);
  }
 }
 makeDoorLeaf(a){
  const steel=this.material("rust",a.id==="sterile-door"?0x74877b:0x91a798,.73,.38),glass=this.material("glass",0x31525c,.4,.34);
  const root=new THREE.Group();root.position.set(a.x,a.bottom,a.z);this.stage.add(root);const size=a.axis==="x"?[a.width,a.height,.13]:[.13,a.height,a.width];this.mesh(root,this.boxGeometry,[0,a.height/2,0],size,steel);const plane=new THREE.Group();plane.rotation.y=a.axis==="x"?0:Math.PI/2;root.add(plane);this.mesh(plane,this.boxGeometry,[0,a.height*.67,.074],[a.width*.36,.45,.012],glass);for(const side of [-1,1]){this.mesh(plane,this.boxGeometry,[side*a.width*.33,a.height*.44,.08],[.035,.23,.045],this.material("metal",0xc6cbb2,.41,.74));this.mesh(plane,this.boxGeometry,[side*a.width*.33,a.height*.44,-.08],[.035,.23,.045],this.material("metal",0xc6cbb2,.41,.74));}this.doorMeshes.set(a.id,root);
 }
 locker(a){
  const root=new THREE.Group();root.position.set(a.x,a.y,a.z);root.rotation.y=a.rotation||0;this.stage.add(root);const mat=this.material("rust",0x718d7e,.82,.27),dark=this.material("metal",0x263d39,.86,.12);
  this.mesh(root,this.boxGeometry,[0,1.08,-.58],[1.25,2.16,.06],mat);for(const side of [-1,1])this.mesh(root,this.boxGeometry,[side*.6,1.08,0],[.06,2.16,1.2],mat);this.mesh(root,this.boxGeometry,[0,2.17,0],[1.25,.06,1.22],mat);this.mesh(root,this.boxGeometry,[0,.04,0],[1.25,.08,1.22],mat);
  for(const side of [-1,1]){for(const [y,h]of [[.38,.7],[1.18,.63],[1.91,.49]])this.mesh(root,this.boxGeometry,[side*.3,y,.6],[.57,h,.06],mat);for(let k=0;k<6;k++){this.mesh(root,this.boxGeometry,[side*.3,.76+k*.03,.6],[.57,.013,.07],dark);this.mesh(root,this.boxGeometry,[side*.3,1.52+k*.028,.6],[.57,.012,.07],dark);}this.mesh(root,this.boxGeometry,[side*.09,1.13,.65],[.03,.14,.04],dark);}
  this.sign(a.id==="linen-hide"?"CLEAN LINEN":"STAFF LOCKER","ST. ORISON / KEEP CLOSED",a.x+Math.sin(a.rotation||0)*.61,a.y+2.37,a.z+Math.cos(a.rotation||0)*.61,1.05,.24,a.rotation||0);
 }
 tool(parent,id,scale=1){
  const root=new THREE.Group();root.scale.setScalar(scale);parent.add(root);const steel=this.material("metal",0xb2b6a1,.38,.86),dark=this.material("rust",0x485849,.64,.7),red=this.material("leather",0x9d4b37,.79),ceramic=this.material("plaster",0xd8d8b9,.58);
  if(id==="bar"){this.mesh(root,this.cylinderGeometry,[0,.01,0],[.024,.70,.024],dark,[0,0,Math.PI/2]);this.mesh(root,this.boxGeometry,[.39,.035,0],[.11,.03,.08],steel,[0,0,-.42]);this.mesh(root,this.boxGeometry,[-.38,.02,0],[.1,.045,.045],dark,[0,0,.58]);}
  if(id==="fuse"){this.mesh(root,this.cylinderGeometry,[0,0,0],[.04,.18,.04],ceramic,[0,0,Math.PI/2]);for(const x of [-.105,.105])this.mesh(root,this.cylinderGeometry,[x,0,0],[.048,.045,.048],steel,[0,0,Math.PI/2]);}
  if(id==="cutters"){for(const side of [-1,1]){this.mesh(root,this.cylinderGeometry,[side*.13,0,-.16],[.025,.43,.025],dark,[Math.PI/2,0,side*.23]);this.mesh(root,this.cylinderGeometry,[side*.16,0,-.26],[.045,.23,.045],red,[Math.PI/2,0,side*.23]);this.mesh(root,this.boxGeometry,[side*.045,0,.11],[.065,.05,.22],steel,[0,side*.34,0]);}this.mesh(root,this.cylinderGeometry,[0,0,0],[.052,.048,.052],steel);}
  if(id==="bottle"){const glass=this.material("glass",0x598969,.2,.13);this.mesh(root,this.cylinderGeometry,[0,.1,0],[.048,.22,.048],glass);this.mesh(root,this.sphereGeometry,[0,.22,0],[.048,.05,.048],glass);this.mesh(root,this.cylinderGeometry,[0,.27,0],[.021,.1,.021],glass);this.mesh(root,this.boxGeometry,[0,.11,-.047],[.075,.08,.004],ceramic);}
  return root;
 }
 makePower(){
  // Positive Z faces the stair landing, where the player approaches the panel.
  const a=this.d.stations.find(a=>a.id==="power"),root=new THREE.Group();root.position.set(a.x,a.y,a.z);this.stage.add(root);const steel=this.material("rust",0x758b7e,.75,.46),black=this.material("metal",0x253e3a,.77,.17);this.mesh(root,this.boxGeometry,[0,0,0],[.83,.85,.13],steel);this.mesh(root,this.boxGeometry,[0,-.02,.075],[.7,.56,.02],black);for(let i=0;i<3;i++){this.mesh(root,this.boxGeometry,[-.23+i*.23,-.02,.11],[.1,.17,.06],steel);this.mesh(root,this.boxGeometry,[-.23+i*.23,.18,.1],[.06,.035,.02],this.material("glass",0xc4d5a9,.35,.1,0x80965f,.32));}
  this.powerIndicators=[];for(let i=0;i<3;i++){const m=this.mesh(root,this.sphereGeometry,[-.23+i*.23,-.22,.105],[.025,.025,.015],this.material("glass",0xab6c52,.4,.1,0x754530,.6));this.powerIndicators.push(m);}
  this.sign("6 A / EMERGENCY","4 STERILE / 3 ALARM / 2 LIGHTS",a.x,a.y+.52,a.z+.08,1.25,.27);this.fuseSocket=this.tool(root,"fuse",1);this.fuseSocket.position.set(0,-.32,.13);
  const v=this.d.doors.find(a=>a.id==="ward-door");this.alarm=this.mesh(this.stage,this.sphereGeometry,[v.x-.18,2.43,v.z],[.07,.075,.07],this.material("glass",0xc54e34,.37,.15,0xb02c18,1.2));
 }
 makeLighting(){
  const hemi=new THREE.HemisphereLight(0xb9d4c7,0x4a493d,.7);this.stage.add(hemi);
  const moon=new THREE.DirectionalLight(0xaccbdf,.78);moon.position.set(7,9,-11);moon.castShadow=!this.lowGraphics;moon.shadow.mapSize.set(this.touch?512:1024,this.touch?512:1024);moon.shadow.camera.left=-13;moon.shadow.camera.right=13;moon.shadow.camera.top=18;moon.shadow.camera.bottom=-18;moon.shadow.camera.near=.5;moon.shadow.camera.far=45;moon.shadow.normalBias=.04;this.stage.add(moon,moon.target);this.moon=moon;
  const positions=[[-5.2,-.1,14.4],[-3,1.1,8],[0,2.78,5.2],[6,2.76,7.4],[-5.3,2.78,1],[5.8,2.78,.2],[-5.7,2.78,-6.3],[5.8,2.78,-6.3],[0,2.9,-12.1]];
  this.mainLampMaterials=[];for(let i=0;i<positions.length;i++){const [x,y,z]=positions[i],warm=i<2||i===5,main=i===2||i===8;const c=warm?0xf1c08a:0xb1ddd0;this.nearLights.push({position:new THREE.Vector3(x,y,z),color:c,intensity:warm?9:10,range:i<2?6:8,main});const fixture=this.material("glass",warm?0xe2c091:0xc2d5bf,.34,.1,c,main?.18:.62);if(main)this.mainLampMaterials.push(fixture);this.box(x,y+.10,z,i<2?.45:1.1,.045,.32,fixture,0,false);this.box(x,y+.14,z,i<2?.54:1.18,.09,.4,this.material("metal",0x6a7f72,.69,.39));}
  for(let i=0;i<(this.lowGraphics?2:3);i++){const light=new THREE.PointLight(0xd4d9bc,7,8,2);this.stage.add(light);this.lightPool.push(light);}
 }
 makeOrderly(){
  const rig=this.makeHunter();rig.root.traverse(m=>{if(m.isMesh){m.castShadow=true;if(m.material.color?.getHex()===0x313833)m.material=this.material("cloth",0x496d65,.97);}});rig.eye.emissiveIntensity=.04;rig.eye.color.setHex(0x161f1d);
  const apron=this.material("cloth",0xb4b39b,.95);this.mesh(rig.chest,this.boxGeometry,[0,-.15,-.23],[.5,.82,.045],apron);this.mesh(rig.head,this.sphereGeometry,[0,.23,0],[.244,.13,.22],this.material("cloth",0x5a8070,.98));this.mesh(rig.head,this.sphereGeometry,[0,-.115,-.223],[.165,.12,.04],this.material("cloth",0xb5c7b2,.94));
  const badge=this.mesh(rig.chest,this.boxGeometry,[-.19,.19,-.258],[.10,.13,.018],this.material("paper",0xd7c7a3,.9));badge.castShadow=false;
  return rig;
 }
 makeAmbulance(){
  const x=0,z=-19.15,cream=this.material("metal",0xd2d4b7,.52,.48),red=this.material("metal",0xa64c36,.54,.4),dark=this.material("metal",0x273933,.66,.6),glass=this.material("glass",0x466d78,.23,.5);
  for(const side of [-1,1]){this.box(x+side*1.2,1.35,z,.11,2.6,5.1,cream);this.box(x+side*1.263,1.14,z,.015,.22,5.1,red);for(const dz of [-1.65,1.55])this.cylinder(x+side*1.19,.41,z+dz,.38,.19,dark,[0,0,Math.PI/2]);}
  this.box(x,.3,z,2.5,.24,5.2,dark);this.box(x,2.67,z,2.5,.14,5.2,cream);this.box(x,1.48,z-2.54,2.5,2.5,.1,cream);this.box(x,1.93,z-2.60,2.1,.7,.02,glass);this.box(x,.63,z+.4,1.4,.6,2.7,this.material("cloth",0x84a59a,.95));
  for(const side of [-1,1])this.box(x+side*1.3,1.35,z+2.57,.1,2.55,1.07,cream,-side*.85);
  const light=new THREE.PointLight(0xffd5a0,10,7,2);light.position.set(0,2.1,-17);this.stage.add(light);this.ambulanceLight=light;
  this.sign("ST. ORISON","AMBULANCE / 13",0,2.35,-16.59,1.9,.30);this.box(0,2.82,-18.95,1.55,.1,.3,this.material("glass",0xae5239,.32,.2,0xd16438,.8));
 }
 makeWindows(){
  const steel=this.material("metal",0x83988a,.7,.58),glass=this.material("glass",0x264852,.33,.26,0x426d7a,.09);
  for(const z of [5.8,8.8]){const x=8.86;this.box(x,1.92,z,.025,1.25,1.63,glass);for(const dz of [-.86,.86])this.box(x-.018,1.92,z+dz,.055,1.4,.06,steel);for(const y of [1.24,2.60])this.box(x-.018,y,z,.055,.06,1.76,steel);this.box(x-.025,1.92,z,.055,1.35,.055,steel);this.box(x-.09,1.23,z,.22,.05,1.83,steel);}
  const random=()=>{this.rainSeed=((this.rainSeed||9173)*1664525+1013904223)>>>0;return this.rainSeed/4294967296;};const g=new THREE.BufferGeometry(),points=[];for(let i=0;i<160;i++)points.push((random()-.5)*14,random()*7,-15.4-random()*5);g.setAttribute("position",new THREE.Float32BufferAttribute(points,3));this.rain=new THREE.Points(g,new THREE.PointsMaterial({color:0xa8bfbd,size:.025,transparent:true,opacity:.43,depthWrite:false}));this.scene.add(this.rain);
 }
 animateRig(rig,a,dt,reduced){
  if(!rig||!a)return;const moved=Math.hypot(a.x-rig.lastX,a.z-rig.lastZ);rig.gait+=Math.min(.3,moved)*4.2;rig.lastX=a.x;rig.lastZ=a.z;rig.root.position.set(a.x,a.y,a.z);rig.root.rotation.y=a.heading||0;rig.root.visible=!a.hidden;const walking=moved>.0005;
  if(rig===this.mara){rig.chest.position.y=a.crouched?.45:1.04;rig.chest.rotation.x=a.crouched?-.75:0;for(const leg of rig.legs)leg.root.position.y=a.crouched?.44:.68;}
  for(const leg of rig.legs)leg.root.rotation.x=a.crouched?.85:walking&&!reduced?Math.sin(rig.gait+leg.side*Math.PI/2)*.28:0;
  for(const arm of rig.arms){arm.root.rotation.x=walking&&!reduced?-Math.sin(rig.gait+arm.side*Math.PI/2)*.21:0;if(arm.forearm)arm.forearm.rotation.x=a.mode==="chase"?-.25:0;}
  rig.head.rotation.y=reduced?0:Math.sin(this.elapsed*.8)*.045;
 }
 render(s,mode,yaw,pitch,moving,dt,reduced){
  this.elapsed+=dt;this.renderer.toneMappingExposure=1.18*Math.max(.75,Math.min(1.55,this.brightness||1));
  for(const a of this.d.doors){const m=this.doorMeshes.get(a.id),b=doorBox(this.d,s,a);m.position.x=b.x;m.position.z=b.z;}
  if(this.cabinetPivot)this.cabinetPivot.rotation.y=s.flags.cabinetOpen?-1.28:0;
  if(this.fuseSocket)this.fuseSocket.visible=s.flags.fuseInstalled;
  if(this.chain)this.chain.visible=!s.flags.chainCut;
  if(this.lastFilmState!==s.flags.filmRestored){this.lastFilmState=s.flags.filmRestored;this.splicerScreen.userData.updateText(s.flags.filmRestored?"MINUTE RESTORED":"01:00 / REMOVED",s.flags.filmRestored?"EMERGENCY DISCHARGE / OPEN":"SAFETY REHEARSAL / EDIT SUITE");}
  this.alarm.material.emissive.setHex(s.flags.alarmMuted?0x497c58:0xb52f1d);this.alarm.material.color.setHex(s.flags.alarmMuted?0x7fa782:0xc55c45);
  this.powerIndicators.forEach((m,i)=>{m.material=this.material("glass",s.circuits[i]?0xc8d9a0:0x754a39,.4,.1,s.circuits[i]?0x82a75b:0x713728,.7);});
  for(const a of this.d.items){const root=this.toolMeshes.get(a.id),p=s.items[a.id];root.visible=itemVisible(this.d,s,a.id);if(p)root.position.set(p.x,p.y,p.z);}
  if(this.handId!==s.held){this.hand.clear();this.handId=s.held;if(s.held){const root=this.tool(this.hand,s.held,s.held==="bottle"?1.4:.82);root.position.set(.34,-.33,-.59);root.rotation.set(.45,-.5,.17);this.mesh(this.hand,this.sphereGeometry,[.30,-.37,-.49],[.055,.065,.10],this.material("cloth",0x58736c,.88),[.2,-.2,0]);this.mesh(this.hand,this.cylinderGeometry,[.31,-.49,-.35],[.052,.31,.052],this.material("cloth",0x486b68,.93),[-.7,0,.08]);}}
  const playing=mode!=="menu"&&mode!=="end";
  if(mode==="menu"){this.camera.position.set(-.65,1.65,-.4);this.camera.lookAt(1.3,1.4,-11.8);this.hand.visible=false;}
  else if(mode==="end"){this.camera.position.set(2.7,1.8,-17.1);this.camera.lookAt((s.mara?.x||0)+.8,1.15,(s.mara?.z||-15)+1);this.hand.visible=false;}
  else{const target=s.crouched?.92:1.66;this.eyeHeight+=(target-this.eyeHeight)*(1-Math.exp(-dt*14));this.bob+=dt*moving*8;this.camera.position.set(s.x,s.y+this.eyeHeight+(reduced?0:Math.sin(this.bob)*.014*moving),s.z);this.camera.rotation.set(pitch,yaw,0,"YXZ");this.hand.visible=!s.hiding;}
  this.flashlight.visible=playing&&s.flashlight&&!s.hiding;this.flashFill.visible=this.flashlight.visible;
  this.animateRig(this.hunter,s.hunter,dt,reduced);this.hunter.root.visible=mode!=="end";
  const mara=s.mara||{x:5.8,z:-7.45,y:0,heading:Math.PI};this.animateRig(this.mara,mara,dt,reduced);
  const mainOn=s.flags.fuseInstalled&&s.circuits[2];this.mainLampMaterials.forEach(m=>m.emissiveIntensity=mainOn?.82:.18);const near=[...this.nearLights].sort((a,b)=>a.position.distanceToSquared(this.camera.position)-b.position.distanceToSquared(this.camera.position));this.lightPool.forEach((light,i)=>{const a=near[i];light.position.copy(a.position);light.color.setHex(a.color);light.distance=a.range;light.intensity=a.intensity*(a.main?(mainOn?1.35:.42):1);});
  if(this.rain&&!reduced){const positions=this.rain.geometry.attributes.position;for(let i=0;i<positions.count;i++){positions.array[i*3+1]-=dt*2.2;if(positions.array[i*3+1]<-.15)positions.array[i*3+1]=7;}positions.needsUpdate=true;}
  if(this.elapsed-this.lastShadow>.13){this.renderer.shadowMap.needsUpdate=true;this.lastShadow=this.elapsed;}
  this.renderer.render(this.scene,this.camera);
 }
 get room(){return roomAt(this.d,this.current||{x:0,z:0,y:0});}
}
