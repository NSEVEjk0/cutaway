import {chromium} from "playwright";
import {createServer} from "node:http";
import {readFile,writeFile,mkdir,stat,cp} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const reports=path.join(root,"reports");
const live=process.argv.includes("--live");
const record=process.argv.includes("--record");
let server;
const types={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".json":"application/json",".svg":"image/svg+xml",".png":"image/png",".zip":"application/zip",".mp4":"video/mp4"};
let baseURL=process.env.CUTAWAY_BASE_URL||"https://cutaway-lab.vercel.app";
const checks=[];
let browser;
let testedBuild;
let recordedAt=0;
const timeline=[];
await mkdir(reports,{recursive:true});

function passed(name,details={}) {
  checks.push({name,passed:true,...details});
  console.log("PASS "+name);
}

function marker(id) {if(record)timeline.push({id,seconds:(Date.now()-recordedAt)/1000});}

async function snapshot(page) {return page.evaluate(()=>window.__cutaway.snapshot());}
async function waitState(page,predicate,arg,timeout=45000) {
  await page.waitForFunction(({source,arg})=>{
    const fn=Function("state","arg","return ("+source+")(state,arg)");
    return window.__cutaway && fn(window.__cutaway.snapshot(),arg);
  },{source:predicate.toString(),arg},{timeout});
}

async function travel(page,axis,target) {
  const before=await snapshot(page);
  const positive=target>before[axis];
  const key=axis==="x"?(positive?"KeyD":"KeyA"):(positive?"KeyS":"KeyW");
  await page.keyboard.down(key);
  try {
    await waitState(page,(s,a)=>s.completed||(a.positive?s[a.axis]>=a.target:s[a.axis]<=a.target),{axis,target,positive});
  } finally {await page.keyboard.up(key);}
  await page.waitForTimeout(240);
}

async function chooseTake(page,take) {
  await page.getByRole("button",{name:"Cut to Take "+["A","B","C"][take],exact:true}).click();
  await waitState(page,(s,t)=>s.take===t,take);
  await page.waitForTimeout(350);
}

async function ready(page,gameURL=baseURL) {
  await page.goto(gameURL.replace(/\/$/,"")+"/?qa=1",{waitUntil:"networkidle",timeout:60000});
  await page.waitForFunction(()=>document.body.dataset.ready==="true"&&window.__cutaway?.snapshot().frames>2,{},{timeout:45000});
}

try {
  if(!live) {
    const dist=path.join(root,"dist");
    server=createServer(async(req,res)=>{
      try {
        const requested=new URL(req.url,"http://127.0.0.1").pathname.replace(/^\/embedded\/cutaway(?=\/)/,"");
        let file=path.resolve(dist,"."+decodeURIComponent(requested));
        if(file!==dist&&!file.startsWith(dist+path.sep)){res.writeHead(403);res.end();return;}
        if((await stat(file)).isDirectory())file=path.join(file,"index.html");
        const content=await readFile(file);
        res.writeHead(200,{"Content-Type":types[path.extname(file)]||"application/octet-stream","Cache-Control":"no-store"});
        res.end(content);
      }catch{res.writeHead(404);res.end("Not found");}
    });
    await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(8097,"127.0.0.1",resolve);});
    baseURL="http://127.0.0.1:8097";
  }
  browser=await chromium.launch({
    headless:true,
    args:["--no-sandbox","--disable-dev-shm-usage","--use-angle=swiftshader","--enable-unsafe-swiftshader","--autoplay-policy=no-user-gesture-required"]
  });
  const context=await browser.newContext({
    viewport:record?{width:1920,height:1080}:{width:1440,height:900},deviceScaleFactor:1,
    ...(record?{recordVideo:{dir:path.join(reports,"video"),size:{width:1920,height:1080}}}:{})
  });
  const page=await context.newPage();
  recordedAt=Date.now();
  const errors=[];const broken=[];
  page.on("pageerror",error=>errors.push(error.message));
  page.on("response",response=>{if(response.status()>=400)broken.push({url:response.url(),status:response.status()});});
  await ready(page);
  testedBuild=await (await context.request.get(baseURL+"/build.json")).json();
  await page.screenshot({path:path.join(reports,"desktop-menu.png")});
  let s=await snapshot(page);
  assert.ok(s.graphics.triangles>1000,"The 3D game must render actual scene geometry.");
  assert.ok(s.graphics.calls>10);
  passed("desktop WebGL scene renders",{triangles:s.graphics.triangles,calls:s.graphics.calls});

  await page.getByRole("button",{name:/How to play/}).click();
  assert.equal(await page.getByRole("dialog").isVisible(),true);
  await page.getByRole("button",{name:"Got it",exact:true}).click();
  assert.equal((await snapshot(page)).mode,"menu");
  passed("opening instructions and modal keyboard focus");

  await page.getByRole("button",{name:"Play Cutaway",exact:true}).click();
  await waitState(page,s=>s.mode==="play");
  marker("play-start");
  await page.waitForTimeout(550);
  await page.screenshot({path:path.join(reports,"desktop-workshop.png")});
  s=await snapshot(page);
  assert.equal(s.sound.started,true);
  assert.equal(s.sound.state,"running");
  await page.getByRole("button",{name:"Mute sound",exact:true}).click();
  assert.equal((await snapshot(page)).sound.muted,true);
  await page.getByRole("button",{name:"Turn sound on",exact:true}).click();
  assert.equal((await snapshot(page)).sound.muted,false);
  passed("sound starts on play and mute toggles correctly");

  await chooseTake(page,1);
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(4200);
  await page.keyboard.up("KeyW");
  s=await snapshot(page);
  assert.ok(s.z>=1.65,"The player must not walk through the missing bridge.");
  assert.equal(s.completed,false);
  await page.screenshot({path:path.join(reports,"desktop-missing-bridge.png")});
  await travel(page,"z",4.6);
  await chooseTake(page,0);
  await page.keyboard.press("KeyE");
  await waitState(page,s=>s.kept==="bridge");
  marker("bridge-kept");
  await chooseTake(page,1);
  await page.screenshot({path:path.join(reports,"desktop-bridge-survives.png")});
  await travel(page,"z",-6.28);
  s=await snapshot(page);
  assert.equal(s.completed,true);
  assert.equal(s.mode,"dialog");
  passed("first puzzle completed through real input after a blocked crossing");

  await page.getByRole("button",{name:"Next scene",exact:true}).click();
  await waitState(page,s=>s.scene===1&&s.mode==="play");
  await page.reload({waitUntil:"networkidle"});
  await page.getByRole("button",{name:"Continue · Scene 2",exact:true}).click();
  await waitState(page,s=>s.scene===1&&s.mode==="play");
  passed("completed-scene progress resumes after reload");
  await page.keyboard.press("Escape");
  assert.equal(await page.getByRole("dialog").isVisible(),true);
  await page.getByRole("button",{name:"Back to the set",exact:true}).click();
  assert.equal((await snapshot(page)).mode,"play");
  passed("pause and resume preserve the scene");
  await travel(page,"x",-2.4);
  await travel(page,"z",4.25);
  await page.keyboard.press("KeyE");
  await waitState(page,s=>s.kept==="lamp");
  marker("lamp-kept");
  await travel(page,"x",0);
  await travel(page,"z",-4.95);
  await chooseTake(page,2);
  marker("lamp-night-take");
  await page.screenshot({path:path.join(reports,"desktop-lamp-after-hours.png")});
  await travel(page,"z",-6.28);
  s=await snapshot(page);
  assert.equal(s.scene,1);assert.equal(s.completed,true);
  passed("second puzzle carries the lamp across before the far-side cut");

  await page.getByRole("button",{name:"Next scene",exact:true}).click();
  await waitState(page,s=>s.scene===2&&s.mode==="play");
  await chooseTake(page,1);
  await travel(page,"x",2.35);
  await travel(page,"z",4.25);
  await page.keyboard.press("KeyE");
  await waitState(page,s=>s.kept==="reel");
  marker("reel-kept");
  await chooseTake(page,0);
  await travel(page,"x",0);
  await travel(page,"z",-4.95);
  await chooseTake(page,2);
  marker("reel-night-take");
  await page.screenshot({path:path.join(reports,"desktop-final-reel.png")});
  await travel(page,"z",-6.28);
  s=await snapshot(page);
  assert.equal(s.mode,"end");assert.equal(s.scene,2);assert.equal(s.completed,true);
  assert.equal(s.progress.finished,true);
  assert.equal(await page.locator("#ending").isVisible(),true);
  marker("ending");
  await page.screenshot({path:path.join(reports,"desktop-ending.png")});
  passed("final puzzle and complete ending through real movement and keep controls");

  await page.reload({waitUntil:"networkidle"});
  await page.getByRole("button",{name:"Play again",exact:true}).waitFor();
  passed("finished progress survives reload");
  await page.getByRole("button",{name:"Play again",exact:true}).click();
  s=await snapshot(page);
  assert.equal(s.scene,0);assert.equal(s.take,0);assert.equal(s.kept,null);
  passed("replay starts a fresh scene");
  await page.keyboard.press("Escape");
  await page.getByRole("button",{name:"Restart this scene",exact:true}).click();
  assert.equal((await snapshot(page)).mode,"play");
  passed("scene restart returns to a playable start");
  assert.deepEqual(errors,[],"No uncaught browser errors.");
  assert.deepEqual(broken,[],"All game assets load.");
  passed("desktop playthrough has no broken assets or uncaught errors");
  await context.close();
  if(record) {
    await cp(await page.video().path(),path.join(reports,"browser-playthrough.webm"));
    await writeFile(path.join(reports,"video-timeline.json"),JSON.stringify({schema:"cutaway-browser-video-v1",source:"browser-playthrough.webm",engine:"browser prototype",timeline},null,2)+"\n");
  }

  const mobile=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  const phone=await mobile.newPage();
  const mobileErrors=[];phone.on("pageerror",error=>mobileErrors.push(error.message));
  await ready(phone);
  await phone.screenshot({path:path.join(reports,"mobile-menu.png")});
  assert.equal(await phone.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  await phone.getByRole("button",{name:"Play Cutaway",exact:true}).tap();
  await waitState(phone,s=>s.mode==="play");
  await phone.waitForTimeout(400);
  const joystick=await phone.locator("#joystick").boundingBox();
  assert.ok(joystick&&joystick.width>60,"Touch joystick is visible.");
  const beforeTouch=await snapshot(phone);
  const cdp=await mobile.newCDPSession(phone);
  const point={x:joystick.x+joystick.width/2,y:joystick.y+joystick.height/2};
  await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[point]});
  await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{...point,y:point.y-joystick.height*.3}]});
  await phone.waitForTimeout(850);
  await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  await phone.waitForTimeout(200);
  const afterTouch=await snapshot(phone);
  assert.ok(afterTouch.z<beforeTouch.z-.2,"The touch joystick actually moves the character.");
  passed("touch joystick drives movement");
  await phone.getByRole("button",{name:/Keep bridge/i}).tap();
  await waitState(phone,s=>s.kept==="bridge");
  await phone.getByRole("button",{name:"Cut to Take B",exact:true}).tap();
  await waitState(phone,s=>s.take===1);
  await phone.waitForTimeout(400);
  await phone.screenshot({path:path.join(reports,"mobile-playing.png")});
  assert.equal((await snapshot(phone)).kept,"bridge");
  const lookBefore=(await snapshot(phone)).yaw;
  await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:290,y:320}]});
  await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:235,y:325}]});
  await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  assert.ok(Math.abs((await snapshot(phone)).yaw-lookBefore)>.1);
  passed("touch keep, cut, and camera controls work");
  assert.equal(await phone.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  assert.deepEqual(mobileErrors,[]);
  passed("mobile layout has no horizontal overflow or browser errors");
  await mobile.close();
  if(!live) {
    const embedded=await browser.newContext({viewport:{width:960,height:640},deviceScaleFactor:1});
    const iframe=await embedded.newPage();
    const assetPaths=[];
    iframe.on("request",request=>assetPaths.push(new URL(request.url()).pathname));
    await ready(iframe,baseURL+"/embedded/cutaway");
    await iframe.getByRole("button",{name:"Play Cutaway",exact:true}).click();
    await waitState(iframe,s=>s.mode==="play");
    assert.ok((await snapshot(iframe)).graphics.triangles>1000);
    assert.ok(assetPaths.every(url=>url.startsWith("/embedded/cutaway/")),"All prototype assets must use relative paths.");
    passed("downloadable browser game renders and starts from a hosting subdirectory");
    await embedded.close();
  }
  await writeFile(path.join(reports,live?"live-verification.json":"browser-verification.json"),JSON.stringify({schema:"cutaway-browser-verification-v1",baseURL,passed:true,verifiedAt:new Date().toISOString(),gameSha256:testedBuild.game.sha256,puzzlesSha256:testedBuild.puzzles.sha256,checks},null,2)+"\n");
  console.log("Verified "+checks.length+" browser checks against "+baseURL+".");
} catch(error) {
  if(browser) {
    try {
      const active=browser.contexts()[0]?.pages()[0];
      if(active) {
        console.error("Failure state:",JSON.stringify(await snapshot(active)));
        await active.screenshot({path:path.join(reports,"browser-failure.png"),timeout:8000});
      }
    }catch{}
  }
  await writeFile(path.join(reports,live?"live-verification.json":"browser-verification.json"),JSON.stringify({schema:"cutaway-browser-verification-v1",baseURL,passed:false,checks,error:error.message},null,2)+"\n");
  console.error(error.stack||error);
  process.exitCode=1;
} finally {
  if(server)server.closeAllConnections();
  if(browser)await browser.close();
  if(server)await new Promise(resolve=>server.close(resolve));
}
