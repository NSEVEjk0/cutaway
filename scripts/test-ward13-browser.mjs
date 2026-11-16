import {chromium} from "playwright";
import {createServer} from "node:http";
import {readFile,writeFile,mkdir,stat} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),reports=path.join(root,"reports/ward13"),live=process.argv.includes("--live"),smoke=process.argv.includes("--smoke"),featuresOnly=process.argv.includes("--features"),hardware=process.env.CUTAWAY_GPU==="1";
const build=JSON.parse(await readFile(path.join(root,"dist/build.json"))),checks=[],errors=[];
const testQuality=process.env.CUTAWAY_TEST_QUALITY==="low"?"low":"standard";
let base=process.env.CUTAWAY_BASE_URL||"https://cutaway-lab.vercel.app",server,browser,active,checkpoint,rescueCheckpoint;
const types={".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".webmanifest":"application/manifest+json",".svg":"image/svg+xml",".png":"image/png",".jpg":"image/jpeg"};
await mkdir(reports,{recursive:true});
const pass=(name,detail={})=>{checks.push({name,passed:true,...detail});console.log("PASS "+name+" "+(Object.keys(detail).length?JSON.stringify(detail):""));};
const snapshot=page=>page.evaluate(()=>window.__cutaway.snapshot());
const wait=(page,fn,arg,timeout=45000)=>page.waitForFunction(({source,arg})=>window.__cutaway&&Function("s","arg","return ("+source+")(s,arg)")(window.__cutaway.snapshot(),arg),{source:fn.toString(),arg},{timeout});
const shot=(page,name)=>page.screenshot({path:path.join(reports,name+".png")});
async function ready(page,extra=""){active=page;page.on("pageerror",e=>errors.push(e.message));await page.goto(base+"/?qa=1"+(testQuality==="low"&&!extra.includes("quality=")?"&quality=low":"")+extra,{waitUntil:"domcontentloaded",timeout:60000});await wait(page,s=>s.frames>2&&s.graphics.triangles>1000,undefined,90000);}
async function makePage(mobile=false,storage){const ctx=await browser.newContext({viewport:mobile?{width:412,height:915}:{width:1440,height:900},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,...(storage?{storageState:storage}:{})});const page=await ctx.newPage();page.mobile=mobile;page.cdp=mobile?await ctx.newCDPSession(page):null;await ready(page);return page;}
async function touch(page,type,points){await page.cdp.send("Input.dispatchTouchEvent",{type,touchPoints:points});}
async function rotate(page,angle){
 for(let i=0;i<10;i++){const s=await snapshot(page);let delta=angle-s.yaw;while(delta>Math.PI)delta-=2*Math.PI;while(delta<-Math.PI)delta+=2*Math.PI;if(Math.abs(delta)<.018)return;
  const v=page.viewportSize(),x=v.width*(delta>0?.85:.15),y=v.height*.32,dx=Math.max(-v.width*.70,Math.min(v.width*.70,-delta/.004)),a={id:30,x,y},b={...a,x:x+dx};
  if(page.mobile){await touch(page,"touchStart",[a]);await touch(page,"touchMove",[b]);await page.waitForTimeout(25);await touch(page,"touchEnd",[]);}else{await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(b.x,b.y);await page.mouse.up();}
 }
 const after=await snapshot(page);const error=Math.atan2(Math.sin(after.yaw-angle),Math.cos(after.yaw-angle));assert.ok(Math.abs(error)<.08,"Camera faces requested direction (mode="+after.mode+", dead="+after.dead+", error="+error+")");
}
async function face(page,x,z){const s=await snapshot(page);await rotate(page,Math.atan2(-(x-s.x),-(z-s.z)));await page.waitForTimeout(130);}
async function travel(page,axis,value,allowDead=false){
 await rotate(page,0);const from=await snapshot(page);if(Math.abs(from[axis]-value)<.1)return;const positive=value>from[axis];
 if(page.mobile){const r=await page.locator("#joystick").boundingBox(),a={id:11,x:r.x+r.width/2,y:r.y+r.height/2},b={...a,x:a.x+(axis==="x"?(positive?1:-1)*r.width*.34:0),y:a.y+(axis==="z"?(positive?1:-1)*r.height*.34:0)};await touch(page,"touchStart",[a]);await touch(page,"touchMove",[b]);try{await wait(page,(s,a)=>s.dead||s.completed||(a.positive?s[a.axis]>=a.value:s[a.axis]<=a.value),{axis,value,positive});}finally{await touch(page,"touchEnd",[]);}}
 else{const key=axis==="x"?(positive?"KeyD":"KeyA"):(positive?"KeyS":"KeyW");await page.keyboard.down(key);try{await wait(page,(s,a)=>s.dead||s.completed||(a.positive?s[a.axis]>=a.value:s[a.axis]<=a.value),{axis,value,positive});}finally{await page.keyboard.up(key);}}
 const after=await snapshot(page);if(!allowDead)assert.equal(after.dead,false,"Captured during "+axis+" travel to "+value);await page.waitForTimeout(60);
}
async function go(page,x,z,order="xz"){for(const axis of order)await travel(page,axis,axis==="x"?x:z);}
async function pressE(page,id,x,z){await face(page,x,z);await wait(page,(s,id)=>s.target?.id===id,id,10000);if(page.mobile)await page.locator("#interact-button").tap();else await page.keyboard.press("KeyE");await page.waitForTimeout(140);}
async function close(page){if(page.mobile)await page.locator("#dialog-primary").tap();else await page.locator("#dialog-primary").click();await wait(page,s=>s.mode==="play");}
async function note(page,id,x,z){await pressE(page,id,x,z);await wait(page,s=>s.mode==="dialog");const before=(await snapshot(page)).time;await page.waitForTimeout(170);assert.equal((await snapshot(page)).time,before);assert.ok((await snapshot(page)).notes.includes(id));await close(page);}
async function click(page,selector){if(page.mobile)await page.locator(selector).tap();else await page.locator(selector).click();}
async function stance(page,on){if((await snapshot(page)).crouched!==on){if(page.mobile)await click(page,"#crouch-button");else await page.keyboard.press("KeyC");}}
async function light(page,on){if((await snapshot(page)).flashlight!==on){if(page.mobile)await click(page,"#flashlight-button");else await page.keyboard.press("KeyF");}}
async function run(page,on){if(page.mobile){if((await snapshot(page)).controls.run!==on)await click(page,"#sprint-button");}else if(on)await page.keyboard.down("ShiftLeft");else await page.keyboard.up("ShiftLeft");}
async function start(page,fresh=false){await click(page,'[data-difficulty="story"]');await click(page,fresh?"#new-game-button":"#play-button");await wait(page,s=>s.mode==="play");}
async function targetsFit(page,ids){const results=await page.evaluate(ids=>ids.map(id=>{const n=document.getElementById(id),r=n.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {id,visible:r.width>0&&r.height>0,inside:r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,hit:n===hit||n.contains(hit)};}),ids);for(const a of results)assert.ok(a.visible&&a.inside&&a.hit,"Reachable touch control "+JSON.stringify(a));}
async function exhaustion(page){
 await click(page,'[data-difficulty="standard"]');await click(page,"#play-button");await wait(page,s=>s.mode==="play");await page.keyboard.down("ShiftLeft");
 try{for(let i=0;i<16&&!(await snapshot(page)).exhausted;i++)await travel(page,"x",i%2?-3.5:0);assert.equal((await snapshot(page)).exhausted,true);await wait(page,s=>s.stamina>=99.99);assert.equal((await snapshot(page)).sprinting,false);await page.waitForFunction(()=>document.getElementById("stance-label").textContent.includes("RELEASE RUN"));assert.match(await page.locator("#stance-label").innerText(),/RELEASE RUN/);assert.equal(await page.locator("#stamina-label").innerText(),"100%");}finally{await page.keyboard.up("ShiftLeft");}
 await wait(page,s=>!s.exhausted);const before=(await snapshot(page)).stamina;await page.keyboard.down("ShiftLeft");await travel(page,"x",-.5);await page.keyboard.up("ShiftLeft");assert.ok((await snapshot(page)).stamina<before);pass("actual held Shift exhausts once, visibly recovers to 100%, and requires release before running again");
}

async function route(page,label){
 await start(page);await go(page,-6.3,14.1,"zx");await pressE(page,"bar",-6.3,13.05);assert.equal((await snapshot(page)).held,"bar");
 await go(page,-3,12.2);await pressE(page,"recovery-door",-3,11);await wait(page,s=>s.doors["recovery-door"].amount>.98);await go(page,-5.4,12.2);await note(page,"arrival",-5.4,11.17);await go(page,-3,4.6);assert.equal((await snapshot(page)).y,0);pass(label+" pry bar opens recovery and physical stairs reach triage");
 await go(page,0,4.6);await go(page,2.15,7.25,"zx");await pressE(page,"supply-door",3,7.25);await wait(page,s=>s.doors["supply-door"].amount>.98);await go(page,7.1,8.1);await pressE(page,"cabinet",7.1,9.08);assert.equal((await snapshot(page)).flags.cabinetOpen,true);await pressE(page,"fuse",7.1,9.1);let s=await snapshot(page);assert.equal(s.held,"fuse");assert.ok(s.items.bar);pass(label+" cabinet pries open; swapping leaves the bar in reachable space");
 await go(page,7.1,7.25);await go(page,0,7.25);await go(page,0,4.5);await pressE(page,"power",-.88,3.72);await wait(page,s=>s.mode==="dialog");s=await snapshot(page);assert.equal(s.flags.fuseInstalled,true);assert.equal(s.held,null);assert.equal(s.items.fuse,null);
 const pauseTime=s.time;await page.waitForTimeout(160);assert.equal((await snapshot(page)).time,pauseTime);
 if(!page.mobile){
  await page.keyboard.press("Shift+Tab");
  assert.equal(await page.evaluate(()=>document.activeElement?.dataset.circuit),"2");
  await page.keyboard.press("Space");
  assert.equal(await page.locator('[data-circuit="2"]').getAttribute("aria-pressed"),"true");
  assert.deepEqual((await snapshot(page)).circuits,[false,false,false]);
  await page.keyboard.press("Enter");
  assert.equal(await page.locator('[data-circuit="2"]').getAttribute("aria-pressed"),"false");
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(()=>document.activeElement?.id),"dialog-primary");
  pass("keyboard focus, Space and Enter operate the selected circuit without applying another control");
 }
 await click(page,'[data-circuit="0"]');await click(page,'[data-circuit="1"]');await click(page,"#dialog-primary");s=await snapshot(page);assert.equal(s.flags.sterilePowered,false);assert.equal(s.flags.alarmMuted,false);assert.match(await page.locator("#panel-message").innerText(),/OVERLOAD/);pass(label+" actual 7 A overload trips and rearms the backup alarm");
 await click(page,'[data-circuit="0"]');await click(page,'[data-circuit="2"]');await click(page,"#dialog-primary");s=await snapshot(page);assert.deepEqual(s.circuits,[true,false,true]);assert.equal(s.flags.sterilePowered,true);assert.equal(s.flags.alarmMuted,true);
 await click(page,'[data-circuit="2"]');await click(page,"#dialog-primary");s=await snapshot(page);assert.deepEqual(s.circuits,[true,false,false]);assert.equal(s.flags.sterilePowered,true);assert.equal(s.flags.alarmMuted,true);
 await click(page,'[data-circuit="2"]');await click(page,"#dialog-primary");await click(page,"#dialog-secondary");await wait(page,s=>s.mode==="play");await wait(page,s=>s.doors["sterile-door"].amount>.98);pass(label+" both safe 4 A and 6 A circuit selections open sterilization");
 if(label==="desktop")checkpoint=await page.context().storageState();
 await go(page,0,1);await go(page,-7,1);await pressE(page,"cutters",-7,2.1);assert.equal((await snapshot(page)).held,"cutters");await go(page,-9.6,1.9,"zx");await note(page,"mute",-10.82,1.9);await shot(page,label+"-sterilization");
 await light(page,false);await go(page,-7,1.9);await go(page,-7,-2.35);await stance(page,true);await go(page,-7,-4);await stance(page,false);await go(page,-3,-6.45,"zx");await run(page,true);await go(page,.4,-6.45);await pressE(page,"ward-door",1.6,-6.45);s=await snapshot(page);assert.equal(s.flags.chainCut,true);assert.equal(s.flags.freed,false);await wait(page,s=>s.doors["ward-door"].amount>.98);await go(page,4.65,-6.45);await go(page,4.65,-7.45);await run(page,false);await pressE(page,"mara",5.8,-7.45);s=await snapshot(page);assert.equal(s.flags.freed,true);assert.ok(s.notes.includes("release"));assert.ok(s.mara);pass(label+" quiet service passage and sprint give a physical route past the active patrol; entering and helping Mara starts rescue");
 await wait(page,s=>s.mode==="dialog");await close(page);if(label==="desktop")rescueCheckpoint=await page.context().storageState();
 await run(page,true);await go(page,3.8,-4,"zx");await run(page,false);await stance(page,true);await go(page,3.8,-1);await wait(page,s=>s.dead||s.mara.z>-2.65);assert.equal((await snapshot(page)).dead,false);await stance(page,false);await light(page,true);pass(label+" Mara follows through the low patient-transfer passage and clears its ceiling");await go(page,7.6,-1.6);await note(page,"evacuate",7.6,-2.82);await go(page,5.8,1,"zx");await pressE(page,"splice",5.8,1.84);await wait(page,s=>s.mode==="dialog");
 await click(page,'[data-shot="2"]');await click(page,'[data-shot="0"]');await click(page,'[data-shot="1"]');await click(page,"#dialog-primary");assert.equal((await snapshot(page)).flags.filmRestored,false);assert.match(await page.locator("#panel-message").innerText(),/out of order/);await click(page,'[data-shot="0"]');await click(page,'[data-shot="1"]');await click(page,"#film-undo");await click(page,'[data-shot="1"]');await click(page,'[data-shot="2"]');await click(page,"#dialog-primary");await wait(page,s=>s.flags.filmRestored);await shot(page,label+"-restored-film");await close(page);pass(label+" physical clues, wrong splice, undo and complete emergency film work");
 assert.equal((await snapshot(page)).objective.id,"patient-transfer");
 await light(page,false);await go(page,3.8,-1,"zx");await stance(page,true);
 // Wait behind the wall on the records side. The observation mouth is exposed
 // to his rounds; stop there only after escaping, never to wait for the patrol.
 await wait(page,s=>s.dead||s.hunter.x<-3.4||(s.hunter.z>-.3&&Math.hypot(s.hunter.x-s.x,s.hunter.z-s.z)>2.5),undefined,90000);
 assert.equal((await snapshot(page)).dead,false,"Records-side cover remains safe before departure");
 await go(page,3.8,-4.1);await stance(page,false);await run(page,true);
 await go(page,3.8,-5.97);await go(page,.85,-5.97);await go(page,.85,-12);await go(page,0,-12);await go(page,0,-16.85);await run(page,false);
 await wait(page,s=>s.dead||s.completed,undefined,30000);s=await snapshot(page);assert.equal(s.mode,"end");assert.equal(s.flags.freed,true);assert.ok(Math.hypot(s.mara.x-s.x,s.mara.z-s.z)<=2.2);assert.ok(s.maraVisual.visible);await shot(page,label+"-ending");pass(label+" full rescue ends at the ambulance with Mara physically beside the player");
}

async function optionalFeatures(page,label){
 await click(page,"#how-button");await wait(page,s=>s.mode==="dialog");
 assert.match(await page.locator("#dialog-content").innerText(),/Rescue Mara[\s\S]*One carried tool[\s\S]*Stamina/);
 await click(page,"#dialog-primary");await wait(page,s=>s.mode==="menu");await start(page);
 await click(page,"#sound-button");await wait(page,s=>s.sound.muted);
 assert.equal(await page.locator("#sound-button").getAttribute("aria-pressed"),"true");
 await click(page,"#sound-button");await wait(page,s=>!s.sound.muted&&s.sound.started);
 await click(page,"#hint-button");assert.match(await page.locator("#message").innerText(),/bar/i);
 await click(page,"#fullscreen-button");
 await page.waitForFunction(()=>document.fullscreenElement||document.getElementById("message").textContent.includes("Fullscreen is unavailable"));
 const fullscreen=await page.evaluate(()=>Boolean(document.fullscreenElement));
 if(fullscreen){await click(page,"#fullscreen-button");await page.waitForFunction(()=>!document.fullscreenElement);}
 pass(label+" instructions, sound toggle, contextual hint and fullscreen response work",{fullscreen});

 await go(page,-3,12.2);await pressE(page,"recovery-door",-3,11);
 assert.equal((await snapshot(page)).flags.pried,false);assert.match(await page.locator("#message").innerText(),/pry bar/i);
 await go(page,-6.3,14.1,"zx");await pressE(page,"bar",-6.3,13.05);
 if(page.mobile)await click(page,"#drop-button");else await page.keyboard.press("KeyX");
 let s=await snapshot(page);assert.equal(s.held,null);assert.ok(s.items.bar);
 await pressE(page,"bar",s.items.bar.x,s.items.bar.z);s=await snapshot(page);
 assert.equal(s.held,"bar");assert.equal(s.items.bar,null);
 pass(label+" Drop places the carried tool on reachable ground and the same tool can be picked up again");
 await go(page,-3,12.2);await pressE(page,"recovery-door",-3,11);
 await wait(page,s=>s.doors["recovery-door"].amount>.98);
 await go(page,-5.4,12.2);await note(page,"arrival",-5.4,11.17);await go(page,-3,4.6);
 await go(page,0,4.6);await go(page,2.15,7.25,"zx");await pressE(page,"supply-door",3,7.25);
 await wait(page,s=>s.doors["supply-door"].amount>.98);await go(page,4.2,7.25);
 await pressE(page,"supply-door",3,7.25);await wait(page,s=>s.doors["supply-door"].amount<.02);
 await light(page,false);await go(page,5,9.35);await pressE(page,"supply-hide",5,10.32);
 await wait(page,s=>s.hiding==="supply-hide");s=await snapshot(page);
 assert.equal(s.hunter.seenHide,null);const hiddenTime=s.time;await page.waitForTimeout(1800);
 s=await snapshot(page);assert.equal(s.dead,false);assert.ok(s.time>hiddenTime+1);
 if(page.mobile)await click(page,"#interact-button");else await page.keyboard.press("KeyE");
 await wait(page,s=>s.hiding===null);s=await snapshot(page);
 assert.ok(Math.hypot(s.x-5,s.z-9.35)<.3);assert.equal(s.held,"bar");
 pass(label+" closing the physical door breaks sight; unseen hiding is safe and leaving returns to the real entrance");

 await stance(page,false);await go(page,4.2,7.25,"zx");
 // Listen from the closed stores room before crossing exposed triage. The
 // locker check changes patrol timing; leaving immediately can be a real loss.
 await wait(page,s=>s.hunter.mode==="patrol"&&s.hunter.x<-3.4&&s.hunter.z<-3.8,undefined,120000);
 await pressE(page,"supply-door",3,7.25);
 await wait(page,s=>s.doors["supply-door"].amount>.98);await go(page,.5,8.5);
 await pressE(page,"bottle",.5,9.2);s=await snapshot(page);assert.equal(s.held,"bottle");assert.ok(s.items.bar);
 await go(page,4.2,7.25,"zx");await pressE(page,"supply-door",3,7.25);
 await wait(page,s=>s.doors["supply-door"].amount<.02);await rotate(page,Math.PI/2);
 await wait(page,s=>s.hunter.mode==="patrol"&&s.hunter.z>1.5&&Math.hypot(s.hunter.x-3.4,s.hunter.z-7.25)<6.5,undefined,120000);
 if(page.mobile)await click(page,"#throw-button");else await page.keyboard.press("KeyQ");
 await wait(page,s=>s.flags.bottleBroken&&s.hunter.mode==="investigate");s=await snapshot(page);
 assert.equal(s.held,null);assert.equal(s.items.bottle,null);
 assert.ok(Math.hypot(s.hunter.targetX-s.sound.x,s.hunter.targetZ-s.sound.z)<.02);
 assert.ok(s.sound.x>3&&s.sound.x<4.2,"The thrown glass stops at the actual closed door");
 if(page.mobile)assert.equal(await page.locator("#throw-button").isVisible(),false);
 else{const at=s.sound.at;await page.keyboard.press("KeyQ");assert.equal((await snapshot(page)).sound.at,at);}
 await shot(page,label+"-bottle-distraction");
 pass(label+" a real thrown bottle breaks once, stops at the closed door and draws the Orderly to its landing sound");
 if(page.mobile)await click(page,"#journal-button");else await page.keyboard.press("KeyJ");
 await wait(page,s=>s.mode==="dialog");assert.match(await page.locator("#dialog-content").innerText(),/Mara's message/);
 await close(page);await click(page,"#pause-button");await click(page,"#return-title");await wait(page,s=>s.mode==="menu");
 await start(page);s=await snapshot(page);assert.equal(s.flags.bottleBroken,true);assert.equal(s.items.bottle,null);
 assert.ok(s.items.bar);assert.ok(s.notes.includes("arrival"));
 pass(label+" optional-action progress and the retained record survive checkpoint continuation");
}

try{
 if(!live){
  const dist=path.join(root,"dist");server=createServer(async(req,res)=>{try{const url=new URL(req.url,"http://local"),file=path.resolve(dist,"."+decodeURIComponent(url.pathname==="/"?"/index.html":url.pathname));if(!file.startsWith(dist+path.sep))throw Error("scope");const body=await readFile(file);res.writeHead(200,{"Content-Type":types[path.extname(file)]||"application/octet-stream","Cache-Control":"no-store"});res.end(body);}catch{res.writeHead(404);res.end("Not found");}});
  // A blocked test server must produce a failing report, not leave an older
  // passing report behind after Node terminates on an unhandled error event.
  await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",()=>{server.off("error",reject);resolve();});});
  base="http://127.0.0.1:"+server.address().port;
 }
 browser=await chromium.launch({headless:true,...(hardware?{executablePath:"/usr/bin/google-chrome"}:{}),args:["--no-sandbox","--disable-dev-shm-usage","--autoplay-policy=no-user-gesture-required",...(hardware?["--use-angle=gl","--ignore-gpu-blocklist"]:["--use-angle=swiftshader","--enable-unsafe-swiftshader"])]});
 const page=await makePage();const tested=await(await page.context().request.get(base+"/build.json")).json();assert.equal(tested.game.sha256,build.game.sha256);assert.equal(tested.puzzles.sha256,build.puzzles.sha256);assert.equal(tested.edition,"ward13-hospital-rescue");await shot(page,"desktop-menu");await targetsFit(page,["play-button","how-button"]);pass("hospital build fingerprint and rendered desktop startup");
 const renderer=await page.evaluate(()=>{const gl=document.querySelector("#world").getContext("webgl2"),e=gl?.getExtension("WEBGL_debug_renderer_info");return e?gl.getParameter(e.UNMASKED_RENDERER_WEBGL):"unavailable";});pass("real browser graphics renderer recorded",{renderer,hardwareRequested:hardware});
 assert.deepEqual(await page.evaluate(()=>Object.keys(window.__cutaway)),["snapshot"]);pass("QA observer exposes no movement or puzzle mutators");
 if(!smoke){
  if(!featuresOnly){
  await route(page,"desktop");const complete=await page.context().storageState();await page.reload({waitUntil:"domcontentloaded"});await wait(page,s=>s.frames>2);assert.match(await page.locator("#play-label").innerText(),/Enter/);await click(page,"#play-button");await wait(page,s=>s.mode==="play");assert.equal((await snapshot(page)).flags.freed,false);pass("completed save reload and replay start a clean chapter");
  const capture=await makePage(false,checkpoint);await capture.locator('[data-difficulty="standard"]').click();await capture.locator("#play-button").click();await wait(capture,s=>s.mode==="play");await capture.keyboard.down("KeyW");try{await wait(capture,s=>s.dead,undefined,90000);}finally{await capture.keyboard.up("KeyW");}let s=await snapshot(capture);assert.equal(s.mode,"dialog");assert.equal(s.flags.fuseInstalled,true);await shot(capture,"desktop-capture");await capture.locator("#dialog-primary").click();await wait(capture,s=>s.mode==="play");s=await snapshot(capture);assert.equal(s.dead,false);assert.equal(s.flags.fuseInstalled,true);assert.ok(s.deaths>=1);assert.equal(s.items.fuse,null);pass("Survival Orderly actually captures; retry retains earned puzzle progress");
  await capture.keyboard.press("Escape");let time=(await snapshot(capture)).time;await capture.waitForTimeout(180);assert.equal((await snapshot(capture)).time,time);await capture.locator("#brightness-slider").fill("1.3");await capture.locator("#motion-setting").click();assert.equal((await snapshot(capture)).brightness,1.3);await capture.locator("#dialog-primary").click();await capture.keyboard.press("KeyJ");assert.match(await capture.locator("#dialog-content").innerText(),/Mara/);await close(capture);await capture.keyboard.press("Escape");await capture.locator("#return-title").click();assert.equal((await snapshot(capture)).mode,"menu");await capture.locator("#new-game-button").click();assert.equal((await snapshot(capture)).flags.fuseInstalled,false);pass("pause, journal, brightness, reduced motion, return to title and restart work");await capture.context().close();
  const rescue=await makePage(false,rescueCheckpoint);await start(rescue);s=await snapshot(rescue);assert.equal(s.flags.freed,true);assert.equal(s.held,"cutters");assert.equal(s.items.fuse,null);assert.ok(s.maraVisual.visible);await shot(rescue,"desktop-rescue-checkpoint");pass("rescued checkpoint reload retains Mara, tool ownership and consumed fuse");await rescue.context().close();
  const stamina=await makePage();await exhaustion(stamina);await stamina.context().close();
  const mobileRoute=await makePage(true);await shot(mobileRoute,"phone-menu");await route(mobileRoute,"phone");await mobileRoute.context().close();
  }
  for(const mobile of [false,true]){const extra=await makePage(mobile);await optionalFeatures(extra,mobile?"phone":"desktop");await extra.context().close();}
 }
 await page.context().close();
 // Physical outcomes while three independent touch fingers share the screen.
 const phone=await makePage(true);await start(phone);await shot(phone,"phone-recovery");await targetsFit(phone,["joystick","sprint-button","jump-button","crouch-button","flashlight-button","hint-button","pause-button"]);
 const box=await phone.locator("#joystick").boundingBox(),origin={id:11,x:box.x+box.width/2,y:box.y+box.height/2},right={...origin,x:origin.x+box.width*.34};
 let heldMove=right;
 async function second(id,held=[heldMove]){const b=await phone.locator("#"+id).boundingBox(),p={id:12,x:b.x+b.width/2,y:b.y+b.height/2};await touch(phone,"touchStart",[...held,p]);await touch(phone,"touchEnd",[p]);}
 await touch(phone,"touchStart",[origin]);await touch(phone,"touchMove",[right]);let a=await snapshot(phone);await wait(phone,(s,t)=>s.time>=t+.30,a.time);let b=await snapshot(phone),walk=(b.x-a.x)/(b.time-a.time);assert.ok(walk>2.4&&walk<2.7);await second("sprint-button");await wait(phone,s=>s.sprinting);a=await snapshot(phone);await wait(phone,(s,t)=>s.time>=t+.30,a.time);b=await snapshot(phone);const runSpeed=(b.x-a.x)/(b.time-a.time);assert.ok(runSpeed>4.4&&runSpeed<4.9);assert.ok(b.stamina<a.stamina);assert.ok(b.controls.moveX>.9);pass("second-finger RUN changes actual movement speed and stamina",{walkSpeed:walk,runSpeed});
 heldMove={...origin,y:origin.y-box.height*.34};await touch(phone,"touchMove",[heldMove]);
 const jumps=(await snapshot(phone)).jumps;const airborne=wait(phone,s=>!s.grounded);await second("jump-button");await airborne;assert.equal((await snapshot(phone)).jumps,jumps+1);const flashlight=(await snapshot(phone)).flashlight;await second("flashlight-button");assert.equal((await snapshot(phone)).flashlight,!flashlight);await second("sprint-button");await second("crouch-button");assert.equal((await snapshot(phone)).crouched,true);await second("sprint-button");await wait(phone,s=>s.sprinting&&!s.crouched);await second("sprint-button");pass("jump, light, crouch and run from crouch work with joystick held");
 const view=phone.viewportSize(),look={id:13,x:view.width*.72,y:view.height*.36};a=await snapshot(phone);await touch(phone,"touchStart",[heldMove,look]);await touch(phone,"touchMove",[heldMove,{...look,x:look.x-55}]);await touch(phone,"touchEnd",[{...look,x:look.x-55}]);b=await snapshot(phone);assert.ok(Math.abs(a.yaw-b.yaw)>.15);assert.ok(b.controls.moveY>.9);pass("look finger moves the camera independently of the movement finger");await touch(phone,"touchCancel",[]);await wait(phone,s=>s.grounded);a=await snapshot(phone);await phone.waitForTimeout(180);b=await snapshot(phone);assert.equal(a.x,b.x);assert.equal(b.controls.moveX,0);pass("touch cancellation clears movement without drift");
 await touch(phone,"touchStart",[origin]);await touch(phone,"touchMove",[right]);await second("pause-button");await touch(phone,"touchEnd",[]);a=await snapshot(phone);await phone.waitForTimeout(200);assert.equal((await snapshot(phone)).time,a.time);await phone.locator("#dialog-secondary").tap();await wait(phone,s=>s.mode==="play");b=await snapshot(phone);assert.equal(b.controls.moveX,0);assert.equal(b.controls.run,false);pass("touch pause and restart clear all fingers and sprint mode");
 heldMove=right;await touch(phone,"touchStart",[origin]);await touch(phone,"touchMove",[right]);await second("sprint-button");a=await snapshot(phone);await wait(phone,(s,t)=>s.time>t+4&&s.stamina>=99.99,a.time);b=await snapshot(phone);assert.equal(b.sprinting,false);assert.ok(b.time-b.sound.at>2);assert.ok(b.noise<.01);assert.equal(await phone.locator("#stamina-label").innerText(),"100%");await touch(phone,"touchEnd",[]);await run(phone,false);pass("held mobile RUN at a wall restores the full visible bar without generating footsteps");
 await phone.setViewportSize({width:915,height:412});await phone.waitForTimeout(160);await targetsFit(phone,["joystick","sprint-button","jump-button","crouch-button","flashlight-button","hint-button","pause-button"]);await shot(phone,"phone-landscape");assert.equal(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);pass("portrait and landscape touch actions remain on screen and reachable");
 // Offline reload must use the complete current chapter, without clearing a save.
 await phone.evaluate(async()=>{await navigator.serviceWorker.ready;if(!navigator.serviceWorker.controller)await new Promise(resolve=>navigator.serviceWorker.addEventListener("controllerchange",resolve,{once:true}));});await phone.context().setOffline(true);await phone.reload({waitUntil:"load"});await wait(phone,s=>s.frames>2);await phone.locator("#play-button").tap();await wait(phone,s=>s.mode==="play");assert.equal((await snapshot(phone)).schema,"cutaway-ward13-v1");await phone.context().setOffline(false);pass("current hospital assets and progress reload offline after caching");await phone.context().close();
 const privacyCtx=await browser.newContext({viewport:{width:412,height:915},hasTouch:true,isMobile:true});await privacyCtx.addInitScript(()=>{CanvasRenderingContext2D.prototype.getImageData=function(){throw new Error("readback blocked");};});const privacy=await privacyCtx.newPage();await ready(privacy,"&quality=standard");assert.equal((await snapshot(privacy)).graphics.canvasReadbackBlocked,true);await privacy.locator("#play-button").tap();await wait(privacy,s=>s.mode==="play");pass("blocked canvas readback still permits startup and play");await privacyCtx.close();
 assert.deepEqual(errors,[]);pass("no uncaught browser errors across the tested chapter and controls");
}catch(error){console.error(error.stack);checks.push({name:"browser execution",passed:false,error:error.message});if(active&&!active.isClosed()){try{await shot(active,"failure");await writeFile(path.join(reports,"failure-state.json"),JSON.stringify(await snapshot(active),null,2));}catch{}}process.exitCode=1;}
finally{
 if(browser)await browser.close();if(server)await new Promise(resolve=>server.close(resolve));const fingerprints={};for(const file of ["scripts/test-ward13-browser.mjs","dist/index.html","dist/style.css","dist/"+build.game.file])fingerprints[file]=createHash("sha256").update(await readFile(path.join(root,file))).digest("hex");const report={schema:"cutaway-ward13-browser-proof-v1",passed:checks.every(a=>a.passed),phase:featuresOnly?"features":smoke?"smoke":"all",live,baseURL:base,hardwareRequested:hardware,testedQuality:testQuality,gameSha256:build.game.sha256,puzzlesSha256:build.puzzles.sha256,fingerprints,count:checks.length,checks,createdUTC:new Date().toISOString()};await writeFile(path.join(root,"reports",featuresOnly?"ward13-browser-features-verification.json":live?"ward13-live-verification.json":"ward13-browser-verification.json"),JSON.stringify(report,null,2)+"\n");
}
