import nodeTest, {after} from "node:test";
import assert from "node:assert/strict";
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";

const checks=[];
function test(name,body) {
  const check={name,passed:false};checks.push(check);
  return nodeTest(name,async()=>{await body();check.passed=true;});
}
after(async()=>{
  const fingerprints={};
  for(const file of ["web/src/rules.mjs","web/data/puzzles.json","tests/rules.test.mjs"])
    fingerprints[file]=createHash("sha256").update(await readFile(new URL("../"+file,import.meta.url))).digest("hex");
  await mkdir(new URL("../reports/",import.meta.url),{recursive:true});
  await writeFile(new URL("../reports/rules-verification.json",import.meta.url),JSON.stringify({
    schema:"cutaway-rules-verification-v1",passed:checks.length>0&&checks.every(check=>check.passed),
    tests:checks.length,passes:checks.filter(check=>check.passed).length,checks,
    verifiedAt:new Date().toISOString(),fingerprints
  },null,2)+"\n");
});
import {makeState,cut,keep,move,exitOpen,atExit,hasObject,editingMark,loadProgress} from "../web/src/rules.mjs";

const data=JSON.parse(await readFile(new URL("../web/data/puzzles.json",import.meta.url),"utf8"));
function accept(result) {assert.equal(result.ok,true,result.reason);return result.state;}

test("the introductory puzzle requires transferring the bridge before the exit can be reached",()=>{
  let state=makeState(data);
  assert.equal(exitOpen(data,state),false);
  const noBridge=accept(cut(data,state,1));
  const blocked=move(data,noBridge,0,-30);
  assert.ok(blocked.z>=data.world.gapHalfLength);
  assert.equal(blocked.completed,false);
  state=accept(keep(data,state,"bridge"));
  state=accept(cut(data,state,1));
  assert.equal(hasObject(data,state,"bridge"),true);
  state=move(data,state,0,-13);
  assert.equal(state.completed,true);
  assert.equal(atExit(data,state),true);
});

test("the opening scene cannot be bypassed by cutting after crossing",()=>{
  const state=move(data,makeState(data),0,-10);
  assert.ok(state.z<0);
  assert.equal(editingMark(data,state),null);
  assert.equal(cut(data,state,1).ok,false);
});

test("movement cannot tunnel across water or leave the room at a slow frame",()=>{
  const state=accept(cut(data,makeState(data),1));
  assert.ok(move(data,state,0,-10000).z>=data.world.gapHalfLength);
  assert.ok(Math.abs(move(data,state,100,0).x)<=data.world.halfWidth);
  assert.deepEqual(move(data,state,NaN,0),state);
});

test("a retained bridge cannot be removed while standing on it",()=>{
  let state=accept(keep(data,makeState(data),"bridge"));
  state=accept(cut(data,state,1));
  state=move(data,state,0,-5.7);
  assert.ok(Math.abs(state.z)<data.world.gapHalfLength);
  assert.equal(keep(data,state,"bridge").ok,false);
  assert.equal(cut(data,state,0).ok,false);
});

test("the second puzzle uses the native bridge and a carried lamp at the far editing mark",()=>{
  let state=makeState(data,1);
  state=move(data,state,-2.5,-1.3);
  state=accept(keep(data,state,"lamp"));
  state=move(data,state,2.5,0);
  state=move(data,state,0,-10.0);
  assert.ok(state.z<-data.world.gapHalfLength);
  assert.equal(editingMark(data,state),"far");
  assert.equal(exitOpen(data,state),false);
  state=accept(cut(data,state,2));
  assert.equal(exitOpen(data,state),true);
  state=move(data,state,0,-3);
  assert.equal(state.completed,true);
});

test("the final reel must survive a return to the workshop and the final take",()=>{
  let state=makeState(data,2);
  state=accept(cut(data,state,1));
  state=move(data,state,2.4,-1.3);
  state=accept(keep(data,state,"reel"));
  state=accept(cut(data,state,0));
  state=move(data,state,-2.4,0);
  state=move(data,state,0,-10);
  state=accept(cut(data,state,2));
  assert.equal(state.kept,"reel");
  assert.equal(exitOpen(data,state),true);
  state=move(data,state,0,-3);
  assert.equal(state.completed,true);
});

test("keeping another prop replaces the single slot and cannot grant access from a distance",()=>{
  let state=makeState(data,2);
  assert.equal(keep(data,state,"reel").ok,false);
  state=accept(keep(data,state,"bridge"));
  state=move(data,state,-2.5,-1.3);
  state=accept(keep(data,state,"lamp"));
  assert.equal(state.kept,"lamp");
  state=accept(cut(data,state,1));
  assert.equal(hasObject(data,state,"bridge"),false);
  assert.equal(keep(data,state,"bridge").ok,false);
  assert.equal(keep(data,state,"permission").ok,false);
});

test("each exit requires its own take and prop, rather than just reaching its location",()=>{
  for(let scene=0;scene<3;scene++) {
    let state=makeState(data,scene);
    state={...state,x:0,z:-7,take:data.scenes[scene].goalTake};
    assert.equal(atExit(data,state),scene===0);
    state.kept=data.scenes[scene].required;
    assert.equal(atExit(data,state),true);
  }
});

test("invalid takes and malformed progress cannot create an impossible saved game",()=>{
  const state=makeState(data);
  for(const take of [-1,2,999,NaN,1.2,"1"]) assert.equal(cut(data,state,take).ok,false);
  for(const raw of [null,"not-json",'{"version":1,"scene":99}','{"version":1,"scene":-1}','{"version":1,"scene":"2"}'])assert.equal(loadProgress(data,raw),null);
  assert.deepEqual(loadProgress(data,'{"version":1,"scene":2,"finished":true}'),{scene:2,finished:true});
});

test("all reachable editing-mark states can still reach a valid ending",()=>{
  // A compact independent search treats crossing, choosing a native prop, and
  // editing as discrete player actions. It checks puzzle recovery, not renderer code.
  const key=s=>[s.take,s.kept||"-",s.side].join(":");
  for(let index=0;index<data.scenes.length;index++) {
    const scene=data.scenes[index];
    const initial={take:0,kept:null,side:"near"};
    const all=new Map([[key(initial),initial]]);
    const edges=new Map();
    const queue=[initial];
    while(queue.length) {
      const s=queue.shift();const options=[];
      const bridge=s.kept==="bridge"||scene.native.bridge?.includes(s.take);
      if(bridge)options.push({...s,side:s.side==="near"?"far":"near"});
      if(s.side==="near"||scene.farEditingMark) {
        for(let take=0;take<scene.takeCount;take++)if(take!==s.take)options.push({...s,take});
      }
      if(s.side==="near") {
        for(const [id,takes]of Object.entries(scene.native)) {
          if(id!=="bridge"&&takes.includes(s.take))options.push({...s,kept:id});
        }
      }
      if(bridge)options.push({...s,kept:"bridge"});
      options.push({...s,kept:null});
      const destinations=new Set();
      for(const next of options) {
        const id=key(next);destinations.add(id);
        if(!all.has(id)){all.set(id,next);queue.push(next);}
      }
      edges.set(key(s),destinations);
    }
    const canWin=new Set([...all].filter(([,s])=>s.side==="far"&&s.take===scene.goalTake&&(!scene.required||s.kept===scene.required)).map(([id])=>id));
    let changed=true;
    while(changed){changed=false;for(const[id,destinations]of edges)if(!canWin.has(id)&&[...destinations].some(x=>canWin.has(x))){canWin.add(id);changed=true;}}
    assert.equal(canWin.size,all.size,"Some recoverable states in scene "+index+" have no route to the exit.");
  }
});
