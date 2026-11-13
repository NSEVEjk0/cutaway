import * as THREE from "three";
import {hasObject, objectOnSet, exitOpen, sceneFor} from "./rules.mjs";

const palette = [
  {fog: 0x192b30, wall: 0x9e9684, wood: 0x887157, metal: 0x283b40, warm: 0xffdba1, fill: 0x93c0cb, water: 0x253d45},
  {fog: 0x142d38, wall: 0x687f80, wood: 0x596960, metal: 0x234149, warm: 0xb4e2d3, fill: 0x88bccc, water: 0x267c8b},
  {fog: 0x181d33, wall: 0x6e6b83, wood: 0x595362, metal: 0x262c42, warm: 0xbdc7ff, fill: 0x817cbd, water: 0x273649}
];

function canvasTexture(draw, width = 512, height = 512) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d"), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function seeded(seed) {
  let value = seed;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

export class FilmSet {
  constructor(canvas, data) {
    this.data = data;
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: "high-performance"});
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.matchMedia("(pointer: coarse)").matches ? 1.3 : 1.6));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(palette[0].fog, 0.024);
    this.scene.background = new THREE.Color(palette[0].fog);
    this.camera = new THREE.PerspectiveCamera(65, 1, 0.05, 80);
    this.camera.rotation.order = "YXZ";
    this.scene.add(this.camera);
    this.stage = new THREE.Group();
    this.hand = new THREE.Group();
    this.scene.add(this.stage);
    this.camera.add(this.hand);
    this.boxGeometry = new THREE.BoxGeometry(1, 1, 1);
    this.cylinderGeometry = new THREE.CylinderGeometry(1, 1, 1, 14);
    this.materials = new Set();
    this.textures = new Map();
    this.water = null;
    this.lastSet = "";
    this.lastKept = "";
    this.elapsed = 0;
    this.doorSlide = 0;
    this.bob = 0;
    this.frameSamples = [];
    this.qualityCooldown = 0;
    this.makeTextures();
    this.makeDust();
    this.resize();
    window.addEventListener("resize", () => this.resize());
  }

  makeTextures() {
    const random = seeded(81);
    const wood = canvasTexture((c, w, h) => {
      c.fillStyle = "#c0ae8e";
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 240; i++) {
        c.strokeStyle = "rgba(54,37,22," + (0.018 + random() * 0.085) + ")";
        c.lineWidth = 0.2 + random() * 1.3;
        const y = random() * h;
        c.beginPath(); c.moveTo(0, y);
        c.bezierCurveTo(w * .3, y + random() * 9, w * .7, y - random() * 12, w, y + random() * 5); c.stroke();
      }
      for (let i = 0; i < 4500; i++) {
        c.fillStyle = random() > 0.5 ? "#00000008" : "#ffffff09";
        c.fillRect(random() * w, random() * h, 1 + random() * 3, 1);
      }
    }, 512, 128);
    wood.wrapS = wood.wrapT = THREE.RepeatWrapping;
    wood.repeat.set(2, 1);
    this.textures.set("wood", wood);
    const wall = canvasTexture((c, w, h) => {
      c.fillStyle = "#e3dfd2"; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 9500; i++) {
        const shade = Math.floor(135 + random() * 110);
        c.fillStyle = "rgba(" + shade + "," + shade + "," + shade + ",.1)";
        c.fillRect(random() * w, random() * h, random() * 3 + .3, random() * 3 + .3);
      }
      c.strokeStyle = "#6c655417"; c.lineWidth = 1;
      for (let i = 1; i < 4; i++) {c.beginPath(); c.moveTo(0, h * i / 4); c.lineTo(w, h * i / 4); c.stroke();}
    });
    wall.wrapS = wall.wrapT = THREE.RepeatWrapping;
    wall.repeat.set(3, 2);
    this.textures.set("wall", wall);
    this.textures.set("glow", canvasTexture((c,w,h) => {
      const gradient = c.createRadialGradient(w/2,h/2,0,w/2,h/2,w/2);
      gradient.addColorStop(0,"rgba(255,229,173,.8)"); gradient.addColorStop(.2,"rgba(255,215,138,.2)"); gradient.addColorStop(1,"rgba(255,213,132,0)");
      c.fillStyle=gradient;c.fillRect(0,0,w,h);
    },128,128));
  }

  material(color, roughness = 0.76, metalness = 0) {
    const material = new THREE.MeshStandardMaterial({color, roughness, metalness});
    this.materials.add(material);
    return material;
  }

  glowing(color, intensity = 0.9) {
    const material = new THREE.MeshStandardMaterial({color, emissive: color, emissiveIntensity: intensity, roughness: .4});
    this.materials.add(material);
    return material;
  }

  box(parent, x, y, z, sx, sy, sz, material, cast = true) {
    const mesh = new THREE.Mesh(this.boxGeometry, material);
    mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz);
    mesh.castShadow = cast; mesh.receiveShadow = true;
    parent.add(mesh); return mesh;
  }

  cylinder(parent, x, y, z, radius, height, material, rotation = null) {
    const mesh = new THREE.Mesh(this.cylinderGeometry, material);
    mesh.position.set(x,y,z); mesh.scale.set(radius,height,radius);
    if (rotation) mesh.rotation.set(...rotation);
    mesh.castShadow = true; mesh.receiveShadow = true;
    parent.add(mesh); return mesh;
  }

  plaque(parent, key, heading, lines, x, y, z, width, height, color = "#e5dac2", dark = "#28383b") {
    const cache = "plaque:" + key;
    if (!this.textures.has(cache)) {
      this.textures.set(cache, canvasTexture((c,w,h) => {
        c.fillStyle = dark; c.fillRect(0,0,w,h);
        c.strokeStyle = color + "88";c.lineWidth = 2;c.strokeRect(22,22,w-44,h-44);
        c.fillStyle = color;c.textAlign = "center";
        c.font = "20px monospace";c.fillText("C U T A W A Y   /   S T A G E   0 3",w/2,64);
        c.font = "48px Georgia";c.fillText(heading,w/2,h*.38);
        c.fillRect(w*.38,h*.46,w*.24,1.5);
        c.font = "22px monospace";
        lines.forEach((line,i)=>c.fillText(line,w/2,h*.60+i*32));
      },768,384));
    }
    const m = new THREE.MeshBasicMaterial({map:this.textures.get(cache), side:THREE.DoubleSide});
    this.materials.add(m);
    const geometry = new THREE.PlaneGeometry(width,height);
    geometry.userData.disposable=true;
    const mesh = new THREE.Mesh(geometry,m);mesh.position.set(x,y,z);parent.add(mesh);return mesh;
  }

  lamp(parent,x,y,z,scale = 1, active = false) {
    const group = new THREE.Group();group.position.set(x,y,z);group.scale.setScalar(scale);parent.add(group);
    const brass = this.material(0xb18c52,.35,.68);
    const black = this.material(0x203033,.7,.25);
    const shade = this.material(active ? 0xe8d8ae : 0xcbc3a4,.82);
    this.cylinder(group,0,.04,0,.22,.08,black);
    this.cylinder(group,0,.4,0,.04,.73,brass);
    const shadeGeometry = new THREE.CylinderGeometry(.22,.37,.36,20,1,true);shadeGeometry.userData.disposable=true;
    const shadeMesh = new THREE.Mesh(shadeGeometry,shade);shadeMesh.position.y=.81;shadeMesh.castShadow=true;group.add(shadeMesh);
    this.cylinder(group,0,.79,0,.11,.10,this.glowing(active ? 0xffe0a2 : 0xa19576,active ? 2.5 : .1));
    if (active) {
      const point = new THREE.PointLight(0xffd599,3.8,10,2);point.position.set(0,.75,0);group.add(point);
      const spriteMat = new THREE.SpriteMaterial({map:this.textures.get("glow"),transparent:true,depthWrite:false,blending:THREE.AdditiveBlending});
      this.materials.add(spriteMat);
      const sprite = new THREE.Sprite(spriteMat);sprite.position.y=.82;sprite.scale.set(1.1,1.1,1.1);group.add(sprite);
    }
    return group;
  }

  reel(parent,x,y,z,scale = 1) {
    const group = new THREE.Group();group.position.set(x,y,z);group.scale.setScalar(scale);parent.add(group);
    const silver = this.material(0xd3cab4,.26,.75);
    const dark = this.material(0x162629,.6,.45);
    this.cylinder(group,0,0,0,.31,.07,silver,[Math.PI/2,0,0]);
    this.cylinder(group,0,0,.045,.06,.02,dark,[Math.PI/2,0,0]);
    for (let i=0;i<5;i++) {
      const angle=i*Math.PI*2/5;
      this.cylinder(group,Math.sin(angle)*.18,Math.cos(angle)*.18,.042,.065,.012,dark,[Math.PI/2,0,0]);
    }
    return group;
  }

  bridge(parent, kept) {
    const wood = this.material(kept ? 0xb4a072 : 0x9e845e,.8);wood.map=this.textures.get("wood");
    const rail = this.material(kept ? 0xc9b078 : 0x725d42,.7,.2);
    for(let i=0;i<12;i++) this.box(parent,0,.045,-1.7+i*.305,1.95,.11,.265,wood);
    this.box(parent,-.88,-.14,0,.12,.22,3.88,rail);
    this.box(parent,.88,-.14,0,.12,.22,3.88,rail);
    for(const x of [-1.03,1.03]) {
      this.box(parent,x,.63,0,.05,.06,3.9,rail);
      for(const z of [-1.85,-.65,.65,1.85]) this.box(parent,x,.31,z,.055,.68,.055,rail);
    }
    if(kept) {
      const glow=this.glowing(0xeaca86,1.2);
      this.box(parent,-.96,.15,0,.025,.025,3.84,glow,false);
      this.box(parent,.96,.15,0,.025,.025,3.84,glow,false);
    }
  }

  editingCircle(parent,x,z,far = false) {
    const ringGeometry = new THREE.RingGeometry(.67,.72,64);
    ringGeometry.userData.disposable=true;
    const m=new THREE.MeshBasicMaterial({color:0xd4b97a,transparent:true,opacity:.72,side:THREE.DoubleSide,depthWrite:false});
    this.materials.add(m);
    const ring=new THREE.Mesh(ringGeometry,m);ring.rotation.x=-Math.PI/2;ring.position.set(x,.022,z);parent.add(ring);
    const innerGeometry=new THREE.RingGeometry(.49,.495,48);innerGeometry.userData.disposable=true;
    const inner=new THREE.Mesh(innerGeometry,m);inner.rotation.x=-Math.PI/2;inner.position.set(x,.025,z);parent.add(inner);
    for(let i=0;i<4;i++) {
      const angle=Math.PI*.25+i*Math.PI*.5;
      const tick=this.box(parent,x+Math.sin(angle)*.8,.026,z+Math.cos(angle)*.8,.035,.009,.13,this.glowing(0xa58c5c,.25),false);
      tick.rotation.y=angle;
    }
    const plaque=this.plaque(parent,far?"mark-far":"mark-near","CUT HERE",["ONE PROP SURVIVES"],x,.032,z-.03,1.01,.50,"#dbc394","#2c352e");
    plaque.rotation.x=-Math.PI/2;
  }

  floor(parent,p) {
    const wood=this.material(p.wood,.91);wood.map=this.textures.get("wood");
    const edge=this.material(0x26383a,.88);
    this.box(parent,0,-.18,4.7,9.4,.35,6.05,edge);
    this.box(parent,0,-.18,-4.7,9.4,.35,6.05,edge);
    const plankGeometry=new THREE.BoxGeometry(1,1,1);
    plankGeometry.userData.disposable=true;
    const instanced = new THREE.InstancedMesh(plankGeometry,wood,48);
    const matrix=new THREE.Matrix4();const pos=new THREE.Vector3();const quat=new THREE.Quaternion();const scale=new THREE.Vector3(1.16,.07,.97);
    let index=0;
    for(const side of [-1,1])for(let row=0;row<6;row++)for(let col=0;col<4;col++) {
      pos.set(-3.50+col*2.32,.002,side*(2.18+row*.99));
      scale.set(2.285,.055,.95);matrix.compose(pos,quat,scale);instanced.setMatrixAt(index++,matrix);
    }
    instanced.receiveShadow=true;parent.add(instanced);
    const yellow=this.material(0xd9b360,.8);
    for(const z of [-1.80,1.80]) {
      this.box(parent,0,.045,z,8.8,.014,.09,yellow,false);
      for(let i=0;i<15;i++) {
        const black=this.box(parent,-4.05+i*.57,.053,z,.15,.01,.11,edge,false);
        black.rotation.y=-.6;
      }
    }
  }

  walls(parent,p,take) {
    const wall=this.material(p.wall,.97);wall.map=this.textures.get("wall");
    const trim=this.material(p.metal,.66,.2);
    this.box(parent,-4.72,2.5,0,.25,5,16,wall);
    this.box(parent,4.72,2.5,0,.25,5,16,wall);
    this.box(parent,-3,2.5,-7.85,3.4,5,.2,wall);
    this.box(parent,3,2.5,-7.85,3.4,5,.2,wall);
    this.box(parent,0,4.4,-7.85,2.65,1.25,.2,wall);
    this.box(parent,0,2.5,7.9,9.4,5,.2,wall);
    for(const x of [-4.54,4.54]) {
      this.box(parent,x,.12,0,.05,.24,15.8,trim);
      this.box(parent,x,3.65,0,.07,.10,15.8,trim);
      for(const z of [-6.5,-3.5,3.5,6.5]) this.box(parent,x,1.9,z,.07,3.6,.10,trim);
    }
    for(const z of [-5.2,2.5,6.6]) {
      this.box(parent,0,4.9,z,9.6,.14,.17,trim);
      for(const x of [-2.8,2.8]) {
        this.cylinder(parent,x,4.54,z,.24,.16,trim);
        this.cylinder(parent,x,4.44,z,.17,.015,this.glowing(p.warm,1.3));
      }
    }
    // A studio window casts a readable, distinctive grid of warm light.
    const glass=this.glowing(take===2?0x545f87:take===1?0x9ccbc7:0xeed9a8,take===2?.4:1);
    for(let r=0;r<2;r++)for(let col=0;col<3;col++) {
      this.box(parent,4.57,2.1+r*.69,-4.5+col*.63,.04,.60,.55,glass,false);
    }
    for(const y of [1.73,2.44,3.14])this.box(parent,4.535,y,-3.86,.08,.04,2.05,trim);
    for(const z of [-4.8,-4.18,-3.55,-2.92])this.box(parent,4.535,2.44,z,.08,1.45,.035,trim);
    this.plaque(parent,"stage:"+take,"TAKE "+this.data.takes[take].id,["THE WORKSHOP","THE FLOOD","AFTER HOURS"].slice(take,take+1),-3.04,2.58,-7.68,2.25,1.13,take===2?"#c4b5df":"#ddceb0",take===1?"#243f43":"#263636");
  }

  props(parent,p,take,state) {
    const timber=this.material(0x786c54,.88);timber.map=this.textures.get("wood");
    const dark=this.material(p.metal,.75,.2);
    for(const [x,z,turn] of [[-3.9,-4.5,.08],[3.75,4.8,-.08],[-3.7,6.5,.12]]) {
      const crate=new THREE.Group();crate.position.set(x,0,z);crate.rotation.y=turn;parent.add(crate);
      this.box(crate,0,.39,0,.92,.76,.80,timber);
      for(const y of [.12,.68])this.box(crate,0,y,.415,1.02,.065,.05,dark);
      this.box(crate,-.47,.39,.415,.045,.75,.05,dark);
      this.box(crate,.47,.39,.415,.045,.75,.05,dark);
    }
    // A camera, director's chair, studio cables, and stage flats frame the puzzle.
    const camera=new THREE.Group();camera.position.set(3.46,.1,-4.8);camera.rotation.y=-.7;parent.add(camera);
    this.cylinder(camera,0,.73,0,.045,1.45,dark);
    for(const angle of [0,Math.PI*2/3,Math.PI*4/3]) {
      const leg=this.box(camera,Math.sin(angle)*.19,.25,Math.cos(angle)*.19,.04,.55,.04,dark);
      leg.rotation.x=Math.cos(angle)*.42;leg.rotation.z=-Math.sin(angle)*.42;
    }
    this.box(camera,0,1.48,0,.46,.35,.64,dark);
    this.cylinder(camera,0,1.48,-.41,.15,.24,this.material(0x19282c,.3,.7),[Math.PI/2,0,0]);
    this.cylinder(camera,-.08,1.76,.07,.21,.08,dark,[Math.PI/2,0,0]);
    this.cylinder(camera,.11,1.76,-.24,.21,.08,dark,[Math.PI/2,0,0]);
    const chair=new THREE.Group();chair.position.set(-3.1,0,-5.55);chair.rotation.y=.2;parent.add(chair);
    for(const x of [-.27,.27])for(const z of [-.22,.22])this.box(chair,x,.35,z,.05,.75,.05,dark);
    this.box(chair,0,.55,0,.63,.065,.53,timber);
    this.box(chair,0,1.01,.25,.62,.32,.035,timber);
    this.box(chair,-.34,.77,0,.04,.1,.62,dark);
    this.box(chair,.34,.77,0,.04,.1,.62,dark);
    const cableMat=this.material(0x1b292d,.8);
    for(let i=0;i<5;i++)this.box(parent,3.96-i*.03,.07,2.1+i*.05,.035,.035,2.5,cableMat,false);
    if(take===0) {
      const scaffold=this.material(0x5c6c65,.45,.5);
      for(const x of [-4.05,-3.45])this.cylinder(parent,x,1.4,1.0,.035,2.8,scaffold);
      for(const y of [.6,1.25,1.9,2.55])this.box(parent,-3.75,y,1.0,.65,.045,.045,scaffold);
      this.box(parent,-3.75,2.3,1.05,.8,.06,.5,timber);
      const prop=this.plaque(parent,"call-sheet:"+state.scene,"SCENE "+(state.scene+1),["KEEP ONE PROP","CUT AT THE GOLDEN MARK"],3.4,1.75,7.68,1.55,.80);
      prop.rotation.y=Math.PI;
    }
    if(objectOnSet(this.data,state,"lamp")) {
      const [x,z]=this.data.objects.lamp.position;
      this.box(parent,x,.40,z,.69,.8,.64,timber);
      this.lamp(parent,x,.8,z,1,true);
    }
    if(objectOnSet(this.data,state,"reel")) {
      const [x,z]=this.data.objects.reel.position;
      this.box(parent,x,.45,z,.68,.90,.68,timber);
      this.reel(parent,x,1.19,z,1);
      const plaque=this.plaque(parent,"reel-tag","FINAL REEL",["KEEP ME"],x,.67,z+.35,.56,.27);
      plaque.renderOrder=1;
    }
  }

  waterPlane(parent,take) {
    const geometry=new THREE.PlaneGeometry(9.35,3.50,22,18);geometry.userData.disposable=true;
    const material=new THREE.ShaderMaterial({
      uniforms:{uTime:{value:0},uColor:{value:new THREE.Color(palette[take].water)},uLight:{value:new THREE.Color(take===1?0x73bbc0:0x527078)}},
      transparent:true,
      vertexShader:"uniform float uTime; varying vec2 vUv; varying float vWave; void main(){vUv=uv; vec3 p=position; float wave=sin(p.x*2.8+uTime*.7)*.024+sin(p.y*4.0-uTime*.6)*.019; p.z+=wave; vWave=wave; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);}",
      fragmentShader:"uniform vec3 uColor; uniform vec3 uLight; uniform float uTime; varying vec2 vUv; varying float vWave; void main(){float r=sin(vUv.x*65.0+sin(vUv.y*20.0+uTime*.35)*3.0-uTime*.25); float highlight=pow(max(r,0.0),13.0)*.10; vec3 col=mix(uColor,uLight,highlight+vWave*1.4+.1); gl_FragColor=vec4(col,.94);}"
    });
    this.materials.add(material);const plane=new THREE.Mesh(geometry,material);
    plane.rotation.x=-Math.PI/2;plane.position.y=take===1?-.39:-.72;parent.add(plane);this.water=material;
    this.box(parent,0,-1.13,0,9.5,.2,3.6,this.material(0x132c32,.9));
    if(take===1) {
      for(const x of [-3.25,3.1])for(let i=0;i<4;i++) {
        const stem=this.cylinder(parent,x+i*.06,-.45,-.3+i*.2,.026,.55,this.material(0x406c64,.9));
        stem.rotation.z=(i-1.5)*.12;
      }
    }
  }

  lighting(parent,p,take) {
    const ambient=new THREE.HemisphereLight(p.fill,take===2?0x11131e:0x635d43,take===2?1.2:1.65);
    parent.add(ambient);
    const key=new THREE.SpotLight(p.warm,take===2?80:150,32,Math.PI*.28,.52,2);
    key.position.set(2.5,6.6,3.9);key.target.position.set(0,.1,-2.7);
    key.castShadow=true;key.shadow.mapSize.set(1024,1024);key.shadow.bias=-.0008;key.shadow.normalBias=.04;
    parent.add(key,key.target);
    const rim=new THREE.PointLight(p.fill,take===2?15:26,15,2);rim.position.set(-3.6,3.6,-5.7);parent.add(rim);
    const windowLight=new THREE.SpotLight(p.warm,take===2?30:90,18,.75,.45,2);
    windowLight.position.set(4.0,3.2,-3.8);windowLight.target.position.set(-2.1,.1,1.7);parent.add(windowLight,windowLight.target);
    // Transparent cones suggest dusty studio lighting without an expensive post-processing pass.
    const coneGeometry=new THREE.ConeGeometry(1.7,5.3,24,1,true);coneGeometry.userData.disposable=true;
    const coneMat=new THREE.MeshBasicMaterial({color:p.warm,transparent:true,opacity:take===2?.013:.023,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending});
    this.materials.add(coneMat);
    const beam=new THREE.Mesh(coneGeometry,coneMat);beam.position.set(2.0,2.6,3.0);beam.rotation.z=.18;parent.add(beam);
  }

  doorFrame(parent,state) {
    const open=exitOpen(this.data,state);
    const brass=this.material(0x9a8d6a,.45,.4);
    const dark=this.material(0x243538,.68,.3);
    for(const x of [-1.27,1.27])this.box(parent,x,1.63,-7.73,.15,3.35,.30,brass);
    this.box(parent,0,3.31,-7.73,2.70,.16,.30,brass);
    this.box(parent,0,.04,-7.75,2.6,.08,.50,brass);
    const light=this.glowing(open?0xf6e1a9:0xb99f73,open?3.0:.22);
    this.box(parent,0,1.6,-8.0,2.38,3.15,.06,light,false);
    this.door=this.box(parent,0,1.61,-7.79,2.38,3.16,.06,dark);
    for(let i=0;i<5;i++)this.box(this.door,0,0,-.01,.80,.012,.05,brass,false).position.y=-.25+i*.13;
    this.door.position.x=open?2.44:0;
    this.doorSlide=open?1:0;
    const title=state.scene===2?"THE FINAL CUT":"EXIT";
    const note=state.scene===1?"LIGHT SENSOR":state.scene===2?"REEL REQUIRED":"TAKE B";
    this.plaque(parent,"exit:"+state.scene,title,[note],0,3.89,-7.66,2.00,.65);
    const signal=this.glowing(open?0xa9dbae:0xce9267,open?1.9:.9);
    this.cylinder(parent,1.62,1.65,-7.65,.12,.045,signal,[Math.PI/2,0,0]);
    if(state.scene===2) {
      this.reel(parent,1.9,2.6,-7.64,.5);
      this.box(parent,1.9,2.06,-7.65,.65,.72,.18,dark);
    }
    const spill=new THREE.PointLight(0xffe3ad,open?18:1.5,8,2);spill.position.set(0,1.7,-6.7);parent.add(spill);
  }

  makeDust() {
    const random=seeded(191);const positions=new Float32Array(170*3);
    for(let i=0;i<170;i++) {
      positions[i*3]=(random()-.5)*9;positions[i*3+1]=random()*4.5+.25;positions[i*3+2]=(random()-.5)*15;
    }
    const geometry=new THREE.BufferGeometry();geometry.setAttribute("position",new THREE.BufferAttribute(positions,3));
    const material=new THREE.PointsMaterial({color:0xdacfad,size:.019,transparent:true,opacity:.32,depthWrite:false});
    this.dust=new THREE.Points(geometry,material);this.scene.add(this.dust);
  }

  clearSet() {
    this.stage.traverse(object=>{
      if(object.geometry?.userData.disposable)object.geometry.dispose();
      if(object.isLight && object.shadow)object.shadow.dispose();
    });
    this.stage.clear();
    this.hand.traverse(object=>{if(object.geometry?.userData.disposable)object.geometry.dispose();});
    this.hand.clear();
    this.materials.forEach(material=>material.dispose());this.materials.clear();
  }

  setState(state) {
    const hash=state.scene+":"+state.take+":"+state.kept;
    if(hash===this.lastSet)return;
    this.lastSet=hash;this.clearSet();
    const p=palette[state.take];
    this.scene.background.setHex(p.fog);this.scene.fog.color.setHex(p.fog);
    this.scene.fog.density=state.take===2?.031:.024;
    this.renderer.toneMappingExposure=state.take===2?1.24:1.18;
    this.floor(this.stage,p);this.walls(this.stage,p,state.take);
    this.props(this.stage,p,state.take,state);this.waterPlane(this.stage,state.take);
    if(hasObject(this.data,state,"bridge"))this.bridge(this.stage,state.kept==="bridge");
    this.editingCircle(this.stage,0,5.35);
    if(sceneFor(this.data,state).farEditingMark)this.editingCircle(this.stage,0,-5.15,true);
    this.lighting(this.stage,p,state.take);this.doorFrame(this.stage,state);
    if(state.kept==="lamp") {
      this.lamp(this.hand,-.38,-.73,-.69,.55,true);
    } else if(state.kept==="reel") {
      const held=this.reel(this.hand,.34,-.30,-.70,.48);held.rotation.y=-.3;
    }
    this.hand.traverse(object=>{if(object.isMesh)object.castShadow=false;});
    this.renderer.shadowMap.needsUpdate=true;
  }

  resize() {
    const width=window.innerWidth;const height=window.innerHeight;
    this.renderer.setSize(width,height,false);this.camera.aspect=width/height;
    this.camera.fov=width<600?72:65;this.camera.updateProjectionMatrix();
  }

  render(state,mode,yaw,pitch,moving,dt,reducedMotion) {
    this.elapsed+=dt;
    this.setState(state);
    if(this.water)this.water.uniforms.uTime.value=this.elapsed;
    this.dust.rotation.y=reducedMotion?0:Math.sin(this.elapsed*.05)*.025;
    if(mode==="menu") {
      this.camera.position.set(-2.60+Math.sin(this.elapsed*.08)*.18,2.30,6.55);
      this.camera.lookAt(1.35,1.45,-2.7);
      this.hand.visible=false;
    } else if(mode==="end") {
      this.camera.position.set(Math.sin(this.elapsed*.09)*1.2,1.9,-4.5);
      this.camera.lookAt(0,1.8,-8);
      this.hand.visible=false;
    } else {
      this.bob+=dt*moving*10;
      const offset=reducedMotion?0:Math.sin(this.bob)*.018*moving;
      this.camera.position.set(state.x,1.65+offset,state.z);
      this.camera.rotation.set(pitch,yaw,0,"YXZ");
      this.hand.visible=true;
      this.hand.rotation.z=reducedMotion?0:Math.sin(this.bob*.5)*.018*moving;
    }
    const target=exitOpen(this.data,state)?1:0;
    if(this.door) {
      this.doorSlide+=(target-this.doorSlide)*(1-Math.exp(-dt*4));
      this.door.position.x=this.doorSlide*2.44;
    }
    this.renderer.render(this.scene,this.camera);
  }

  adaptQuality(rawDelta) {
    if(!rawDelta || rawDelta>.75)return;
    this.frameSamples.push(rawDelta);
    if(this.frameSamples.length<24)return;
    const average=this.frameSamples.reduce((a,b)=>a+b,0)/this.frameSamples.length;
    this.frameSamples=[];
    const now=performance.now();
    if(average>.042 && this.renderer.getPixelRatio()>.70 && now>this.qualityCooldown) {
      this.renderer.setPixelRatio(Math.max(.70,this.renderer.getPixelRatio()*.80));
      this.resize();this.qualityCooldown=now+3000;
    }
  }
}
