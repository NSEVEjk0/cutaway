import data from "../data/puzzles.json";
import {FilmSet} from "./world.mjs";
import {Soundtrack} from "./audio.mjs";
import {makeState, sceneFor, nearbyObjects, keep, cut, move, editingMark, exitReason, exitOpen, nextHint, loadProgress} from "./rules.mjs";

const $ = id => document.getElementById(id);
const soundtrack = new Soundtrack();
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const touch = window.matchMedia("(pointer: coarse)").matches;
const qa = new URLSearchParams(location.search).get("qa") === "1";
let world;
let mode = "menu";
let state = makeState(data);
let yaw = 0;
let pitch = -.075;
let velocityX = 0;
let velocityZ = 0;
let target = null;
let keys = new Set();
let touchX = 0;
let touchY = 0;
let lookPointer = null;
let lookPosition = [0, 0];
let cutting = false;
let lastUI = 0;
let frameCount = 0;
let stepTime = 0;
let messageTimeout;
let blockedAt = 0;
let totalCuts = 0;
let startedAt = 0;
let pauseStartedAt = 0;
let pausedSeconds = 0;
let saved = null;
let dialogAction = () => hideDialog();
let dialogSecondary = () => {};
let lastFocus = null;
let hasPointerLock = false;
let completedHandled = false;

try {
  saved = loadProgress(data, localStorage.getItem("cutaway-progress"));
  soundtrack.muted = localStorage.getItem("cutaway-muted") === "1";
} catch {}

function useIcon(element, id) {
  element.querySelector("use").setAttribute("href", "#i-" + id);
}

function setMode(next) {
  mode = next;
  document.body.dataset.mode = mode;
  if (mode !== "play") {
    keys.clear(); touchX = touchY = velocityX = velocityZ = 0;
    if (document.pointerLockElement) document.exitPointerLock();
  }
}

function syncSound() {
  $("sound-button").setAttribute("aria-label", soundtrack.muted ? "Turn sound on" : "Mute sound");
  $("sound-button").setAttribute("aria-pressed", String(soundtrack.muted));
  useIcon($("sound-button"), soundtrack.muted ? "mute" : "sound");
}

function toast(text, duration = 4800) {
  $("message").textContent = text;
  $("message").classList.remove("hidden");
  clearTimeout(messageTimeout);
  messageTimeout = setTimeout(() => $("message").classList.add("hidden"), duration);
}

function saveProgress(scene, finished = false) {
  saved = {scene, finished};
  try { localStorage.setItem("cutaway-progress", JSON.stringify({version: 1, scene, finished})); } catch {}
}

function resetView() {
  yaw = 0; pitch = -.075;
  velocityX = velocityZ = 0;
  keys.clear(); completedHandled = false;
  target = null; lastUI = 0; stepTime = 0;
}

function startGame(fresh = false) {
  if (fresh || !saved || saved.finished) {
    state = makeState(data, 0);
    totalCuts = 0;
    try { localStorage.removeItem("cutaway-progress"); } catch {}
    saved = null;
  } else state = makeState(data, saved.scene);
  resetView();
  startedAt = performance.now();
  pausedSeconds = 0; pauseStartedAt = 0;
  $("menu").classList.add("hidden");
  $("ending").classList.add("hidden");
  $("dialog").classList.add("hidden");
  setMode("play");
  soundtrack.start().then(() => soundtrack.setTake(state.take));
  toast(state.scene === 0 ? "First: keep the bridge with E. Then cut to Take B with Space." : sceneFor(data, state).intro, 7500);
  syncUI();
}

function requestLook() {
  if (touch || qa || !world || !world.canvas.requestPointerLock) return;
  try {
    const result = world.canvas.requestPointerLock();
    if (result?.catch) result.catch(() => {});
  } catch {}
}

function syncUI() {
  const scene = sceneFor(data, state);
  document.body.dataset.take = String(state.take);
  $("scene-count").textContent = "SCENE 0" + (state.scene + 1) + " / 03";
  $("take-name").textContent = "TAKE " + data.takes[state.take].id;
  $("top-label").textContent = data.takes[state.take].name.toUpperCase();
  $("scene-name").textContent = scene.name;
  $("objective").textContent = scene.subtitle;
  document.querySelectorAll(".scene-progress i").forEach((node, i) => {
    node.classList.toggle("active", i === state.scene);
    node.style.opacity = i < state.scene ? ".6" : "1";
  });
  document.querySelectorAll(".take-button").forEach(node => {
    const take = Number(node.dataset.target);
    node.classList.toggle("hidden", take >= scene.takeCount);
    node.classList.toggle("active", take === state.take);
    node.setAttribute("aria-pressed", String(take === state.take));
  });
  $("held-name").textContent = state.kept ? data.objects[state.kept].name : "Nothing yet";
  useIcon($("held-icon"), state.kept || "cut");
  $("held-description").textContent = state.kept === "bridge" ? "The bridge will stay in the next take."
    : state.kept === "lamp" ? "Your lamp travels with you."
    : state.kept === "reel" ? "Keep this reel for the final projector."
    : "You can keep one prop at a time.";
  $("drop-button").classList.toggle("hidden", !state.kept);
  const mark = editingMark(data, state);
  $("mark-label").textContent = mark ? "At an editing mark" : "Find a golden editing mark";
  $("mark-dot").classList.toggle("ready", Boolean(mark));
  $("cut-button").classList.toggle("away", !mark);
  const objects = nearbyObjects(data, state).filter(id => id !== state.kept);
  target = objects[0] || null;
  $("prop-prompt").classList.toggle("hidden", !target);
  $("crosshair").classList.toggle("target", Boolean(target));
  if (target) {
    $("keep-label").textContent = "Keep " + data.objects[target].name.toLowerCase();
    useIcon($("keep-button"), target);
    $("prop-note").textContent = state.kept
      ? "This replaces your " + data.objects[state.kept].name.toLowerCase() + "."
      : target === "bridge" ? "The bridge will survive a cut." : "This prop will travel with you.";
  }
}

function chooseKeep(id = target) {
  if (mode !== "play" || cutting) return;
  if (!id) {
    toast(exitReason(data, state));
    return;
  }
  const result = keep(data, state, id);
  if (!result.ok) {toast(result.reason); soundtrack.deny(); return;}
  const previous = state.kept;
  state = result.state;
  soundtrack.keep();
  if (state.kept) {
    toast(data.objects[id].name + " kept." + (previous ? " Your " + data.objects[previous].name.toLowerCase() + " stays behind." : " It will survive your next cut."), 2800);
  } else toast("Keep slot cleared.", 2200);
  syncUI();
}

async function changeTake(next) {
  if (mode !== "play" || cutting) return;
  const result = cut(data, state, next);
  if (!result.ok) {toast(result.reason, 3500); soundtrack.deny(); return;}
  cutting = true;
  keys.clear(); velocityX = velocityZ = 0;
  $("message").classList.add("hidden");
  $("flash-label").textContent = "TAKE " + data.takes[next].id;
  $("cut-flash").classList.add("on");
  soundtrack.cut();
  await new Promise(resolve => setTimeout(resolve, reducedMotion ? 40 : 135));
  state = result.state; totalCuts++;
  soundtrack.setTake(next);
  world.setState(state);
  syncUI();
  await new Promise(resolve => setTimeout(resolve, reducedMotion ? 30 : 150));
  $("cut-flash").classList.remove("on");
  cutting = false;
  if (state.scene === 0 && state.take === 1 && state.kept === "bridge") toast("The bridge survived. The exit is open.", 3200);
  if (state.scene > 0 && exitOpen(data, state)) toast(exitReason(data, state), 3500);
}

function nextTake() {
  changeTake((state.take + 1) % sceneFor(data, state).takeCount);
}

function showDialog(kicker, title, content, buttonLabel, action, secondaryLabel = "", secondaryAction = () => {}) {
  lastFocus = document.activeElement;
  $("dialog-kicker").textContent = kicker;
  $("dialog-title").textContent = title;
  $("dialog-content").innerHTML = content;
  $("dialog-primary").querySelector("span").textContent = buttonLabel;
  $("dialog-secondary").textContent = secondaryLabel;
  $("dialog-secondary").classList.toggle("hidden", !secondaryLabel);
  dialogAction = action; dialogSecondary = secondaryAction;
  $("dialog").classList.remove("hidden");
  setMode("dialog");
  $("dialog-primary").focus();
}

function hideDialog() {
  $("dialog").classList.add("hidden");
  if (pauseStartedAt) {pausedSeconds += (performance.now() - pauseStartedAt) / 1000; pauseStartedAt = 0;}
  setMode($("menu").classList.contains("hidden") ? "play" : "menu");
  if (lastFocus?.isConnected) lastFocus.focus();
}

function instructions() {
  return '<div class="instructions">' +
    '<div class="instruction"><span>01</span><p><strong>Explore the room.</strong>Move with <kbd>W A S D</kbd>. Use your mouse or arrow keys to look around. On a phone, use the joystick and drag the room.</p></div>' +
    '<div class="instruction"><span>02</span><p><strong>Keep one prop.</strong>Walk near a bridge, lamp, or reel. Press <kbd>E</kbd>, or tap the keep button. Keeping another prop replaces the first.</p></div>' +
    '<div class="instruction"><span>03</span><p><strong>Change the take.</strong>Stand near a golden floor mark. Press <kbd>SPACE</kbd> or choose A, B, or C. Your kept prop survives. Find the exit in each scene.</p></div></div>';
}

function howToPlay() {
  if (mode === "play") pauseStartedAt = performance.now();
  showDialog("ON THE CALL SHEET", "Find your way out.", instructions(), "Got it", hideDialog);
}

function pauseGame() {
  if (mode === "dialog") {hideDialog(); return;}
  if (mode !== "play") return;
  pauseStartedAt = performance.now();
  const content = '<p>Your place in the scene is safe.</p>' + instructions() +
    '<button id="return-title" class="text-button">Return to title</button>';
  showDialog("A MOMENT BETWEEN TAKES", "On a short break.", content, "Back to the set", hideDialog, "Restart this scene", restartScene);
  $("return-title").addEventListener("click", returnToTitle);
}

function restartScene() {
  state = makeState(data, state.scene);
  resetView(); $("dialog").classList.add("hidden");
  if (pauseStartedAt) {pausedSeconds += (performance.now() - pauseStartedAt) / 1000; pauseStartedAt = 0;}
  setMode("play"); soundtrack.setTake(0); syncUI(); toast("A fresh take. " + sceneFor(data, state).intro, 4800);
}

function returnToTitle() {
  saveProgress(state.scene);
  $("dialog").classList.add("hidden");
  $("menu").classList.remove("hidden");
  $("play-label").textContent = "Continue · Scene " + (state.scene + 1);
  $("new-game-button").classList.remove("hidden");
  setMode("menu");
  $("play-button").focus();
}

function hint() {
  if (mode !== "play") return;
  toast(sceneFor(data, state).hints[nextHint(data, state)], 8500);
}

function finishScene() {
  if (completedHandled) return;
  completedHandled = true;
  keys.clear(); velocityX = velocityZ = 0;
  const final = state.scene === data.scenes.length - 1;
  soundtrack.complete(final);
  if (final) {
    saveProgress(state.scene, true);
    const seconds = Math.max(1, Math.round((performance.now() - startedAt) / 1000 - pausedSeconds));
    const minutes = Math.floor(seconds / 60);
    const time = minutes + ":" + String(seconds % 60).padStart(2, "0");
    $("ending-stats").innerHTML = "<span>03 SCENES FINISHED</span><span>" + totalCuts + " CUTS</span><span>" + time + " ON SET</span>";
    $("message").classList.add("hidden");
    $("ending").classList.remove("hidden");
    setMode("end");
    $("replay-button").focus();
  } else {
    const next = state.scene + 1;
    saveProgress(next);
    const scene = data.scenes[next];
    showDialog("SCENE 0" + (next + 1) + " / 03", scene.name, "<p>" + scene.intro + "</p><p>" + scene.subtitle + "</p>", "Next scene", () => {
      $("dialog").classList.add("hidden");
      state = makeState(data, next);
      resetView(); setMode("play"); soundtrack.setTake(0); syncUI();
      toast(scene.subtitle, 6500);
    });
  }
}

$("play-button").addEventListener("click", () => startGame());
$("new-game-button").addEventListener("click", () => startGame(true));
$("replay-button").addEventListener("click", () => startGame(true));
$("how-button").addEventListener("click", howToPlay);
$("keep-button").addEventListener("click", () => chooseKeep());
$("drop-button").addEventListener("click", () => chooseKeep(state.kept));
$("cut-button").addEventListener("click", nextTake);
$("hint-button").addEventListener("click", hint);
$("pause-button").addEventListener("click", pauseGame);
$("dialog-primary").addEventListener("click", () => dialogAction());
$("dialog-secondary").addEventListener("click", () => dialogSecondary());
document.querySelectorAll(".take-button").forEach(button => button.addEventListener("click", () => changeTake(Number(button.dataset.target))));
$("sound-button").addEventListener("click", () => {
  soundtrack.setMuted(!soundtrack.muted); syncSound();
  try {localStorage.setItem("cutaway-muted", soundtrack.muted ? "1" : "0");} catch {}
  if (!soundtrack.muted) soundtrack.start();
});
$("fullscreen-button").addEventListener("click", async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {toast("Fullscreen is unavailable in this browser.");}
});
document.addEventListener("fullscreenchange", () => {
  $("fullscreen-button").setAttribute("aria-label", document.fullscreenElement ? "Exit fullscreen" : "Enter fullscreen");
});

window.addEventListener("keydown", event => {
  if (event.code === "Tab" && mode === "play") {
    if (document.pointerLockElement) document.exitPointerLock();
  }
  if (event.code === "KeyM") {$("sound-button").click(); return;}
  if (mode === "menu" && event.code === "Enter" && !event.repeat) {startGame(); return;}
  if (mode === "dialog") {
    if (event.code === "Escape") {event.preventDefault(); if (state.completed) dialogAction(); else hideDialog();}
    if (event.code === "Tab") {
      const focusable = [...$("dialog").querySelectorAll("button:not(.hidden)")];
      const index = focusable.indexOf(document.activeElement);
      const next = (index + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length;
      event.preventDefault(); focusable[next].focus();
    }
    return;
  }
  if (mode !== "play") return;
  if (["Space","ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(event.code)) event.preventDefault();
  if (event.code === "Escape") {pauseGame(); return;}
  if (!event.repeat) {
    if (event.code === "Space") nextTake();
    if (event.code === "KeyE") chooseKeep();
    if (event.code === "KeyH") hint();
    if (["Digit1","Digit2","Digit3"].includes(event.code)) changeTake(Number(event.code.slice(-1))-1);
  }
  keys.add(event.code);
});
window.addEventListener("keyup", event => keys.delete(event.code));
window.addEventListener("blur", () => {keys.clear(); velocityX = velocityZ = touchX = touchY = 0;});
document.addEventListener("visibilitychange", () => {if (document.hidden && mode === "play") pauseGame();});
document.addEventListener("pointerlockchange", () => {
  const locked = Boolean(document.pointerLockElement);
  if (hasPointerLock && !locked && mode === "play") pauseGame();
  hasPointerLock = locked;
});
window.addEventListener("mousemove", event => {
  if (mode !== "play" || cutting || !document.pointerLockElement) return;
  yaw -= event.movementX * .0021;
  pitch = Math.max(-1.15, Math.min(1.02, pitch - event.movementY * .0019));
});
$("world").addEventListener("pointerdown", event => {
  if (mode !== "play") return;
  if (!touch && !qa) requestLook();
  lookPointer = event.pointerId; lookPosition = [event.clientX,event.clientY];
  try {$("world").setPointerCapture(event.pointerId);} catch {}
});
$("world").addEventListener("pointermove", event => {
  if (mode !== "play" || cutting || document.pointerLockElement || lookPointer !== event.pointerId) return;
  const dx = event.clientX - lookPosition[0], dy = event.clientY - lookPosition[1];
  yaw -= dx * .004; pitch = Math.max(-1.15, Math.min(1.02, pitch - dy * .0035));
  lookPosition = [event.clientX,event.clientY];
});
function stopLook(event) {if (event.pointerId === lookPointer) lookPointer = null;}
$("world").addEventListener("pointerup", stopLook);
$("world").addEventListener("pointercancel", stopLook);

let joystickPointer = null;
function setJoystick(event) {
  const rect = $("joystick").getBoundingClientRect();
  const radius = rect.width * .34;
  let dx = (event.clientX - rect.left - rect.width / 2) / radius;
  let dy = (event.clientY - rect.top - rect.height / 2) / radius;
  const distance = Math.hypot(dx,dy);
  if (distance > 1) {dx /= distance; dy /= distance;}
  touchX = dx; touchY = -dy;
  $("joystick-knob").style.transform = "translate(" + dx*radius*.8 + "px," + dy*radius*.8 + "px)";
}
$("joystick").addEventListener("pointerdown", event => {
  if (mode !== "play") return;
  event.preventDefault(); joystickPointer = event.pointerId;
  $("joystick").setPointerCapture(event.pointerId); setJoystick(event);
});
$("joystick").addEventListener("pointermove", event => {
  if (joystickPointer === event.pointerId) {event.preventDefault(); setJoystick(event);}
});
function stopJoystick(event) {
  if (joystickPointer !== event.pointerId) return;
  joystickPointer = null; touchX = touchY = 0;
  $("joystick-knob").style.transform = "translate(0,0)";
}
$("joystick").addEventListener("pointerup", stopJoystick);
$("joystick").addEventListener("pointercancel", stopJoystick);
$("world").addEventListener("webglcontextlost", event => {
  event.preventDefault();
  if (mode === "play") pauseGame();
  toast("The graphics context was interrupted. Reload to continue from your saved scene.", 60000);
});

function tick(timestamp) {
  const rawDelta = (timestamp - (tick.last || timestamp)) / 1000;
  const dt = Math.min(.12, rawDelta);
  tick.last = timestamp;
  let moving = 0;
  if (mode === "play" && !cutting && !state.completed) {
    if (keys.has("ArrowLeft")) yaw += dt * 1.4;
    if (keys.has("ArrowRight")) yaw -= dt * 1.4;
    let forward = Number(keys.has("KeyW") || keys.has("ArrowUp")) - Number(keys.has("KeyS") || keys.has("ArrowDown")) + touchY;
    let strafe = Number(keys.has("KeyD")) - Number(keys.has("KeyA")) + touchX;
    const length = Math.hypot(forward,strafe);
    if (length > 1) {forward /= length; strafe /= length;}
    const targetX = (-Math.sin(yaw)*forward + Math.cos(yaw)*strafe) * 3.0;
    const targetZ = (-Math.cos(yaw)*forward - Math.sin(yaw)*strafe) * 3.0;
    const ease = 1-Math.exp(-dt*15);
    velocityX += (targetX-velocityX)*ease;
    velocityZ += (targetZ-velocityZ)*ease;
    const previous = state;
    state = move(data,state,velocityX*dt,velocityZ*dt);
    const travelled = Math.hypot(state.x-previous.x,state.z-previous.z);
    moving = dt ? Math.min(1,travelled/dt/3) : 0;
    if (moving > .2) {
      stepTime += dt;
      if (stepTime > .51) {soundtrack.step(); stepTime = 0;}
    }
    if (length > .7 && travelled < .0005 && Math.abs(state.z)<2.1 && performance.now()-blockedAt>5000) {
      blockedAt=performance.now(); toast("The bridge is missing here. Bring it from another take.",3400);
    }
    if (state.completed) finishScene();
  }
  if (timestamp-lastUI>95) {syncUI();lastUI=timestamp;}
  world.render(state,mode,yaw,pitch,moving,dt,reducedMotion);
  world.adaptQuality(rawDelta);
  frameCount++;
  requestAnimationFrame(tick);
}

syncSound();
try {
  world = new FilmSet($("world"),data);
  if (saved && !saved.finished) {
    $("play-label").textContent = "Continue · Scene " + (saved.scene+1);
    $("new-game-button").classList.remove("hidden");
  } else $("play-label").textContent = saved?.finished ? "Play again" : "Play Cutaway";
  $("play-button").disabled = false;
  document.body.dataset.ready = "true";
  if (qa) {
    Object.defineProperty(window,"__cutaway",{value:Object.freeze({
      snapshot:()=>({
        ...state,mode,yaw,pitch,target,mark:editingMark(data,state),exitOpen:exitOpen(data,state),
        nearby:nearbyObjects(data,state),frames:frameCount,totalCuts,
        sound:{started:soundtrack.started,muted:soundtrack.muted,state:soundtrack.context?.state||"not-started"},
        graphics:{calls:world.renderer.info.render.calls,triangles:world.renderer.info.render.triangles,textures:world.renderer.info.memory.textures},
        progress:saved ? {...saved} : null
      })
    }),writable:false,configurable:false});
  }
  requestAnimationFrame(tick);
} catch (error) {
  $("load-error").classList.remove("hidden");
  $("load-error").textContent = "This browser could not start the 3D view. Try current Chrome, Edge, Firefox, or Safari with hardware acceleration enabled.";
  $("play-label").textContent = "3D view unavailable";
  console.error("Cutaway graphics startup:",error);
}
