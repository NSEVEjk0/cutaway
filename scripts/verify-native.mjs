import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as rules from '../web/src/rules.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const data=JSON.parse(await readFile(path.join(root,'web/data/puzzles.json'),'utf8'));
const ids=[null,'bridge','lamp','reel','mara'],marks=[null,'near','far'];
const numeric=['x','z','y','vy','stamina','noise','noiseX','noiseZ','time','returnX','returnZ','lastImpact','lastCutAt'];
const counts=['cuts','deaths','jumps','landingCount'];
const bools=['completed','dead','grounded','crouched','flashlight','sprinting','exhausted'];
const hn=['x','z','heading','alert','targetX','targetZ','timer','wakeAt','lastSeenX','lastSeenZ','lostTime','repath','noiseCooldown','stunUntil','stalled'];
const token=v=>v||'-',untoken=v=>v==='-'?null:v;
function encode(s){const h=s.hunter,flags=Object.entries(s.flags).sort(([a],[b])=>a.localeCompare(b));return [s.scene,s.take,ids.indexOf(s.kept),...numeric.map(k=>s[k]),...counts.map(k=>s[k]),...bools.map(k=>Number(s[k])),Number(s.difficulty==='story'),token(s.hiding),token(s.caughtReason),flags.length,...flags.flatMap(([f,v])=>[f,Number(v)]),s.notes.length,...s.notes,...hn.map(k=>h[k]),h.mode,token(h.seenHide),h.routeIndex,h.pathIndex,h.path.length,...h.path.flat()];}
function decode(line){const t=line.trim().split(/\s+/);let i=0;const num=()=>Number(t[i++]),str=()=>t[i++];const ok=Boolean(num()),s={scene:num(),take:num(),kept:ids[num()]};for(const k of numeric)s[k]=num();for(const k of counts)s[k]=num();for(const k of bools)s[k]=Boolean(num());s.difficulty=num()?'story':'standard';s.hiding=untoken(str());s.caughtReason=untoken(str())||'';s.flags={};let n=num();for(let k=0;k<n;k++){const id=str();s.flags[id]=Boolean(num());}s.notes=[];n=num();for(let k=0;k<n;k++)s.notes.push(str());const h=s.hunter={};for(const k of hn)h[k]=num();h.mode=str();h.seenHide=untoken(str());h.routeIndex=num();h.pathIndex=num();h.path=[];n=num();for(let k=0;k<n;k++)h.path.push([num(),num()]);const extra={exitOpen:Boolean(num()),mark:marks[num()],canSeePlayer:Boolean(num()),nextHint:num(),target:untoken(str()),validCheckpoint:Boolean(num())};assert.equal(i,t.length,'Native output protocol');return {ok,state:s,extra};}
const cases=[],coverage={};
function add(s,action='inspect',args=[],group='matrix'){
 let r,expected;
 if(action==='inspect')expected=s;
 else if(action==='move')expected=rules.move(data,s,...args);
 else if(action==='step')expected=rules.step(data,s,{moveX:args[0],moveZ:args[1],sprint:Boolean(args[2])},args[3]);
 else if(action==='retry')expected=rules.retry(data,s);
 else if(action==='light')r=rules.toggleLight(data,s);
 else if(action==='crouch')r=rules.crouch(data,s,args[0]===-1?undefined:Boolean(args[0]));
 else if(action==='keep')r=rules.keep(data,s,ids[args[0]]);
 else if(action==='solve')r=rules.solve(data,s,args[0],args.slice(2));
 else r=rules[action](data,s,...args);
 expected=r?.state||expected||s;
 cases.push({line:[action,...encode(s),...args].join(' '),expected:structuredClone(expected),ok:r?r.ok:true,group});coverage[group]=(coverage[group]||0)+1;return expected;
}
for(let scene=0;scene<3;scene++)for(let take=0;take<data.scenes[scene].takeCount;take++)for(let held=0;held<ids.length;held++){
 const a=data.scenes[scene],w=a.world;
 for(const [x,z] of [w.start,w.nearMark,w.farMark,[0,0],[w.halfWidth-1,7],[0,w.exitZ-.1]]){
  const s={...rules.makeState(data,scene),take,kept:ids[held],x,z};
  add(s);for(const t of [-1,0,1,2,3])add(s,'cut',[t]);for(let id=1;id<ids.length;id++)add(s,'keep',[id]);
  for(const delta of [[0,-30],[0,30],[12,0],[-12,0]])add(s,'move',delta);
  add(s,'jump');add(s,'crouch',[-1]);add(s,'light');
 }
}
for(let scene=0;scene<3;scene++){
 const a=data.scenes[scene];
 for(const station of a.stations)for(let take=0;take<a.takeCount;take++){
  const s={...rules.makeState(data,scene),take,x:station.position[0],z:station.position[1],y:station.minPlayerY||0};
  add(s,'interact',[station.id],'stations');
  if(station.kind!=='note')for(const values of [station.solution,station.solution.map(()=>0),[],[99,99,99]])add(s,'solve',[station.id,values.length,...values],'stations');
 }
 for(const on of [false,true]){
  let s=rules.makeState(data,scene,on?'story':'standard');s.hunter.wakeAt=0;s.flags=Object.fromEntries(a.exitFlags.map(f=>[f,true]));
  for(let i=0;i<260;i++)s=add(s,'step',[Math.sin(i*.11),Math.cos(i*.08),i%90<35?1:0,1/30],'simulation');
 }
 for(const spot of a.hidingSpots){
  let s=rules.makeState(data,scene);s.x=spot.position[0];s.z=spot.position[1];s=add(s,'interact',[spot.id],'hiding');
  for(let i=0;i<20;i++)s=add(s,'step',[0,0,0,.1],'hiding');s=add(s,'interact',['leave'],'hiding');
  s.hunter={...s.hunter,x:s.x,z:s.z-1,heading:Math.PI,mode:'chase',wakeAt:0};s.flags=Object.fromEntries(a.exitFlags.map(f=>[f,true]));s=add(s,'interact',[spot.id],'observed hiding');
  for(let i=0;i<100;i++)s=add(s,'step',[0,0,0,.1],'observed hiding');add(s,'retry',[],'recovery');
 }
 for(const o of a.obstacles){
  let s={...rules.makeState(data,scene),x:o.x,z:o.z};
  add(s,'crouch',[0],'collision');s.crouched=true;add(s,'crouch',[0],'collision');
  s={...s,y:o.height,grounded:true};add(s,'jump',[],'collision');for(let i=0;i<18;i++)s=add(s,'step',[0,0,0,1/30],'collision');
 }
}
// Full authored solution actions, using actual geometry. Hunter remains in its teaching grace during geometric route checks.
function route(s,x,z,group='campaign'){return add(s,'move',[x-s.x,z-s.z],group);}
function requireAt(s,x,z){assert.ok(Math.hypot(s.x-x,s.z-z)<.11,'Campaign path blocked at '+[s.scene,s.x,s.z]+' expected '+[x,z]);return s;}
let s=rules.makeState(data);s=route(s,5.3,10);s=route(s,5.3,8.4);s=add(s,'solve',['projection-breaker',3,0,1,1],'campaign');assert.equal(s.flags.power,true);s=route(s,0,8.4);s=route(s,0,4.8);s=add(s,'keep',[1],'campaign');assert.equal(s.kept,'bridge');s=route(s,0,6.6);s=add(s,'cut',[1],'campaign');s=route(s,0,-11.1);assert.equal(s.completed,true,'Cinema ending');
s=rules.makeState(data,1);s=route(s,-6.3,12);s=route(s,-6.3,11);s=add(s,'solve',['drain-controls',3,3,1,2],'campaign');s=route(s,-5.7,11);s=route(s,-5.7,8.2);s=add(s,'keep',[2],'campaign');assert.equal(s.kept,'lamp');s=route(s,-5.7,10.5);s=route(s,0,10.5);s=route(s,1.85,10.5);s=route(s,1.85,2.8);s=route(s,0,2.8);s=route(s,0,-10.5);s=add(s,'cut',[2],'campaign');s=route(s,0,-12.8);assert.equal(s.completed,true,'Ward ending');
s=rules.makeState(data,2);s=route(s,-6.8,14);s=route(s,-6.8,11.15);s=add(s,'jump',[],'campaign');for(let i=0;i<27;i++)s=add(s,'step',[0,-1,0,1/30],'campaign');s=add(s,'interact',['carrier-note'],'campaign');assert.ok(s.notes.includes('carrier-note'));s=route(s,-6.8,11.6);for(let i=0;i<20;i++)s=add(s,'step',[0,0,0,1/30],'campaign');s=route(s,0,11.6);s=add(s,'cut',[1],'campaign');s=route(s,6.9,11.6);s=route(s,6.9,13);s=add(s,'interact',['interval-note'],'campaign');s=route(s,6.9,9);s=add(s,'keep',[3],'campaign');assert.equal(s.kept,'reel');s=route(s,6.9,11.6);s=route(s,0,11.6);s.time+=2.6;s=add(s,'cut',[0],'campaign');s=route(s,2,11.6);s=route(s,2,3);s=route(s,0,3);s=route(s,0,-12.2);s.time+=2.6;s=add(s,'cut',[2],'campaign');s=route(s,-6.9,-12.2);s=add(s,'interact',['echo-note'],'campaign');s=route(s,0,-12.2);s=add(s,'solve',['transmitter',3,2,1,3],'campaign');assert.equal(s.kept,null);assert.equal(s.flags.reelLoaded,true);s=route(s,1.9,-12.05);s=add(s,'keep',[4],'rescue');assert.equal(s.kept,'mara');s=route(s,0,-12.2);s.time+=2.6;s=add(s,'cut',[0],'rescue');s=route(s,0,-14.8);assert.equal(s.completed,true,'Mara rescue ending');
// Tool reuse, reel consumption and safe rescue/checkpoint behavior.
s=rules.makeState(data,2);s.kept=null;s.x=-6.8;s.z=9.4;s.y=.7;add(s,'interact',['carrier-note'],'lantern tool');
s=rules.makeState(data,2);s.kept=null;s.take=1;s.x=-7.5;s.z=13.2;s=add(s,'keep',[2],'lantern tool');assert.equal(s.kept,'lamp');
s.take=0;s.x=-6.8;s.z=9.4;s.y=.7;s=add(s,'interact',['carrier-note'],'lantern tool');assert.ok(s.notes.includes('carrier-note'));s.kept='reel';add(s,'interact',['carrier-note'],'lantern tool');
for(const kept of [null,'mara']){
 s=rules.makeState(data,2);s.flags={aligned:true,reelLoaded:true};s.notes=['carrier-note','interval-note','echo-note'];s.kept=kept;s.take=2;s.x=1.9;s.z=-12.05;
 add(s,'inspect',[],'rescue');s.dead=true;s.deaths=2;s=add(s,'retry',[],'rescue recovery');assert.equal(s.kept,kept);assert.equal(s.flags.reelLoaded,true);
 if(kept){add(s,'keep',[4],'rescue protection');add(s,'keep',[1],'rescue protection');}
 s.take=1;s.x=6.9;s.z=9;add(s,'keep',[3],'reel consumed');
}
// The ward entry genuinely requires crouching; the raised carrier clue requires a jump.
s=rules.makeState(data,1);s=route(s,6.6,12,'duct');s=add(s,'move',[0,-3],'duct');assert.ok(s.z>11);s=add(s,'crouch',[1],'duct');s=route(s,6.6,10.4,'duct');requireAt(s,6.6,10.4);const stand=rules.crouch(data,s,false);assert.equal(stand.ok,false);add(s,'crouch',[0],'duct');s=route(s,6.6,7.2,'duct');s=add(s,'interact',['valve-note'],'duct');assert.ok(s.notes.includes('valve-note'));
s=rules.makeState(data,2);s=route(s,-6.8,14,'platform');s=route(s,-6.8,11.15,'platform');s=add(s,'jump',[],'platform');for(let i=0;i<27;i++)s=add(s,'step',[0,-1,0,1/30],'platform');assert.ok(s.y>=.69&&s.grounded);s=add(s,'interact',['carrier-note'],'platform');assert.ok(s.notes.includes('carrier-note'));
// A removed bridge must lead to gradual bank recovery, and blocked patrol routes must be skipped.
s=rules.makeState(data,2);s.take=1;s.hunter={...s.hunter,x:0,z:.2,mode:'patrol',wakeAt:0};for(let i=0;i<80;i++)s=add(s,'step',[0,0,0,.1],'bank recovery');assert.ok(s.hunter.z>=data.scenes[2].world.gapHalfLength);
await mkdir(path.join(root,'reports'),{recursive:true});
const compiled=spawnSync('clang++',['-std=c++20','-Wall','-Wextra','-Werror','-O2','tests/native-rules.cpp','-o','reports/native-rules'],{cwd:root,encoding:'utf8',timeout:120000});assert.equal(compiled.status,0,compiled.stderr);
const saveTests=spawnSync(path.join(root,'reports/native-rules'),['--selftest'],{encoding:'utf8',timeout:30000});assert.equal(saveTests.status,0,saveTests.stderr);const portableSaveFieldChecks=Number(saveTests.stdout.trim());assert.ok(portableSaveFieldChecks>20);
const inputFile=path.join(root,'reports/native-input.txt');await writeFile(inputFile,cases.map(c=>c.line).join('\n')+'\n');
const run=spawnSync(path.join(root,'reports/native-rules'),[inputFile],{encoding:'utf8',maxBuffer:32*1024*1024,timeout:60000});assert.equal(run.status,0,run.stderr);
const actual=run.stdout.trim().split('\n').map(decode);assert.equal(actual.length,cases.length);
function equal(a,b,label){if(typeof b==='number'){assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-8,label+': '+a+' != '+b);return;}if(Array.isArray(b)){assert.equal(a.length,b.length,label+' length');b.forEach((v,i)=>equal(a[i],v,label+'['+i+']'));return;}if(b&&typeof b==='object'){assert.deepEqual(Object.keys(a).sort(),Object.keys(b).sort(),label+' keys');for(const k of Object.keys(b))equal(a[k],b[k],label+'.'+k);return;}assert.equal(a,b,label);}
actual.forEach((a,i)=>{const c=cases[i],label='case '+i+' '+c.group+' '+c.line.split(' ')[0];assert.equal(a.ok,c.ok,label+' ok');equal(a.state,c.expected,label);for(const [key,val]of Object.entries({exitOpen:rules.exitOpen(data,c.expected),mark:rules.editingMark(data,c.expected),canSeePlayer:rules.canSeePlayer(data,c.expected),nextHint:rules.nextHint(data,c.expected),target:rules.nearbyTarget(data,c.expected)?.id||null}))assert.equal(a.extra[key],val,label+' '+key);});
const fingerprints={};for(const file of ['web/src/rules.mjs','web/data/puzzles.json','unreal/Cutaway/Source/Cutaway/PuzzleRules.h','unreal/Cutaway/Source/Cutaway/GeneratedPuzzles.h','tests/native-rules.cpp','scripts/verify-native.mjs'])fingerprints[file]=createHash('sha256').update(await readFile(path.join(root,file))).digest('hex');
await writeFile(path.join(root,'reports/native-verification.json'),JSON.stringify({schema:'cutaway-native-rules-verification-v2',passed:true,cases:cases.length,portableSaveFieldChecks,coverage,verifiedAt:new Date().toISOString(),fingerprints,scope:'Standalone C++ rescue simulation compared with browser rules: all three puzzles, lantern/lightbox dependency, consumed reel, Mara availability and final cut, rescue recovery and release protection, station grants/wrong-answer noise, collision, jump/platform, crouch/duct, sprint/stamina, hunter navigation/vision/hearing/hiding, cut stun and bank recovery. Checkpoint validation covers the native save fields. This is not an Unreal Engine compilation or packaged gameplay test.'},null,2)+'\n');
console.log(cases.length+' full-state native/browser comparisons and '+portableSaveFieldChecks+' native checkpoint checks passed. Unreal compilation remains unverified.');
