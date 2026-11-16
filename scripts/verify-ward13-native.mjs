import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import * as r from '../web/src/chapter/rules.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),raw=await readFile(path.join(root,'web/data/ward13.json')),d=JSON.parse(raw),q=JSON.stringify;
const numeric=['x','z','y','vy','stamina','time','stepClock','noise','returnX','returnZ'],bools=['grounded','crouched','flashlight','sprinting','exhausted','runReleased','dead','completed'],counts=['landings','jumps','actions','deaths'];
const actorFields=['x','z','y','heading','repath'],hunterFields=['targetX','targetZ','lastX','lastZ','lost','search','alert','suspicion','heardAt','stalled','hesitation'];
function actor(a,hunter=false){return [...actorFields.map(k=>a[k]??0),Number(Boolean(hunter?false:a.hidden)),Number(Boolean(hunter?false:a.crouched)),a.pathIndex||0,a.path.length,...a.path.flat()];}
function encode(s){const h=s.hunter,flags=Object.entries(s.flags).sort(([a],[b])=>a.localeCompare(b)),items=Object.entries(s.items),doors=Object.entries(s.doors);return [...numeric.map(k=>s[k]),...bools.map(k=>Number(s[k])),Number(s.difficulty==='story'),...counts.map(k=>s[k]),q(s.held||''),q(s.hiding||''),q(s.caughtReason||''),q(s.checkpoint),flags.length,...flags.flatMap(([id,v])=>[q(id),Number(v)]),...s.circuits.map(Number),s.notes.length,...s.notes.map(q),items.length,...items.flatMap(([id,p])=>[q(id),Number(Boolean(p)),...(p?[p.x,p.z,p.y]:[])]),doors.length,...doors.flatMap(([id,v])=>[q(id),Number(v.target),v.amount]),s.sound.x,s.sound.z,s.sound.y,s.sound.level,s.sound.at,...actor(h,true),q(h.mode),q(h.seenHide||''),h.route,...hunterFields.map(k=>h[k]),Number(Boolean(s.mara)),...(s.mara?actor(s.mara):[])];}
function decode(line){const t=line.match(/"(?:[^"\\]|\\.)*"|\S+/g);let i=0;const num=()=>Number(t[i++]),str=()=>JSON.parse(t[i++]);const ok=Boolean(num()),kind=str(),s={schema:d.schema};for(const k of numeric)s[k]=num();for(const k of bools)s[k]=Boolean(num());s.difficulty=num()?'story':'standard';for(const k of counts)s[k]=num();s.held=str()||null;s.hiding=str()||null;s.caughtReason=str();s.checkpoint=str();s.flags={};let n=num();for(let j=0;j<n;j++){const id=str();s.flags[id]=Boolean(num());}s.circuits=[Boolean(num()),Boolean(num()),Boolean(num())];n=num();s.notes=[];for(let j=0;j<n;j++)s.notes.push(str());s.items={};n=num();for(let j=0;j<n;j++){const id=str(),present=num();s.items[id]=present?{x:num(),z:num(),y:num()}:null;}s.doors={};n=num();for(let j=0;j<n;j++){const id=str();s.doors[id]={target:Boolean(num()),amount:num()};}s.sound={x:num(),z:num(),y:num(),level:num(),at:num()};
 const getActor=hunter=>{const a={};for(const k of actorFields)a[k]=num();const hidden=Boolean(num()),crouched=Boolean(num());if(!hunter){a.hidden=hidden;a.crouched=crouched;}a.pathIndex=num();a.path=[];const count=num();for(let j=0;j<count;j++)a.path.push([num(),num()]);return a;};
 const h=s.hunter=getActor(true);h.mode=str();h.seenHide=str()||null;h.route=num();for(const k of hunterFields)h[k]=num();s.mara=num()?getActor(false):null;const extra={sees:Boolean(num()),hears:Boolean(num()),exit:Boolean(num()),valid:Boolean(num()),target:str()||null,objective:str()};assert.equal(i,t.length,'Native protocol length');return {ok,kind,state:s,extra};
}
const canonical=s=>{const n=r.clone(s);if(n.mara)n.mara.crouched=Boolean(n.mara.crouched);return n;},cases=[],coverage={};
function add(s,action='inspect',args=[],group='geometry'){
 let result,expected=s;
 if(action==='step')expected=r.step(d,s,{moveX:args[0],moveZ:args[1],sprint:Boolean(args[2])},args[3]);
 else if(action==='retry')expected=r.retry(d,s);
 else if(action==='interact')result=r.interact(d,s,args[0],args[1]);
 else if(action==='circuits')result=r.setCircuits(d,s,args.map(Boolean));
 else if(action==='splice')result=r.splice(d,s,args);
 else if(action==='drop')result=r.drop(d,s,args[0]);
 else if(action==='throw')result=r.throwBottle(d,s,args[0]);
 else if(action==='crouch')result=r.toggleCrouch(d,s);
 else if(action==='light')result=r.toggleLight(d,s);
 else if(action==='jump')result=r.jump(d,s);
 else if(action==='save'){const n=r.load(d,r.serialize(d,s));result={ok:Boolean(n),state:n||s};}
 if(result?.state)expected=result.state;
 const encodedArgs=action==='interact'?[q(args[0]),args[1]??0]:action==='splice'?[args.length,...args]:args;
 const yaw=['interact','drop','throw'].includes(action)?args.at(-1)||0:0;
 const extra={sees:r.seesPlayer(d,expected),hears:r.heardNoise(d,expected),exit:r.atExit(d,expected),valid:Boolean(r.load(d,r.serialize(d,expected))),target:r.nearbyTarget(d,expected,yaw)?.id||null,objective:r.objective(d,expected).id};
 cases.push({line:[action,...encode(s),...encodedArgs].join(' '),expected:canonical(expected),ok:result?result.ok:true,kind:result?.kind||'inspect',extra,group});coverage[group]=(coverage[group]||0)+1;return expected;
}
function pose(s,x,z){const n=r.clone(s);n.x=x;n.z=z;n.y=r.floorAt(d,x,z);n.grounded=true;n.vy=0;return n;}
function use(s,id,group='physical rescue'){const n=add(s,'interact',[id,0],group);assert.ok(n!==s||id==='mara','Fixture action '+id);return n;}
function ticks(s,seconds,input={},group='pursuer simulation'){for(let i=0;i<Math.ceil(seconds/.1)&&!s.dead&&!s.completed;i++){const a=typeof input==='function'?input(s):input;s=add(s,'step',[a.moveX||0,a.moveZ||0,Number(Boolean(a.sprint)),.1],group);}return s;}

for(const room of d.rooms){const b=room.bounds;for(const [x,z] of [[(b[0]+b[1])/2,(b[2]+b[3])/2],[b[0]+.45,b[2]+.45],[b[1]-.45,b[3]-.45]])for(const crouched of [false,true]){let s=pose(r.makeState(d,'story'),x,z);s.crouched=crouched;add(s);for(const v of [[1,0],[0,1],[-1,0],[0,-1],[1,1]])add(s,'step',[...v,1,.1]);add(s,'jump');add(s,'crouch');add(s,'light');}}
for(const a of d.walls){const s=pose(r.makeState(d,'story'),a.x,a.z);add(s,'inspect',[],'solid volumes');for(const delta of [[1,0],[0,1],[-1,0],[0,-1]])add(s,'step',[...delta,0,.1],'solid volumes');}
for(let i=0;i<d.stairs.steps;i++){const z=5+(i+.5)*.4,s=pose(r.makeState(d,'story'),-3,z);for(const dz of [-1,1])add(s,'step',[0,dz,0,.1],'stairs');}

let s=r.makeState(d,'story');s=use(pose(s,-6.3,14.1),'bar');s=use(pose(s,-3,12.2),'recovery-door');s=ticks(s,.5,{},'moving doors');s=use(pose(s,2.15,7.25),'supply-door');s=ticks(s,.5,{},'moving doors');s=use(pose(s,7.1,8.1),'cabinet');s=use(s,'fuse');s=use(pose(s,0,4.5),'power');const power=r.clone(s);
let relay=r.clone(power);relay.flags.fuseInstalled=false;relay.held='fuse';relay.hunter.x=0;relay.hunter.z=3.9;relay.hunter.mode='chase';relay.hunter.hesitation=0;
relay=use(relay,'power','first fuse reaction');relay=add(relay,'circuits',[1,0,1],'first fuse reaction');
relay=ticks(relay,.8,{moveZ:-1,sprint:true},'first fuse reaction');relay=ticks(relay,1,{moveX:-1,sprint:true},'first fuse reaction');assert.ok(!relay.dead&&relay.x<-3);
const relayRemaining=relay.hunter.hesitation;relay=use(pose(relay,0,4.5),'power','first fuse reaction');assert.equal(relay.hunter.hesitation,relayRemaining);
relay=add(relay,'circuits',[1,1,1],'first fuse reaction');assert.equal(relay.hunter.hesitation,relayRemaining);relay=add(relay,'circuits',[1,0,1],'first fuse reaction');assert.equal(relay.hunter.hesitation,relayRemaining);
relay=ticks(pose(relay,-7,1),1,{},'first fuse reaction');assert.equal(relay.hunter.hesitation,0);relay=use(pose(relay,0,4.5),'power','first fuse reaction');assert.equal(relay.hunter.hesitation,0);add(relay,'save',[],'first fuse reaction');
for(let mask=0;mask<8;mask++){const a=[0,1,2].map(i=>Number(Boolean(mask&(1<<i))));const n=add(power,'circuits',a,'all circuits');add(n,'save',[],'validated circuits');}
s=add(s,'circuits',[1,0,1],'physical rescue');s=ticks(s,.5,{},'moving doors');s=use(pose(s,-7,1.2),'cutters');s=use(pose(s,-9.6,1.9),'mute');s=use(pose(s,.4,-6.45),'ward-door');s=ticks(s,.5,{},'moving doors');s=use(pose(s,4.65,-7.45),'mara');const rescued=r.clone(s);
for(const held of [null,'bar','cutters','bottle']){const n=pose(r.clone(rescued),3.3,0);if(held!==n.held){if(n.held)n.items[n.held]={x:3.1,z:.2,y:.12};n.held=held;if(held)n.items[held]=null;}add(n,'drop',[.35],'world tool ownership');add(n,'save',[],'save ownership');}
add(pose(rescued,5.8,1),'splice',[0,1,2],'missing film shot');s=use(pose(s,7.6,-1.6),'evacuate');s=pose(s,5.8,1);for(const order of [[],[2,0,1],[0,0,1],[1,2,0],[0,1,2]])add(s,'splice',order,'film ordering');s=add(s,'splice',[0,1,2],'physical rescue');s=ticks(s,.5,{},'moving doors');add(s,'save',[],'restored checkpoint');s=pose(s,0,-16.8);s=ticks(s,22,{},'companion and complete ending');assert.equal(s.completed,true);

for(const story of [true,false])for(const position of [[0,3.1],[0,-6.45],[-7,1.9],[-8.8,-7.87],[7.6,-1.6]]){let a=pose(r.makeState(d,story?'story':'standard'),...position);a.flags={...power.flags};a.items=r.clone(power).items;a.doors=r.clone(power).doors;a.flags.sterilePowered=true;a.flags.alarmMuted=true;a.circuits=[true,false,false];a.doors['sterile-door']={target:true,amount:1};a=ticks(a,8,n=>({moveX:Math.cos(n.time*.6)*.4,moveZ:Math.sin(n.time*.6)*.4,sprint:n.time%3<1}),'sight hearing and pursuit');if(a.dead)add(a,'retry',[],'capture recovery');}
for(const observed of [false,true]){let a=pose(r.makeState(d),-8.8,-7.87);a.hunter={...a.hunter,x:observed?-8.8:-5,z:observed?-6.4:-6.7,y:0,heading:observed?0:-Math.PI/2};a=use(a,'linen-hide','hiding and memory');a=ticks(a,7,{},'hiding and memory');if(!a.dead)use(a,'leave','hiding and memory');else add(a,'retry',[],'capture recovery');}
let a=pose(r.makeState(d),-3.4,13.2);a=ticks(a,23,n=>({moveX:Math.cos(n.time*3.5),moveZ:Math.sin(n.time*3.5),sprint:true}),'exhaustion latch');assert.equal(a.exhausted,true);a=add(a,'step',[0,0,0,.1],'full recovery');add(a,'step',[1,0,1,.1],'full recovery');
for(const x of [-7,3.8]){let a=pose(x<0?power:rescued,x,-1.9);a=ticks(a,.4,{moveZ:-1},'low service passages');a=add(a,'crouch',[],'low service passages');a=ticks(a,.8,{moveZ:-1},'low service passages');add(a,'crouch',[],'low service passages');}
let bottle=pose(r.makeState(d),0,-12);bottle.held='bottle';bottle.items.bottle=null;add(bottle,'throw',[0],'glass landing');
const blocked=pose(r.makeState(d,'story'),-.99,-8.3);blocked.stamina=45;ticks(blocked,3,{moveX:-1,sprint:true},'blocked sprint');
const sliding=pose(r.makeState(d,'story'),-.8,11.34);sliding.stamina=70;const rested=ticks(sliding,3,{moveX:-.010362,moveZ:-1,sprint:true},'slow wall slide');assert.equal(rested.sprinting,false);assert.equal(rested.stamina,100);
const companionPrompt=pose(rescued,7.62,-1.62);companionPrompt.mara.x=6.84;companionPrompt.mara.z=-1.94;add(companionPrompt,'inspect',[],'companion and clue priority');
let reaction=ticks(rescued,3,{},'first rescue reaction');assert.equal(reaction.hunter.hesitation,0);reaction=use(reaction,'mara','first rescue reaction');assert.equal(reaction.hunter.hesitation,0);reaction=use(pose(reaction,7.6,-1.6),'evacuate','announcement reaction');reaction=pose(reaction,5.8,1);const failed=add(reaction,'splice',[2,0,1],'announcement reaction');assert.equal(failed.hunter.hesitation,0);reaction=add(reaction,'splice',[0,1,2],'announcement reaction');reaction=ticks(reaction,.6,{},'announcement reaction');const remaining=reaction.hunter.hesitation;reaction=add(reaction,'splice',[0,1,2],'announcement reaction');assert.equal(reaction.hunter.hesitation,remaining);reaction=ticks(reaction,3,{},'announcement reaction');assert.equal(reaction.hunter.hesitation,0);
for(const mutate of [n=>{n.items.fuse={x:0,z:4.5,y:.2};},n=>{n.notes.push('invented');},n=>{n.flags.freed=true;},n=>{n.completed=true;},n=>{n.checkpoint='discharge';},n=>{n.stamina=101;}]){const a=r.clone(power);mutate(a);add(a,'save',[],'corrupt saves');}

await mkdir(path.join(root,'reports'),{recursive:true});
const binary=path.join(root,'reports/ward13-native-rules'),compiled=spawnSync('clang++',['-std=c++20','-Wall','-Wextra','-Werror','-O2','tests/ward13-native.cpp','-o',binary],{cwd:root,encoding:'utf8',timeout:120000});assert.equal(compiled.status,0,compiled.stderr);
const self=spawnSync(binary,['--selftest'],{encoding:'utf8',timeout:30000});assert.equal(self.status,0,self.stderr);const saveChecks=Number(self.stdout.trim());assert.ok(saveChecks>60);
const input=path.join(root,'reports/ward13-native-input.txt');await writeFile(input,cases.map(a=>a.line).join('\n')+'\n');
const run=spawnSync(binary,[input],{encoding:'utf8',maxBuffer:96*1024*1024,timeout:120000});assert.equal(run.status,0,run.stderr);const actual=run.stdout.trim().split('\n').map(decode);assert.equal(actual.length,cases.length);
function equal(a,b,label){if(typeof b==='number'){assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-7,label+': '+a+' != '+b);return;}if(Array.isArray(b)){assert.equal(a.length,b.length,label+' length');b.forEach((v,i)=>equal(a[i],v,label+'['+i+']'));return;}if(b&&typeof b==='object'){assert.deepEqual(Object.keys(a).sort(),Object.keys(b).sort(),label+' keys');for(const k of Object.keys(b))equal(a[k],b[k],label+'.'+k);return;}assert.equal(a,b,label);}
actual.forEach((a,i)=>{const c=cases[i],label='case '+i+' '+c.group+' '+c.line.split(' ')[0];assert.equal(a.ok,c.ok,label+' success');assert.equal(a.kind,c.kind,label+' result');equal(a.state,c.expected,label);equal(a.extra,c.extra,label+' observations');});
const fingerprints={};for(const file of ['web/src/chapter/rules.mjs','web/data/ward13.json','unreal/Cutaway/Source/Cutaway/Ward13Rules.h','unreal/Cutaway/Source/Cutaway/GeneratedWard13.h','tests/ward13-native.cpp','scripts/verify-ward13-native.mjs'])fingerprints[file]=createHash('sha256').update(await readFile(path.join(root,file))).digest('hex');
await writeFile(path.join(root,'reports/ward13-native-verification.json'),JSON.stringify({schema:'cutaway-ward13-native-proof-v1',passed:true,cases:cases.length,saveChecks,coverage,fingerprints,createdUTC:new Date().toISOString(),scope:'Portable C++ full-state comparisons with browser physical rules. This report does not establish Unreal compilation, rendered gameplay, a packaged build or physical Android performance.'},null,2)+'\n');
console.log(cases.length+' complete native/browser state comparisons and '+saveChecks+' native save checks passed.');
