import data from "../data/puzzles.json";
import {FilmSet} from "./world.mjs";
import {Soundtrack} from "./audio.mjs";
import {makeState,sceneFor,worldFor,objectInfo,editingMark,keep,cut,step,jump,crouch,toggleLight,nearbyTarget,interact,solve,exitOpen,exitReason,objectiveText,nextObjective,nextHint,retry,serializeProgress,loadProgress} from "./rules.mjs";
import {artwork,panelHTML,updatePanel} from "./puzzle-view.mjs";

const $=id=>document.getElementById(id);
const soundtrack=new Soundtrack();
const coarse=()=>window.matchMedia("(pointer: coarse)").matches;
const qa=new URLSearchParams(location.search).get("qa")==="1";
const motionPreference=window.matchMedia("(prefers-reduced-motion: reduce)");
const escapeHTML=value=>String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let reducedMotion=motionPreference.matches;
// A second finger does not generate a compatibility click while the joystick is held.
// Gameplay controls act on press. Dialogs wait for a tap that started on that button,
// so releasing an interaction cannot click a newly opened panel underneath it.
function actionButton(element,action,press=true) {
  let touchedAt=-Infinity;
  const taps=new Map();
  element.addEventListener("pointerdown",event=>{
    if(event.pointerType!=="touch"&&event.pointerType!=="pen")return;
    touchedAt=performance.now();
    if(press){event.preventDefault();if(!element.disabled)action();}
    else taps.set(event.pointerId,{x:event.clientX,y:event.clientY});
  });
  element.addEventListener("pointerup",event=>{
    if(event.pointerType!=="touch"&&event.pointerType!=="pen")return;
    touchedAt=performance.now();
    const start=taps.get(event.pointerId);taps.delete(event.pointerId);
    if(press){event.preventDefault();return;}
    if(start&&Math.hypot(event.clientX-start.x,event.clientY-start.y)<12){
      event.preventDefault();if(!element.disabled)action();
    }
  });
  element.addEventListener("pointercancel",event=>taps.delete(event.pointerId));
  element.addEventListener("click",event=>{
    // A browser may deliver only a compatibility click. Accept it when no
    // touch sequence was seen here; still reject duplicates and panel ghost taps.
    if((event.pointerType==="touch"||event.pointerType==="pen"||event.detail>0)&&performance.now()-touchedAt<800)return;
    if(!element.disabled)action();
  });
}
function tapButton(element,action){if(element)actionButton(element,action,false);}
let difficulty="standard",brightness=1;
let saved=null,runStats={cuts:0,elapsed:0};
try {
  difficulty=localStorage.getItem("cutaway-difficulty")==="story"?"story":"standard";
  reducedMotion=motionPreference.matches||localStorage.getItem("cutaway-reduced-motion")==="1";
  brightness=Math.max(.8,Math.min(1.6,Number(localStorage.getItem("cutaway-brightness"))||1));
  saved=loadProgress(data,localStorage.getItem("cutaway-progress"));
  soundtrack.muted=localStorage.getItem("cutaway-muted")==="1";
  const stats=JSON.parse(localStorage.getItem("cutaway-run-stats")||"null");
  if(stats?.version===3)runStats={cuts:Math.max(0,Math.min(99999,Number(stats.cuts)||0)),elapsed:Math.max(0,Math.min(864000,Number(stats.elapsed)||0))};
} catch {}
let state=saved?.state&&!saved.finished?saved.state:makeState(data,0,difficulty);
let world,mode="menu",panelKind="",target=null;
let graphicsReady=false,graphicsInterrupted=false;
let yaw=0,pitch=-.09,keys=new Set(),touchX=0,touchY=0,touchSprint=false;
let lookingPointer=null,lookPosition=[0,0],joystickPointer=null,pointerWasLocked=false;
let dialogAction=()=>closeDialog(),dialogSecondary=()=>{},lastFocus=null,puzzle=null;
let cutting=false,completedHandled=false,deadHandled=false,frameCount=0,lastUI=0,lastSave=0,stepClock=0,hunterStepClock=0,heartbeatClock=0;
let messageTimer,playbackTimer,installPrompt=null,lastCheckpointSignature="",lastHunterMode="dormant";

function icon(element,id) {element.querySelector("use")?.setAttribute("href","#i-"+id);}
function setText(id,text) {if($(id).textContent!==text)$(id).textContent=text;}
function clearControls() {
  for(const [element,id] of [[$("world"),lookingPointer],[$("joystick"),joystickPointer]]){
    try{if(id!==null&&element.hasPointerCapture(id))element.releasePointerCapture(id);}catch{}
  }
  keys.clear();touchX=touchY=0;touchSprint=false;lookingPointer=joystickPointer=null;
  $("joystick-knob").style.transform="translate(0,0)";
  $("sprint-button").setAttribute("aria-pressed","false");
}
function setMode(next) {
  mode=next;document.body.dataset.mode=next;
  if(next!=="play") {
    clearControls();
    if(document.pointerLockElement)document.exitPointerLock();
    soundtrack.setDanger?.(0,0);
  }
}
function toast(message,seconds=4.8) {
  if(!message)return;
  setText("message",message);$("message").classList.remove("hidden");
  clearTimeout(messageTimer);messageTimer=setTimeout(()=>$("message").classList.add("hidden"),seconds*1000);
}
function syncSound() {
  $("sound-button").setAttribute("aria-label",soundtrack.muted?"Turn sound on":"Mute sound");
  $("sound-button").setAttribute("aria-pressed",String(soundtrack.muted));icon($("sound-button"),soundtrack.muted?"mute":"sound");
}
function saveSnapshot(snapshot=state,finished=false) {
  try {
    let safe=snapshot.dead?retry(data,snapshot):snapshot;
    if(safe.completed&&safe.scene<data.scenes.length-1){
      const following=makeState(data,safe.scene+1,safe.difficulty);
      following.deaths=safe.deaths||0;following.jumps=safe.jumps||0;safe=following;
    }
    const raw=serializeProgress(data,safe,finished);
    localStorage.setItem("cutaway-progress",raw);saved=loadProgress(data,raw);
    localStorage.setItem("cutaway-run-stats",JSON.stringify({version:3,...runStats}));
  } catch {}
}
function resetView() {
  yaw=0;pitch=-.09;clearControls();completedHandled=deadHandled=false;target=null;lastUI=0;stepClock=hunterStepClock=heartbeatClock=0;
  lastCheckpointSignature=JSON.stringify([state.scene,state.flags,state.notes,state.kept]);
}
function setDifficulty(value) {
  difficulty=value==="story"?"story":"standard";
  document.querySelectorAll("[data-difficulty]").forEach(button=>button.setAttribute("aria-pressed",String(button.dataset.difficulty===difficulty)));
  try {localStorage.setItem("cutaway-difficulty",difficulty);}catch{}
}
function startGame(fresh=false) {
  if(!graphicsReady||graphicsInterrupted)return;
  if(fresh||!saved||saved.finished) {
    state=makeState(data,0,difficulty);runStats={cuts:0,elapsed:0};
  } else {
    state=saved.state?retry(data,saved.state):makeState(data,saved.scene,difficulty);
    state.difficulty=difficulty;
  }
  resetView();$("menu").classList.add("hidden");$("ending").classList.add("hidden");$("dialog").classList.add("hidden");setMode("play");
  soundtrack.start().then(()=>{soundtrack.setScene?.(state.scene);soundtrack.setTake(state.take);});
  saveSnapshot();syncUI();toast(sceneFor(data,state).subtitle,7);
}
function requestLook() {
  if(coarse()||qa||!world?.canvas.requestPointerLock)return;
  try {const result=world.canvas.requestPointerLock();if(result?.catch)result.catch(()=>{});}catch{}
}
function sceneTakeName(take=state.take) {return sceneFor(data,state).takeNames?.[take]||data.takes[take].name;}
function syncUI() {
  const scene=sceneFor(data,state);
  document.body.dataset.take=String(state.take);document.body.dataset.hiding=String(Boolean(state.hiding));
  setText("scene-count","ACT 0"+(state.scene+1)+" / 03");setText("scene-name",scene.name);setText("take-name","TAKE "+data.takes[state.take].id);
  setText("top-label",sceneTakeName().toUpperCase());setText("objective",objectiveText(data,state));
  const destination=nextObjective(data,state);
  $("waypoint").classList.toggle("hidden",!destination||Boolean(state.hiding));
  if(destination){
    const dx=destination.position[0]-state.x,dz=destination.position[1]-state.z;
    const angle=Math.atan2(dx,-dz)+yaw;
    $("waypoint-arrow").style.transform="rotate("+angle+"rad)";
    setText("waypoint-label",destination.label+" · "+Math.round(Math.hypot(dx,dz))+" m");
  }
  document.querySelectorAll(".scene-progress i").forEach((node,i)=>{node.classList.toggle("active",i===state.scene);node.style.opacity=i<state.scene?".6":"1";});
  document.querySelectorAll(".take-button").forEach(node=>{
    const take=Number(node.dataset.target);node.classList.toggle("hidden",take>=scene.takeCount);node.classList.toggle("active",take===state.take);
    node.setAttribute("aria-pressed",String(take===state.take));node.querySelector("small").textContent=(scene.takeNames?.[take]||data.takes[take].name).toUpperCase();
  });
  setText("held-name",state.kept?objectInfo(data,state,state.kept).name:"Nothing yet");icon($("held-icon"),state.kept||"cut");$("drop-button").classList.toggle("hidden",!state.kept);
  $("drop-button").disabled=state.kept==="mara"&&state.take!==2;
  $("drop-button").setAttribute("aria-label",state.kept==="mara"?"Let Mara stay in the restored take":"Release anchored prop");
  const mark=editingMark(data,state),settling=Math.max(0,2.5-(state.time-state.lastCutAt));
  setText("mark-label",state.hiding?"Leave hiding to switch rooms":settling>0?"Ready to switch in "+settling.toFixed(1)+"s":mark?"Gold circle: choose a room version":"Stand on a gold floor circle to switch");
  $("mark-dot").classList.toggle("ready",Boolean(mark)&&!state.hiding);$("cut-button").classList.toggle("away",!mark||Boolean(state.hiding));
  target=nearbyTarget(data,state);$("prop-prompt").classList.toggle("hidden",!target);$("crosshair").classList.toggle("target",Boolean(target));
  if(target) {
    setText("interact-label",target.label);icon($("interact-button"),target.type==="prop"?target.id:target.type==="station"?"book":target.type==="leave"?"eye":"hand");
    setText("prop-note",target.id==="mara"?"Keep her through the last cut. A's exit is the way home.":target.type==="prop"?(state.kept?"Replaces your "+objectInfo(data,state,state.kept).name.toLowerCase()+".":"One kept thing survives every cut."):
      target.type==="hide"?"Break its sight before you hide.":target.type==="leave"?"Listen. Choose your moment to leave.":"Your journal keeps the clues you find.");
  }
  const hunter=state.hunter||{mode:"dormant",alert:0};
  const observed=Boolean(state.hiding)&&hunter.seenHide===state.hiding;
  const hidden=Boolean(state.hiding)&&!observed;
  const threat=hidden?"hidden":hunter.mode;
  $("threat-status").dataset.danger=threat;
  setText("threat-label",observed?"He saw you enter. Get out!":hidden?"Hidden · listen carefully":({dormant:"Something is waiting",patrol:"Footsteps on set",investigate:"It heard something",search:"It’s looking for you",chase:"It can see you · run",stunned:"The cut bought you time"}[threat]||"Stay quiet"));
  const stamina=Math.max(0,Math.min(100,state.stamina??100)),noise=Math.max(0,Math.min(1,state.noise||0));
  $("stamina-fill").style.width=stamina+"%";$("noise-fill").style.width=noise*100+"%";
  setText("stance-label",state.hiding?"HIDDEN":state.crouched?"CROUCHING":state.exhausted?"RECOVERING":state.sprinting?"RUNNING":touchSprint?"RUN READY":"WALKING");
  setText("noise-label",noise>.6?"LOUD":noise>.22?"AUDIBLE":"QUIET");
  $("crouch-button").setAttribute("aria-pressed",String(Boolean(state.crouched)));$("crouch-button").setAttribute("aria-label",state.crouched?"Stand up":"Crouch");
  $("crouch-button").querySelector("span").textContent=state.crouched?"STAND":"CROUCH";
  $("flashlight-button").setAttribute("aria-pressed",String(state.flashlight!==false));
  $("sprint-button").setAttribute("aria-pressed",String(touchSprint));
  $("sprint-button").querySelector("span").textContent=state.exhausted?"TIRED":touchSprint?"RUN ON":"RUN";
  $("flashlight-button").querySelector("span").textContent=state.flashlight!==false?"LIGHT ON":"LIGHT OFF";
  const alert=mode==="play"?(hunter.mode==="chase"?.76:observed?.9:(hunter.alert||0)*.32):0;
  $("danger-vignette").style.opacity=String(alert);
  world?.canvas.style.setProperty("filter",brightness!==1?"brightness("+brightness+")":"none");
}
function applyResult(result,notify=true) {
  if(!result?.ok) {toast(result?.reason||"That cannot happen here.",3.5);soundtrack.deny();return false;}
  if(result.state)state=result.state;
  if(notify&&(result.message||result.reason))toast(result.message||result.reason,3.5);
  syncUI();return true;
}
function instructions() {
  return '<div class="instructions">'+
    '<div class="instruction"><span>01</span><p><strong>Restore the escape. Bring Mara home.</strong>Your sister is trapped in a film whose ending was cut out. Follow her route through the cinema, ward and tower. Read clues with E; your journal keeps them and your objective shows the next useful step.</p></div>'+
    '<div class="instruction"><span>02</span><p><strong>Keep one thing when the room changes.</strong>Walk near a bridge, lantern or reel and keep it with E. Stand on a gold floor circle, then choose A, B or C to switch room versions. Your kept thing stays. Repairs and collected clues also stay. Q selects the next version; X releases your object.</p></div>'+
    '<div class="instruction"><span>03</span><p><strong>The Cutter hears you.</strong>Crouching is quieter. Running and landing attract attention. Break its sight around walls, then hide in a wardrobe. If it saw you enter, it knows where you are. A captured editor can retry a checkpoint.</p></div></div>'+
    '<div class="controls-grid"><span><kbd>WASD</kbd> move</span><span><kbd>MOUSE</kbd> look / drag</span><span><kbd>SPACE</kbd> jump</span><span><kbd>C</kbd> crouch / stand</span><span><kbd>SHIFT</kbd> hold to run</span><span><kbd>F</kbd> flashlight</span><span><kbd>J</kbd> journal</span><span><kbd>H</kbd> a useful hint</span></div><p>On a phone, hold the joystick to move and tap RUN with your other finger to toggle running. Tap it again to walk. You can jump and drag the room while moving. Running stands you up when there is room; an empty stamina bar must recharge. Survival has stronger pursuit; Story gives you more time to think.</p>';
}
function showDialog(kind,kicker,title,content,label,action,secondaryLabel="",secondary=()=>{}) {
  lastFocus=document.activeElement;panelKind=kind;puzzle=kind==="puzzle"?puzzle:null;
  setText("dialog-kicker",kicker);setText("dialog-title",title);$("dialog-content").innerHTML=content;
  $("dialog-primary").querySelector("span").textContent=label;setText("dialog-secondary",secondaryLabel);$("dialog-secondary").classList.toggle("hidden",!secondaryLabel);
  $("dialog-primary").disabled=false;
  dialogAction=action;dialogSecondary=secondary;$("dialog").classList.remove("hidden");setMode("dialog");$("dialog-primary").focus();
}
function closeDialog() {
  clearTimeout(playbackTimer);
  $("dialog").classList.add("hidden");panelKind="";puzzle=null;
  setMode($("menu").classList.contains("hidden")?"play":"menu");
  if(lastFocus?.isConnected)lastFocus.focus();syncUI();
}
function howToPlay() {showDialog("instructions","BEFORE THE FIRST TAKE","How to survive.",instructions(),"Got it",closeDialog);}
function pauseGame() {
  if(mode==="dialog") {if(panelKind==="level"||panelKind==="death")dialogAction();else closeDialog();return;}
  if(mode!=="play")return;
  saveSnapshot();
  const settings='<div class="pause-settings"><label>Brightness <input id="brightness-slider" type="range" min="0.8" max="1.6" step="0.05" value="'+brightness+'" aria-label="Scene brightness"></label><button id="motion-setting" class="settings-button" aria-pressed="'+reducedMotion+'">Reduced motion: '+(reducedMotion?"on":"off")+'</button><button id="pause-help" class="settings-button">Controls</button><button id="return-title" class="settings-button">Return to title</button></div>';
  showDialog("pause","A MOMENT TO BREATHE","Between takes.",'<p>Your checkpoint and solved puzzles are saved. The Cutter waits while this screen is open.</p><p>Use your journal for collected clues, or a little hint for your next useful step.</p>'+settings,"Back to the set",closeDialog,"Restart this level",restartLevel);
  tapButton($("return-title"),returnToTitle);tapButton($("pause-help"),howToPlay);
  $("brightness-slider").addEventListener("input",event=>{brightness=Number(event.target.value);try{localStorage.setItem("cutaway-brightness",String(brightness));}catch{}syncUI();});
  tapButton($("motion-setting"),()=>{reducedMotion=!reducedMotion;$("motion-setting").textContent="Reduced motion: "+(reducedMotion?"on":"off");$("motion-setting").setAttribute("aria-pressed",String(reducedMotion));try{localStorage.setItem("cutaway-reduced-motion",reducedMotion?"1":"0");}catch{}});
}
function journal() {
  if(mode!=="play")return;
  const notes=sceneFor(data,state).stations.filter(s=>s.kind==="note"&&state.notes?.includes(s.id));
  const content='<p class="journal-objective"><strong>Next:</strong> '+escapeHTML(objectiveText(data,state))+'</p>'+(notes.length?notes.map(s=>'<article class="journal-entry">'+(s.art?'<div class="clue-art">'+artwork(s.art)+'</div>':'')+'<h3>'+escapeHTML(s.label.replace(/^(Read|Collect) (the )?/i,""))+'</h3><p>'+escapeHTML(s.text)+'</p></article>').join(""):
    '<p class="journal-empty">No clues collected in this location yet. Walk near a poster or note and read it with E.</p>');
  showDialog("journal","ACT 0"+(state.scene+1)+" · YOUR CLUES",sceneFor(data,state).name,content,"Close journal",closeDialog);
}
function openPuzzle(station) {
  puzzle={id:station.id,station,values:[...(station.initial||[])]};
  showDialog("puzzle",station.ui==="film"?"PUT MARA'S ESCAPE IN ORDER":station.ui==="power"?"GET THE EXIT WORKING":"RELEASE THE EMERGENCY LANTERN",station.label.replace(/^Use (the )?/i,""),panelHTML(puzzle,state),station.ui==="power"?"Restore power":station.ui==="film"?"Play the ending":"Run the sequence",submitPuzzle,"Leave the controls",closeDialog);
  document.querySelectorAll("[data-power]").forEach(button=>tapButton(button,()=>choosePuzzle(Number(button.dataset.power))));
  document.querySelectorAll("[data-choice]").forEach(button=>tapButton(button,()=>choosePuzzle(Number(button.dataset.choice))));
  tapButton($("puzzle-undo"),()=>{puzzle.values.pop();updatePanel(puzzle,state);});
  tapButton($("puzzle-reset"),()=>{puzzle.values=[];updatePanel(puzzle,state);});
  const notes=sceneFor(data,state).stations.filter(s=>s.kind==="note"&&state.notes.includes(s.id));
  if($("panel-clues"))$("panel-clues").innerHTML=notes.map(s=>'<p>'+escapeHTML(s.text)+'</p>').join("");
  updatePanel(puzzle,state);
}
function choosePuzzle(value) {
  if(!puzzle)return;
  if(puzzle.station.ui==="power"){
    if(value<0||value>=puzzle.values.length)return;
    puzzle.values[value]=1-puzzle.values[value];
  }else{
    const choice=puzzle.station.choices.find(c=>c.value===value);
    if(!choice||puzzle.values.includes(value)||puzzle.values.length>=puzzle.station.solution.length||choice.note&&!state.notes.includes(choice.note))return;
    puzzle.values.push(value);
  }
  updatePanel(puzzle,state);soundtrack.click?.();
}
function submitPuzzle() {
  if(!puzzle)return;const result=solve(data,state,puzzle.id,puzzle.values);
  if(!result.ok) {
    if(result.state)state=result.state;
    setText("puzzle-feedback",result.reason||result.message||"The mechanism rejected that order. Check your clues.");$("puzzle-feedback").classList.add("error");soundtrack.deny();syncUI();saveSnapshot();return;
  }
  const isFilm=puzzle.station.ui==="film";
  state=result.state;soundtrack.solve?.();saveSnapshot();
  if(isFilm){playEnding();return;}
  closeDialog();toast(result.message||"The mechanism is working. Your checkpoint is saved.",6);
}
function playEnding() {
  const frames=[["key","Mara takes the key from its hook."],["lock","Mara unlocks the door."],["exit","The missing seconds: Mara gets through."]];
  const content='<div class="film-playback" aria-label="Restored escape scene">'+frames.map(([art,caption],i)=>'<article id="film-frame-'+i+'" class="'+(i===0?'active':'')+'">'+artwork(art)+'<small>FRAME 0'+(i+1)+'</small><p>'+caption+'</p></article>').join('')+'</div><p id="film-caption" role="status">Mara takes the key from its hook.</p><p>The reel stays in the projector. Mara is beside it in C.</p><p><strong>Mara: “You kept the bridge. Now keep me.”</strong><br>Keep her with E, choose A at this gold circle, then leave together.</p>';
  showDialog("playback","THE MISSING SECONDS ARE RESTORED","Mara is still here.",content,"Find Mara",()=>{closeDialog();toast("Keep Mara beside the projector. Choose A at the gold circle, then leave together.",9);});
  let frame=0;
  const advance=()=>{
    if(panelKind!=="playback")return;
    if(++frame>=frames.length){setText("film-caption","The complete escape scene is playing.");return;}
    document.querySelectorAll(".film-playback article").forEach((node,i)=>node.classList.toggle("active",i===frame));
    setText("film-caption",frames[frame][1]);soundtrack.click?.();playbackTimer=setTimeout(advance,reducedMotion?350:900);
  };
  playbackTimer=setTimeout(advance,reducedMotion?350:900);
}
function useTarget() {
  if(mode!=="play"||cutting)return;
  target=nearbyTarget(data,state);
  if(!target){toast("Walk closer to a clue, control panel, prop, or hiding place.",3.5);return;}
  const actionTarget={...target};
  const previous=state.kept;const result=interact(data,state,actionTarget.id);
  if(!applyResult(result,false))return;
  const kind=result.kind||actionTarget.type;
  if(kind==="note") {
    const station=sceneFor(data,state).stations.find(s=>s.id===actionTarget.id);soundtrack.paper?.();saveSnapshot();
    showDialog("note","FILED IN YOUR JOURNAL",station.label.replace(/^(Read|Collect) (the )?/i,""),'<div class="note-paper">'+(station.art?'<div class="clue-art">'+artwork(station.art)+'</div>':'')+'<p>'+escapeHTML(station.text)+'</p><small>JOURNAL · '+escapeHTML(sceneFor(data,state).name.toUpperCase())+'</small></div>',"Keep the clue",closeDialog);
  } else if(kind==="code"||kind==="sequence")openPuzzle(sceneFor(data,state).stations.find(s=>s.id===actionTarget.id));
  else if(kind==="hide") {
    yaw=state.z>=0?0:Math.PI;pitch=-.05;clearControls();soundtrack.hide?.();toast(state.hunter?.seenHide===state.hiding?"It saw you enter. Leave and break its sight.":"You are hidden. Listen before stepping out.",5);
  } else if(kind==="leave") {soundtrack.hide?.();toast("Move quietly. There may still be footsteps nearby.",3.8);}
  else {if(actionTarget.type==="prop"){soundtrack.keep();toast(actionTarget.id==="mara"?result.message:state.kept?objectInfo(data,state,state.kept).name+" kept. "+(previous?"It replaces your previous prop.":"It survives your next cut."):"The prop stays behind.",actionTarget.id==="mara"?8:4);}else toast(result.message||"Checkpoint updated.");saveSnapshot();}
  syncUI();
}
function releaseProp() {
  if(mode!=="play"||!state.kept)return;
  if(applyResult(keep(data,state,state.kept),false)){soundtrack.click?.();saveSnapshot();toast("Anchor cleared. The prop returns to its original take.",3.8);}
}
async function changeTake(next) {
  if(mode!=="play"||cutting)return;const result=cut(data,state,next);
  if(!result.ok){toast(result.reason,3.5);soundtrack.deny();return;}
  cutting=true;clearControls();$("message").classList.add("hidden");setText("flash-label","TAKE "+data.takes[next].id);$("cut-flash").classList.add("on");soundtrack.cut();
  await new Promise(resolve=>setTimeout(resolve,reducedMotion?25:140));
  state=result.state;runStats.cuts++;soundtrack.setTake(state.take);world.setState(state);syncUI();saveSnapshot();
  await new Promise(resolve=>setTimeout(resolve,reducedMotion?25:160));
  $("cut-flash").classList.remove("on");cutting=false;
  if(exitOpen(data,state))toast(exitReason(data,state),4.5);else toast(sceneTakeName()+". The Cutter heard the cut.",3.2);
}
function nextTake() {changeTake((state.take+1)%sceneFor(data,state).takeCount);}
function doJump() {if(mode==="play"&&!cutting&&applyResult(jump(data,state),false))soundtrack.jump?.();}
function doCrouch() {if(mode==="play"&&!cutting&&applyResult(crouch(data,state),false)){touchSprint=false;keys.delete("ShiftLeft");keys.delete("ShiftRight");soundtrack.click?.();syncUI();}}
function doSprint() {
  if(mode!=="play"||cutting)return;
  if(!touchSprint&&state.crouched&&!applyResult(crouch(data,state,false),false))return;
  touchSprint=!touchSprint;
  toast(touchSprint?(state.exhausted?"Stamina is recovering. Keep moving; running resumes when the bar recharges.":"Run is on. Move the joystick; tap RUN again to walk."):"Run is off. Move quietly.",3);
  syncUI();
}
function doLight() {if(mode==="play"&&!cutting&&applyResult(toggleLight(data,state),false)){soundtrack.click?.();syncUI();}}
function hint() {if(mode==="play")toast(sceneFor(data,state).hints[nextHint(data,state)]||objectiveText(data,state),10);}
function restartLevel() {
  const deaths=state.deaths||0,jumps=state.jumps||0;state=makeState(data,state.scene,difficulty);state.deaths=deaths;state.jumps=jumps;
  $("dialog").classList.add("hidden");resetView();setMode("play");soundtrack.setScene?.(state.scene);soundtrack.setTake(0);saveSnapshot();syncUI();toast(sceneFor(data,state).intro,7);
}
function retryCheckpoint() {
  state=retry(data,state);$("dialog").classList.add("hidden");resetView();setMode("play");soundtrack.setScene?.(state.scene);soundtrack.setTake(state.take);saveSnapshot();syncUI();toast("Another chance. Your solved puzzles and collected clues are kept.",6);
}
function returnToTitle() {
  if(state.completed&&state.scene<2)saveSnapshot(makeState(data,state.scene+1,difficulty));else saveSnapshot(state,state.completed&&state.scene===2);
  $("dialog").classList.add("hidden");$("menu").classList.remove("hidden");$("ending").classList.add("hidden");setMode("menu");syncMenu();$("play-button").focus();
}
function syncMenu() {
  setText("play-label",saved?.finished?"Play again":saved?"Continue · Act "+(saved.scene+1):"Enter the cinema");$("new-game-button").classList.toggle("hidden",!saved||saved.finished);setDifficulty(difficulty);
}
function finishLevel() {
  if(completedHandled)return;completedHandled=true;soundtrack.complete(state.scene===2);clearControls();
  if(state.scene===2) {
    saveSnapshot(state,true);$("message").classList.add("hidden");$("ending").classList.remove("hidden");
    const minutes=Math.floor(runStats.elapsed/60),seconds=Math.floor(runStats.elapsed)%60;
    $("ending-stats").innerHTML='<span>03 ACTS FINISHED</span><span>'+runStats.cuts+' CUTS</span><span>'+(state.deaths||0)+' RETRIES</span><span>'+minutes+':'+String(seconds).padStart(2,"0")+'</span>';
    setMode("end");$("replay-button").focus();
  } else {
    const next=state.scene+1;const following=makeState(data,next,difficulty);following.deaths=state.deaths||0;following.jumps=state.jumps||0;saveSnapshot(following);
    const scene=data.scenes[next];
    showDialog("level","ACT 0"+(next+1)+" / 03",scene.name,'<p>'+escapeHTML(scene.intro)+'</p><p>'+escapeHTML(scene.subtitle)+'</p>',"Next location",()=>{
      state=following;$("dialog").classList.add("hidden");resetView();setMode("play");soundtrack.setScene?.(state.scene);soundtrack.setTake(0);saveSnapshot();syncUI();toast(scene.subtitle,7);
    });
  }
}
function captured() {
  if(deadHandled)return;deadHandled=true;soundtrack.caught?.();saveSnapshot();
  showDialog("death","THE CUTTER FOUND YOU","Cut short.",'<div class="caught-copy"><p>It followed the sound—or kept sight of you long enough to close the distance.</p><p>Break its sight around a wall before hiding. Crouch to stay quiet; sprint when you have a clear escape route.</p></div><p>Your solved puzzles and journal survive the checkpoint retry.</p>',"Try the checkpoint",retryCheckpoint,"Restart this level",restartLevel);
}

tapButton($("play-button"),()=>startGame());tapButton($("new-game-button"),()=>startGame(true));tapButton($("replay-button"),()=>startGame(true));
tapButton($("how-button"),howToPlay);
for(const [id,action] of [["pause-button",pauseGame],["journal-button",journal],["interact-button",useTarget],["drop-button",releaseProp],["cut-button",nextTake],["hint-button",hint],["jump-button",doJump],["crouch-button",doCrouch],["flashlight-button",doLight],["sprint-button",doSprint]])actionButton($(id),action);
tapButton($("dialog-primary"),()=>dialogAction());tapButton($("dialog-secondary"),()=>dialogSecondary());
document.querySelectorAll(".take-button").forEach(button=>actionButton(button,()=>changeTake(Number(button.dataset.target))));
document.querySelectorAll("[data-difficulty]").forEach(button=>tapButton(button,()=>setDifficulty(button.dataset.difficulty)));
$("home-link").addEventListener("click",event=>event.preventDefault());
tapButton($("home-link"),()=>{if(mode==="play")pauseGame();else if(mode!=="menu")returnToTitle();});
actionButton($("sound-button"),()=>{soundtrack.setMuted(!soundtrack.muted);syncSound();try{localStorage.setItem("cutaway-muted",soundtrack.muted?"1":"0");}catch{}if(!soundtrack.muted)soundtrack.start();});
tapButton($("fullscreen-button"),async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{toast("Fullscreen is unavailable here. The game still works in this view.");}});
document.addEventListener("fullscreenchange",()=>$("fullscreen-button").setAttribute("aria-label",document.fullscreenElement?"Exit fullscreen":"Enter fullscreen"));
window.addEventListener("keydown",event=>{
  if(event.code==="KeyM"&&!event.repeat&&!["INPUT","TEXTAREA"].includes(event.target.tagName)){$("sound-button").click();return;}
  if(mode==="dialog") {
    if(event.code==="Escape"){event.preventDefault();if(panelKind==="level"||panelKind==="death")dialogAction();else closeDialog();}
    if(event.code==="Tab") {
      const items=[...$("dialog").querySelectorAll("button:not(.hidden),input,summary")].filter(node=>!node.disabled&&node.getClientRects().length);
      const current=items.indexOf(document.activeElement);event.preventDefault();items[(current+(event.shiftKey?-1:1)+items.length)%items.length]?.focus();
    }
    if(panelKind==="puzzle"&&puzzle&&!event.repeat) {
      if(/^Digit[1-3]$/.test(event.code)){event.preventDefault();choosePuzzle(Number(event.code.slice(-1))-(puzzle.station.ui==="power"?1:0));}
      if(event.code==="Backspace"&&puzzle.station.ui!=="power"){event.preventDefault();puzzle.values.pop();updatePanel(puzzle,state);}
      if(event.code==="Enter"&&event.target.tagName!=="BUTTON"){event.preventDefault();if(!$("dialog-primary").disabled)submitPuzzle();}
    }
    return;
  }
  if(mode==="menu") {if(event.code==="Enter"&&!event.repeat&&event.target===document.body)startGame();return;}
  if(mode!=="play")return;
  if(["Space","ArrowUp","ArrowDown","ArrowLeft","ArrowRight","ControlLeft","ControlRight"].includes(event.code))event.preventDefault();
  if(event.code==="Escape"){pauseGame();return;}
  if(!event.repeat) {
    if(event.code==="Space")doJump();if(event.code==="KeyE")useTarget();if(event.code==="KeyQ")nextTake();
    if(event.code==="KeyX")releaseProp();
    if(event.code==="KeyC"||event.code==="ControlLeft"||event.code==="ControlRight")doCrouch();
    if(event.code==="KeyF")doLight();if(event.code==="KeyH")hint();if(event.code==="KeyJ")journal();
    if(["Digit1","Digit2","Digit3"].includes(event.code))changeTake(Number(event.code.slice(-1))-1);
  }
  if(mode==="play")keys.add(event.code);
});
window.addEventListener("keyup",event=>keys.delete(event.code));window.addEventListener("blur",()=>{clearControls();if(mode==="play")pauseGame();});
document.addEventListener("visibilitychange",()=>{if(document.hidden&&mode==="play")pauseGame();});window.addEventListener("pagehide",()=>{if(mode!=="menu")saveSnapshot(state,state.completed&&state.scene===2);});
document.addEventListener("pointerlockchange",()=>{const locked=Boolean(document.pointerLockElement);if(pointerWasLocked&&!locked&&mode==="play")pauseGame();pointerWasLocked=locked;});
window.addEventListener("mousemove",event=>{if(mode!=="play"||cutting||!document.pointerLockElement)return;yaw-=event.movementX*.0021;pitch=Math.max(-1.15,Math.min(1.05,pitch-event.movementY*.0019));});
$("world").addEventListener("pointerdown",event=>{if(mode!=="play"||lookingPointer!==null)return;event.preventDefault();if(!coarse()&&!qa)requestLook();lookingPointer=event.pointerId;lookPosition=[event.clientX,event.clientY];try{$("world").setPointerCapture(event.pointerId);}catch{}});
$("world").addEventListener("pointermove",event=>{if(mode!=="play"||cutting||document.pointerLockElement||lookingPointer!==event.pointerId)return;const dx=event.clientX-lookPosition[0],dy=event.clientY-lookPosition[1];yaw-=dx*.004;pitch=Math.max(-1.15,Math.min(1.05,pitch-dy*.0035));lookPosition=[event.clientX,event.clientY];});
function stopLook(event){if(lookingPointer===event.pointerId)lookingPointer=null;}
$("world").addEventListener("pointerup",stopLook);$("world").addEventListener("pointercancel",stopLook);$("world").addEventListener("lostpointercapture",stopLook);
function setJoystick(event) {
  const rect=$("joystick").getBoundingClientRect(),radius=rect.width*.34;
  let dx=(event.clientX-rect.left-rect.width/2)/radius,dy=(event.clientY-rect.top-rect.height/2)/radius;const length=Math.hypot(dx,dy);
  if(length>1){dx/=length;dy/=length;}touchX=dx;touchY=-dy;$("joystick-knob").style.transform="translate("+dx*radius*.8+"px,"+dy*radius*.8+"px)";
}
$("joystick").addEventListener("pointerdown",event=>{if(mode!=="play"||joystickPointer!==null)return;event.preventDefault();joystickPointer=event.pointerId;try{$("joystick").setPointerCapture(event.pointerId);}catch{}setJoystick(event);});
$("joystick").addEventListener("pointermove",event=>{if(joystickPointer===event.pointerId){event.preventDefault();setJoystick(event);}});
function stopJoystick(event){if(joystickPointer!==event.pointerId)return;joystickPointer=null;touchX=touchY=0;$("joystick-knob").style.transform="translate(0,0)";}
$("joystick").addEventListener("pointerup",stopJoystick);$("joystick").addEventListener("pointercancel",stopJoystick);$("joystick").addEventListener("lostpointercapture",stopJoystick);
$("world").addEventListener("webglcontextlost",event=>{
  event.preventDefault();graphicsFailure(null,"The graphics view was interrupted. Retry to return to your saved checkpoint, or try reduced graphics.");
});
window.addEventListener("beforeinstallprompt",event=>{event.preventDefault();installPrompt=event;$("install-button").classList.remove("hidden");});
tapButton($("install-button"),async()=>{if(!installPrompt)return;await installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;$("install-button").classList.add("hidden");});
if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
motionPreference.addEventListener?.("change",event=>{if(event.matches)reducedMotion=true;});

function graphicsFailure(error,message="The 3D view could not start. Try reduced graphics, or open the game in a current browser with 3D graphics enabled.") {
  graphicsInterrupted=true;clearControls();
  if(mode!=="menu")saveSnapshot(state,state.completed&&state.scene===2);
  if(mode==="play")pauseGame();
  window.CutawayStartup?.fail("graphics",message);
  if(error)console.error("Cutaway graphics startup:",error);
}

function tick(timestamp) {
  if(graphicsInterrupted)return;
  try {
  const raw=(timestamp-(tick.last||timestamp))/1000;tick.last=timestamp;const dt=Math.max(0,Math.min(.12,raw));let moving=0;
  if(mode==="play"&&!cutting&&!state.dead&&!state.completed) {
    if(keys.has("ArrowLeft"))yaw+=dt*1.5;if(keys.has("ArrowRight"))yaw-=dt*1.5;
    let forward=Number(keys.has("KeyW")||keys.has("ArrowUp"))-Number(keys.has("KeyS")||keys.has("ArrowDown"))+touchY;
    let strafe=Number(keys.has("KeyD"))-Number(keys.has("KeyA"))+touchX;const length=Math.hypot(forward,strafe);if(length>1){forward/=length;strafe/=length;}
    const before=state;state=step(data,state,{moveX:-Math.sin(yaw)*forward+Math.cos(yaw)*strafe,moveZ:-Math.cos(yaw)*forward-Math.sin(yaw)*strafe,sprint:touchSprint||keys.has("ShiftLeft")||keys.has("ShiftRight")},dt);runStats.elapsed+=dt;
    moving=dt?Math.min(1,Math.hypot(state.x-before.x,state.z-before.z)/dt/2.7):0;
    if(moving>.15&&state.grounded&&!state.hiding) {stepClock+=dt;if(stepClock>(state.crouched?.72:state.sprinting?.29:.48)){soundtrack.step(state.crouched);stepClock=0;}}
    if((state.landingCount||0)>(before.landingCount||0))soundtrack.land?.(state.lastImpact||.5);
    const hunter=state.hunter||{};const distance=Math.hypot((hunter.x||0)-state.x,(hunter.z||0)-state.z);
    const pan=distance?Math.max(-1,Math.min(1,((hunter.x-state.x)*Math.cos(yaw)-(hunter.z-state.z)*Math.sin(yaw))/distance)):0;
    const danger=hunter.mode==="chase"?1:hunter.mode==="search"?.55:hunter.mode==="investigate"?.35:Math.max(0,1-distance/11)*.25;
    soundtrack.setDanger?.(danger,pan);
    if(hunter.mode!=="dormant"&&hunter.mode!=="stunned"&&distance<18&&Math.hypot((hunter.x||0)-(before.hunter?.x||0),(hunter.z||0)-(before.hunter?.z||0))>.001) {hunterStepClock+=dt;if(hunterStepClock>(hunter.mode==="chase"?.33:.65)){soundtrack.hunterStep?.(pan,Math.max(.06,1-distance/18));hunterStepClock=0;}}
    if(danger>.3){heartbeatClock+=dt;if(heartbeatClock>(1.15-danger*.57)){soundtrack.heartbeat?.(danger);heartbeatClock=0;}}
    if(lastHunterMode!==hunter.mode&&hunter.mode==="chase")toast("It has you in sight. Break the line of sight before hiding.",4.3);lastHunterMode=hunter.mode;
    if(state.dead)captured();else if(state.completed)finishLevel();
    const signature=JSON.stringify([state.scene,state.flags,state.notes,state.kept]);
    if(signature!==lastCheckpointSignature||timestamp-lastSave>12000){saveSnapshot();lastSave=timestamp;lastCheckpointSignature=signature;}
  }
  if(timestamp-lastUI>100){syncUI();lastUI=timestamp;}
  world.render(state,mode,yaw,pitch,moving,dt,reducedMotion);world.adaptQuality(raw);frameCount++;
  if(!graphicsReady){graphicsReady=true;syncMenu();window.CutawayStartup?.ready();$("play-button").disabled=false;document.body.dataset.ready="true";}
  requestAnimationFrame(tick);
  } catch(error) {graphicsFailure(error);}
}

syncSound();syncMenu();
try {
  window.CutawayStartup?.starting();
  world=new FilmSet($("world"),data);syncUI();
  if(qa)Object.defineProperty(window,"__cutaway",{value:Object.freeze({snapshot:()=>({
    ...JSON.parse(JSON.stringify(state)),mode,yaw,pitch,brightness,reducedMotion,controls:{run:touchSprint,moveX:touchX,moveY:touchY,looking:lookingPointer!==null},target:target?{...target}:null,mark:editingMark(data,state),exitOpen:exitOpen(data,state),frames:frameCount,totalCuts:runStats.cuts,
    sound:{started:soundtrack.started,muted:soundtrack.muted,state:soundtrack.context?.state||"not-started",danger:soundtrack.danger||0},
    graphics:{calls:world.renderer.info.render.calls,triangles:world.renderer.info.render.triangles,textures:world.renderer.info.memory.textures,pixelRatio:world.renderer.getPixelRatio(),quality:world.lowGraphics?"low":"standard",shadows:world.renderer.shadowMap.enabled,canvasReadbackBlocked:Boolean(world.canvasReadbackBlocked)},
    mara:world.mara?{visible:world.mara.root.visible,following:state.kept==="mara",position:world.mara.root.position.toArray()}:null,
    progress:saved?{scene:saved.scene,finished:saved.finished}:null
  })}),writable:false,configurable:false});
  requestAnimationFrame(tick);
} catch(error) {
  graphicsFailure(error);
}
