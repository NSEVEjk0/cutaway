import * as THREE from "three";
import {hasObject, objectOnSet, objectInfo, exitOpen, sceneFor, worldFor, walkable} from "./rules.mjs";

const THEMES = {
  cinema: {fog:[0x152024,0x0d1c24,0x231a26],wall:0xa3957c,floor:0x85694c,metal:0x817257,fabric:0x642d35,warm:[0xffd9a3,0x93b4ce,0xe2b5ba],fill:0x9cbdc5,ceiling:6.1},
  ward: {fog:[0x172a2a,0x0d2831,0x202439],wall:0xb1bbb0,floor:0x8eaba5,metal:0x758e84,fabric:0x9aab9d,warm:[0xd3ede0,0xa5dce1,0xe1b5a4],fill:0x8bbdc2,ceiling:3.65},
  tower: {fog:[0x151d2e,0x122631,0x21192d],wall:0x737f8c,floor:0x74818b,metal:0x6c747f,fabric:0x38424f,warm:[0xffd69d,0x9eced6,0xf2b1a0],fill:0x8faad0,ceiling:0}
};

function seeded(seed) {
  let value=seed>>>0;
  return ()=>{value=(value*1664525+1013904223)>>>0;return value/4294967296;};
}
function canvasTexture(draw,width=512,height=512) {
  const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
  draw(canvas.getContext("2d"),width,height);
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.anisotropy=2;
  return texture;
}
function wrapText(context,text,width) {
  const lines=[];let line="";
  for(const word of String(text).split(/\s+/)) {
    const test=line?line+" "+word:word;
    if(line&&context.measureText(test).width>width){lines.push(line);line=word;}else line=test;
  }
  if(line)lines.push(line);return lines;
}
function hex(value){return "#"+value.toString(16).padStart(6,"0");}

/** A fully procedural, textured renderer. Static geometry is instanced per material. */
export class FilmSet {
  constructor(canvas,data) {
    this.data=data;this.canvas=canvas;this.touch=window.matchMedia("(pointer: coarse)").matches;
    this.lowGraphics=new URLSearchParams(location.search).get("quality")==="low";
    this.renderer=new THREE.WebGLRenderer({canvas,antialias:!this.lowGraphics,powerPreference:this.lowGraphics?"low-power":"default"});
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,this.lowGraphics?.8:this.touch?1.05:1.3));
    this.renderer.shadowMap.enabled=!this.lowGraphics;this.renderer.shadowMap.type=THREE.PCFShadowMap;this.renderer.shadowMap.autoUpdate=false;
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure=1.24;
    this.scene=new THREE.Scene();this.scene.background=new THREE.Color(THEMES.cinema.fog[0]);
    this.scene.fog=new THREE.FogExp2(THEMES.cinema.fog[0],.023);
    this.camera=new THREE.PerspectiveCamera(67,1,.045,125);this.camera.rotation.order="YXZ";this.scene.add(this.camera);
    this.stage=new THREE.Group();this.actors=new THREE.Group();this.hand=new THREE.Group();
    this.scene.add(this.stage,this.actors);this.camera.add(this.hand);
    this.boxGeometry=new THREE.BoxGeometry(1,1,1);
    this.cylinderGeometry=new THREE.CylinderGeometry(1,1,1,12);
    this.sphereGeometry=new THREE.SphereGeometry(1,14,10);
    this.coatGeometry=new THREE.CylinderGeometry(.36,.50,1.0,14,1,true);
    this.meshGeometries=new Set([this.boxGeometry,this.cylinderGeometry,this.sphereGeometry,this.coatGeometry]);
    this.textures=new Map();this.materials=new Map();this.batches=new Map();this.labels=new Map();this.derivedTextures=new Set();
    this.closets=[];this.water=[];this.stationLights=[];this.fixtureLights=[];this.mara=null;this.maraTrail=[];
    this.lastSet="";this.elapsed=0;this.bob=0;this.eyeHeight=1.65;this.doorSlide=0;
    this.frameSamples=[];this.qualityCooldown=0;this.brightness=1;
    this.makeTextures();this.makeAtmosphere();this.makeFlashlight();this.resize();
    this.onResize=()=>this.resize();window.addEventListener("resize",this.onResize);
  }

  makeTextures() {
    const random=seeded(8173);
    const grain=(c,w,h,count=4500,alpha=.08)=>{
      for(let i=0;i<count;i++){
        const shade=random()>.5?255:0;c.fillStyle=`rgba(${shade},${shade},${shade},${random()*alpha})`;
        c.fillRect(random()*w,random()*h,.4+random()*2.3,.5+random()*2.4);
      }
    };
    const register=(key,draw,width=512,height=512)=>{
      if(this.lowGraphics){width=Math.min(width,256);height=Math.min(height,256);}
      const color=canvasTexture(draw,width,height);
      let source=null;
      if(!this.lowGraphics){
        try {source=color.image.getContext("2d").getImageData(0,0,width,height);}
        catch {this.canvasReadbackBlocked=true;}
      }
      const heightCanvas=document.createElement("canvas");heightCanvas.width=width;heightCanvas.height=height;
      const roughCanvas=document.createElement("canvas");roughCanvas.width=width;roughCanvas.height=height;
      const hctx=heightCanvas.getContext("2d"),rctx=roughCanvas.getContext("2d");
      const bump=hctx.createImageData(width,height),rough=rctx.createImageData(width,height);
      if(!source){hctx.fillStyle="#808080";hctx.fillRect(0,0,width,height);rctx.fillStyle="#eeeeee";rctx.fillRect(0,0,width,height);}
      for(let i=0;source&&i<source.data.length;i+=4){
        const luminance=source.data[i]*.27+source.data[i+1]*.56+source.data[i+2]*.17;
        const value=Math.min(240,Math.max(12,luminance));
        bump.data[i]=bump.data[i+1]=bump.data[i+2]=value;bump.data[i+3]=255;
        const rvalue=Math.min(255,Math.max(110,245-luminance*.23));
        rough.data[i]=rough.data[i+1]=rough.data[i+2]=rvalue;rough.data[i+3]=255;
      }
      if(source){hctx.putImageData(bump,0,0);rctx.putImageData(rough,0,0);}
      const heightMap=new THREE.CanvasTexture(heightCanvas);heightMap.wrapS=heightMap.wrapT=THREE.RepeatWrapping;
      const roughnessMap=new THREE.CanvasTexture(roughCanvas);roughnessMap.wrapS=roughnessMap.wrapT=THREE.RepeatWrapping;
      this.textures.set(key,{color,bump:heightMap,rough:roughnessMap});
    };
    register("wood",(c,w,h)=>{
      c.fillStyle="#ccb899";c.fillRect(0,0,w,h);
      for(let i=0;i<260;i++){
        const y=random()*h;c.strokeStyle=`rgba(65,43,27,${.025+random()*.17})`;c.lineWidth=.3+random()*1.7;
        c.beginPath();c.moveTo(0,y);c.bezierCurveTo(w*.32,y+random()*12,w*.72,y-random()*10,w,y+random()*4);c.stroke();
      }
      for(let i=0;i<5;i++){
        const x=random()*w,y=random()*h;c.strokeStyle="#5c402c35";
        for(let j=0;j<5;j++){c.beginPath();c.ellipse(x,y,8+j*2.7,1+j*.9,0,0,Math.PI*2);c.stroke();}
      }
      grain(c,w,h,4000,.12);
    },512,128);
    register("plaster",(c,w,h)=>{
      c.fillStyle="#d9d0be";c.fillRect(0,0,w,h);grain(c,w,h,16000,.14);
      for(let i=0;i<24;i++){
        const x=random()*w,y=random()*h;c.strokeStyle="#5d55403a";c.lineWidth=.6;
        c.beginPath();c.moveTo(x,y);c.lineTo(x+random()*13-6,y+14);c.lineTo(x+random()*26-13,y+29);c.stroke();
      }
      for(let i=0;i<10;i++){
        const x=random()*w,y=random()*h;c.fillStyle="#6b665816";c.beginPath();c.ellipse(x,y,20+random()*65,4+random()*20,.2,0,Math.PI*2);c.fill();
      }
    });
    register("brick",(c,w,h)=>{
      c.fillStyle="#3b403c";c.fillRect(0,0,w,h);
      for(let row=0;row<8;row++)for(let col=-1;col<5;col++){
        const x=col*w/4+(row%2)*w/8,y=row*h/8;
        const shade=130+Math.floor(random()*36);c.fillStyle=`rgb(${shade+13},${shade-12},${shade-28})`;
        c.fillRect(x+3,y+3,w/4-6,h/8-6);c.strokeStyle="#e5ceb025";c.strokeRect(x+5,y+5,w/4-10,h/8-10);
      }grain(c,w,h,9000,.18);
    });
    register("tile",(c,w,h)=>{
      c.fillStyle="#404f4b";c.fillRect(0,0,w,h);
      for(let row=0;row<8;row++)for(let col=0;col<8;col++){
        const x=col*w/8,y=row*h/8,shade=172+Math.floor(random()*38);
        c.fillStyle=`rgb(${shade-12},${shade+5},${shade})`;c.fillRect(x+2,y+2,w/8-4,h/8-4);
        c.strokeStyle="#ffffff35";c.strokeRect(x+3,y+3,w/8-6,h/8-6);
        if(random()>.77){c.strokeStyle="#394b4a55";c.beginPath();c.moveTo(x+7,y+8);c.lineTo(x+25,y+31);c.lineTo(x+17,y+54);c.stroke();}
      }grain(c,w,h,6000,.09);
    });
    register("concrete",(c,w,h)=>{
      c.fillStyle="#a0a199";c.fillRect(0,0,w,h);grain(c,w,h,18500,.20);
      for(let i=0;i<28;i++){
        c.fillStyle="#414b4523";c.beginPath();c.ellipse(random()*w,random()*h,4+random()*26,2+random()*12,random(),0,Math.PI*2);c.fill();
      }
      c.strokeStyle="#4a524b3b";c.lineWidth=1;c.beginPath();c.moveTo(w*.16,0);c.lineTo(w*.24,h*.32);c.lineTo(w*.19,h*.54);c.lineTo(w*.35,h);c.stroke();
    });
    register("metal",(c,w,h)=>{
      c.fillStyle="#a7aba5";c.fillRect(0,0,w,h);
      for(let i=0;i<850;i++){c.fillStyle=random()>.5?"#ffffff0c":"#25333a0c";c.fillRect(0,random()*h,w,.3+random());}
      for(let i=0;i<120;i++){
        const x=random()*w,y=random()*h;c.strokeStyle="#24323b3f";c.lineWidth=.5;
        c.beginPath();c.moveTo(x,y);c.lineTo(x+8+random()*50,y-2-random()*6);c.stroke();
      }
      for(const x of [12,w-12])for(const y of [12,h-12]){
        c.fillStyle="#424a4b";c.beginPath();c.arc(x,y,4,0,Math.PI*2);c.fill();c.fillStyle="#d5d7c5";c.fillRect(x-2,y-1,4,1);
      }
    },256,256);
    register("rust",(c,w,h)=>{
      c.fillStyle="#949d9b";c.fillRect(0,0,w,h);
      for(let i=0;i<1700;i++){
        const radius=1+random()*12;c.fillStyle=`rgba(${96+Math.floor(random()*60)},${44+Math.floor(random()*32)},24,${.06+random()*.4})`;
        c.beginPath();c.ellipse(random()*w,random()*h,radius,radius*(.4+random()),random(),0,Math.PI*2);c.fill();
      }grain(c,w,h,6000,.18);
      for(let i=0;i<15;i++){c.fillStyle="#382e2636";c.fillRect(random()*w,0,.8+random()*1.7,h);}
    });
    register("tread",(c,w,h)=>{
      c.fillStyle="#889399";c.fillRect(0,0,w,h);
      for(let row=-1;row<12;row++)for(let col=-1;col<12;col++){
        const x=col*25+(row%2)*12,y=row*25;
        c.save();c.translate(x,y);c.rotate((row+col)%2?.7:-.7);c.fillStyle="#c2c9c333";c.fillRect(-9,-2,18,4);c.fillStyle="#303d425c";c.fillRect(-9,2,18,1);c.restore();
      }grain(c,w,h,3500,.1);
    },256,256);
    register("cloth",(c,w,h)=>{
      c.fillStyle="#c8c5b5";c.fillRect(0,0,w,h);
      for(let x=0;x<w;x+=2){c.strokeStyle=x%6?"#292b3520":"#ffffff40";c.beginPath();c.moveTo(x,0);c.lineTo(x,h);c.stroke();}
      for(let y=0;y<h;y+=2){c.strokeStyle=y%6?"#2b303323":"#ffffff2b";c.beginPath();c.moveTo(0,y);c.lineTo(w,y);c.stroke();}
      for(let i=0;i<15;i++){c.fillStyle="#25283410";c.fillRect(random()*w,0,2+random()*7,h);}
      grain(c,w,h,2500,.07);
    },256,256);
    register("leather",(c,w,h)=>{
      c.fillStyle="#ada698";c.fillRect(0,0,w,h);grain(c,w,h,10000,.23);
      for(let i=0;i<120;i++){c.strokeStyle="#31353632";c.beginPath();const x=random()*w,y=random()*h;c.moveTo(x,y);c.lineTo(x+random()*12-6,y+8);c.stroke();}
    },256,256);
    register("glass",(c,w,h)=>{
      const g=c.createLinearGradient(0,0,w,h);g.addColorStop(0,"#c2d3d5");g.addColorStop(.35,"#a4b7ba");g.addColorStop(.52,"#dae1d7");g.addColorStop(.68,"#a6bfc1");g.addColorStop(1,"#b7cdd0");c.fillStyle=g;c.fillRect(0,0,w,h);
      for(let i=0;i<50;i++){c.strokeStyle="#ffffff22";c.beginPath();const x=random()*w;c.moveTo(x,random()*h);c.lineTo(x+10,h);c.stroke();}grain(c,w,h,1500,.045);
    },256,256);
    register("paper",(c,w,h)=>{
      c.fillStyle="#e0d2b2";c.fillRect(0,0,w,h);grain(c,w,h,6000,.09);
      c.strokeStyle="#806d4833";c.lineWidth=2;c.strokeRect(9,9,w-18,h-18);
      for(let i=0;i<7;i++){c.fillStyle="#86704514";c.beginPath();c.arc(random()*w,random()*h,8+random()*28,0,Math.PI*2);c.fill();}
    },256,256);
    const glow=canvasTexture((c,w,h)=>{
      const g=c.createRadialGradient(w/2,h/2,0,w/2,h/2,w/2);g.addColorStop(0,"#fff3ceaa");g.addColorStop(.18,"#ffdc7c38");g.addColorStop(1,"#ffcf7300");c.fillStyle=g;c.fillRect(0,0,w,h);
    },128,128);glow.wrapS=glow.wrapT=THREE.ClampToEdgeWrapping;this.glowTexture=glow;
    this.skyTexture=canvasTexture((c,w,h)=>{
      const g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,"#080c18");g.addColorStop(.45,"#101927");g.addColorStop(.72,"#2b3b46");g.addColorStop(1,"#0e1824");c.fillStyle=g;c.fillRect(0,0,w,h);
      for(let i=0;i<170;i++){c.fillStyle=`rgba(199,214,224,${.08+random()*.35})`;c.fillRect(random()*w,random()*h*.57,.8,.8);}
    },512,256);
  }

  material(type,color,roughness=.82,metalness=0,emissive=0,intensity=0,tiling=null) {
    const key=[type,color,roughness,metalness,emissive,intensity,tiling?.join(",")||""].join(":");
    if(this.materials.has(key))return this.materials.get(key);
    let maps=this.textures.get(type)||this.textures.get("metal");
    if(tiling){
      maps=Object.fromEntries(Object.entries(maps).map(([name,original])=>{
        const texture=original.clone();texture.repeat.set(...tiling);texture.needsUpdate=true;this.derivedTextures.add(texture);return [name,texture];
      }));
    }
    const material=new THREE.MeshStandardMaterial({color,map:maps.color,bumpMap:maps.bump,bumpScale:type==="brick"?.075:type==="tile"?.025:.026,roughnessMap:maps.rough,roughness,metalness,emissive,emissiveIntensity:intensity});
    this.materials.set(key,material);return material;
  }
  mesh(parent,geometry,position,size,material,rotation=null) {
    const mesh=new THREE.Mesh(geometry,material);mesh.position.set(...position);mesh.scale.set(...size);
    if(rotation)mesh.rotation.set(...rotation);mesh.castShadow=false;mesh.receiveShadow=true;parent.add(mesh);return mesh;
  }
  instance(geometry,position,size,material,rotation=null,cast=true) {
    const key=geometry.uuid+":"+material.uuid+":"+cast;
    if(!this.batches.has(key))this.batches.set(key,{geometry,material,cast,matrices:[]});
    const quaternion=new THREE.Quaternion();if(rotation)quaternion.setFromEuler(new THREE.Euler(...rotation));
    const matrix=new THREE.Matrix4().compose(new THREE.Vector3(...position),quaternion,new THREE.Vector3(...size));
    this.batches.get(key).matrices.push(matrix);
  }
  box(x,y,z,sx,sy,sz,material,ry=0,cast=true){this.instance(this.boxGeometry,[x,y,z],[sx,sy,sz],material,[0,ry,0],cast);}
  cylinder(x,y,z,radius,height,material,rotation=null,cast=true){this.instance(this.cylinderGeometry,[x,y,z],[radius,height,radius],material,rotation,cast);}
  flushBatches() {
    for(const batch of this.batches.values()){
      const mesh=new THREE.InstancedMesh(batch.geometry,batch.material,batch.matrices.length);
      batch.matrices.forEach((matrix,index)=>mesh.setMatrixAt(index,matrix));mesh.instanceMatrix.needsUpdate=true;
      mesh.castShadow=batch.cast;mesh.receiveShadow=true;mesh.computeBoundingSphere();this.stage.add(mesh);
    }this.batches.clear();
  }

  plaque(key,title,lines,x,y,z,width=1.3,height=.7,rotation=0,tone="gold") {
    const labelKey=key+":"+title+":"+lines.join("|")+":"+tone;
    let texture=this.labels.get(labelKey);
    if(!texture){
      texture=canvasTexture((c,w,h)=>{
        const random=seeded(labelKey.length*51);c.fillStyle=tone==="paper"?"#d8c8a8":"#182b2c";c.fillRect(0,0,w,h);
        for(let i=0;i<2500;i++){c.fillStyle=random()>.5?"#ffffff08":"#0000000a";c.fillRect(random()*w,random()*h,2,1);}
        const ink=tone==="paper"?"#3a3a30":"#e5cc9d";c.strokeStyle=ink+"88";c.lineWidth=3;c.strokeRect(24,24,w-48,h-48);
        c.fillStyle=ink;c.textAlign="center";c.font="17px monospace";c.fillText("C U T A W A Y   /   D I R E C T O R ’ S   C U T",w/2,54);
        c.font="bold 39px Georgia";c.fillText(title.toUpperCase(),w/2,119,w-85);
        c.fillRect(w*.42,148,w*.16,2);c.font="24px Arial";
        let row=192;for(const raw of lines){for(const line of wrapText(c,raw,w-96)){if(row>h-42)break;c.fillText(line,w/2,row);row+=33;}}
      },768,384);
      texture.wrapS=texture.wrapT=THREE.ClampToEdgeWrapping;this.labels.set(labelKey,texture);
      // The manifest has a fixed set of labels; bound the cache on future level changes.
      if(this.labels.size>64){const [oldKey,oldTexture]=this.labels.entries().next().value;this.labels.delete(oldKey);oldTexture.dispose();}
    }
    const material=new THREE.MeshBasicMaterial({map:texture,side:THREE.DoubleSide});this.materials.set("label:"+labelKey,material);
    const geometry=new THREE.PlaneGeometry(width,height);geometry.userData.disposable=true;
    const mesh=new THREE.Mesh(geometry,material);mesh.position.set(x,y,z);mesh.rotation.y=rotation;this.stage.add(mesh);return mesh;
  }

  makeFloor(w,theme,location,take) {
    const type=location==="cinema"?"wood":location==="ward"?"tile":"tread";
    const tileSize=location==="ward"?2.8:location==="tower"?.9:3.6;
    const floor=this.material(type,theme.floor,take===1?.57:.87,location==="tower"?.55:.05,0,0,[w.halfWidth*2/tileSize,(w.halfLength-w.gapHalfLength)/tileSize]);
    const under=this.material(location==="cinema"?"wood":"concrete",0x344446,.94);
    const gap=w.gapHalfLength;
    for(const side of [-1,1]){
      const length=w.halfLength-gap;
      this.box(0,-.17,side*(gap+length/2),w.halfWidth*2,.3,length,under,0,false);
      this.box(0,-.002,side*(gap+length/2),w.halfWidth*2,.034,length,floor,0,false);
    }
    const trim=this.material("rust",theme.metal,.72,.45);
    const black=this.material("metal",0x252d2b,.88,.18);
    const gold=this.material("metal",0xc7a553,.6,.3);
    for(const side of [-1,1]){
      this.box(0,.025,side*(gap+.10),w.halfWidth*2,.018,.17,gold,0,false);
      for(let x=-w.halfWidth+.2;x<w.halfWidth;x+=.66)this.box(x,.04,side*(gap+.10),.24,.013,.20,black,-.48,false);
      this.box(0,-.24,side*(gap+.015),w.halfWidth*2,.45,.075,trim,0,false);
    }
    // Seams, bolts and stained strips give large planes a believable scale.
    const seam=this.material(type,0x44534d,.94,.1);
    if(location==="cinema"){
      for(let x=-w.halfWidth;x<=w.halfWidth;x+=1.15)for(const side of [-1,1])this.box(x,.022,side*(gap+(w.halfLength-gap)/2),.012,.008,w.halfLength-gap,seam,0,false);
    }else if(location==="tower"){
      for(let z=-w.halfLength+1;z<w.halfLength;z+=2.4)if(Math.abs(z)>gap+.2)this.box(0,.023,z,w.halfWidth*2,.009,.025,trim,0,false);
    }
  }

  makeBoundary(w,theme,location,take) {
    const wallType=location==="cinema"?"plaster":location==="ward"?"tile":"concrete";
    const bottom=this.material(location==="cinema"?"wood":"concrete",location==="ward"?0x607b73:0x534d43,.91);
    const metal=this.material("rust",theme.metal,.71,.5);
    const h=theme.ceiling||3.5;
    const wall=this.material(wallType,theme.wall,.94,0,0,0,[w.halfLength*2/2.8,h/2.8]);
    const endWall=this.material(wallType,theme.wall,.94,0,0,0,[w.halfWidth*2/2.8,h/2.8]);
    if(location!=="tower"){
      for(const x of [-w.halfWidth-.16,w.halfWidth+.16]){
        this.box(x,h/2,0,.28,h,w.halfLength*2+.4,wall);
        this.box(x+(x<0?.16:-.16),.38,0,.08,.76,w.halfLength*2,bottom);
        this.box(x+(x<0?.18:-.18),.77,0,.06,.065,w.halfLength*2,metal);
        this.box(x+(x<0?.16:-.16),h-.2,0,.07,.12,w.halfLength*2,metal);
      }
      this.box(0,h/2,w.halfLength+.14,w.halfWidth*2,h,.28,endWall);
      this.box(-w.halfWidth/2-1.36,h/2,-w.halfLength-.14,w.halfWidth-2.6,h,.28,endWall);
      this.box(w.halfWidth/2+1.36,h/2,-w.halfLength-.14,w.halfWidth-2.6,h,.28,endWall);
      this.box(0,h-.45,-w.halfLength-.14,2.75,.9,.28,endWall);
      this.box(0,h+.05,0,w.halfWidth*2,.12,w.halfLength*2,this.material("concrete",0x4c554f,.97),0,false);
      for(let z=-w.halfLength+1.5;z<w.halfLength;z+=3.1){
        this.box(0,h-.27,z,w.halfWidth*2,.18,.23,metal);
        for(const x of [-w.halfWidth+.18,w.halfWidth-.18])this.box(x,h/2,z,.14,h,.25,metal);
      }
    }else{
      for(const side of [-1,1]){
        this.box(side*(w.halfWidth+.12),.65,0,.10,1.3,w.halfLength*2,metal);
        this.box(side*(w.halfWidth+.12),1.38,0,.16,.07,w.halfLength*2,metal);
        this.box(0,.65,side*(w.halfLength+.12),w.halfWidth*2,1.3,.10,metal);
        this.box(0,1.38,side*(w.halfLength+.12),w.halfWidth*2,.07,.16,metal);
      }
      for(let z=-w.halfLength;z<=w.halfLength;z+=2.3)for(const x of [-w.halfWidth-.12,w.halfWidth+.12])this.box(x,.9,z,.18,1.85,.18,metal);
      this.makeSky(w,theme,take);
    }
    this.plaque("location:"+location,location==="cinema"?"THE PROJECTION HOUSE":location==="ward"?"WARD 06 — HYDROTHERAPY":"BROADCAST STATION 03",["THE LAST TAKE IS STILL RUNNING"],0,location==="cinema"?4.45:2.7,-w.halfLength+.02,3.8,.85);
  }

  makeSky(w,theme,take) {
    const domeGeometry=new THREE.SphereGeometry(88,32,16);domeGeometry.userData.disposable=true;
    const domeMat=new THREE.MeshBasicMaterial({map:this.skyTexture,side:THREE.BackSide,color:take===2?0xbba2c5:0xaebfd0,fog:false,depthWrite:false});
    this.materials.set("sky",domeMat);const dome=new THREE.Mesh(domeGeometry,domeMat);dome.position.y=-8;dome.renderOrder=-10;this.stage.add(dome);
    const silhouette=this.material("concrete",0x17202b,.97);
    const random=seeded(2103);
    for(let i=0;i<30;i++){
      const x=(i-15)*3.9,z=-w.halfLength-16-random()*18,height=3+random()*15;
      this.box(x,height/2-5,z,2.6+random()*3,height,3+random()*4,silhouette,0,false);
      if(i%5===0)this.box(x,height-3,z,.18,8,.18,this.material("rust",0x293744,.83,.4),0,false);
    }
    const moonMat=this.material("plaster",0xb7c4cf,.85,0,0xb6cadb,.5);
    this.mesh(this.stage,this.sphereGeometry,[-34,32,-48],[3.0,3.0,3.0],moonMat);
    const antenna=this.material("rust",theme.metal,.72,.52);
    for(const x of [-w.halfWidth-3,w.halfWidth+4]){
      this.box(x,8.5,-w.halfLength-3,.35,17,.35,antenna);
      for(let y=3;y<16;y+=2.5){this.box(x,y,-w.halfLength-3,3.2,.12,.12,antenna);this.cylinder(x,y,-w.halfLength-3,.13,1.5,antenna,[Math.PI/2,0,0]);}
      this.cylinder(x,17.4,-w.halfLength-3,.18,.32,this.material("glass",0xde8e72,.28,.1,0xff7652,1.7),null,false);
    }
  }

  makeCinema(w,theme,take) {
    const wood=this.material("wood",0x694d35,.89);
    const velvet=this.material("cloth",theme.fabric,.98);
    const metal=this.material("metal",0x8d7958,.62,.62);
    const lamp=this.material("glass",theme.warm[take],.27,.12,theme.warm[take],.65);
    // Side balconies and curtains sit above/outside the walking routes.
    for(const side of [-1,1]){
      const x=side*(w.halfWidth+.15);
      this.box(x,3.26,0,1.35,.18,w.halfLength*1.65,wood);
      this.box(x-side*.67,3.85,0,.08,1.05,w.halfLength*1.65,metal);
      for(let z=-w.halfLength+2;z<w.halfLength-1;z+=1.2){
        this.box(x,3.53,z,.68,.45,.66,velvet);this.box(x,3.96,z+.32,.69,.53,.09,velvet);
        this.box(x-side*.7,3.84,z,.035,1.16,.035,metal);
      }
      for(let z=-w.halfLength+1;z<w.halfLength;z+=2.8){
        this.box(side*(w.halfWidth-.03),2.85,z,.10,3.6,1.85,velvet);
        this.cylinder(side*(w.halfWidth-.15),2.4,z-.7,.11,.5,lamp,null,false);
      }
    }
    // A weathered proscenium and a large projection screen make this room unique.
    this.box(-2.35,3.4,-w.halfLength-.02,.28,4.6,.3,metal);
    this.box(2.35,3.4,-w.halfLength-.02,.28,4.6,.3,metal);
    this.box(0,5.58,-w.halfLength-.02,4.9,.28,.3,metal);
    this.plaque("screen:"+take,"CUTAWAY",["A FILM WITHOUT ITS FINAL FRAME","OPENING   /   INTERMISSION   /   CURTAIN"],0,4.3,-w.halfLength+.1,4.0,1.55,0,"paper");
    const reel=this.material("metal",0x9a987f,.39,.72);
    for(const x of [-w.halfWidth+.5,w.halfWidth-.5]){
      this.cylinder(x,5.63,0,.28,.40,reel,[Math.PI/2,0,0]);this.box(x,5.55,.45,.40,.34,.60,wood);
    }
    // Original wall posters: texture and motif, never borrowed film artwork.
    for(const side of [-1,1])for(let i=0;i<3;i++){
      const z=(i-1)*5.3;
      const poster=this.plaque("cinema-poster:"+side+":"+i,["THE OPENING","A SILENT INTERMISSION","CURTAIN CALL"][i],["A PROMISE LEFT ON FILM","ADMIT ONE · NO RETURN"],side*(w.halfWidth-.05),2.0,z,1.3,1.7,side>0?-Math.PI/2:Math.PI/2,"paper");
      poster.renderOrder=1;
    }
    this.makeProjector(-w.halfWidth-1.2,4.0,w.halfLength-2.2,theme);
  }

  makeWard(w,theme,take) {
    const pipe=this.material("rust",theme.metal,.79,.53);
    const wall=this.material("tile",0xc8d4ca,.76,.07);
    const glass=this.material("glass",take===2?0xae9183:0xadcfc5,.27,.2,theme.warm[take],.12);
    for(const side of [-1,1]){
      const x=side*(w.halfWidth-.045);
      for(const y of [2.86,3.14])this.cylinder(x,y,0,.07,w.halfLength*2,pipe,[Math.PI/2,0,0]);
      for(let z=-w.halfLength+2;z<w.halfLength;z+=3.4){
        this.box(x-side*.04,2.15,z,.05,1.32,1.55,wall);
        this.box(x-side*.075,2.15,z,.055,1.18,1.35,glass,0,false);
        this.box(x-side*.13,2.17,z,.05,.06,1.37,pipe);
        this.box(x-side*.13,2.17,z,.05,1.2,.06,pipe);
      }
    }
    for(let z=-w.halfLength+2.2;z<w.halfLength;z+=4.4){
      this.box(0,theme.ceiling-.20,z,2.8,.09,.46,pipe);
      this.box(0,theme.ceiling-.26,z,2.5,.035,.31,this.material("glass",theme.warm[take],.4,.1,theme.warm[take],.75),0,false);
      for(const x of [-.92,.92])this.cylinder(x,theme.ceiling-.34,z,.09,.1,this.material("glass",0x71877b,.62),null,false);
    }
    this.plaque("ward-waterline","KEEP THE GENERATOR DRY",["SERVICE DUCT · LOWER YOUR HEAD","LISTEN BEFORE YOU OPEN A DOOR"],0,2.04,w.halfLength-.03,2.9,.9,Math.PI);
    // Pipes and stained ceramic fixtures behind the boundary windows.
    for(const side of [-1,1]){
      this.box(side*(w.halfWidth+1.4),.9,-3,1.7,.38,3.2,this.material("concrete",0x87998a,.90));
      this.box(side*(w.halfWidth+.9),1.25,-3,.6,.36,3.3,wall);
      this.cylinder(side*(w.halfWidth+1.2),1.5,-3,.055,2.7,pipe,[Math.PI/2,0,0]);
    }
  }

  makeTower(w,theme,take) {
    const metal=this.material("rust",theme.metal,.70,.57);
    const cable=this.material("leather",0x202934,.85,.13);
    for(const x of [-w.halfWidth+.25,w.halfWidth-.25]){
      this.box(x,.08,0,.14,.12,w.halfLength*2,metal);
      for(let z=-w.halfLength+1;z<w.halfLength;z+=2.1)this.box(x,.17,z,.30,.08,.06,metal);
    }
    // Overhead gantries leave the full player/hunter navigation space unobstructed.
    for(const z of [-w.halfLength+3,3.5,w.halfLength-3]){
      this.box(0,4.3,z,w.halfWidth*2,.24,.31,metal);
      for(const x of [-w.halfWidth+.07,w.halfWidth-.07])this.box(x,2.1,z,.21,4.2,.25,metal);
      for(let x=-w.halfWidth;x<w.halfWidth;x+=1.1)this.box(x,4.15,z,.06,.6,.06,metal,-.6);
    }
    for(let i=0;i<4;i++){
      const x=w.halfWidth+.8+i*.32;this.box(x,1.10,-w.halfLength+3.5,.22,2.2,.85,metal);
      this.cylinder(x,2.3,-w.halfLength+3.5,.13,.16,this.material("glass",0x83baac,.38,.1,0x96debc,.35),null,false);
    }
    for(let i=0;i<7;i++)this.box(-w.halfWidth-.2-i*.035,.14,0,.035,.035,w.halfLength*2,cable,0,false);
    this.plaque("tower-warning","THE MISSING SECONDS",["THREE FRAGMENTS · ONE ESCAPE","WHAT HAPPENS AFTER THE DOOR UNLOCKS?"],0,2.6,w.halfLength-.05,3.2,.9,Math.PI);
    const beacons=this.material("glass",theme.warm[take],.35,.1,theme.warm[take],1.0);
    for(const x of [-w.halfWidth+.35,w.halfWidth-.35])for(const z of [-w.halfLength+.4,w.halfLength-.4])this.cylinder(x,1.6,z,.11,.26,beacons,null,false);
  }

  makeObstacles(definition,theme,location,take) {
    for(const obstacle of definition.obstacles||[]){
      if(obstacle.takes&&!obstacle.takes.includes(take))continue;
      const {x,z,w,d,height}=obstacle,minY=obstacle.minY||0;
      const middle=(height+minY)/2,thickness=height-minY;
      const kind=obstacle.kind||"wall";
      const metal=this.material("rust",theme.metal,.73,.45);
      let type=location==="cinema"?"wood":location==="ward"?"tile":"rust";
      let color=theme.wall;
      if(/crate|platform|step/.test(kind)){type=location==="tower"?"tread":"wood";color=location==="tower"?0x8a9296:0x927854;}
      if(/cover|cabinet|locker/.test(kind)){type=location==="cinema"?"wood":"rust";color=location==="ward"?0x81958b:0x7c807e;}
      if(/seat|bench/.test(kind)){type="cloth";color=theme.fabric;}
      if(/wall|partition|flat/.test(kind)){type=location==="cinema"?"plaster":location==="ward"?"tile":"concrete";}
      if(minY>0||/duct|ceiling/.test(kind)){type="rust";color=0x818e84;}
      if(/bed/.test(kind)){type="cloth";color=0xb5bfad;}
      const body=this.material(type,color,location==="ward"?.78:.87,location==="tower"?.42:.06);
      // Core collider footprint and visible solid body always match exactly.
      this.box(x,middle,z,w,thickness,d,body);
      if(/crate|cover|cabinet|platform|step/.test(kind)){
        for(const side of [-1,1])this.box(x+side*(w/2-.045),middle,z,.07,thickness+.025,d+.015,metal);
        for(const side of [-1,1])this.box(x,height-.055,z+side*(d/2+.013),w+.02,.09,.035,metal);
        if(height<1.2){
          const gold=this.material("metal",0xc2a865,.64,.38);
          this.box(x,height+.015,z,w,.013,.07,gold,0,false);
        }
      }
      if(/bed/.test(kind)){
        for(const side of [-1,1])this.box(x+side*(w/2-.06),height+.14,z,.04,.30,d,metal);
        this.box(x,height+.05,z+d*.3,w*.74,.06,d*.19,this.material("cloth",0xc5cec0,.95));
      }
      if(/seat|bench/.test(kind)){
        this.box(x,height+.15,z-d*.36,w,.30,.10,this.material("cloth",theme.fabric,.98));
        for(let xx=x-w/2+.15;xx<x+w/2;xx+=.65)this.box(xx,height-.08,z,.045,.12,d,metal);
      }
      if(minY>0){
        this.plaque("duct:"+obstacle.id,"SERVICE PASSAGE",["CROUCH TO PASS","KEEP YOUR LIGHT LOW"],x,minY+.35,z+d/2+.022,Math.min(1.2,w*.85),.48);
      }
      if(/wall|partition/.test(kind)&&height>1.8){
        this.box(x,.42,z,w+.016,.07,d+.018,metal);
        this.box(x,height-.08,z,w+.018,.08,d+.018,metal);
      }
    }
  }

  makeBridge(state,w,theme,location) {
    if(!hasObject(this.data,state,"bridge"))return;
    const span=w.gapHalfLength*2+.32,width=w.bridgeHalfWidth*2+.12;
    const material=this.material(location==="tower"?"tread":"wood",state.kept==="bridge"?0xc5b38c:theme.floor,.86,location==="tower"?.47:0);
    const rail=this.material("rust",theme.metal,.67,.53);
    const boards=Math.max(9,Math.round(span/.29));
    for(let index=0;index<boards;index++)this.box(0,.035,-span/2+(index+.5)*span/boards,width,.09,span/boards-.025,material);
    for(const x of [-(width/2+.08),width/2+.08]){
      this.box(x,-.11,0,.10,.23,span,rail);
      this.box(x,.7,0,.045,.065,span,rail);
      for(let z=-span/2+.08;z<=span/2;z+=span/3)this.box(x,.35,z,.055,.70,.055,rail);
    }
    if(state.kept==="bridge"){
      const edge=this.material("metal",0xc1a161,.47,.2,0xe7ba65,.65);
      for(const x of [-(width/2-.025),width/2-.025])this.box(x,.087,0,.023,.016,span,edge,0,false);
    }
    if(location==="cinema"){
      const label=this.plaque("bridge-continuity","NOT LOAD-BEARING IN B",["MARA: THEN KEEP A'S ONE."],0,.095,w.gapHalfLength+.12,1.22,.46);
      label.rotation.x=-Math.PI/2;
    }
  }

  makeMark(position,id) {
    if(!position)return;
    const [x,z]=position;
    const geometry=new THREE.RingGeometry(.67,.73,48);geometry.userData.disposable=true;
    const material=new THREE.MeshBasicMaterial({color:0xe6bc6f,map:this.textures.get("metal").color,side:THREE.DoubleSide,transparent:true,opacity:.84,depthWrite:false});
    this.materials.set("mark:"+id,material);const ring=new THREE.Mesh(geometry,material);ring.rotation.x=-Math.PI/2;ring.position.set(x,.042,z);this.stage.add(ring);
    const gold=this.material("metal",0xc8ad6e,.57,.30,0xc5a052,.22);
    for(let index=0;index<4;index++){const angle=Math.PI*.25+index*Math.PI*.5;this.box(x+Math.sin(angle)*.85,.045,z+Math.cos(angle)*.85,.04,.015,.14,gold,angle,false);}
    const mark=this.plaque("mark:"+id,"CUT HERE",["ONE THING SURVIVES"],x,.055,z,1.08,.5);mark.rotation.x=-Math.PI/2;
  }

  makeWater(w,location,take,state) {
    const geometry=new THREE.PlaneGeometry(w.halfWidth*2,w.gapHalfLength*2,16,10);geometry.userData.disposable=true;
    const color=location==="ward"?0x285d66:location==="cinema"?0x233a45:0x14212d;
    const material=new THREE.ShaderMaterial({
      uniforms:{uTime:{value:0},uColor:{value:new THREE.Color(color)},uHighlight:{value:new THREE.Color(take===2?0x8f738e:0x7ab0bb)}},
      vertexShader:"varying vec2 vUv; uniform float uTime; void main(){vUv=uv;vec3 p=position;p.z+=sin(p.x*2.7+uTime*.75)*.016+sin(p.y*4.2-uTime*.48)*.012;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);}",
      fragmentShader:"varying vec2 vUv;uniform float uTime;uniform vec3 uColor;uniform vec3 uHighlight;void main(){float ripple=sin(vUv.x*77.0+sin(vUv.y*31.0+uTime*.4)*2.0-uTime*.3);float soft=sin(vUv.y*60.0+uTime*.5)*.5+.5;float shine=pow(max(0.0,ripple),17.0)*.10+soft*.035;gl_FragColor=vec4(mix(uColor,uHighlight,shine+.03),1.0);}"
    });
    this.materials.set("water",material);this.water.push(material);
    const mesh=new THREE.Mesh(geometry,material);mesh.rotation.x=-Math.PI/2;
    mesh.position.y=location==="ward"&&state.flags?.drained?-.73:take===1?-.30:-.66;this.stage.add(mesh);
    const under=this.material("concrete",0x17292f,.98);this.box(0,-1.22,0,w.halfWidth*2,.2,w.gapHalfLength*2+.1,under,0,false);
  }

  makeStations(state,definition,theme) {
    const steel=this.material("rust",theme.metal,.73,.48);
    const paper=this.material("paper",0xd8c7a7,.88);
    for(const station of definition.stations||[]){
      if(station.takes&&!station.takes.includes(state.take))continue;
      const [x,z]=station.position;
      const y=station.y??1.2;
      const level=Math.max(0,station.minPlayerY||0);
      if(station.kind==="note"){
        this.box(x,y,z,.9,.76,.075,steel);
        const text=station.text||"Someone left this behind.";
        this.plaque("note:"+state.scene+":"+station.id,station.label,[text],x,y,z+.048,.86,.72,0,"paper");
        this.box(x,y+.36,z+.05,.27,.06,.025,steel);
        if(station.id==="carrier-note"){
          const powered=state.kept==="lamp"||state.notes.includes(station.id);
          this.box(x,y-.23,z+.10,.62,.27,.045,this.material("glass",powered?0xe7d5a7:0x405256,.45,.1,powered?0xffdfad:0, powered?.65:0));
          this.cylinder(x+.35,y-.23,z+.13,.046,.045,this.material("metal",0xc0a86d,.5,.6),[Math.PI/2,0,0],false);
        }
      }else{
        this.box(x,level+.55,z,.70,1.10,.43,steel);
        this.box(x,y,z,.92,.68,.14,this.material("metal",0x425a5b,.76,.5));
        this.plaque("station:"+state.scene+":"+station.id,station.label,[station.ui==="film"?"RESTORE THE ESCAPE SCENE":station.ui==="valves"?"STOP WATER / DRAIN / UNLOCK":"6 UNITS / POWER THE EXIT","INTERACT TO OPERATE"],x,y,z+.086,.86,.60);
        const granted=(station.grants||[]).length&&(station.grants||[]).every(flag=>state.flags?.[flag]);
        const signal=this.material("glass",granted?0x9fcbac:0xb39764,.35,.12,granted?0x92d9a3:0xcfad72,.72);
        this.cylinder(x+.33,y-.21,z+.12,.037,.045,signal,[Math.PI/2,0,0],false);
        if(station.kind==="sequence"){
          for(let i=0;i<3;i++){
            this.cylinder(x-.22+i*.22,y-.20,z+.13,.072,.055,steel,[Math.PI/2,0,0]);
            this.box(x-.22+i*.22,y-.20,z+.165,.014,.09,.02,paper);
          }
        }
      }
      // Each station has a small, warm pool of light to keep objective discovery fair.
      const light=new THREE.PointLight(0xe2cca1,.9,3.3,2);light.position.set(x,y+.48,z+.4);this.stage.add(light);
    }
  }

  makeClosets(state,definition,theme) {
    const material=this.material(definition.location==="cinema"?"wood":"rust",definition.location==="cinema"?0x665744:0x758c82,.85,.14);
    const trim=this.material("metal",0x343f3a,.7,.45);
    for(const spot of definition.hidingSpots||[]){
      const [x,z]=spot.position,rotation=z<0?Math.PI:0;
      const root=new THREE.Group();root.position.set(x,0,z);root.rotation.y=rotation;this.stage.add(root);
      this.mesh(root,this.boxGeometry,[0,1.11,.45],[1.13,2.22,.07],material);
      for(const side of [-1,1])this.mesh(root,this.boxGeometry,[side*.55,1.11,0],[.07,2.22,.93],material);
      this.mesh(root,this.boxGeometry,[0,2.2,0],[1.17,.07,.99],material);
      this.mesh(root,this.boxGeometry,[0,.06,0],[1.17,.12,.99],material);
      const doors=[];
      for(const side of [-1,1]){
        const pivot=new THREE.Group();pivot.position.set(side*.54,0,-.48);root.add(pivot);
        const center=-side*.26;
        // Real apertures at crouched (.94m) and standing (1.65m) eye height.
        // Keep those sightlines between the grille strips, with no solid backing.
        for(const [y,height] of [[.45,.78],[1.285,.51],[1.9575,.435]]){
          this.mesh(pivot,this.boxGeometry,[center,y,0],[.51,height,.055],material);
        }
        for(const [bottom,spacing] of [[.855,.036],[1.555,.038]]){
          for(let row=0;row<5;row++)this.mesh(pivot,this.boxGeometry,[center,bottom+row*spacing,0],[.49,.012,.065],trim);
        }
        this.mesh(pivot,this.boxGeometry,[center+side*.16,.88,-.048],[.025,.14,.05],trim);
        doors.push({pivot,side});
      }
      this.closets.push({id:spot.id,doors,amount:state.hiding===spot.id?0:0.14});
      const signZ=z+(z<0?.495:-.495),signRotation=z<0?0:Math.PI;
      this.plaque("hide:"+state.scene+":"+spot.id,"HIDE",["BREAK SIGHT FIRST"],x,2.46,signZ,1.08,.38,signRotation);
    }
  }

  makeLamp(parent,position,scale=1,active=true) {
    const root=new THREE.Group();root.position.set(...position);root.scale.setScalar(scale);parent.add(root);
    const dark=this.material("metal",0x344745,.70,.52),brass=this.material("rust",0xbea36b,.47,.62);
    this.mesh(root,this.cylinderGeometry,[0,.07,0],[.24,.14,.24],dark);
    this.mesh(root,this.cylinderGeometry,[0,.35,0],[.19,.47,.19],this.material("glass",0xffe4b1,.36,.1,0xffdc9f,active?1.2:.04));
    for(const x of [-.17,.17])for(const z of [-.17,.17])this.mesh(root,this.cylinderGeometry,[x,.35,z],[.021,.52,.021],brass);
    this.mesh(root,this.cylinderGeometry,[0,.61,0],[.24,.08,.24],dark);
    for(const x of [-.12,.12])this.mesh(root,this.boxGeometry,[x,.73,0],[.032,.19,.035],brass);
    this.mesh(root,this.boxGeometry,[0,.82,0],[.27,.032,.035],brass);
    this.mesh(root,this.boxGeometry,[0,.09,.19],[.17,.08,.08],brass);
    if(active){const point=new THREE.PointLight(0xffd599,4.2,7.8,2);point.position.set(0,.35,0);root.add(point);}
    return root;
  }
  makeMara(parent,position) {
    const root=new THREE.Group();root.position.set(...position);parent.add(root);
    const coat=this.material("cloth",0xb17b47,.91),shirt=this.material("cloth",0x587e79,.93),skin=this.material("plaster",0xbd9274,.85),hair=this.material("leather",0x352f2a,.94),boots=this.material("leather",0x3a4542,.88);
    const chest=new THREE.Group();chest.position.y=1.04;root.add(chest);
    this.mesh(chest,this.sphereGeometry,[0,.04,0],[.25,.31,.16],shirt);
    this.mesh(chest,this.coatGeometry,[0,-.22,.025],[.64,.72,.70],coat);
    this.mesh(chest,this.boxGeometry,[0,.06,-.165],[.055,.44,.025],coat);
    const head=new THREE.Group();head.position.set(0,.48,-.015);chest.add(head);
    this.mesh(head,this.sphereGeometry,[0,0,0],[.17,.22,.16],hair);
    this.mesh(head,this.sphereGeometry,[0,-.025,-.052],[.146,.175,.128],skin);
    for(const x of [-.055,.055])this.mesh(head,this.sphereGeometry,[x,.025,-.176],[.013,.012,.009],hair);
    this.mesh(head,this.boxGeometry,[0,-.11,-.168],[.055,.008,.007],coat);
    this.mesh(chest,this.boxGeometry,[0,.31,-.03],[.31,.10,.30],this.material("cloth",0xdac099,.96));
    const arms=[],legs=[];
    for(const side of [-1,1]){
      const arm=new THREE.Group();arm.position.set(side*.25,.15,0);chest.add(arm);
      this.mesh(arm,this.cylinderGeometry,[side*.025,-.23,0],[.063,.49,.063],coat,[0,0,side*.06]);
      this.mesh(arm,this.sphereGeometry,[side*.04,-.51,-.025],[.060,.080,.047],skin);arms.push({root:arm,side});
      const leg=new THREE.Group();leg.position.set(side*.12,.68,.01);root.add(leg);
      this.mesh(leg,this.cylinderGeometry,[0,-.25,0],[.078,.51,.078],shirt);
      this.mesh(leg,this.boxGeometry,[0,-.61,-.045],[.14,.12,.24],boots);legs.push({root:leg,side});
    }
    const fill=new THREE.PointLight(0xffd7a3,1.3,3.0,2);fill.position.set(.15,1.5,-.45);root.add(fill);
    return {root,chest,head,arms,legs,gait:0,lastX:position[0],lastZ:position[2]};
  }
  makeReel(parent,position,scale=1) {
    const root=new THREE.Group();root.position.set(...position);root.scale.setScalar(scale);parent.add(root);
    const silver=this.material("metal",0xc7c4ab,.41,.74),dark=this.material("leather",0x203333,.77,.14);
    this.mesh(root,this.cylinderGeometry,[0,0,0],[.32,.075,.32],silver,[Math.PI/2,0,0]);
    this.mesh(root,this.cylinderGeometry,[0,0,.046],[.062,.014,.062],dark,[Math.PI/2,0,0]);
    for(let i=0;i<5;i++){
      const angle=i*Math.PI*2/5;this.mesh(root,this.cylinderGeometry,[Math.sin(angle)*.18,Math.cos(angle)*.18,.049],[.068,.018,.068],dark,[Math.PI/2,0,0]);
    }return root;
  }
  makeProjector(x,y,z,theme) {
    const mat=this.material("metal",0x405353,.69,.59),silver=this.material("metal",0xb6b4a1,.41,.74);
    this.box(x,y+.32,z,.58,.52,.74,mat);
    this.cylinder(x,y+.30,z-.51,.15,.28,silver,[Math.PI/2,0,0]);
    this.cylinder(x-.21,y+.75,z-.15,.29,.09,silver,[Math.PI/2,0,0]);
    this.cylinder(x+.21,y+.75,z+.20,.29,.09,silver,[Math.PI/2,0,0]);
    for(const side of [-1,1])this.box(x+side*.24,y-.08,z,.045,.55,.045,mat);
  }
  makeProps(state,theme,location) {
    for(const id of ["lamp","reel"]){
      if(!objectOnSet(this.data,state,id))continue;
      const object=objectInfo(this.data,state,id),[x,z]=object.position;
      const base=this.material(location==="cinema"?"wood":"rust",theme.metal,.78,.26);
      this.box(x,.40,z,.70,.8,.64,base);
      if(id==="lamp")this.makeLamp(this.stage,[x,.8,z]);else this.makeReel(this.stage,[x,1.12,z]);
      this.plaque("prop:"+state.scene+":"+id,id==="lamp"?(state.scene===2?"BACKUP LANTERN":"MARA'S LANTERN"):"MASTER REEL",[id==="lamp"?"BATTERY: EXIT + LIGHTBOX":"KEEP IT FOR THE EDITING DESK"],x,.58,z+.33,.65,.29);
    }
    if(state.kept==="lamp")this.makeLamp(this.hand,[-.37,-.72,-.66],.53,true);
    if(state.kept==="reel"){const reel=this.makeReel(this.hand,[.34,-.32,-.72],.55);reel.rotation.y=-.28;}
    if(state.scene===2){
      this.makeProjector(2.8,.72,-13.15,theme);
      if(state.flags?.reelLoaded)this.makeReel(this.stage,[2.57,1.53,-13.3]);
      this.plaque("loaded-projector",state.flags?.reelLoaded?"THE REEL STAYS HERE":"THE MISSING REEL",[state.flags?.reelLoaded?"MARA: YOU KEPT THE BRIDGE. NOW KEEP ME.":"RESTORE MARA'S THREE SHOTS AT THE DESK"],2.8,.82,-12.75,1.28,.46);
    }
    if(objectOnSet(this.data,state,"mara")||state.kept==="mara"){
      const [x,z]=objectInfo(this.data,state,"mara").position;
      this.mara=this.makeMara(this.actors,[x,0,z]);this.maraTrail=[];
      if(state.kept!=="mara")this.plaque("mara-prompt","MARA",["KEEP ME THROUGH THE LAST CUT"],x,2.08,z,1.30,.40);
    }
  }

  makeDoor(state,w,theme) {
    const z=w.exitZ-1,metal=this.material("rust",theme.metal,.59,.55),panel=this.material("metal",0x2a3b3f,.78,.35);
    for(const side of [-1,1])this.box(side*1.34,1.57,z,.18,3.16,.24,metal);
    this.box(0,3.12,z,2.85,.16,.24,metal);this.box(0,.02,z,2.7,.045,.5,metal,0,false);
    const open=exitOpen(this.data,state);
    this.box(0,1.55,z-.17,2.43,3.0,.05,this.material("glass",open?0xffe9bc:0x63797c,.49,.14,open?0xffe0a0:0x486368,open?2.5:.08),0,false);
    this.door=this.mesh(this.stage,this.boxGeometry,[open?2.58:0,1.56,z-.02],[2.43,3.02,.095],panel);
    this.doorSlide=open?1:0;
    this.plaque("exit:"+state.scene,state.scene===2?"THE WAY HOME":state.scene===0?"FOLLOW MARA'S ROUTE":"NIGHT EXIT → TOWER",[state.scene===0?"PROJECTOR + DOOR RELEASE":state.scene===1?"CONNECT THE LANTERN BATTERY":"RESTORE THE REEL. KEEP MARA. CHOOSE A."],0,3.54,z+.16,2.95,.67);
    const spill=new THREE.PointLight(0xffdc9d,open?20:1,8.0,2);spill.position.set(0,1.9,z+.85);this.stage.add(spill);
  }

  makeLighting(w,theme,location,take) {
    const ambient=new THREE.HemisphereLight(theme.fill,location==="cinema"?0x665142:0x334549,take===1?.91:1.20);this.stage.add(ambient);
    const light=new THREE.SpotLight(theme.warm[take],take===1?75:115,42,.75,.52,2);
    light.position.set(w.halfWidth*.36,location==="cinema"?6.0:location==="ward"?3.40:6.5,w.start[1]*.46);
    light.target.position.set(0,.1,-w.halfLength*.30);light.castShadow=true;
    light.shadow.mapSize.set(this.touch?512:1024,this.touch?512:1024);light.shadow.bias=-.0007;light.shadow.normalBias=.035;
    this.stage.add(light,light.target);
    const far=new THREE.PointLight(theme.fill,take===1?20:32,16,2);far.position.set(-w.halfWidth*.55,2.7,-w.halfLength*.53);this.stage.add(far);
    const near=new THREE.PointLight(theme.warm[take],location==="ward"?16:23,15,2);near.position.set(-w.halfWidth*.48,2.85,w.halfLength*.48);this.stage.add(near);
    if(location==="cinema"){
      const geometry=new THREE.ConeGeometry(1.8,5.2,20,1,true);geometry.userData.disposable=true;
      const beamMat=new THREE.MeshBasicMaterial({color:theme.warm[take],transparent:true,opacity:.018,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending});this.materials.set("beam",beamMat);
      const beam=new THREE.Mesh(geometry,beamMat);beam.position.set(w.halfWidth*.3,2.8,w.start[1]*.4);beam.rotation.z=.15;this.stage.add(beam);
    }
  }

  makeHunter() {
    const root=new THREE.Group();this.actors.add(root);
    const fabric=this.material("cloth",0x313833,.98),leather=this.material("leather",0x2b3534,.89),mask=this.material("plaster",0xb2b6a3,.85);
    const dark=this.material("glass",0x1b2b2b,.34,.28),eye=this.material("glass",0xe2d0a4,.34,.1,0xf4c776,.8);
    const chest=new THREE.Group();chest.position.y=1.18;root.add(chest);
    this.mesh(chest,this.sphereGeometry,[0,.05,0],[.34,.42,.20],fabric);
    this.mesh(chest,this.coatGeometry,[0,-.31,.015],[1,1.1,1],fabric);
    this.mesh(chest,this.boxGeometry,[0,.10,-.205],[.055,.56,.03],leather);
    const head=new THREE.Group();head.position.set(0,.70,-.035);chest.add(head);
    this.mesh(head,this.sphereGeometry,[0,0,0],[.245,.32,.22],fabric);
    this.mesh(head,this.sphereGeometry,[0,-.015,-.10],[.228,.275,.145],mask);
    this.mesh(head,this.boxGeometry,[0,.055,-.234],[.34,.045,.025],dark);
    for(const x of [-.083,.083])this.mesh(head,this.sphereGeometry,[x,.054,-.25],[.027,.016,.018],eye);
    this.mesh(head,this.boxGeometry,[0,-.13,-.224],[.08,.065,.025],dark);
    this.mesh(head,this.boxGeometry,[.19,-.015,-.13],[.025,.35,.04],leather);
    const arms=[],legs=[];
    for(const side of [-1,1]){
      const arm=new THREE.Group();arm.position.set(side*.32,.23,0);chest.add(arm);
      this.mesh(arm,this.cylinderGeometry,[side*.028,-.27,0],[.089,.60,.089],fabric,[0,0,side*.11]);
      const forearm=new THREE.Group();forearm.position.set(side*.07,-.54,0);arm.add(forearm);
      this.mesh(forearm,this.cylinderGeometry,[0,-.24,-.025],[.066,.49,.066],leather);
      this.mesh(forearm,this.sphereGeometry,[0,-.50,-.02],[.080,.12,.061],leather);
      for(let finger=0;finger<3;finger++)this.mesh(forearm,this.cylinderGeometry,[(finger-1)*.040,-.635,-.045],[.017,.19,.017],leather,[.12,0,(finger-1)*.06]);
      arms.push({root:arm,forearm,side});
      const leg=new THREE.Group();leg.position.set(side*.145,.75,.015);root.add(leg);
      this.mesh(leg,this.cylinderGeometry,[0,-.27,0],[.115,.54,.115],fabric);
      this.mesh(leg,this.cylinderGeometry,[0,-.60,0],[.082,.30,.082],leather);
      this.mesh(leg,this.boxGeometry,[0,-.75,-.065],[.19,.11,.32],leather);legs.push({root:leg,side});
    }
    return {root,chest,head,arms,legs,eye,lastX:0,lastZ:0,gait:0};
  }

  makeFlashlight() {
    this.flashlight=new THREE.SpotLight(0xffe5b0,48,21,.37,.68,2);
    this.flashlight.position.set(.18,-.15,-.10);this.flashlight.target.position.set(0,-.035,-12);
    this.camera.add(this.flashlight,this.flashlight.target);
    this.flashFill=new THREE.PointLight(0xffdfba,.75,2.2,2);this.flashFill.position.set(0,-.15,-.4);this.camera.add(this.flashFill);
  }
  makeAtmosphere() {
    const random=seeded(812);this.particleCount=this.lowGraphics?60:this.touch?180:300;
    const positions=new Float32Array(this.particleCount*3);
    for(let index=0;index<this.particleCount;index++){positions[index*3]=(random()-.5)*22;positions[index*3+1]=random()*6;positions[index*3+2]=(random()-.5)*34;}
    const geometry=new THREE.BufferGeometry();geometry.setAttribute("position",new THREE.BufferAttribute(positions,3));
    this.atmosphereMat=new THREE.PointsMaterial({color:0xcccaad,size:.018,transparent:true,opacity:.27,depthWrite:false});
    this.atmosphere=new THREE.Points(geometry,this.atmosphereMat);this.scene.add(this.atmosphere);
  }
  clearSet() {
    for(const root of [this.stage,this.actors,this.hand]){
      root.traverse(object=>{
        if(object.isInstancedMesh)object.dispose();
        if(object.geometry?.userData.disposable)object.geometry.dispose();
        if(object.isLight&&object.shadow)object.shadow.dispose();
      });root.clear();
    }
    this.materials.forEach(material=>material.dispose());this.materials.clear();this.batches.clear();
    this.derivedTextures.forEach(texture=>texture.dispose());this.derivedTextures.clear();
    this.closets=[];this.water=[];this.stationLights=[];this.fixtureLights=[];this.door=null;this.hunter=null;this.mara=null;
  }
  setState(state) {
    const flags=Object.entries(state.flags||{}).filter(([,value])=>value).map(([key])=>key).sort().join(",");
    const hash=[state.scene,state.take,state.kept,flags].join(":");if(hash===this.lastSet)return;
    this.lastSet=hash;this.clearSet();
    const definition=sceneFor(this.data,state),w=worldFor(this.data,state),location=definition.location||"cinema";
    const theme=THEMES[location]||THEMES.cinema,take=state.take;
    this.definition=definition;this.world=w;this.theme=theme;
    this.scene.background.setHex(theme.fog[take]);this.scene.fog.color.setHex(theme.fog[take]);
    this.scene.fog.density=location==="tower"?.018:take===1?.028:.022;
    this.baseExposure=location==="ward"?1.20:take===1?1.30:1.23;
    this.atmosphereMat.color.setHex(location==="ward"?0xb2d5c9:location==="tower"?0x9bb7cb:0xdfc99a);
    this.atmosphereMat.opacity=location==="tower"?.20:.26;
    this.makeFloor(w,theme,location,take);this.makeBoundary(w,theme,location,take);
    if(location==="cinema")this.makeCinema(w,theme,take);
    if(location==="ward")this.makeWard(w,theme,take);
    if(location==="tower")this.makeTower(w,theme,take);
    this.makeObstacles(definition,theme,location,take);this.makeBridge(state,w,theme,location);
    this.makeWater(w,location,take,state);this.makeMark(w.nearMark,"near");
    if(definition.farEditingMark)this.makeMark(w.farMark,"far");
    this.makeStations(state,definition,theme);this.makeClosets(state,definition,theme);this.makeProps(state,theme,location);
    this.makeDoor(state,w,theme);this.makeLighting(w,theme,location,take);this.flushBatches();
    this.hunter=this.makeHunter();this.renderer.shadowMap.needsUpdate=true;
  }
  resize() {
    const width=Math.max(1,this.canvas.clientWidth||window.innerWidth),height=Math.max(1,this.canvas.clientHeight||window.innerHeight);
    this.renderer.setSize(width,height,false);this.camera.aspect=width/height;this.camera.fov=width<600?75:67;this.camera.updateProjectionMatrix();
  }
  animateHunter(state,dt,reducedMotion) {
    const hunter=state.hunter;if(!this.hunter||!hunter)return;
    const rig=this.hunter;rig.root.visible=hunter.mode!=="dormant";
    const distance=Math.hypot(hunter.x-rig.lastX,hunter.z-rig.lastZ);
    rig.gait+=Math.min(.28,distance)*3.8;rig.lastX=hunter.x;rig.lastZ=hunter.z;
    const speed=hunter.mode==="chase"?1.0:.6;
    rig.root.position.set(hunter.x,0,hunter.z);rig.root.rotation.y=hunter.heading||0;
    rig.chest.rotation.x=hunter.mode==="chase"?-.10:0;
    rig.chest.position.y=1.18+(reducedMotion?0:Math.sin(rig.gait*2)*.022*speed);
    rig.head.rotation.y=reducedMotion?0:Math.sin(this.elapsed*.6)*.06;
    for(const leg of rig.legs)leg.root.rotation.x=reducedMotion?0:Math.sin(rig.gait+leg.side*Math.PI/2)*.25*speed;
    for(const arm of rig.arms){arm.root.rotation.x=reducedMotion?0:-Math.sin(rig.gait+arm.side*Math.PI/2)*.20*speed;arm.root.rotation.z=-arm.side*.08;arm.forearm.rotation.x=hunter.mode==="chase"?-.22:.04;}
    if(hunter.mode==="stunned")rig.head.rotation.z=.22;else rig.head.rotation.z=Math.sin(this.elapsed*.23)*.035;
    rig.eye.emissiveIntensity=hunter.mode==="chase"?1.2:.65;
  }
  render(state,mode,yaw,pitch,moving,dt,reducedMotion) {
    this.elapsed+=dt;this.setState(state);const w=this.world;
    this.renderer.toneMappingExposure=this.baseExposure*Math.max(.7,Math.min(1.65,this.brightness||1));
    this.water.forEach(water=>water.uniforms.uTime.value=this.elapsed);
    this.atmosphere.rotation.y=reducedMotion?0:Math.sin(this.elapsed*.05)*.04;
    if(this.definition.location==="tower"&&!reducedMotion){
      const positions=this.atmosphere.geometry.attributes.position.array;
      for(let i=1;i<positions.length;i+=3){positions[i]-=dt*.17;if(positions[i]<.1)positions[i]=6;}
      this.atmosphere.geometry.attributes.position.needsUpdate=true;
    }
    if(mode==="menu"){
      this.camera.position.set(-w.halfWidth*.22+(reducedMotion?0:Math.sin(this.elapsed*.07)*.18),2.36,w.start[1]-.6);
      this.camera.lookAt(w.halfWidth*.08,1.48,-w.gapHalfLength-3);this.hand.visible=false;
    }else if(mode==="end"){
      this.camera.position.set(reducedMotion?0:Math.sin(this.elapsed*.09)*.55,2.0,w.exitZ+3.3);
      this.camera.lookAt(0,1.8,w.exitZ-1);this.hand.visible=false;
    }else{
      const target=state.crouched?.94:1.65;this.eyeHeight+=(target-this.eyeHeight)*(1-Math.exp(-dt*12));
      this.bob+=dt*moving*(state.crouched?6:9);
      const offset=reducedMotion?0:Math.sin(this.bob)*.014*moving*(state.crouched?.55:1);
      this.camera.position.set(state.x,(state.y||0)+this.eyeHeight+offset,state.z);
      this.camera.rotation.set(pitch,yaw,0,"YXZ");this.hand.visible=!state.hiding;
      this.hand.rotation.z=reducedMotion?0:Math.sin(this.bob*.5)*.014*moving;
    }
    this.flashlight.visible=Boolean(state.flashlight)&&mode!=="menu"&&mode!=="end"&&!state.hiding;
    this.flashFill.visible=this.flashlight.visible;
    this.animateHunter(state,dt,reducedMotion);
    if(mode==="end"&&this.hunter)this.hunter.root.visible=false;
    this.animateMara(state,mode,yaw,dt,reducedMotion);
    for(const closet of this.closets){
      const target=state.hiding===closet.id?0:.12;closet.amount+=(target-closet.amount)*(1-Math.exp(-dt*8));
      for(const door of closet.doors)door.pivot.rotation.y=door.side*closet.amount;
    }
    const open=exitOpen(this.data,state)?1:0;
    if(this.door){this.doorSlide+=(open-this.doorSlide)*(1-Math.exp(-dt*3.8));this.door.position.x=this.doorSlide*2.58;}
    this.renderer.render(this.scene,this.camera);
  }
  animateMara(state,mode,yaw,dt,reducedMotion) {
    if(!this.mara)return;const rig=this.mara,root=rig.root;
    if(mode==="end"){
      root.position.set(1.13,0,this.world.exitZ-.32);root.rotation.y=Math.PI;
    }else if(state.kept==="mara"){
      const last=this.maraTrail.at(-1);
      if(!last||Math.hypot(state.x-last[0],state.z-last[1])>.08)this.maraTrail.push([state.x,state.z]);
      if(this.maraTrail.length>40)this.maraTrail.shift();
      let point=this.maraTrail.at(-1)||[state.x,state.z],distance=0;
      for(let i=this.maraTrail.length-1;i>0;i--){distance+=Math.hypot(this.maraTrail[i][0]-this.maraTrail[i-1][0],this.maraTrail[i][1]-this.maraTrail[i-1][1]);point=this.maraTrail[i-1];if(distance>.65)break;}
      let x=point[0]+Math.cos(yaw)*.48,z=point[1]-Math.sin(yaw)*.48;
      if(!walkable(this.data,state,x,z)){x=point[0];z=point[1];}
      if(!walkable(this.data,state,x,z)){x=state.x;z=state.z;}
      const blend=1-Math.exp(-dt*9),nx=root.position.x+(x-root.position.x)*blend,nz=root.position.z+(z-root.position.z)*blend;
      if(Math.hypot(root.position.x-x,root.position.z-z)>3||!walkable(this.data,state,nx,nz))root.position.set(x,0,z);else root.position.set(nx,0,nz);
      root.rotation.y=yaw;
    }else root.rotation.y=Math.atan2(-(state.x-root.position.x),-(state.z-root.position.z));
    const moved=Math.hypot(root.position.x-rig.lastX,root.position.z-rig.lastZ);rig.gait+=Math.min(.25,moved)*4.7;rig.lastX=root.position.x;rig.lastZ=root.position.z;
    const walking=moved>.001&&mode!=="end";
    rig.chest.position.y=1.04+(reducedMotion||!walking?0:Math.sin(rig.gait*2)*.015);
    for(const leg of rig.legs)leg.root.rotation.x=walking&&!reducedMotion?Math.sin(rig.gait+leg.side*Math.PI/2)*.21:0;
    for(const arm of rig.arms)arm.root.rotation.x=walking&&!reducedMotion?-Math.sin(rig.gait+arm.side*Math.PI/2)*.16:-.06;
  }
  adaptQuality(rawDelta) {
    if(!rawDelta||rawDelta>.9)return;this.frameSamples.push(rawDelta);
    if(this.frameSamples.length<24)return;
    const average=this.frameSamples.reduce((sum,value)=>sum+value,0)/this.frameSamples.length;this.frameSamples=[];
    const now=performance.now();if(average>.043&&this.renderer.getPixelRatio()>.65&&now>this.qualityCooldown){
      this.renderer.setPixelRatio(Math.max(.65,this.renderer.getPixelRatio()*.80));this.resize();this.qualityCooldown=now+3000;
    }
  }
  dispose() {
    window.removeEventListener("resize",this.onResize);this.clearSet();
    for(const maps of this.textures.values())for(const texture of Object.values(maps))texture.dispose();
    this.labels.forEach(texture=>texture.dispose());this.glowTexture.dispose();this.skyTexture.dispose();
    this.meshGeometries.forEach(geometry=>geometry.dispose());this.atmosphere.geometry.dispose();this.atmosphereMat.dispose();this.renderer.dispose();
  }
}
