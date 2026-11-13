export function makeState(data, scene = 0) {
  return {
    scene: Math.max(0, Math.min(data.scenes.length - 1, Math.floor(scene) || 0)),
    take: 0,
    kept: null,
    x: data.world.start[0],
    z: data.world.start[1],
    cuts: 0,
    completed: false
  };
}

export function sceneFor(data, state) {
  return data.scenes[state.scene];
}

export function nativeObject(data, state, id, take = state.take) {
  return Boolean(sceneFor(data, state).native[id]?.includes(take));
}

export function hasObject(data, state, id, take = state.take, kept = state.kept) {
  return kept === id || nativeObject(data, state, id, take);
}

export function objectOnSet(data, state, id) {
  return hasObject(data, state, id) && !(state.kept === id && data.objects[id].portable);
}

export function inGap(data, x, z) {
  return Math.abs(z) < data.world.gapHalfLength && Math.abs(x) < data.world.halfWidth;
}

export function walkable(data, state, x, z) {
  const w = data.world;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  if (Math.abs(x) > w.halfWidth || Math.abs(z) > w.halfLength) return false;
  if (inGap(data, x, z)) {
    return hasObject(data, state, "bridge") && Math.abs(x) <= w.bridgeHalfWidth;
  }
  return true;
}

export function editingMark(data, state) {
  const w = data.world;
  const near = Math.hypot(state.x - w.nearMark[0], state.z - w.nearMark[1]);
  if (near <= w.markRadius && state.z > w.gapHalfLength) return "near";
  if (sceneFor(data, state).farEditingMark) {
    const far = Math.hypot(state.x - w.farMark[0], state.z - w.farMark[1]);
    if (far <= w.markRadius && state.z < -w.gapHalfLength) return "far";
  }
  return null;
}

export function cut(data, state, take) {
  if (state.completed) return {ok: false, reason: "This scene is already complete."};
  if (!Number.isInteger(take) || take < 0 || take >= sceneFor(data, state).takeCount) {
    return {ok: false, reason: "That take is not part of this scene."};
  }
  if (take === state.take) return {ok: false, reason: "You are already in this take."};
  if (!editingMark(data, state)) {
    return {ok: false, reason: inGap(data, state.x, state.z)
      ? "Step off the bridge before making a cut."
      : "Stand at a golden editing mark to change takes."};
  }
  const next = {...state, take, cuts: state.cuts + 1};
  if (!walkable(data, next, next.x, next.z)) {
    return {ok: false, reason: "That cut would remove the floor beneath you."};
  }
  return {ok: true, state: next};
}

export function objectDistance(data, state, id) {
  if (!data.objects[id]) return Infinity;
  const p = data.objects[id].position;
  if (id === "bridge") {
    const x = Math.max(-0.85, Math.min(0.85, state.x));
    const z = Math.max(-data.world.gapHalfLength, Math.min(data.world.gapHalfLength, state.z));
    return Math.hypot(state.x - x, state.z - z);
  }
  return Math.hypot(state.x - p[0], state.z - p[1]);
}

export function nearbyObjects(data, state) {
  return Object.keys(sceneFor(data, state).native)
    .filter(id => objectOnSet(data, state, id) && objectDistance(data, state, id) <= data.objects[id].reach)
    .sort((a, b) => objectDistance(data, state, a) - objectDistance(data, state, b));
}

export function keep(data, state, id) {
  if (state.completed) return {ok: false, reason: "This scene is already complete."};
  if (!data.objects[id] || !Object.hasOwn(sceneFor(data, state).native, id)) {
    return {ok: false, reason: "That prop is not part of this scene."};
  }
  if (!objectOnSet(data, state, id) && state.kept !== id) {
    return {ok: false, reason: "That prop is not in this take."};
  }
  if (state.kept !== id && objectDistance(data, state, id) > data.objects[id].reach) {
    return {ok: false, reason: "Walk closer to that prop first."};
  }
  const next = {...state, kept: state.kept === id ? null : id};
  if (!walkable(data, next, next.x, next.z)) {
    return {ok: false, reason: "Step off the bridge before letting it go."};
  }
  return {ok: true, state: next};
}

export function exitOpen(data, state) {
  const scene = sceneFor(data, state);
  return state.take === scene.goalTake && (!scene.required || state.kept === scene.required);
}

export function exitReason(data, state) {
  const scene = sceneFor(data, state);
  if (state.take !== scene.goalTake) return "The exit opens in Take " + data.takes[scene.goalTake].id + ".";
  if (scene.required === "lamp" && state.kept !== "lamp") return "The exit sensor needs the lamp.";
  if (scene.required === "reel" && state.kept !== "reel") return "The projector needs the film reel.";
  return "The exit is open. Walk into the light.";
}

export function atExit(data, state) {
  return state.z < data.world.exitZ && Math.abs(state.x) < 1.15 && exitOpen(data, state);
}

export function move(data, state, dx, dz) {
  if (state.completed || !Number.isFinite(dx) || !Number.isFinite(dz)) return {...state};
  const distance = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(distance / 0.12));
  // Substeps prevent movement across a missing bridge during a slow frame.
  const next = {...state};
  for (let i = 0; i < steps; i++) {
    if (walkable(data, next, next.x + dx / steps, next.z)) next.x += dx / steps;
    if (walkable(data, next, next.x, next.z + dz / steps)) next.z += dz / steps;
  }
  if (atExit(data, next)) next.completed = true;
  return next;
}

export function nextHint(data, state) {
  if (state.scene === 0) {
    if (state.take === 1 && state.kept === "bridge") return 2;
    if (state.kept === "bridge") return 1;
    return 0;
  }
  if (state.scene === 1) {
    if (state.z < -data.world.gapHalfLength && state.kept === "lamp") return 2;
    if (state.kept === "lamp") return 1;
    return 0;
  }
  if (state.kept === "reel" && state.z < -data.world.gapHalfLength) return 2;
  if (state.kept === "reel") return 1;
  return 0;
}

export function loadProgress(data, raw) {
  try {
    const p = JSON.parse(raw);
    if (!p || p.version !== 1 || !Number.isInteger(p.scene) || p.scene < 0 || p.scene >= data.scenes.length) return null;
    return {scene: p.scene, finished: p.finished === true};
  } catch {
    return null;
  }
}
