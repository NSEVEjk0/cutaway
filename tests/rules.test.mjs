import nodeTest,{after} from "node:test";
import assert from "node:assert/strict";
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {PHYSICS,makeState,sceneFor,worldFor,objectInfo,objectOnSet,hasObject,keep,cut,move,step,jump,crouch,toggleLight,interact,solve,nearbyTarget,editingMark,exitOpen,atExit,lineOfSight,canSeePlayer,retry,serializeProgress,loadProgress,objectiveText} from "../web/src/rules.mjs";

const data=JSON.parse(await readFile(new URL("../web/data/puzzles.json",import.meta.url),"utf8"));
const quiet=structuredClone(data);
for(const scene of quiet.scenes)scene.hunter.graceTime=1000000;
const checks=[];
function test(name,body){const entry={name,passed:false};checks.push(entry);return nodeTest(name,async()=>{await body();entry.passed=true;});}
after(async()=>{
 const fingerprints={};
 for(const file of ["web/src/rules.mjs","web/data/puzzles.json","tests/rules.test.mjs"])fingerprints[file]=createHash("sha256").update(await readFile(new URL("../"+file,import.meta.url))).digest("hex");
 await mkdir(new URL("../reports/",import.meta.url),{recursive:true});
 await writeFile(new URL("../reports/rules-verification.json",import.meta.url),JSON.stringify({schema:"cutaway-rules-verification-v2",passed:checks.length>0&&checks.every(c=>c.passed),tests:checks.length,passes:checks.filter(c=>c.passed).length,checks,verifiedAt:new Date().toISOString(),fingerprints},null,2)+"\n");
});
const accept=result=>{assert.equal(result.ok,true,result.reason);return result.state;};
function run(d,s,seconds,input={}){for(let t=0;t<seconds-1e-8&&!s.dead&&!s.completed;t+=1/30)s=step(d,s,input,Math.min(1/30,seconds-t));return s;}
function travel(d,s,x,z,options={}){
 let stalled=0;
 for(let i=0;i<6000;i++){
  const dx=x-s.x,dz=z-s.z,length=Math.hypot(dx,dz);
  if(length<.055||s.completed)return s;
  assert.equal(s.dead,false,"Unexpected capture/fall along path to "+x+","+z);
  const previous=s;
  s=step(d,s,{moveX:dx/length,moveZ:dz/length,sprint:options.sprint||false},Math.min(1/30,length/PHYSICS.walkSpeed));
  stalled=Math.hypot(s.x-previous.x,s.z-previous.z)<.00001?stalled+1:0;
  assert.ok(stalled<35,"Blocked route to "+x+","+z+" at "+s.x+","+s.z+" y="+s.y);
 }
 assert.fail("Travel did not finish.");
}
function route(d,s,points){for(const [x,z]of points)s=travel(d,s,x,z);return s;}
function waitForCut(d,s){return run(d,s,Math.max(0,2.51-(s.time-s.lastCutAt)));}
function cinema(d=quiet){
 let s=makeState(d);
 s=travel(d,s,-5.3,8.4);s=accept(interact(d,s,"projection-poster"));
 s=travel(d,s,5.3,8.4);s=accept(solve(d,s,"projection-breaker",[0,1,1]));
 s=route(d,s,[[0,6.6],[0,5]]);s=accept(keep(d,s,"bridge"));
 s=travel(d,s,0,6.6);s=accept(cut(d,s,1));
 return travel(d,s,0,-10.9);
}
function wardToLamp(d=quiet){
 let s=makeState(d,1);
 s=travel(d,s,6.6,12);s=accept(crouch(d,s,true));s=travel(d,s,6.6,7.2);s=accept(interact(d,s,"valve-note"));
 s=travel(d,s,6.6,12);s=accept(crouch(d,s,false));s=travel(d,s,-6.3,11);s=accept(solve(d,s,"drain-controls",[3,1,2]));
 s=travel(d,s,-5.7,8.2);return accept(keep(d,s,"lamp"));
}
function ward(d=quiet){
 let s=wardToLamp(d);s=route(d,s,[[-5.7,10.2],[0,10.2],[2,6],[2,3],[0,3],[0,-10.5]]);
 s=accept(cut(d,s,2));return travel(d,s,0,-12.7);
}
function towerToCarrier(d=quiet){
 let s=makeState(d,2);s=route(d,s,[[-6.8,14],[-6.8,11.15]]);s=accept(jump(d,s));
 s=travel(d,s,-6.8,9.4);s=run(d,s,.4);assert.equal(s.grounded,true);assert.ok(s.y>.65);
 return accept(interact(d,s,"carrier-note"));
}
function towerToReel(d=quiet){
 let s=towerToCarrier(d);s=route(d,s,[[-6.8,11.6],[0,11.6]]);s=run(d,s,.3);s=accept(cut(d,s,1));
 s=travel(d,s,6.9,13);s=accept(interact(d,s,"interval-note"));s=travel(d,s,6.9,9);s=accept(keep(d,s,"reel"));
 s=route(d,s,[[6.9,11.6],[0,11.6]]);s=accept(cut(d,s,0));return s;
}
function towerToRestoration(d=quiet){
 let s=towerToReel(d);s=route(d,s,[[2.2,6.3],[2.2,3.5],[0,3.5],[0,-12.2]]);s=accept(cut(d,s,2));
 s=travel(d,s,-6.9,-11.8);s=accept(interact(d,s,"echo-note"));s=travel(d,s,0,-12.2);
 return accept(solve(d,s,"transmitter",[2,1,3]));
}
function tower(d=quiet){
 let s=towerToRestoration(d);s=travel(d,s,1.9,-12.05);s=accept(keep(d,s,"mara"));
 s=travel(d,s,0,-12.2);s=waitForCut(d,s);s=accept(cut(d,s,0));return travel(d,s,0,-14.7);
}

test("three locations have distinct bounds, clues, obstacles, hiding routes and increasing hunter pressure",()=>{
 assert.deepEqual(data.scenes.map(a=>a.location),["cinema","ward","tower"]);
 assert.equal(new Set(data.scenes.map(a=>a.world.halfLength)).size,3);
 assert.ok(data.scenes[0].hunter.chaseSpeed<data.scenes[1].hunter.chaseSpeed&&data.scenes[1].hunter.chaseSpeed<data.scenes[2].hunter.chaseSpeed);
 for(let i=0;i<3;i++){
  const a=data.scenes[i],w=a.world;
  for(const point of [w.start,a.hunter.spawn,...a.hunter.route,...a.hidingSpots.map(x=>x.position),...a.stations.map(x=>x.position)])assert.ok(Math.abs(point[0])<w.halfWidth&&Math.abs(point[1])<w.halfLength);
  assert.ok(a.stations.some(a=>a.kind==="note")&&a.stations.some(a=>a.solution));
  for(const o of a.obstacles)assert.ok(o.height>o.minY&&o.w>0&&o.d>0);
 }
});
test("cinema completion uses the wiring diagram, circuit load, bridge transfer and physical crossing",()=>{
 const s=cinema();assert.equal(s.completed,true);assert.equal(s.take,1);assert.equal(s.kept,"bridge");assert.equal(s.flags.power,true);assert.ok(s.notes.includes("projection-poster"));assert.equal(atExit(quiet,s),true);
});
test("overloaded circuits are noisy, malformed input fails, and mechanisms cannot be solved remotely",()=>{
 let s=makeState(quiet);assert.equal(solve(quiet,s,"projection-breaker",[0,1,1]).ok,false);
 s=travel(quiet,s,5.3,8.4);
 const wrong=solve(quiet,s,"projection-breaker",[1,1,1]);assert.equal(wrong.ok,false);assert.ok(wrong.state.noise>=.85);assert.equal(wrong.state.flags.power,undefined);assert.equal(s.noise<.85,true);
 for(const bad of [null,["2",4,1],[2,4],[2,4,NaN],[2,4,10]])assert.equal(solve(quiet,s,"projection-breaker",bad).ok,false);
});
test("a missing bridge blocks the crossing even after the projector is powered",()=>{
 let s=makeState(quiet);s=travel(quiet,s,5.3,8.4);s=accept(solve(quiet,s,"projection-breaker",[0,1,1]));s=travel(quiet,s,0,6.6);s=accept(cut(quiet,s,1));s=run(quiet,s,7,{moveZ:-1});
 assert.ok(s.z>=quiet.scenes[0].world.gapHalfLength);assert.equal(s.completed,false);
});
test("cinema cannot bypass the bridge puzzle with a far-side cut or softlock by dropping its anchor",()=>{
 let s=makeState(quiet);s=travel(quiet,s,0,-5);assert.equal(editingMark(quiet,s),null);assert.equal(cut(quiet,s,1).ok,false);
 s=makeState(quiet);s=travel(quiet,s,0,5);s=accept(keep(quiet,s,"bridge"));s=travel(quiet,s,0,6.6);s=accept(cut(quiet,s,1));s=travel(quiet,s,0,-4);
 assert.equal(keep(quiet,s,"bridge").ok,false);assert.equal(s.kept,"bridge");
});
test("the ward service clue requires a real crouched passage, and standing under its roof is blocked",()=>{
 let s=makeState(quiet,1);s=travel(quiet,s,6.6,12);s=run(quiet,s,3,{moveZ:-1});
 assert.ok(s.z>11.1);assert.equal(interact(quiet,s,"valve-note").ok,false);
 s=accept(crouch(quiet,s,true));s=travel(quiet,s,6.6,10.4);assert.equal(crouch(quiet,s,false).ok,false);
 s=travel(quiet,s,6.6,7.2);s=accept(interact(quiet,s,"valve-note"));assert.ok(s.notes.includes("valve-note"));
 s=travel(quiet,s,6.6,12);assert.equal(crouch(quiet,s,false).ok,true);
});
test("draining releases the ward lantern, and its battery reaches the night exit",()=>{
 const initial=makeState(quiet,1);assert.equal(objectOnSet(quiet,initial,"lamp"),false);assert.equal(hasObject(quiet,initial,"lamp"),false);
 const s=ward();assert.equal(s.completed,true);assert.equal(s.flags.drained,true);assert.equal(s.kept,"lamp");assert.equal(s.take,2);assert.ok(s.notes.includes("valve-note"));
});
test("jumping onto the tower platform grants real elevation; a second airborne jump and cut are refused",()=>{
 let s=makeState(quiet,2);s=route(quiet,s,[[-6.8,14],[-6.8,11.15]]);assert.equal(interact(quiet,s,"carrier-note").ok,false);
 s=accept(jump(quiet,s));assert.equal(jump(quiet,s).ok,false);assert.equal(cut(quiet,s,1).ok,false);
 s=travel(quiet,s,-6.8,9.4);s=run(quiet,s,.4);assert.equal(s.y,.7);assert.equal(s.grounded,true);assert.equal(s.jumps,1);assert.ok(s.landingCount>0);
 assert.equal(interact(quiet,s,"carrier-note").ok,true);
});
test("the final film restores Mara and the last cut brings her through A's exit",()=>{
 const s=tower();assert.equal(s.completed,true);assert.equal(s.flags.aligned,true);assert.equal(s.flags.reelLoaded,true);assert.equal(s.kept,"mara");assert.equal(s.take,0);
 for(const id of ["carrier-note","interval-note","echo-note"])assert.ok(s.notes.includes(id));
 assert.equal(s.cuts,4);assert.equal(atExit(quiet,s),true);
});
test("a carried lamp can be recovered after dropping it on the far night side",()=>{
 let s=wardToLamp();s=route(quiet,s,[[-5.7,10.2],[0,10.2],[2,6],[2,3],[0,3],[0,-10.5]]);s=accept(cut(quiet,s,2));
 s=accept(keep(quiet,s,"lamp"));assert.equal(exitOpen(quiet,s),false);s=waitForCut(quiet,s);s=accept(cut(quiet,s,0));
 s=route(quiet,s,[[0,3],[2,3],[2,6],[0,10.2],[-5.7,10.2],[-5.7,8.2]]);s=accept(keep(quiet,s,"lamp"));
 assert.equal(s.flags.drained,true);assert.equal(s.kept,"lamp");
});
test("cuts have a settling cooldown and bridge removal remains unsafe in the air above a pit",()=>{
 let s=makeState(quiet);s=travel(quiet,s,0,5);s=accept(keep(quiet,s,"bridge"));s=travel(quiet,s,0,6.6);s=accept(cut(quiet,s,1));
 assert.equal(cut(quiet,s,0).ok,false);s=waitForCut(quiet,s);assert.equal(cut(quiet,s,0).ok,true);
 s=travel(quiet,s,0,0);s=accept(jump(quiet,s));assert.equal(keep(quiet,s,"bridge").ok,false);assert.equal(cut(quiet,s,0).ok,false);
});
test("large movement inputs and slow frames cannot tunnel through collision or leave the world",()=>{
 let s=makeState(quiet,1);s=travel(quiet,s,6.6,12);const wall=move(quiet,s,0,-10000);assert.ok(wall.z>11.1);
 const large=step(quiet,s,{moveX:1,moveZ:0,sprint:true},1000);assert.ok(large.time-s.time<=.120001);assert.ok(large.x-s.x<=PHYSICS.sprintSpeed*.120001);
 assert.deepEqual(move(quiet,s,NaN,0),s);assert.deepEqual(step(quiet,s,{moveX:NaN,moveZ:Infinity},NaN),s);
});
test("diagonal intent is normalized instead of moving faster than forward movement",()=>{
 const s=makeState(quiet,2),forward=step(quiet,s,{moveZ:-1},.1),diagonal=step(quiet,s,{moveX:1,moveZ:-1},.1);
 assert.ok(Math.abs(Math.hypot(diagonal.x-s.x,diagonal.z-s.z)-Math.hypot(forward.x-s.x,forward.z-s.z))<1e-8);
});
test("jumping over a missing wide pit cannot bypass the bridge; falling has a clear checkpoint recovery",()=>{
 let s=makeState(quiet,2);s=travel(quiet,s,0,11.6);s=accept(cut(quiet,s,1));s=route(quiet,s,[[2.2,6.3],[2.2,3.5],[0,3.5],[0,2.3]]);s=accept(jump(quiet,s));s=run(quiet,s,3,{moveZ:-1,sprint:true});
 assert.equal(s.dead,true);assert.equal(s.caughtReason,"fall");assert.equal(s.completed,false);
 const recovered=retry(quiet,s);assert.equal(recovered.dead,false);assert.equal(recovered.y,0);assert.equal(recovered.deaths,1);assert.deepEqual([recovered.x,recovered.z],quiet.scenes[2].world.start);
});
test("crouching is slower and quieter; running consumes stamina and rest restores it",()=>{
 let s=makeState(quiet,2),c=accept(crouch(quiet,s,true));c=run(quiet,c,1,{moveX:1});
 const w=run(quiet,s,1,{moveX:1}),r=run(quiet,s,1,{moveX:1,sprint:true});
 assert.ok(c.x<w.x&&w.x<r.x);assert.ok(c.noise<w.noise&&w.noise<r.noise);assert.ok(r.stamina<100);
 const rested=run(quiet,r,2);assert.ok(rested.stamina>r.stamina);
});
test("running stands up in open space but cannot force the player through the duct ceiling",()=>{
 let s=makeState(quiet,1);s=accept(crouch(quiet,s,true));
 let n=run(quiet,s,.15,{moveZ:-1,sprint:true});assert.equal(n.crouched,false);assert.equal(n.sprinting,true);assert.ok(n.stamina<100);
 s=makeState(quiet,1);s=travel(quiet,s,6.6,12);s=accept(crouch(quiet,s,true));s=travel(quiet,s,6.6,10.4);
 n=run(quiet,s,.15,{moveZ:-1,sprint:true});assert.equal(n.crouched,true);assert.equal(n.sprinting,false);
 assert.ok(Math.abs(n.z-s.z)<=PHYSICS.crouchSpeed*.151);
});
test("exhaustion stops sprinting and recovers before running resumes",()=>{
 let s=makeState(quiet,2);s.stamina=1;
 s=run(quiet,s,.2,{moveZ:-1,sprint:true});assert.equal(s.exhausted,true);assert.equal(s.sprinting,false);
 s=run(quiet,s,2);assert.equal(s.exhausted,false);
 s=run(quiet,s,.1,{moveX:1,sprint:true});assert.equal(s.sprinting,true);
});
test("the film cannot be finished with missing fragments, a missing reel or the wrong story order",()=>{
 let s=makeState(quiet,2);s.take=2;s.x=0;s.z=-12.2;
 assert.equal(solve(quiet,s,"transmitter",[2,1,3]).ok,false);
 s.notes=["carrier-note","interval-note","echo-note"];
 assert.equal(solve(quiet,s,"transmitter",[2,1,3]).ok,false);
 s.kept="reel";assert.equal(solve(quiet,s,"transmitter",[1,2,3]).ok,false);
 const n=accept(solve(quiet,s,"transmitter",[2,1,3]));assert.equal(n.flags.aligned,true);
 assert.equal(interact(quiet,n,"transmitter").kind,"solved");
});
test("a first successful solve gives time to react, and restored panels cannot repeat the stun",()=>{
 let s=makeState(quiet);s.x=5.3;s.z=8.4;s.time=40;s.hunter.mode="chase";
 const n=accept(solve(quiet,s,"projection-breaker",[0,1,1]));
 assert.equal(n.hunter.mode,"stunned");assert.equal(n.hunter.stunUntil,43.2);
 n.hunter.mode="chase";const repeat=accept(solve(quiet,n,"projection-breaker",[0,1,1]));
 assert.equal(repeat.hunter.mode,"chase");assert.equal(repeat.hunter.stunUntil,n.hunter.stunUntil);
});
test("low seats provide sight cover to a crouched player, while standing remains visible",()=>{
 let s=makeState(data);s.flags.power=true;s.time=40;s.x=-5;s.z=3.5;s.hunter={...s.hunter,x:-5,z:6.5,mode:"patrol",heading:0,wakeAt:0};
 assert.equal(canSeePlayer(data,s),true);s.crouched=true;s.flashlight=false;assert.equal(canSeePlayer(data,s),false);
});
test("walls stop vision and a hunter does not keep tracking a silent player through them",()=>{
 let s=makeState(data,1);s.time=40;s.hunter={...s.hunter,x:0,z:8,mode:"patrol",heading:Math.PI,wakeAt:0};s=run(data,s,.1);assert.equal(s.hunter.mode,"chase");
 const target=[s.hunter.lastSeenX,s.hunter.lastSeenZ];s.x=-6.5;s.z=7;s.crouched=true;s.flashlight=false;s.noise=0;
 assert.equal(lineOfSight(data,s,s.hunter.x,s.hunter.z,s.x,s.z),false);s=run(data,s,.9);
 assert.notEqual(s.hunter.mode,"chase");assert.deepEqual([s.hunter.targetX,s.hunter.targetZ],target);
});
test("loud movement is investigated through a wall, while crouched movement does not reveal the same player",()=>{
 let s=makeState(data,1);s.time=40;s.x=-6.5;s.z=7;s.flashlight=false;s.hunter={...s.hunter,x:-2,z:7,mode:"patrol",heading:0,wakeAt:0};
 const quietMove=run(data,accept(crouch(data,s,true)),.1,{moveX:-1});
 const loudMove=run(data,s,.1,{moveX:-1,sprint:true});
 assert.notEqual(quietMove.hunter.mode,"investigate");assert.equal(loudMove.hunter.mode,"investigate");assert.ok(loudMove.hunter.alert>=.55);
});
test("a visible chase moves at bounded speed and can capture without teleporting",()=>{
 let s=makeState(data,1);s.time=40;s.hunter={...s.hunter,x:0,z:9,mode:"patrol",heading:Math.PI,wakeAt:0};
 for(let i=0;i<100&&!s.dead;i++){const old=s.hunter;s=step(data,s,{},.1);assert.ok(Math.hypot(s.hunter.x-old.x,s.hunter.z-old.z)<=data.scenes[1].hunter.chaseSpeed*.100001);}
 assert.equal(s.dead,true);assert.equal(s.deaths,1);assert.equal(s.caughtReason,"caught");
});
test("unobserved hiding suppresses sight and movement, but leaving restores the entry position",()=>{
 let s=makeState(data,1);s.time=40;s.x=7.2;s.z=12;s.hunter={...s.hunter,x:-7,z:-11,mode:"patrol",wakeAt:0};
 const entry=[s.x,s.z];s=accept(interact(data,s,"ward-near-hide"));assert.equal(s.hiding,"ward-near-hide");assert.equal(s.flashlight,false);assert.equal(s.hunter.seenHide,null);
 s.hunter={...s.hunter,x:7.2,z:11.6,mode:"patrol",heading:Math.PI,path:[]};assert.equal(canSeePlayer(data,s),false);
 s=run(data,s,2,{moveX:1,moveZ:1,sprint:true});assert.equal(s.dead,false);assert.deepEqual([s.x,s.z],[7.2,12.2]);assert.equal(toggleLight(data,s).ok,false);
 s=accept(interact(data,s,"ward-near-hide"));assert.equal(s.hiding,null);assert.deepEqual([s.x,s.z],entry);
});
test("an observed hiding entry is remembered and searched rather than granting invulnerability",()=>{
 let s=makeState(data);s.time=40;s.flags.power=true;s.x=-6.4;s.z=9.5;s.hunter={...s.hunter,x:-6.4,z:8.6,mode:"chase",heading:Math.PI,wakeAt:0};
 s=accept(interact(data,s,"cinema-rear-hide"));assert.equal(s.hunter.seenHide,"cinema-rear-hide");assert.match(objectiveText(data,s),/saw you/);
 s=run(data,s,8);assert.equal(s.dead,true);assert.equal(s.caughtReason,"caught");
});
test("a completed search forgets an unobserved cabinet and returns to patrol",()=>{
 let s=makeState(data,1);s.time=40;s.x=7.2;s.z=12;s.hunter={...s.hunter,x:-7,z:-11,mode:"patrol",wakeAt:0};s=accept(interact(data,s,"ward-near-hide"));
 s.hunter.mode="search";s.hunter.timer=.4;s=run(data,s,.6);assert.equal(s.hunter.mode,"patrol");assert.equal(s.hunter.seenHide,null);assert.equal(s.dead,false);
});
test("a hunter stranded by a lost bridge retreats gradually, and disconnected patrol targets are skipped",()=>{
 let s=makeState(data,2);s.take=1;s.time=100;s.x=-8;s.z=13.4;s.flashlight=false;
 s.hunter={...s.hunter,x:0,z:.5,mode:"patrol",wakeAt:0,path:[[0,0]],pathIndex:0,repath:999};
 s=accept(interact(data,s,"tower-near-hide"));
 for(let i=0;i<120;i++){
  const previous=s.hunter;s=step(data,s,{},1/30);
  assert.ok(Math.hypot(s.hunter.x-previous.x,s.hunter.z-previous.z)<=data.scenes[2].hunter.patrolSpeed/30+.00001);
 }
 assert.ok(s.hunter.z>=data.scenes[2].world.gapHalfLength);assert.equal(s.dead,false);
 s.hunter={...s.hunter,x:7.8,z:13.5,mode:"patrol",routeIndex:0,path:[],pathIndex:0,repath:0,stalled:0};
 s=run(data,s,1.8);assert.notEqual(s.hunter.routeIndex,0);assert.equal(s.dead,false);
});
test("checkpoint retries preserve solved gates, clues and anchor while giving a safe grace period",()=>{
 let s=wardToLamp();s.dead=true;s.deaths=3;s.caughtReason="caught";const n=retry(quiet,s);
 assert.equal(n.dead,false);assert.equal(n.flags.drained,true);assert.ok(n.notes.includes("valve-note"));assert.equal(n.kept,"lamp");assert.equal(n.deaths,3);assert.equal(n.time,0);assert.ok(n.hunter.wakeAt>=12);
});
test("story difficulty preserves puzzle requirements while easing pursuit and stamina",()=>{
 let a=makeState(data,1),b=makeState(data,1,"story");assert.ok(b.hunter.wakeAt>a.hunter.wakeAt);
 for(const s of [a,b]){s.time=100;s.hunter={...s.hunter,x:0,z:9,mode:"patrol",heading:Math.PI,wakeAt:0};}
 a=step(data,a,{},.1);b=step(data,b,{},.1);assert.ok(Math.hypot(a.hunter.x,a.hunter.z-9)>Math.hypot(b.hunter.x,b.hunter.z-9));
 assert.equal(exitOpen(data,a),false);assert.equal(exitOpen(data,b),false);
});
test("v3 saves restore the rescue campaign and earlier versions start it cleanly",()=>{
 const s=wardToLamp(),loaded=loadProgress(quiet,serializeProgress(quiet,s));assert.ok(loaded);assert.equal(loaded.scene,1);assert.equal(loaded.state.flags.drained,true);assert.equal(loaded.state.kept,"lamp");assert.deepEqual(loaded.state.notes,s.notes);
 const finished=tower(),done=loadProgress(quiet,serializeProgress(quiet,finished,true));assert.equal(done.finished,true);
 const legacy=loadProgress(data,'{"version":1,"scene":2,"finished":true}');assert.equal(legacy.scene,0);assert.equal(legacy.finished,false);
 const older=JSON.parse(serializeProgress(quiet,makeState(quiet,2,"story")));older.version=2;older.finished=true;older.state.take=2;older.state.kept="reel";older.state.flags={aligned:true};older.state.x=0;older.state.z=-14.7;older.state.completed=true;
 const migrated=loadProgress(quiet,JSON.stringify(older));assert.ok(migrated);assert.equal(migrated.scene,0);assert.equal(migrated.finished,false);assert.equal(migrated.state.difficulty,"story");assert.equal(migrated.state.kept,null);
});
test("the ward lantern powers the tower lightbox and B provides a real backup",()=>{
 let s=makeState(quiet,2);assert.equal(s.kept,"lamp");s.kept=null;s.x=-6.8;s.z=9.4;s.y=.7;
 assert.equal(interact(quiet,s,"carrier-note").ok,false);
 s=makeState(quiet,2);s.kept=null;s.x=-7.5;s.z=13.2;
 assert.equal(objectOnSet(quiet,s,"lamp"),false);s.take=1;assert.equal(objectOnSet(quiet,s,"lamp"),true);s=accept(keep(quiet,s,"lamp"));
 s.take=0;s.x=-6.8;s.z=9.4;s.y=.7;s=accept(interact(quiet,s,"carrier-note"));
 s.kept="reel";assert.equal(interact(quiet,s,"carrier-note").ok,true,"A collected fragment can be reread after replacing the lantern");
});
test("restoration loads exactly one reel and makes Mara available without opening the exit prematurely",()=>{
 let s=makeState(quiet,2);s.take=2;s.x=1.9;s.z=-12.05;
 assert.equal(objectOnSet(quiet,s,"mara"),false);assert.equal(keep(quiet,s,"mara").ok,false);
 s=towerToRestoration();assert.equal(s.kept,null);assert.equal(objectOnSet(quiet,s,"mara"),true);assert.equal(exitOpen(quiet,s),false);
 assert.equal(objectOnSet(quiet,{...s,take:1},"reel"),false);assert.equal(keep(quiet,{...s,take:1,x:6.9,z:9},"reel").ok,false);
 assert.equal(interact(quiet,s,"transmitter").kind,"solved");assert.equal(solve(quiet,s,"transmitter",[2,1,3]).ok,true);
 assert.equal(exitOpen(quiet,{...s,take:0,kept:null}),false);assert.equal(exitOpen(quiet,{...s,take:0,kept:"reel"}),false);
});
test("Mara cannot be released or swapped away in a take where she would disappear",()=>{
 let s=towerToRestoration();s=travel(quiet,s,1.9,-12.05);s=accept(keep(quiet,s,"mara"));
 assert.equal(keep(quiet,s,"mara").ok,true,"She may safely stay in restored C");
 s=travel(quiet,s,0,-12.2);s=accept(cut(quiet,waitForCut(quiet,s),0));
 assert.equal(keep(quiet,s,"mara").ok,false);assert.equal(keep(quiet,s,"bridge").ok,false);assert.equal(s.kept,"mara");
 assert.equal(exitOpen(quiet,s),true);assert.equal(exitOpen(quiet,{...s,take:2}),false);
});
test("capture and reload preserve restoration before and after keeping Mara",()=>{
 for(const kept of [null,"mara"]){
  let s=towerToRestoration();if(kept){s=travel(quiet,s,1.9,-12.05);s=accept(keep(quiet,s,kept));}
  s.dead=true;s.deaths=2;s.caughtReason="caught";
  const n=retry(quiet,s);assert.equal(n.kept,kept);assert.equal(n.flags.reelLoaded,true);assert.equal(n.flags.aligned,true);assert.equal(n.deaths,2);assert.equal(n.dead,false);
  const loaded=loadProgress(quiet,serializeProgress(quiet,n));assert.ok(loaded);assert.deepEqual(loaded.state.notes,s.notes);assert.equal(loaded.state.kept,kept);
  assert.equal(hasObject(quiet,loaded.state,"reel"),false);
 }
 const fresh=makeState(quiet,2);assert.equal(fresh.kept,"lamp");assert.deepEqual(fresh.flags,{});
});
test("saves refuse premature Mara, a consumed reel and incomplete restoration flags",()=>{
 const base=JSON.parse(serializeProgress(quiet,makeState(quiet,2)));
 for(const change of [p=>p.state.kept="mara",p=>{p.state.flags={aligned:true};},p=>{p.state.flags={reelLoaded:true};},p=>{p.state.flags={aligned:true,reelLoaded:true};p.state.kept="reel";}]){
  const p=structuredClone(base);change(p);assert.equal(loadProgress(quiet,JSON.stringify(p)),null);
 }
});
test("malformed or impossible saves cannot inject unknown state or resume inside a wall",()=>{
 const valid=JSON.parse(serializeProgress(quiet,makeState(quiet,1)));
 const variants=[p=>p.state.take=99,p=>p.state.flags.unknown=true,p=>p.state.notes=["fake"],p=>p.state.stamina=101,p=>p.state.hunter.mode="omniscient",p=>{p.state.x=4.6;p.state.z=8;},p=>{p.state.x=0;p.state.z=0;p.state.take=1;},p=>p.state.grounded="true",p=>p.state.hunter.path=[[Infinity,1]],p=>p.scene="1"];
 for(const change of variants){const p=structuredClone(valid);change(p);assert.equal(loadProgress(quiet,JSON.stringify(p)),null);}
 for(const bad of [null,"not-json",'{"version":2,"scene":1}','{"version":1,"scene":99}'])assert.equal(loadProgress(quiet,bad),null);
});
test("locked portals block physical movement; open portals still need the correct take and required anchor",()=>{
 let s=makeState(quiet,1);s=route(quiet,s,[[2,6],[2,3],[0,3],[0,-10.5]]);s=run(quiet,s,5,{moveZ:-1});assert.ok(s.z>=quiet.scenes[1].world.exitZ-.65);
 assert.equal(s.completed,false);s.flags.drained=true;s=waitForCut(quiet,s);
 // The far mark remains close enough even when the player reaches the shut portal.
 assert.equal(exitOpen(quiet,{...s,take:2,kept:null}),false);assert.equal(exitOpen(quiet,{...s,take:0,kept:"lamp"}),false);assert.equal(exitOpen(quiet,{...s,take:2,kept:"lamp"}),true);
});
test("rule results do not mutate previous nested flags, notes or hunter paths",()=>{
 let s=makeState(data,1);s.time=40;s.hunter={...s.hunter,x:0,z:9,mode:"patrol",heading:Math.PI,wakeAt:0};const before=JSON.stringify(s),n=step(data,s,{},.1);
 assert.equal(JSON.stringify(s),before);n.flags.drained=true;n.notes.push("valve-note");if(n.hunter.path.length)n.hunter.path[0][0]+=1;
 assert.equal(s.flags.drained,undefined);assert.equal(s.notes.length,0);assert.equal(JSON.stringify(s),before);
});
