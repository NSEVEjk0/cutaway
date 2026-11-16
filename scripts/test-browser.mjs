import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir,stat,cp} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const reports=path.join(root,'reports'),live=process.argv.includes('--live'),record=process.argv.includes('--record');
const phase=process.argv.find(arg=>arg.startsWith('--phase='))?.split('=')[1]||'all';
const phases=['cinema','ward','tower','recovery','devices'],includes=name=>phase==='all'||phase===name||(phase==='smoke'&&name==='devices');
assert.ok(phase==='all'||phase==='smoke'||phases.includes(phase),'Unknown browser test phase');
const prefix=live?'live':'browser';
let checkpointStorage,priorRun,rescueStorage;
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.zip':'application/zip','.mp4':'video/mp4'};
let baseURL=process.env.CUTAWAY_BASE_URL||'https://cutaway-lab.vercel.app',server,browser,testedBuild,activePage;
const checks=[],timeline=[];
let recordedAt=0;
await mkdir(reports,{recursive:true});
function passed(name,details={}){checks.push({name,passed:true,...details});console.log('PASS '+name);}
function marker(id){if(record)timeline.push({id,seconds:(Date.now()-recordedAt)/1000});}
const snapshot=page=>page.evaluate(()=>window.__cutaway.snapshot());
async function waitState(page,predicate,arg,timeout=45000){
 await page.waitForFunction(({source,arg})=>window.__cutaway&&Function('state','arg','return ('+source+')(state,arg)')(window.__cutaway.snapshot(),arg),{source:predicate.toString(),arg},{timeout});
}
async function ready(page,url=baseURL){
 activePage=page;
 await page.goto(url.replace(/\/$/,'')+'/?qa=1',{waitUntil:'networkidle',timeout:60000});
 await waitState(page,s=>s.frames>2&&s.graphics.triangles>1000);
}
async function travel(page,axis,target){
 const before=await snapshot(page);if(Math.abs(before[axis]-target)<.13)return;
 const positive=target>before[axis],key=axis==='x'?(positive?'KeyD':'KeyA'):(positive?'KeyS':'KeyW');
 await page.keyboard.down(key);
 try{await waitState(page,(s,a)=>s.dead||s.completed||(a.positive?s[a.axis]>=a.target:s[a.axis]<=a.target),{axis,target,positive});}
 finally{await page.keyboard.up(key);}
 const after=await snapshot(page);assert.equal(after.dead,false,'Captured during travel to '+axis+'='+target);assert.equal(after.mode==='play'||after.completed,true);
 await page.waitForTimeout(110);
}
async function go(page,x,z){await travel(page,'x',x);await travel(page,'z',z);}
async function take(page,index){
 await waitState(page,s=>s.time-s.lastCutAt>=2.55);
 await page.getByRole('button',{name:'Cut to Take '+['A','B','C'][index],exact:true}).click();
 await waitState(page,(s,t)=>s.take===t,index);await page.waitForTimeout(340);
}
async function note(page,id){
 await waitState(page,(s,id)=>s.target?.id===id,id);
 await page.keyboard.press('KeyE');await waitState(page,s=>s.mode==='dialog');
 assert.equal((await snapshot(page)).notes.includes(id),true);
 await page.getByRole('button',{name:'Keep the clue',exact:true}).click();
}
async function anchor(page,id){await waitState(page,(s,id)=>s.target?.id===id,id);await page.keyboard.press('KeyE');await waitState(page,(s,id)=>s.kept===id,id);}
async function puzzle(page,id,values,sequence=false){
 await waitState(page,(s,id)=>s.target?.id===id,id);await page.keyboard.press('KeyE');await waitState(page,s=>s.mode==='dialog');
 const before=await snapshot(page);await page.waitForTimeout(300);const paused=await snapshot(page);
 assert.equal(paused.time,before.time,'Simulation pauses while setting a puzzle');
 if(id==='projection-breaker'){
  for(let i=0;i<values.length;i++)if(values[i]!==[1,0,0][i])await page.locator('[data-power="'+i+'"]').click();
 }else for(const value of values)await page.locator('[data-choice="'+value+'"]').click();
 await page.getByRole('button',{name:id==='projection-breaker'?'Restore power':id==='transmitter'?'Play the ending':'Run the sequence',exact:true}).click();
 if(id==='transmitter'){
  await page.getByRole('heading',{name:'Mara is still here.',exact:true}).waitFor();assert.equal(await page.locator('.film-playback article').count(),3);
  await waitState(page,s=>s.flags.reelLoaded&&s.mara?.visible);assert.equal((await snapshot(page)).kept,null);assert.equal((await snapshot(page)).exitOpen,false);
  rescueStorage=await page.context().storageState();await writeFile(path.join(reports,'browser-rescue-storage.json'),JSON.stringify({gameSha256:testedBuild.game.sha256,storage:rescueStorage},null,2)+'\n');
  await page.getByRole('button',{name:'Find Mara',exact:true}).click();
 }
 await waitState(page,s=>s.mode==='play');
}
async function shot(page,name){await page.screenshot({path:path.join(reports,name+'.png')});}
async function bodyFits(page){return page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);}
async function tapTargets(page,ids){
 const results=await page.evaluate(ids=>ids.map(id=>{
  const node=document.getElementById(id),r=node.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
   return {id,visible:r.width>0&&r.height>0,inside:r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,reachable:node===hit||node.contains(hit),blocker:hit&&!node.contains(hit)?{id:hit.id,class:hit.className}:undefined};
 }),ids);
 for(const result of results){assert.ok(result.visible&&result.inside&&result.reachable,'Touch target visible and reachable: '+JSON.stringify(result));}
}

try{
 if(!live){
  const dist=path.join(root,'dist');
  server=createServer(async(req,res)=>{
   try{
    const requested=new URL(req.url,'http://127.0.0.1').pathname.replace(/^\/embedded\/cutaway(?=\/)/,'');
    let file=path.resolve(dist,'.'+decodeURIComponent(requested));
    if(file!==dist&&!file.startsWith(dist+path.sep)){res.writeHead(403);res.end();return;}
    if((await stat(file)).isDirectory())file=path.join(file,'index.html');
    const content=await readFile(file);res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(content);
   }catch{res.writeHead(404);res.end('Not found');}
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(8097,'127.0.0.1',resolve);});baseURL='http://127.0.0.1:8097';
 }
 const hardware=process.env.CUTAWAY_GPU==='1';
 browser=await chromium.launch({headless:true,...(hardware?{executablePath:'/usr/bin/google-chrome'}:{}),args:['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required',...(hardware?['--use-angle=gl','--ignore-gpu-blocklist']:['--use-angle=swiftshader','--enable-unsafe-swiftshader'])]});
 if(['ward','tower','recovery'].includes(phase))priorRun=JSON.parse(await readFile(path.join(reports,prefix+'-phase-'+({ward:'cinema',tower:'ward',recovery:'tower'}[phase])+'.json'),'utf8'));
 const context=await browser.newContext({...((priorRun?.storage)?{storageState:priorRun.storage}:{}),viewport:record?{width:1920,height:1080}:{width:1440,height:900},deviceScaleFactor:1,...(record?{recordVideo:{dir:path.join(reports,'video'),size:{width:1920,height:1080}}}:{})});
 const page=await context.newPage(),errors=[],broken=[];recordedAt=Date.now();
 page.on('pageerror',error=>errors.push(error.message));page.on('response',res=>{if(res.status()>=400)broken.push({url:res.url(),status:res.status()});});
 await ready(page);testedBuild=await(await context.request.get(baseURL+'/build.json')).json();if(phase==='all'||phase==='cinema')await shot(page,'desktop-menu');
 if(priorRun){
  assert.equal(priorRun.passed,true);assert.equal(priorRun.baseURL,baseURL);
  assert.equal(priorRun.gameSha256,testedBuild.game.sha256,'Checkpoint evidence must match the tested build');
  assert.equal(priorRun.puzzlesSha256,testedBuild.puzzles.sha256);
 }
 if(live&&phase==='smoke'){
  const local=JSON.parse(await readFile(path.join(reports,'browser-verification.json'),'utf8'));
  assert.equal(local.passed,true);assert.equal(local.gameSha256,testedBuild.game.sha256);assert.equal(local.puzzlesSha256,testedBuild.puzzles.sha256);passed('deployed bundle and puzzles match the locally completed campaign');
 }
 let s=await snapshot(page);
 if(!includes('cinema')){await page.locator('[data-difficulty="story"]').click();await page.locator('#play-button').click();await waitState(page,s=>s.mode==='play');if(priorRun)assert.equal((await snapshot(page)).scene,({ward:1,tower:2,recovery:0})[phase]);}
 if(includes('cinema')){assert.ok(s.graphics.calls>10);passed('textured cinema renders in WebGL',{triangles:s.graphics.triangles,calls:s.graphics.calls,textures:s.graphics.textures});
 await page.getByRole('button',{name:/How to survive/}).click();assert.equal(await page.getByRole('dialog').isVisible(),true);
 await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>Boolean(document.activeElement.closest('#dialog'))),true);
 await page.getByRole('button',{name:'Got it',exact:true}).click();passed('instructions and modal keyboard focus');
 await page.locator('[data-difficulty="story"]').click();await page.locator('#play-button').click();await waitState(page,s=>s.mode==='play');marker('play-start');
 s=await snapshot(page);assert.equal(s.difficulty,'story');assert.equal(s.sound.started,true);assert.equal(s.sound.state,'running');
 await page.getByRole('button',{name:'Mute sound',exact:true}).click();assert.equal((await snapshot(page)).sound.muted,true);
 await page.getByRole('button',{name:'Turn sound on',exact:true}).click();assert.equal((await snapshot(page)).sound.muted,false);passed('story difficulty and sound controls');
 await page.keyboard.press('Space');await waitState(page,s=>s.y>.08);await waitState(page,s=>s.grounded&&s.y<.05);passed('Space jumps and lands instead of changing take');
 await page.keyboard.press('KeyC');assert.equal((await snapshot(page)).crouched,true);await page.keyboard.press('KeyC');
 await page.keyboard.press('KeyF');assert.equal((await snapshot(page)).flashlight,false);await page.keyboard.press('KeyF');passed('keyboard crouch and flashlight');
 // Compare actual speed over simulation time, independent of software-rendering FPS.
 let beforeRun=await snapshot(page);await page.keyboard.down('KeyW');await waitState(page,(s,t)=>s.time>=t+.22,beforeRun.time);let afterRun=await snapshot(page);
 const walkSpeed=(beforeRun.z-afterRun.z)/(afterRun.time-beforeRun.time);
 await page.keyboard.down('ShiftLeft');await waitState(page,s=>s.sprinting);beforeRun=await snapshot(page);await waitState(page,(s,t)=>s.time>=t+.22,beforeRun.time);afterRun=await snapshot(page);
 await page.keyboard.up('ShiftLeft');await page.keyboard.up('KeyW');
 const runSpeed=(beforeRun.z-afterRun.z)/(afterRun.time-beforeRun.time);assert.ok(runSpeed>walkSpeed*1.7);assert.ok(afterRun.stamina<100);
 await travel(page,'z',10);passed('holding Shift changes actual movement speed and drains stamina',{walkSpeed,runSpeed});
 await page.keyboard.press('KeyH');assert.match(await page.locator('#message').innerText(),/wiring diagram/i);assert.equal(await page.locator('#waypoint').isVisible(),true);
 await note(page,'cinema-safety');
 await go(page,-5.3,8.4);await note(page,'projection-poster');
 await page.keyboard.press('KeyJ');assert.equal(await page.locator('#dialog-content').innerText().then(t=>t.includes('6 UNITS')&&t.includes('Door release')),true);await page.getByRole('button',{name:'Close journal',exact:true}).click();passed('wiring diagram, direction cue and persistent journal');
 await go(page,5.3,8.4);await waitState(page,s=>s.target?.id==='projection-breaker');await page.keyboard.press('KeyE');
 await page.locator('[data-power="1"]').click();await page.locator('[data-power="2"]').click();assert.match(await page.locator('#power-load').innerText(),/9 \/ 6/);await shot(page,'puzzle-power-overload');await page.getByRole('button',{name:'Restore power',exact:true}).click();assert.equal((await snapshot(page)).flags.power,undefined);assert.equal(await page.locator('#puzzle-feedback').innerText().then(t=>t.length>5),true);
 await page.getByRole('button',{name:'Leave the controls',exact:true}).click();
 await puzzle(page,'projection-breaker',[0,1,1]);assert.equal((await snapshot(page)).flags.power,true);passed('overloaded circuit is rejected and balanced exit power works');
 await page.keyboard.press('KeyE');assert.equal((await snapshot(page)).mode,'play');assert.match(await page.locator('#message').innerText(),/Already working/);passed('restored mechanisms report success instead of reopening a puzzle');
 await go(page,0,6.6);await take(page,1);await page.keyboard.down('KeyW');await page.waitForTimeout(2800);await page.keyboard.up('KeyW');
 s=await snapshot(page);assert.ok(s.z>=1.65);assert.equal(s.completed,false);await shot(page,'desktop-missing-bridge');passed('missing bridge blocks unsafe crossing');
 await travel(page,'z',6.6);await take(page,0);await travel(page,'z',5.0);await anchor(page,'bridge');
 await page.keyboard.press('KeyX');assert.equal((await snapshot(page)).kept,null);await anchor(page,'bridge');await page.locator('#drop-button').click();assert.equal((await snapshot(page)).kept,null);await anchor(page,'bridge');passed('X and release button both release the kept object safely');
 await take(page,1);marker('bridge-kept');await shot(page,'desktop-cinema');
 await travel(page,'z',-10.9);assert.equal((await snapshot(page)).completed,true);passed('cinema puzzle completed through real input');
 await page.reload({waitUntil:'networkidle'});await page.locator('#play-button').click();await waitState(page,s=>s.scene===1&&s.mode==='play');passed('reload at the completed-level dialog resumes the next location');
 if(phase==='cinema')checkpointStorage=await context.storageState();
 }
 if(includes('ward')){
 marker('ward-start');
 await page.reload({waitUntil:'networkidle'});await page.locator('#play-button').click();await waitState(page,s=>s.scene===1&&s.mode==='play');passed('level progress resumes after reload');
 await page.keyboard.press('Escape');const pausedAt=(await snapshot(page)).time;await page.waitForTimeout(300);assert.equal((await snapshot(page)).time,pausedAt);
 await page.getByRole('button',{name:'Back to the set',exact:true}).click();passed('pause freezes pursuit and resumes');
 await go(page,6.6,12);await page.keyboard.down('KeyW');await page.waitForTimeout(1800);await page.keyboard.up('KeyW');assert.ok((await snapshot(page)).z>11.05,'Standing capsule cannot enter low duct');
 await page.keyboard.press('KeyC');await travel(page,'z',10.4);await page.keyboard.press('KeyC');assert.equal((await snapshot(page)).crouched,true,'Cannot stand under duct ceiling');
 await travel(page,'z',7.2);await note(page,'valve-note');await shot(page,'desktop-ward-duct');await travel(page,'z',12);await page.keyboard.press('KeyC');assert.equal((await snapshot(page)).crouched,false);passed('actual low service passage requires crouching and protects the head');
 await travel(page,'x',-6.3);await waitState(page,s=>s.target?.id==='drain-controls');await page.keyboard.press('KeyE');
 assert.equal(await page.locator('#dialog-primary').isDisabled(),true);
 await page.locator('[data-choice="1"]').click();assert.match(await page.locator('#puzzle-feedback').innerText(),/Water keeps coming in/);
 await page.locator('#puzzle-undo').click();assert.equal(await page.locator('#puzzle-undo').isDisabled(),true);
 await page.locator('[data-choice="2"]').click();await page.locator('[data-choice="1"]').click();await page.locator('[data-choice="3"]').click();await page.locator('#dialog-primary').click();
 assert.equal((await snapshot(page)).flags.drained,undefined);await shot(page,'puzzle-cabinet-wrong-order');
 await page.locator('#puzzle-reset').click();assert.equal(await page.locator('#dialog-primary').isDisabled(),true);
 await page.keyboard.type('312');assert.match(await page.locator('#cabinet-state').innerText(),/Cabinet unlocked/);await shot(page,'puzzle-cabinet-ready');await page.locator('#dialog-primary').click();
 assert.equal((await snapshot(page)).flags.drained,true);passed('cabinet has readable water feedback, rejects unsafe order, supports undo/reset and keyboard choices');
 await page.reload({waitUntil:'networkidle'});await page.locator('#play-button').click();await waitState(page,s=>s.mode==='play');assert.equal((await snapshot(page)).flags.drained,true);assert.ok((await snapshot(page)).notes.includes('valve-note'));passed('solved puzzle and journal survive checkpoint reload');
 await go(page,-5.7,8.2);await anchor(page,'lamp');marker('lamp-kept');await travel(page,'z',10.2);await travel(page,'x',0);await go(page,2,6);await travel(page,'z',3);await travel(page,'x',0);await travel(page,'z',-10.5);await take(page,2);marker('lamp-night-take');await shot(page,'desktop-ward');await travel(page,'z',-12.7);assert.equal((await snapshot(page)).completed,true);passed('ward drain sequence, carried lamp and far-side cut complete level two');
 await page.getByRole('button',{name:'Next location',exact:true}).click();await waitState(page,s=>s.scene===2&&s.mode==='play');
 if(phase==='ward')checkpointStorage=await context.storageState();
 }
 if(includes('tower')){
 marker('tower-start');assert.equal((await snapshot(page)).kept,'lamp','The ward lantern arrives at the tower');
 await go(page,-6.8,11.25);assert.equal((await snapshot(page)).target?.id==='carrier-note',false);
 await page.keyboard.press('Space');await page.keyboard.down('KeyW');try{await waitState(page,s=>s.z<=9.65);}finally{await page.keyboard.up('KeyW');}
 await waitState(page,s=>s.grounded&&s.y>.55);await note(page,'carrier-note');marker('carrier-platform');await shot(page,'desktop-tower-platform');passed('tower clue requires jumping onto a real raised platform');
 await travel(page,'z',11.6);await travel(page,'x',0);await take(page,1);await go(page,6.9,13);await note(page,'interval-note');await travel(page,'z',9);await anchor(page,'reel');marker('reel-kept');await travel(page,'z',11.6);await travel(page,'x',0);await take(page,0);
 await go(page,2.2,6.3);await travel(page,'z',3.5);await travel(page,'x',0);await travel(page,'z',-12.2);await take(page,2);marker('reel-night-take');await travel(page,'x',-6.9);await note(page,'echo-note');await travel(page,'x',0);await puzzle(page,'transmitter',[2,1,3]);marker('transmitter');
 await page.keyboard.down('ShiftLeft');await travel(page,'x',1.9);await page.keyboard.up('ShiftLeft');await anchor(page,'mara');await waitState(page,s=>s.mara?.following);passed('the restored reel stays in the projector and a visible Mara can be kept');
 await take(page,0);assert.equal(await page.locator('#drop-button').isDisabled(),true);await page.keyboard.press('KeyX');assert.equal((await snapshot(page)).kept,'mara');passed('the last cut preserves Mara and refuses to release her in A');
 await page.keyboard.down('ShiftLeft');await travel(page,'x',0);await travel(page,'z',-14.7);await page.keyboard.up('ShiftLeft');s=await snapshot(page);assert.equal(s.mode,'end');assert.equal(s.completed,true);assert.equal(s.progress.finished,true);assert.equal(s.kept,'mara');assert.equal(s.take,0);assert.equal(s.mara.visible,true);assert.match(await page.locator('#ending').innerText(),/Mara/);await shot(page,'desktop-ending');marker('ending');if(record)await page.waitForTimeout(4500);passed('three film fragments and the final Mara rescue complete the campaign');
 await page.reload({waitUntil:'networkidle'});await page.locator('#play-button').click();await waitState(page,s=>s.scene===0&&s.mode==='play');assert.equal((await snapshot(page)).flags.power,undefined);passed('finished progress survives reload and replay resets campaign');
 if(phase==='tower')checkpointStorage=await context.storageState();
 }
 if(includes('recovery')){
 // Test a real capture and recovery, using the same controls and no state setter.
 await travel(page,'z',8.4);await travel(page,'x',5.3);await puzzle(page,'projection-breaker',[0,1,1]);await go(page,0,5);await anchor(page,'bridge');await take(page,1);await travel(page,'z',-8);
 await page.mouse.move(720,350);await page.mouse.down();await page.mouse.move(1100,350,{steps:6});await page.mouse.up();
 marker('hunter-approach');
 await waitState(page,s=>s.hunter.mode==='chase'||s.dead,undefined,180000);marker('hunter-chase');await shot(page,'desktop-hunter');
 await waitState(page,s=>s.dead,undefined,90000);marker('caught');assert.equal(await page.getByRole('button',{name:'Try the checkpoint',exact:true}).isVisible(),true);await shot(page,'desktop-caught');
 await page.getByRole('button',{name:'Try the checkpoint',exact:true}).click();s=await snapshot(page);assert.equal(s.dead,false);assert.equal(s.flags.power,true);assert.ok(s.deaths>=1);passed('active hunter can capture and checkpoint retry keeps solved work');
 await go(page,-6.4,10.2);await waitState(page,s=>s.target?.type==='hide');await page.keyboard.press('KeyE');assert.ok((await snapshot(page)).hiding);await page.keyboard.press('KeyW');assert.equal((await snapshot(page)).hiding,'cinema-rear-hide');await page.keyboard.press('KeyE');assert.equal((await snapshot(page)).hiding,null);passed('wardrobe interaction enters and leaves hiding');
 await page.keyboard.press('Escape');await page.getByRole('button',{name:'Restart this level',exact:true}).click();assert.equal((await snapshot(page)).flags.power,undefined);passed('level restart clears puzzle state');
 await page.keyboard.press('Escape');
 await page.locator('#brightness-slider').fill('1.3');assert.equal((await snapshot(page)).brightness,1.3);
 const previousMotion=(await snapshot(page)).reducedMotion;await page.locator('#motion-setting').click();assert.equal((await snapshot(page)).reducedMotion,!previousMotion);
 await page.locator('#pause-help').click();assert.match(await page.locator('#dialog-content').innerText(),/hold to run/);await page.locator('#dialog-primary').click();
 await page.keyboard.press('Escape');await page.locator('#return-title').click();assert.equal((await snapshot(page)).mode,'menu');
 await page.locator('#new-game-button').click();s=await snapshot(page);assert.equal(s.scene,0);assert.equal(s.flags.power,undefined);passed('brightness, reduced motion, pause help, return to title and new game work');
 }
 assert.deepEqual(errors,[],'No uncaught browser errors');assert.deepEqual(broken,[],'No broken playable assets');passed('desktop campaign has no browser errors or broken assets');
 if(includes('devices')){
 // Install metadata and actual offline reload, including the game bundle.
 const manifest=await(await context.request.get(baseURL+'/manifest.webmanifest')).json();assert.equal(manifest.display,'standalone');assert.equal(manifest.icons.length,2);
 await page.evaluate(async()=>{await navigator.serviceWorker.ready;if(!navigator.serviceWorker.controller)await new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}));});
 await context.setOffline(true);await page.reload({waitUntil:'load'});await waitState(page,s=>s.frames>2);await page.locator('#play-button').click();await waitState(page,s=>s.mode==='play');assert.ok((await snapshot(page)).graphics.triangles>1000);await context.setOffline(false);passed('install metadata and offline game reload after caching');
 }
 await context.close();
 if(record){await cp(await page.video().path(),path.join(reports,'browser-playthrough-'+phase+'.webm'));await writeFile(path.join(reports,'video-timeline-'+phase+'.json'),JSON.stringify({schema:'cutaway-browser-video-v2',source:'browser-playthrough-'+phase+'.webm',engine:'browser prototype',gameSha256:testedBuild.game.sha256,timeline},null,2)+'\n');}
 if(includes('devices')){
 const mobile=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true});
 const phone=await mobile.newPage(),phoneErrors=[];phone.on('pageerror',e=>phoneErrors.push(e.message));await ready(phone);await shot(phone,'mobile-menu');assert.equal(await bodyFits(phone),true);
 await phone.locator('[data-difficulty="story"]').tap();await phone.locator('#play-button').tap();await waitState(phone,s=>s.mode==='play');
 await phone.locator('#interact-button').tap();await waitState(phone,s=>s.mode==='dialog');assert.ok((await snapshot(phone)).notes.includes('cinema-safety'));await phone.getByRole('button',{name:'Keep the clue',exact:true}).tap();passed('touch interaction reads a clue');
 const joystick=await phone.locator('#joystick').boundingBox();assert.ok(joystick?.width>60);
 const cdp=await mobile.newCDPSession(phone),point={id:11,x:joystick.x+joystick.width/2,y:joystick.y+joystick.height/2},forward={...point,y:point.y-joystick.height*.34};
 const touch=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
 async function secondFinger(id,held=[forward]){
  const b=await phone.locator('#'+id).boundingBox(),tap={id:12,x:b.x+b.width/2,y:b.y+b.height/2};
  await touch('touchStart',[...held,tap]);
  // CDP touchEnd names the changed (lifted) finger, not the remaining finger.
  await touch('touchEnd',[tap]);
 }
 await touch('touchStart',[point]);await touch('touchMove',[forward]);
 let a=await snapshot(phone);await waitState(phone,(s,t)=>s.time>=t+.22,a.time);let b=await snapshot(phone);
 const walkSpeed=(a.z-b.z)/(b.time-a.time);assert.ok(walkSpeed>2.4&&walkSpeed<2.7);assert.equal(b.sprinting,false);
 await secondFinger('sprint-button');await waitState(phone,s=>s.sprinting);
 a=await snapshot(phone);await waitState(phone,(s,t)=>s.time>=t+.22,a.time);b=await snapshot(phone);
 const runSpeed=(a.z-b.z)/(b.time-a.time);assert.ok(runSpeed>walkSpeed*1.7);assert.ok(b.stamina<a.stamina);assert.equal(b.controls.moveY>0,true);
 passed('second-finger RUN works while joystick stays held; actual speed and stamina verified',{walkSpeed,runSpeed});
 const jumps=b.jumps;await secondFinger('jump-button');await waitState(phone,s=>s.y>.08);assert.equal((await snapshot(phone)).jumps,jumps+1);
 const light=(await snapshot(phone)).flashlight;await secondFinger('flashlight-button');assert.equal((await snapshot(phone)).flashlight,!light);
 await secondFinger('sprint-button');await waitState(phone,s=>!s.sprinting);
 await secondFinger('crouch-button');assert.equal((await snapshot(phone)).crouched,true);
 await secondFinger('sprint-button');await waitState(phone,s=>s.sprinting&&!s.crouched);passed('jump, flashlight, crouch and run-from-crouch respond while moving');
 await touch('touchCancel',[]);await waitState(phone,s=>s.grounded);
 a=await snapshot(phone);await phone.waitForTimeout(300);b=await snapshot(phone);assert.equal(b.z,a.z);assert.equal(b.controls.moveY,0);passed('touch cancellation clears movement without drift');
 await phone.locator('#sprint-button').tap();assert.equal((await snapshot(phone)).controls.run,false);
 // Look with a second finger while the joystick continues moving.
 await touch('touchStart',[point]);await touch('touchMove',[forward]);const yaw=(await snapshot(phone)).yaw;
 const look={id:13,x:290,y:365};await touch('touchStart',[forward,look]);await touch('touchMove',[forward,{...look,x:245}]);await touch('touchEnd',[{...look,x:245}]);
 assert.ok(Math.abs((await snapshot(phone)).yaw-yaw)>.1);assert.ok((await snapshot(phone)).controls.moveY>.9);await touch('touchEnd',[]);passed('second-finger camera look preserves joystick movement');
 // Pause while moving must stop the joystick and any selected run mode.
 await touch('touchStart',[point]);await touch('touchMove',[forward]);await secondFinger('pause-button');await touch('touchEnd',[]);
 const paused=(await snapshot(phone)).time;await phone.waitForTimeout(250);assert.equal((await snapshot(phone)).time,paused);await phone.locator('#dialog-secondary').tap();
 await waitState(phone,s=>s.mode==='play');assert.equal((await snapshot(phone)).controls.moveY,0);assert.equal((await snapshot(phone)).controls.run,false);passed('mobile pause and restart clear all held controls');
 async function mobileTravel(axis,target){
  const from=await snapshot(phone);if(Math.abs(from[axis]-target)<.1)return;
  const positive=target>from[axis],move={...point,x:point.x+(axis==='x'?(positive?1:-1)*joystick.width*.34:0),y:point.y+(axis==='z'?(positive?1:-1)*joystick.height*.34:0)};
  await touch('touchStart',[point]);await touch('touchMove',[move]);
  try{await waitState(phone,(s,a)=>a.positive?s[a.axis]>=a.target:s[a.axis]<=a.target,{axis,target,positive});}finally{await touch('touchEnd',[]);}
 }
 await mobileTravel('z',8.4);await mobileTravel('x',-5.3);await phone.locator('#interact-button').tap();await waitState(phone,s=>s.mode==='dialog');await phone.locator('#dialog-primary').tap();
 await mobileTravel('x',5.3);await phone.locator('#interact-button').tap();await waitState(phone,s=>s.mode==='dialog');
  const circuits=()=>phone.locator('[data-power]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-pressed')));
  assert.deepEqual(await circuits(),['true','false','false'],'Opening a touch panel must not activate a circuit on release');
  for(const index of [0,1,2]){await phone.locator('[data-power="'+index+'"]').tap();assert.deepEqual(await circuits(),[['false','false','false'],['false','true','false'],['false','true','true']][index],'Each circuit responds once to its own tap');}
  await shot(phone,'mobile-power-panel');await phone.locator('#dialog-primary').tap();await waitState(phone,s=>s.mode==='play');assert.equal((await snapshot(phone)).flags.power,true);passed('phone can reach clues and solve the new power panel through touch alone, without opening ghost taps');
 await mobileTravel('x',0);await mobileTravel('z',5);await waitState(phone,s=>s.target?.id==='bridge');await phone.locator('#interact-button').tap();await waitState(phone,s=>s.kept==='bridge');await phone.getByRole('button',{name:'Cut to Take B',exact:true}).tap();await waitState(phone,s=>s.take===1);await phone.waitForTimeout(350);assert.equal((await snapshot(phone)).kept,'bridge');
 await tapTargets(phone,['joystick','sprint-button','jump-button','crouch-button','flashlight-button','cut-button','hint-button','pause-button','journal-button','drop-button']);await shot(phone,'mobile-playing');passed('touch anchor and take controls preserve the bridge, with reachable phone buttons');
 assert.equal(await bodyFits(phone),true);assert.deepEqual(phoneErrors,[]);passed('phone layout has no overflow or browser errors');
 await phone.setViewportSize({width:844,height:390});await phone.waitForTimeout(350);assert.equal(await bodyFits(phone),true);await tapTargets(phone,['joystick','sprint-button','jump-button','crouch-button','flashlight-button','cut-button','hint-button','pause-button','journal-button','drop-button']);await shot(phone,'mobile-landscape');passed('phone landscape buttons are on screen and unobstructed');await mobile.close();
 const tablet=await browser.newContext({viewport:{width:1024,height:768},deviceScaleFactor:1,hasTouch:true,isMobile:true}),tab=await tablet.newPage();await ready(tab);await tab.locator('#play-button').tap();await waitState(tab,s=>s.mode==='play');assert.ok((await tab.locator('#joystick').boundingBox())?.width>80);assert.equal(await bodyFits(tab),true);await shot(tab,'tablet-playing');passed('tablet touch layout renders and starts');await tablet.close();
 if(!live){const embed=await browser.newContext({viewport:{width:960,height:640}}),embedded=await embed.newPage(),requests=[];embedded.on('request',r=>requests.push(new URL(r.url()).pathname));await ready(embedded,baseURL+'/embedded/cutaway');await embedded.locator('#play-button').click();await waitState(embedded,s=>s.mode==='play');assert.ok(requests.every(p=>p.startsWith('/embedded/cutaway/')));passed('browser download works from a hosting subdirectory');await embed.close();}
 }
 const report={schema:'cutaway-browser-verification-v2',baseURL,passed:true,verifiedAt:new Date().toISOString(),gameSha256:testedBuild.game.sha256,puzzlesSha256:testedBuild.puzzles.sha256,checks};
 if(phase==='all'||phase==='smoke')await writeFile(path.join(reports,prefix+'-verification.json'),JSON.stringify({...report,scope:phase==='smoke'?'Deployment, WebGL, offline reload and emulated touch controls; campaign verified locally against the same bundle':undefined},null,2)+'\n');
 else{
  await writeFile(path.join(reports,prefix+'-phase-'+phase+'.json'),JSON.stringify({...report,phase,storage:checkpointStorage},null,2)+'\n');
  if(phase==='devices'){
   const parts=await Promise.all(phases.map(async name=>JSON.parse(await readFile(path.join(reports,prefix+'-phase-'+name+'.json'),'utf8'))));
   for(const part of parts){assert.equal(part.passed,true);assert.equal(part.gameSha256,report.gameSha256);assert.equal(part.baseURL,report.baseURL);}
   await writeFile(path.join(reports,prefix+'-verification.json'),JSON.stringify({...report,checks:parts.flatMap(part=>part.checks),phases},null,2)+'\n');
  }
 }
 console.log('Verified '+checks.length+' browser checks for '+phase+' against '+baseURL+'.');
}catch(error){
 try{if(activePage&&!activePage.isClosed()){console.error('Failure state:',JSON.stringify(await snapshot(activePage)));await shot(activePage,'browser-failure');}}catch{}
 await writeFile(path.join(reports,live?'live-verification.json':'browser-verification.json'),JSON.stringify({schema:'cutaway-browser-verification-v2',baseURL,passed:false,checks,error:error.message},null,2)+'\n');console.error(error.stack||error);process.exitCode=1;
}finally{if(server)server.closeAllConnections();if(browser)await browser.close();if(server)await new Promise(resolve=>server.close(resolve));}
