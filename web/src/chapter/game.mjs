import data from "../../data/ward13.json";
import {Hospital} from "./world.mjs";
import {Soundtrack} from "../audio.mjs";
import * as rules from "./rules.mjs";

const $=id=>document.getElementById(id),coarse=()=>matchMedia("(pointer: coarse)").matches,qa=new URLSearchParams(location.search).get("qa")==="1";
const escape=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const storageKey="cutaway-ward13-progress",sound=new Soundtrack(),motion=matchMedia("(prefers-reduced-motion: reduce)");
let difficulty="standard",brightness=1,reduced=motion.matches,saved=null;
try{difficulty=localStorage.getItem("cutaway-difficulty")==="story"?"story":"standard";brightness=Math.max(.8,Math.min(1.6,Number(localStorage.getItem("cutaway-brightness"))||1));reduced=reduced||localStorage.getItem("cutaway-reduced-motion")==="1";sound.muted=localStorage.getItem("cutaway-muted")==="1";saved=rules.load(data,localStorage.getItem(storageKey));}catch{}
let state=saved&&!saved.completed?saved:rules.makeState(data,difficulty),world,mode="menu",ready=false,interrupted=false,yaw=0,pitch=-.09,keys=new Set(),runToggle=false,touchX=0,touchY=0,joystickPointer=null,lookPointer=null,lookXY=[0,0],target=null,frames=0,lastUI=0,lastSave=0,hunterSteps=0,footDistance=0,lastHunterMode="patrol",panel=null,dialogAction=()=>closeDialog(),dialogBack=()=>closeDialog(),messageTimer,playbackTimer,installPrompt=null,lastFocus=null,wasLocked=false;

// Gameplay acts on touch press, including a non-primary finger. A dialog tap
// must START on its button, so the release of E cannot activate a new panel.
const handledControlTouches=new Set();let primaryControlTouch=null;
document.addEventListener("pointerdown",e=>{
 if(e.pointerType==="touch"||e.pointerType==="pen"){handledControlTouches.delete(e.pointerId);if(e.isPrimary)primaryControlTouch=e.pointerId;}
 else if(e.pointerType==="mouse")primaryControlTouch=null;
},true);
function rememberControlTouch(e){handledControlTouches.add(e.pointerId);if(handledControlTouches.size>32)handledControlTouches.delete(handledControlTouches.values().next().value);}
function button(element,action,press=true){
 if(!element)return;const taps=new Map();
 element.addEventListener("pointerdown",e=>{if(e.pointerType!=="touch"&&e.pointerType!=="pen")return;rememberControlTouch(e);if(press){e.preventDefault();if(!element.disabled)action();}else taps.set(e.pointerId,[e.clientX,e.clientY]);});
 element.addEventListener("pointerup",e=>{if(e.pointerType!=="touch"&&e.pointerType!=="pen")return;rememberControlTouch(e);const start=taps.get(e.pointerId);taps.delete(e.pointerId);if(press){e.preventDefault();return;}if(start&&Math.hypot(e.clientX-start[0],e.clientY-start[1])<12){e.preventDefault();if(!element.disabled)action();}});
 element.addEventListener("pointercancel",e=>taps.delete(e.pointerId));
 element.addEventListener("click",e=>{
  const pointerClick=e.pointerType==="touch"||e.pointerType==="pen",touchClick=pointerClick||e.sourceCapabilities?.firesTouchEvents===true||(!e.pointerType&&e.detail>0&&!e.sourceCapabilities);
  const pointer=pointerClick&&e.pointerId>0?e.pointerId:primaryControlTouch;
  if(touchClick&&handledControlTouches.has(pointer)){e.preventDefault();return;}
  if(!element.disabled)action();
 });
}
const tap=(element,action)=>button(element,action,false);
const text=(id,value)=>{if($(id)?.textContent!==String(value))$(id).textContent=String(value);};
const icon=(id,value)=>$(id)?.querySelector("use")?.setAttribute("href","#i-"+value);
function toast(message,seconds=5){if(!message)return;text("message",message);$("message").classList.remove("hidden");clearTimeout(messageTimer);messageTimer=setTimeout(()=>$("message").classList.add("hidden"),seconds*1000);}
function clearControls(){
 keys.clear();runToggle=false;touchX=touchY=0;const oldLook=lookPointer,oldMove=joystickPointer;lookPointer=joystickPointer=null;
 for(const [node,id]of [[$("world"),oldLook],[$("joystick"),oldMove]])try{if(id!==null&&node.hasPointerCapture(id))node.releasePointerCapture(id);}catch{}
 $("joystick-knob").style.transform="translate(0,0)";$("sprint-button").setAttribute("aria-pressed","false");
}
function setMode(value){mode=value;document.body.dataset.mode=value;if(value!=="play"){clearControls();if(document.pointerLockElement)document.exitPointerLock();sound.setDanger(0,0);}}
function save(){try{localStorage.setItem(storageKey,rules.serialize(data,state));saved=rules.load(data,localStorage.getItem(storageKey));}catch{}}
function syncMenu(){document.querySelectorAll("[data-difficulty]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.difficulty===difficulty)));text("play-label",saved&&!saved.completed?"Continue Ward 13":"Enter Ward 13");$("new-game-button").classList.toggle("hidden",!saved||saved.completed);}
function syncSound(){icon("sound-button",sound.muted?"mute":"sound");$("sound-button").setAttribute("aria-label",sound.muted?"Turn sound on":"Mute sound");$("sound-button").setAttribute("aria-pressed",String(sound.muted));}
function start(fresh=false){
 if(!ready||interrupted)return;state=!fresh&&saved&&!saved.completed?rules.retry(data,saved):rules.makeState(data,difficulty);state.difficulty=difficulty;yaw=0;pitch=-.09;footDistance=hunterSteps=0;lastHunterMode=state.hunter.mode;
 clearTimeout(playbackTimer);$("menu").classList.add("hidden");$("ending").classList.add("hidden");$("dialog").classList.add("hidden");panel=null;setMode("play");sound.start().then(()=>{sound.setScene(1);sound.setTake(0);});save();syncUI();toast(fresh||!saved?.flags.pried?"Mara is in Observation 13. Find the pry bar beside your bed.":"Checkpoint restored. Your tools, clues and repairs are saved.",6);
 if(!coarse()&&!qa)try{world.canvas.requestPointerLock()?.catch?.(()=>{});}catch{}
}
function syncUI(){
 const goal=rules.objective(data,state),room=rules.roomAt(data,state),name=room==="stairs"?"WEST STAIR":data.rooms.find(r=>r.id===room)?.name||"TRIAGE";
 text("room-name",name.toUpperCase());text("objective",goal.text);const dx=goal.position[0]-state.x,dz=goal.position[1]-state.z;$("waypoint-arrow").style.transform="rotate("+(Math.atan2(dx,-dz)+yaw)+"rad)";
 text("waypoint-label",(data.items.find(a=>a.id===goal.id)?.name||data.stations.find(a=>a.id===goal.id)?.name||data.notes.find(a=>a.id===goal.id)?.title||data.doors.find(a=>a.id===goal.id)?.name||(goal.id==="patient-transfer"?"Patient transfer":"Emergency discharge"))+" · "+Math.round(Math.hypot(dx,dz))+" m");
 $("waypoint").classList.toggle("hidden",Boolean(state.hiding));document.querySelectorAll(".chapter-progress i").forEach((n,i)=>n.classList.toggle("done",[state.flags.pried,state.flags.fuseInstalled,state.flags.freed,state.flags.filmRestored,state.completed][i]));
 const held=data.items.find(a=>a.id===state.held);text("held-name",held?.name||"Empty hands");icon("held-icon",state.held||"hand");$("drop-button").classList.toggle("hidden",!held);$("throw-button").classList.toggle("hidden",state.held!=="bottle");
 target=rules.nearbyTarget(data,state,yaw);$("prop-prompt").classList.toggle("hidden",!target);$("crosshair").classList.toggle("target",Boolean(target));if(target){text("interact-label",target.name);text("prop-note",target.type==="item"?(state.held?"Your previous tool will stay on the floor.":"One tool in hand. Put it to work."):target.type==="hide"?"Break his sight before entering.":target.type==="note"?"This clue stays in your journal.":target.type==="leave"?"Listen for footsteps before leaving.":"Use the tool in your hand.");}
 const h=state.hunter,observed=state.hiding&&h.seenHide===state.hiding,threat=observed?"observed":state.hiding?"hidden":h.hesitation>0?"listening":h.mode;
 $("threat-status").dataset.danger=threat;text("threat-label",({listening:"He pauses to listen — keep moving",patrol:"Listen for the Orderly’s footsteps",investigate:"He heard something",search:"He is searching the corridor",chase:"He sees you — break his sight",hidden:"Hidden · listen before leaving",observed:"He saw you enter! Leave hiding."})[threat]||"Stay quiet");
 text("stamina-label",Math.round(state.stamina)+"%");$("stamina-fill").style.width=state.stamina+"%";$("noise-fill").style.width=Math.min(100,state.noise*100)+"%";text("noise-label",state.noise>.6?"LOUD":state.noise>.22?"AUDIBLE":"QUIET");
 text("stance-label",state.hiding?"HIDDEN":state.exhausted?(state.stamina>=99.9?"RECOVERED · RELEASE RUN":"RECOVERING"):state.crouched?"CROUCHING":state.sprinting?"RUNNING":runToggle?"RUN READY":"WALKING");
 $("sprint-button").setAttribute("aria-pressed",String(runToggle));$("sprint-button").querySelector("span").textContent=state.exhausted?"REST":runToggle?"RUN ON":"RUN";$("crouch-button").setAttribute("aria-pressed",String(state.crouched));$("crouch-button").querySelector("span").textContent=state.crouched?"STAND":"CROUCH";$("flashlight-button").setAttribute("aria-pressed",String(state.flashlight));
 $("companion").classList.toggle("hidden",!state.mara);if(state.mara){const gap=Math.hypot(state.mara.x-state.x,state.mara.z-state.z);text("companion-label",state.hiding?"Mara is hidden too":gap>2.2?"Wait for Mara · "+Math.round(gap)+" m":"Mara is with you");}
 $("danger-vignette").style.opacity=mode==="play"?(observed?.85:h.hesitation>0?0:h.mode==="chase"?.7:h.alert*.25):0;
 if(world)world.brightness=brightness;
}
function apply(result,notify=true){
 if(result?.state)state=result.state;if(!result?.ok){if(notify)toast(result?.reason||"Move closer first.",4.5);sound.deny();save();syncUI();return false;}
 if(notify&&result.message)toast(result.message);if(["pickup","drop"].includes(result.kind))sound.keep();if(["pry","door","throw","cut-chain"].includes(result.kind))sound.cut();if(result.kind==="rescue"||result.kind==="restored")sound.solve();if(result.kind==="hide")sound.hide();if(result.kind==="note")sound.paper();save();syncUI();return true;
}
function dialog(kind,kicker,title,html,label,action,back="",backAction=closeDialog){
 lastFocus=document.activeElement;if(kind!=="power"&&kind!=="film")panel=null;text("dialog-kicker",kicker);text("dialog-title",title);$("dialog-content").innerHTML=html;text("panel-message","");$("dialog-primary").querySelector("span").textContent=label;$("dialog-primary").disabled=false;text("dialog-secondary",back);$("dialog-secondary").classList.toggle("hidden",!back);dialogAction=action;dialogBack=backAction;$("dialog").classList.remove("hidden");setMode("dialog");$("dialog-primary").focus();
}
function closeDialog(){clearTimeout(playbackTimer);panel=null;$("dialog").classList.add("hidden");setMode($("menu").classList.contains("hidden")?"play":"menu");lastFocus?.isConnected&&lastFocus.focus();syncUI();}
function instructions(){dialog("help","BEFORE YOU ENTER","How to survive.",'<div class="instructions"><p><strong>Rescue Mara. Restore the missing minute.</strong>Follow the blue line from recovery to the hospital wings. Tools have physical uses: pry jammed latches, install the fuse, cut the chain. Read nearby sheets; the journal keeps every clue. The objective and arrow point to your next useful step.</p><p><strong>One carried tool.</strong>Picking up another puts the old one on the floor. X drops a tool. The glass bottle can be thrown with Q to pull the Orderly toward its landing sound.</p><p><strong>He patrols from the moment you enter.</strong>Running, jumping and loud tools draw him toward a sound. Walls and doors block sight. Break his sight, then hide in a linen or staff locker. He can find a locker he saw you enter.</p><p><strong>Stamina recovers completely.</strong>Running drains energy only while you move. Exhaustion ends running; walk or wait to recover fully. On desktop, release Shift before running again. On a phone, RUN switches off when you are exhausted. The noise meter shows current sound, not an arrival countdown.</p></div><div class="controls-grid"><span><kbd>WASD</kbd> Move</span><span><kbd>MOUSE</kbd> Look / drag</span><span><kbd>E</kbd> Use / read / hide</span><span><kbd>SHIFT</kbd> Hold to run</span><span><kbd>C</kbd> Crouch</span><span><kbd>SPACE</kbd> Jump</span><span><kbd>F</kbd> Flashlight</span><span><kbd>J</kbd> Journal</span><span><kbd>H</kbd> Hint</span><span><kbd>X</kbd> Drop tool</span></div><p>Phone: hold the joystick, drag the room with another finger, and tap the separate actions. Tap RUN to enable or disable sprinting. Reading, panels and pause stop danger. Mara follows the walkable route; wait for her at the ambulance.</p>',"Enter when ready",closeDialog);}
function journal(){if(mode!=="play")return;const notes=data.notes.filter(a=>state.notes.includes(a.id));dialog("journal","YOUR COLLECTED RECORDS","The story so far.",'<p class="journal-objective">'+escape(rules.objective(data,state).text)+'</p>'+(notes.length?notes.map(a=>'<article class="journal-entry"><h3>'+escape(a.title)+'</h3><p>'+escape(a.text)+'</p></article>').join(""):'<p>Mara left a letter beside the recovery door. Other sheets and film frames are mounted around the hospital.</p>'),"Back to the ward",closeDialog);}
function returnTitle(){save();clearTimeout(playbackTimer);panel=null;$("dialog").classList.add("hidden");$("ending").classList.add("hidden");$("menu").classList.remove("hidden");setMode("menu");syncMenu();}
function pause(){
 if(mode==="dialog"){if(panel?.kind==="power"||panel?.kind==="film")closeDialog();else if(state.dead)dialogAction();else closeDialog();return;}if(mode!=="play")return;save();
 dialog("pause","A MOMENT TO BREATHE","Between takes.",'<p>Your earned tools, clues and repairs are saved. The Orderly waits while this screen is open.</p><div class="pause-settings"><label>Brightness<input id="brightness-slider" type="range" min="0.8" max="1.6" step="0.05" value="'+brightness+'" aria-label="Scene brightness"></label><button id="motion-setting" class="settings-button" aria-pressed="'+reduced+'">Reduced motion: '+(reduced?"on":"off")+'</button><button id="quality-setting" class="settings-button">Graphics: '+(world.lowGraphics?"reduced":"standard")+' · tap to change</button><button id="pause-help" class="settings-button">Controls and survival</button><button id="return-title" class="settings-button">Return to title</button></div>',"Back to the ward",closeDialog,"Restart chapter",()=>start(true));
 $("brightness-slider").addEventListener("input",e=>{brightness=Number(e.target.value);try{localStorage.setItem("cutaway-brightness",String(brightness));}catch{}syncUI();});
 tap($("motion-setting"),()=>{reduced=!reduced;$("motion-setting").setAttribute("aria-pressed",String(reduced));$("motion-setting").textContent="Reduced motion: "+(reduced?"on":"off");try{localStorage.setItem("cutaway-reduced-motion",reduced?"1":"0");}catch{}});
 tap($("pause-help"),instructions);tap($("return-title"),returnTitle);tap($("quality-setting"),()=>{save();const u=new URL(location.href);if(world.lowGraphics)u.searchParams.delete("quality");else u.searchParams.set("quality","low");location.replace(u.href);});
}
function updatePower(){
 if(panel?.kind!=="power")return;const load=rules.circuitLoad(data,panel.values);text("power-load",load+" / 6 A");$("power-readout").classList.toggle("overload",load>6);
 document.querySelectorAll("[data-circuit]").forEach(b=>{const i=Number(b.dataset.circuit);b.setAttribute("aria-pressed",String(panel.values[i]));b.querySelector("em").textContent=panel.values[i]?"ON":"OFF";});
 text("power-status",load>6?"Overload will trip the breaker.":panel.values[1]?"Ward alarm is ARMED in this selection.":panel.values[0]?"Tool room powered / ward alarm silent.":"The tool room is still unpowered.");
}
function openPower(){
 panel={kind:"power",values:[...state.circuits]};const html='<p>Power the tool room. Silence the ward alarm before rescue. Main lights are optional.</p><div id="power-readout" class="power-readout"><span>EMERGENCY SUPPLY</span><strong id="power-load">0 / 6 A</strong></div><div class="power-circuits">'+data.circuits.map((a,i)=>'<button class="power-switch" data-circuit="'+i+'" aria-pressed="false"><span class="switch-led"></span><span>'+escape(a.name)+'<small>'+escape(a.effect)+'</small></span><b>'+a.load+' A</b><em>OFF</em></button>').join("")+'</div><p id="power-status"></p><p>Tap a switch, then apply. Keyboard: 1 / 2 / 3 toggles; Enter applies.</p>';
 dialog("power","CERAMIC FUSE / INSTALLED","Emergency circuits.",html,"Apply switches",()=>{const q=rules.setCircuits(data,state,panel.values);apply(q,false);text("panel-message",q.message||q.reason);if(q.kind==="overload")panel.values=[...state.circuits];updatePower();},"Back to the ward",closeDialog);
 document.querySelectorAll("[data-circuit]").forEach(b=>tap(b,()=>{panel.values[Number(b.dataset.circuit)]=!panel.values[Number(b.dataset.circuit)];sound.click();updatePower();}));updatePower();
}
const filmNames=["SILENCE","RELEASE","EVACUATE"],filmIcons=["mute","cutters","arrow"];
const shot=value=>'<svg><use href="#i-'+filmIcons[value]+'"></use></svg><span>'+filmNames[value]+'</span>';
function updateFilm(){
 if(panel?.kind!=="film")return;$("film-strip").innerHTML=[0,1,2].map(i=>'<div class="film-slot"><small>SHOT 0'+(i+1)+'</small>'+(panel.order[i]===undefined?'<span>—</span>':shot(panel.order[i]))+'</div>').join("");
 document.querySelectorAll("[data-shot]").forEach(b=>{const v=Number(b.dataset.shot),note=data.notes.find(a=>a.clip===v);b.disabled=panel.order.includes(v)||!state.notes.includes(note.id);});$("dialog-primary").disabled=panel.order.length!==3;
}
function playback(){
 let frame=0;dialog("playback","THE DIRECTOR’S CUT / RESTORED","The missing minute.",'<div id="film-playback" class="film-playback"></div><p id="playback-caption"></p><p>Mara: “Take the low patient-transfer opening back to Observation 13. From there, turn toward discharge. Listen before entering the corridor.”</p>',"Head for discharge",closeDialog);const paint=()=>{$("film-playback").innerHTML='<div>'+shot(frame)+'</div>';text("playback-caption",["The alarm falls silent. A patient is still here.","The chain releases. Mara steps into the corridor.","Emergency discharge opens. Nobody is left behind."][frame]);};paint();
 const next=()=>{frame++;if(frame<3){paint();sound.tone(160+frame*100,.18,.08);playbackTimer=setTimeout(next,1000);}};playbackTimer=setTimeout(next,1000);
}
function openFilm(){
 if(state.flags.filmRestored){toast("The complete safety film is playing. Bring Mara through discharge.");return;}
 panel={kind:"film",order:[]};const missing=data.notes.filter(a=>a.clip!==undefined&&!state.notes.includes(a.id)).map(a=>filmNames[a.clip]);
 dialog("film","CONTINUITY SPLICER / EMERGENCY REHEARSAL","Restore the missing minute.",'<p>Put the surviving emergency actions back in order. The patient must get a complete ending.</p>'+(missing.length?'<p>Missing from your journal: <strong>'+escape(missing.join(", "))+'</strong>. Read the mounted sheets and help Mara.</p>':'<p>Your journal contains all three retained shots.</p>')+'<div id="film-strip" class="film-strip"></div><div class="film-choices">'+[2,0,1].map(v=>'<button class="film-choice" data-shot="'+v+'">'+filmNames[v]+'</button>').join("")+'</div><div class="film-buttons"><button id="film-undo" class="text-button">Undo</button><button id="film-reset" class="text-button">Clear strip</button></div><p>Keyboard: 1 SILENCE / 2 RELEASE / 3 EVACUATE. Enter plays.</p>',"Play restored minute",()=>{const q=rules.splice(data,state,panel.order);if(apply(q,false))playback();else{text("panel-message",q.reason);panel.order=[];updateFilm();}},"Back to the ward",closeDialog);
 document.querySelectorAll("[data-shot]").forEach(b=>tap(b,()=>{panel.order.push(Number(b.dataset.shot));sound.click();updateFilm();}));tap($("film-undo"),()=>{panel.order.pop();updateFilm();});tap($("film-reset"),()=>{panel.order=[];updateFilm();});updateFilm();
}
function interact(){
 if(mode!=="play"||!target)return;const q=rules.interact(data,state,target.id,yaw);if(!apply(q))return;
 if(q.kind==="note")dialog("note","ST. ORISON / RETAINED RECORD",q.note.title,'<p>'+escape(q.note.text)+'</p>',"Keep this clue",closeDialog);
 if(q.kind==="rescue")dialog("rescue","MARA / OBSERVATION 13","You found me.",'<p>“I kept the RELEASE frame. The others are in sterilization and film records. Put the missing minute back, and we can leave together.”</p><p>“There’s a low patient-transfer opening to film records, beside the bed. Crouch through it. I can follow you. We don’t have to go back through his door.”</p>',"Stay with me",closeDialog);
 if(q.kind==="power")openPower();if(q.kind==="film")openFilm();
}
function captured(){save();sound.caught();dialog("death","THE ORDERLY / FOUND YOU","A take can be tried again.",'<p>'+escape(state.caughtReason)+'</p><p>Your earned tools, clues and repairs stay saved. Break his sight around a wall before hiding. He remembers a locker he saw you enter.</p>',"Retry checkpoint",()=>{state=rules.retry(data,state);yaw=0;pitch=-.09;closeDialog();save();toast("Checkpoint restored. Listen before moving.");},"Return to title",returnTitle);}
function finish(){save();setMode("end");sound.complete(true);$("ending").classList.remove("hidden");const seconds=Math.round(state.time),minutes=Math.floor(seconds/60);$("ending-stats").innerHTML='<span>'+minutes+":"+String(seconds%60).padStart(2,"0")+' / TIME</span><span>'+state.deaths+' / RETRIES</span><span>'+state.notes.length+' / RECORDS</span>';syncMenu();}
function act(fn){if(mode==="play")apply(fn(data,state));}
function run(){if(mode!=="play")return;if(state.exhausted){runToggle=false;toast("Recover fully before running again.",3);return;}runToggle=!runToggle;syncUI();}

tap($("play-button"),()=>start(false));tap($("new-game-button"),()=>start(true));tap($("how-button"),instructions);tap($("replay-button"),()=>start(true));tap($("dialog-primary"),()=>dialogAction());tap($("dialog-secondary"),()=>dialogBack());
tap($("pause-button"),pause);tap($("journal-button"),journal);button($("interact-button"),interact);button($("jump-button"),()=>{if(mode==="play"&&apply(rules.jump(data,state)))sound.jump();});button($("crouch-button"),()=>act(rules.toggleCrouch));button($("flashlight-button"),()=>act(rules.toggleLight));button($("sprint-button"),run);button($("drop-button"),()=>{if(mode==="play")apply(rules.drop(data,state,yaw));});button($("throw-button"),()=>{if(mode==="play")apply(rules.throwBottle(data,state,yaw));});tap($("hint-button"),()=>{if(mode==="play")toast(rules.hint(data,state),9);});
document.querySelectorAll("[data-difficulty]").forEach(b=>tap(b,()=>{difficulty=b.dataset.difficulty;try{localStorage.setItem("cutaway-difficulty",difficulty);}catch{}syncMenu();}));
tap($("sound-button"),()=>{sound.start().then(()=>{sound.setMuted(!sound.muted);try{localStorage.setItem("cutaway-muted",sound.muted?"1":"0");}catch{}syncSound();});});
tap($("fullscreen-button"),async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{toast("Fullscreen is unavailable here. Rotating your phone gives a wider view.");}});
$("home-link").addEventListener("click",e=>e.preventDefault());tap($("home-link"),()=>{if(mode==="play"||mode==="dialog")returnTitle();});
window.addEventListener("keydown",e=>{
 if(mode!=="play"&&mode!=="dialog")return;
 if(mode==="dialog"&&e.code==="Tab"){
  const items=[...$("dialog").querySelectorAll("button:not(:disabled),input,a[href]")].filter(n=>n.getClientRects().length);if(items.length){e.preventDefault();const at=items.indexOf(document.activeElement);items[(at+(e.shiftKey?-1:1)+items.length)%items.length].focus();}return;
 }
 if(mode==="dialog"&&e.target?.tagName==="INPUT"&&e.code!=="Escape")return;
 // Let the focused dialog button receive its normal keyboard activation.
 // Otherwise Enter always applies the panel, and Space activates nothing.
 if(mode==="dialog"&&["Enter","Space"].includes(e.code)&&$("dialog").contains(e.target)&&e.target?.closest?.("button,a[href]")){
  if(e.repeat)e.preventDefault();return;
 }
 if(["KeyW","KeyA","KeyS","KeyD","ArrowUp","ArrowDown","ArrowLeft","ArrowRight","Space","ShiftLeft","ShiftRight","KeyE","KeyC","ControlLeft","KeyQ","KeyX","KeyF","KeyJ","KeyH","Escape","Digit1","Digit2","Digit3","Enter","Backspace"].includes(e.code))e.preventDefault();
 if(mode==="dialog"){
  if(e.repeat)return;if(e.code==="Escape"){if(state.dead)dialogAction();else closeDialog();return;}if(e.target?.tagName==="INPUT")return;
  if(panel?.kind==="power"&&/^Digit[123]$/.test(e.code)){const i=Number(e.code.slice(-1))-1;panel.values[i]=!panel.values[i];updatePower();return;}
  if(panel?.kind==="film"&&/^Digit[123]$/.test(e.code)){const i=Number(e.code.slice(-1))-1;const note=data.notes.find(a=>a.clip===i);if(!panel.order.includes(i)&&state.notes.includes(note.id)){panel.order.push(i);updateFilm();}return;}
  if(panel?.kind==="film"&&e.code==="Backspace"){panel.order.pop();updateFilm();return;}
  if(e.code==="Enter"&&!$("dialog-primary").disabled)dialogAction();return;
 }
 if(mode!=="play")return;keys.add(e.code);if(e.repeat)return;
 if(e.code==="Escape"){pause();return;}if(e.code==="KeyE")interact();if(e.code==="Space"&&apply(rules.jump(data,state)))sound.jump();if(e.code==="KeyC"||e.code==="ControlLeft")act(rules.toggleCrouch);if(e.code==="KeyF")act(rules.toggleLight);if(e.code==="KeyX")apply(rules.drop(data,state,yaw));if(e.code==="KeyQ")apply(rules.throwBottle(data,state,yaw));if(e.code==="KeyJ")journal();if(e.code==="KeyH")toast(rules.hint(data,state),9);
});
window.addEventListener("keyup",e=>keys.delete(e.code));
window.addEventListener("blur",()=>{clearControls();if(mode==="play")pause();});document.addEventListener("visibilitychange",()=>{if(document.hidden){clearControls();save();if(mode==="play")pause();}});window.addEventListener("pagehide",save);
document.addEventListener("pointerlockchange",()=>{const locked=Boolean(document.pointerLockElement);if(wasLocked&&!locked&&mode==="play")pause();wasLocked=locked;});
window.addEventListener("mousemove",e=>{if(mode!=="play"||!document.pointerLockElement)return;yaw-=e.movementX*.0021;pitch=Math.max(-1.18,Math.min(1.05,pitch-e.movementY*.0019));});
$("world").addEventListener("pointerdown",e=>{if(mode!=="play"||lookPointer!==null)return;e.preventDefault();lookPointer=e.pointerId;lookXY=[e.clientX,e.clientY];try{$("world").setPointerCapture(e.pointerId);}catch{}if(!coarse()&&!qa)try{$("world").requestPointerLock()?.catch?.(()=>{});}catch{}});
$("world").addEventListener("pointermove",e=>{if(mode!=="play"||document.pointerLockElement||lookPointer!==e.pointerId)return;const dx=e.clientX-lookXY[0],dy=e.clientY-lookXY[1];yaw-=dx*.004;pitch=Math.max(-1.18,Math.min(1.05,pitch-dy*.0035));lookXY=[e.clientX,e.clientY];});
const stopLook=e=>{if(lookPointer===e.pointerId)lookPointer=null;};for(const name of ["pointerup","pointercancel","lostpointercapture"])$("world").addEventListener(name,stopLook);
function stickAxis(value){const amount=Math.abs(value);return amount<=.04?0:Math.sign(value)*(amount-.04)/.96;}
function joystick(e){const r=$("joystick").getBoundingClientRect(),radius=r.width*.34;let dx=(e.clientX-r.left-r.width/2)/radius,dy=(e.clientY-r.top-r.height/2)/radius;const n=Math.hypot(dx,dy);if(n>1){dx/=n;dy/=n;}dx=stickAxis(dx);dy=stickAxis(dy);touchX=dx;touchY=-dy;$("joystick-knob").style.transform="translate("+dx*radius*.8+"px,"+dy*radius*.8+"px)";}
$("joystick").addEventListener("pointerdown",e=>{if(mode!=="play"||joystickPointer!==null)return;e.preventDefault();joystickPointer=e.pointerId;try{$("joystick").setPointerCapture(e.pointerId);}catch{}joystick(e);});$("joystick").addEventListener("pointermove",e=>{if(joystickPointer===e.pointerId){e.preventDefault();joystick(e);}});
const stopJoystick=e=>{if(joystickPointer===e.pointerId){joystickPointer=null;touchX=touchY=0;$("joystick-knob").style.transform="translate(0,0)";}};for(const name of ["pointerup","pointercancel","lostpointercapture"])$("joystick").addEventListener(name,stopJoystick);
function graphicsFailure(error,message="The 3D ward could not start. Retry with reduced graphics, or use an updated browser with graphics enabled."){interrupted=true;clearControls();save();if(mode==="play")pause();window.CutawayStartup?.fail("graphics",message);if(error)console.error("Cutaway graphics:",error);}
$("world").addEventListener("webglcontextlost",e=>{e.preventDefault();graphicsFailure(null,"The graphics view was interrupted. Retry to return to your saved chapter, or try reduced graphics.");});
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installPrompt=e;$("install-button").classList.remove("hidden");});tap($("install-button"),async()=>{if(!installPrompt)return;await installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;$("install-button").classList.add("hidden");});
const registerWorker=()=>{"serviceWorker" in navigator&&navigator.serviceWorker.register("./sw.js").catch(()=>{});};if(document.readyState==="complete")registerWorker();else window.addEventListener("load",registerWorker,{once:true});motion.addEventListener?.("change",e=>{if(e.matches)reduced=true;});

function tick(timestamp){
 if(interrupted)return;try{const raw=(timestamp-(tick.last||timestamp))/1000;tick.last=timestamp;const dt=Math.max(0,Math.min(.12,raw));let moving=0;
  if(mode==="play"){
   if(keys.has("ArrowLeft"))yaw+=dt*1.5;if(keys.has("ArrowRight"))yaw-=dt*1.5;
   let forward=Number(keys.has("KeyW")||keys.has("ArrowUp"))-Number(keys.has("KeyS")||keys.has("ArrowDown"))+touchY,strafe=Number(keys.has("KeyD"))-Number(keys.has("KeyA"))+touchX;const length=Math.hypot(forward,strafe);if(length>1){forward/=length;strafe/=length;}
   const before=state;state=rules.step(data,state,{moveX:-Math.sin(yaw)*forward+Math.cos(yaw)*strafe,moveZ:-Math.cos(yaw)*forward-Math.sin(yaw)*strafe,sprint:runToggle||keys.has("ShiftLeft")||keys.has("ShiftRight")},dt);const traveled=Math.hypot(state.x-before.x,state.z-before.z);moving=dt?Math.min(1,traveled/dt/2.7):0;
   if(!before.exhausted&&state.exhausted){runToggle=false;toast("Out of breath. Walk or wait to recover fully; release RUN before sprinting again.",5);}
   if(traveled>.001&&state.grounded&&!state.hiding){footDistance+=traveled;if(footDistance>(state.crouched?.85:state.sprinting?1.1:1.05)){sound.step(state.crouched);footDistance=0;}}if(state.landings>before.landings)sound.land(5);
   const h=state.hunter,distance=Math.hypot(h.x-state.x,h.z-state.z),pan=distance?Math.max(-1,Math.min(1,((h.x-state.x)*Math.cos(yaw)-(h.z-state.z)*Math.sin(yaw))/distance)):0,cover=rules.sight(data,state,[h.x,h.y+1.4,h.z],[state.x,state.y+1.4,state.z])?1:.32;
   sound.setDanger(h.hesitation>0?.12:h.mode==="chase"?1:h.mode==="search"?.45:h.mode==="investigate"?.30:Math.max(0,1-distance/11)*.2,pan);
   hunterSteps+=Math.hypot(h.x-before.hunter.x,h.z-before.hunter.z);if(hunterSteps>.63&&distance<18){sound.hunterStep(pan,Math.max(.025,1-distance/18)*cover);hunterSteps=0;}
   if(h.mode==="chase"&&lastHunterMode!=="chase")toast("He has you in sight. Turn a corner before hiding!",4);lastHunterMode=h.mode;
   if(state.dead)captured();else if(state.completed)finish();else if(timestamp-lastSave>6000){save();lastSave=timestamp;}
  }
  if(timestamp-lastUI>100){syncUI();lastUI=timestamp;}world.render(state,mode,yaw,pitch,moving,dt,reduced);world.adaptQuality(raw);frames++;
  if(!ready){ready=true;syncMenu();window.CutawayStartup?.ready();$("play-button").disabled=false;document.body.dataset.ready="true";}
  requestAnimationFrame(tick);
 }catch(error){graphicsFailure(error);}
}
syncMenu();syncSound();
try{
 window.CutawayStartup?.starting();world=new Hospital($("world"),data);syncUI();
 if(qa)Object.defineProperty(window,"__cutaway",{value:Object.freeze({snapshot:()=>({...JSON.parse(JSON.stringify(state)),mode,yaw,pitch,frames,target:target?{id:target.id,type:target.type,name:target.name}:null,objective:rules.objective(data,state),brightness,reducedMotion:reduced,controls:{run:runToggle,moveX:touchX,moveY:touchY,looking:lookPointer!==null,keys:[...keys]},sound:{...state.sound,started:sound.started,muted:sound.muted,state:sound.context?.state||"not-started"},graphics:{calls:world.renderer.info.render.calls,triangles:world.renderer.info.render.triangles,textures:world.renderer.info.memory.textures,pixelRatio:world.renderer.getPixelRatio(),quality:world.lowGraphics?"low":"standard",shadows:world.renderer.shadowMap.enabled,canvasReadbackBlocked:Boolean(world.canvasReadbackBlocked)},maraVisual:{visible:world.mara.root.visible,position:world.mara.root.position.toArray()},saved:Boolean(saved)})}),writable:false,configurable:false});
 requestAnimationFrame(tick);
}catch(error){graphicsFailure(error);}
