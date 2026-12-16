'use strict';
let player;
const fleet = [],
  reserve = [],
  foes = [],
  units = [],
  // The water shader needs a constant array length even when the roster changes.
  wakes = Array.from({ length: Math.max(maxEnemies + 1, chapterStarts.length) }, () => new T.Vector4());
const keys = new Set(),
  rounds = [],
  particles = [];
const cooldown = 1.65,
  radarScale = 197 / 200;
let active = false,
  dirty = true;
let yaw,
  pitch,
  clock = 0,
  recoil,
  damage,
  aimTime = 0,
  pendingYaw = 0,
  edgePan = 0,
  desiredScopePitch = 0,
  noticeTime = 0,
  trigger = false;
// Angles are in radians; speeds are per second, independent of rendering FPS.
const traverseSpeed = 1.02,
  elevationSpeed = 0.46,
  magnification = 4;
let scoped = false,
  scopePitch = 0,
  ride = 0,
  travelPhase = 0;
const gunAxis = new V(),
  pivot = new V(),
  aim = new V(),
  ray = new V(),
  temp = new V(),
  flash = new T.PointLight(0xffa638, 0, 16);
scene.add(flash);
function attachMarker(e) {
  e.body.visible = false;
  e.marker = document.createElement('div');
  e.marker.hidden = true;
  e.marker.className = 'marker';
  e.marker.innerHTML = '<i></i><div></div><span></span>';
  $('markers').append(e.marker);
}
function customEnemies(count) {
  while (reserve.length < count) {
    const enemy = reserve.length ? copyEnemy(reserve[0]) : tank(true);
    attachMarker(enemy);
    reserve.push(enemy);
  }
  return reserve.slice(0, count);
}
let chapterFleet;
function storyEnemies(count) {
  chapterFleet ??= [];
  while (chapterFleet.length < count) {
    const i = chapterFleet.length;
    const profile = chapterTypes[i % chapterTypes.length];
    const source = chapterFleet.find((e) => e.profile === profile);
    const e = source ? copyEnemy(source) : tank(true, profile.variant);

    e.profile = profile;
    attachMarker(e);
    chapterFleet.push(e);
  }
  return chapterFleet.slice(0, count);
}
// Arcade balance values. Each hit consumes one of three armor segments in that zone.
const zones = {
  left: { name: '左履带', shield: 0.58, failure: '断裂' },
  engine: { name: '动力舱', shield: 0.3, failure: '失速' },
  right: { name: '右履带', shield: 0.58, failure: '断裂' },
  turret: { name: '炮塔', shield: 0.37, failure: '转向迟缓' },
  hull: { name: '车体', shield: 0.32, failure: '护甲耗尽' },
  gun: { name: '炮身', shield: 0.61, failure: '失效' },
};
const zoneIDs = Object.keys(zones);
const repairDuration = 4,
  normalSensitivity = 0.8;
const aimFactor = [1, 0.78, 0.55, 0.34],
  rotationFactor = [1, 0.82, 0.59, 0.3];
let repairTime = 0,
  warningUntil = 0;
for (const id of zoneIDs) {
  const row = document.createElement('div');
  row.id = 'zone-' + id;
  row.innerHTML = '<span>' + zones[id].name + '</span><b></b><i></i>';
  $('zones').append(row);
}

function mobility(u) {
  const slow = chapter === 3 && u === player && titan?.slow > 0 ? 0.42 : 1;
  return slow * [1, 0.8, 0.52, 0][max(u.wear.left, u.wear.right)] * [1, 0.82, 0.56, 0.24][u.wear.engine];
}
function resetArmor(u) {
  u.wear = {};
  for (const id of zoneIDs) {
    u.wear[id] = 0;
    showDamage(u, id, 0);
  }
}
function applyHit(
  u,
  id,
  collisionLoss = 0,
  notify = true,
  localPoint = null,
  throughWater = false,
  shotDamage = 14,
) {
  if (!u.hp) return;
  const zone = zones[id],
    before = u.wear[id];
  const absorbed = (zone.shield * (3 - before)) / 3;
  const lost = min(
    u.hp,
    Math.max(
      1,
      Math.round(
        collisionLoss
          ? collisionLoss * (1 - absorbed * 0.45)
          : (u.enemy ? 44 : shotDamage) * (1 - absorbed) * (throughWater ? 0.5 : 1),
      ),
    ),
  );
  u.hp = max(0, u.hp - lost);
  const stage = (u.wear[id] = min(3, before + 1));
  showDamage(u, id, stage);
  if (localPoint)
    for (const mesh of u.surfaces) {
      if (mesh.userData.module === id) {
        mesh.userData.dents[stage - 1].set(
          localPoint.x,
          localPoint.y,
          localPoint.z,
          collisionLoss ? 0.82 : 0.38,
        );
      }
    }
  if (!mobility(u)) u.speed = 0;
  if (!u.hp) wreckVehicle(u);
  const prefix = collisionLoss ? '撞击 · ' : throughWater ? '水下命中 · ' : '';
  const state = stage === 3 ? zone.failure : ['', '轻损', '重损'][stage];
  if (u.enemy) {
    if (!notify) return;
    $('feedback').textContent = u.hp ? prefix + zone.name + state + '  −' + lost : '击毁 +1';
    noticeTime = clock + 1.35;
  } else {
    // Keep the exterior hidden while looking through the scope, even on taking damage.
    damage = 1;
    $('warning').textContent = prefix + zone.name + state + '　耐久 −' + lost;
    warningUntil = clock + 2;
  }
}
function updateRepair(dt) {
  const eligible =
    (keys.has('KeyR') || pad.repair) &&
    !pad.drive &&
    !pad.turn &&
    !trigger &&
    abs(player.speed) < 0.2 &&
    !['KeyW', 'KeyS', 'KeyA', 'KeyD'].some((k) => keys.has(k)) &&
    zoneIDs.some((id) => player.wear[id]);
  repairTime = eligible ? repairTime + dt : 0;
  if (repairTime >= repairDuration) {
    resetArmor(player);
    repairTime = 0;
    $('warning').textContent = '抢修完成';
    warningUntil = clock + 1.5;
  }
}

// Cast only through the distance traveled this frame. Model-space parts follow the
// live hull, turret and gun, including when the player's exterior is hidden in scope.
const hitRay = new T.Raycaster(),
  contacts = [];
function contactWith(u, from, dir, limit) {
  hitRay.set(from, dir);
  hitRay.far = limit;
  if (
    hitRay.ray.distanceSqToPoint(u.body.position) > 81 ||
    from.distanceToSquared(u.body.position) > (limit + 9) ** 2
  )
    return null;
  u.body.updateWorldMatrix(true, true);
  contacts.length = 0;
  for (const mesh of u.surfaces) {
    if (mesh.parent.visible) mesh.raycast(hitRay, contacts);
  }
  let nearest = null;
  for (const c of contacts) if (!nearest || c.distance < nearest.distance) nearest = c;
  return nearest;
}

function smoke(u, dt) {
  if (u.wreck) return wreckSmoke(u, dt);
  if (!u.hp || (!u.enemy && scoped)) return;
  for (const id of zoneIDs) {
    const stage = u.wear[id];
    if (stage < 2 || Math.random() > dt * (stage === 3 ? 5 : 1.75)) continue;
    const offset = {
      left: [-1.83, 0.95, 2.7],
      right: [1.83, 0.95, 2.7],
      gun: [0, 0, -3.2],
      engine: [0, 1.72, 2.2],
      hull: [0.9, 1, 3.32],
      turret: [-0.68, 1, 0.74],
    }[id];
    const pos = u.modules[id].localToWorld(new V(...offset));
    puff(pos, stage === 3 ? 0x1e1c18 : 0x655e51, stage === 3 ? 1.45 : 1, 1.25, 0.62);
    if (stage === 3 && Math.random() < 0.4) puff(pos, 0xff8b23, 0.62, 0.26, 0.9, true);
  }
}
function updateLens() {
  const baseFov = camera.aspect < 1.3 ? 64 : 54;
  camera.fov = scoped ? (360 / pi) * Math.atan(Math.tan((baseFov * pi) / 360) / magnification) : baseFov;
  camera.updateProjectionMatrix();
  // Projected size, including portrait FOV and the actual optical zoom.
  lensScale.value = camera.projectionMatrix.elements[5] * Math.tan((baseFov * pi) / 360);
  $('hud').classList.toggle('scoped', scoped);
  $('scope').setAttribute('aria-pressed', String(scoped));
  $('scope').querySelector('span').textContent = scoped ? '退出' : '开镜';
  $('zoomKey').textContent = scoped ? '右键退出' : '右键开镜';
  dirty = true;
}
function resize() {
  camera.aspect = innerWidth / innerHeight;
  updateLens();
  dirty = true;
  // Limit offscreen buffers on high-DPI phones. DOM controls stay at native resolution.
  const budget = touchDevice ? min(1.6, Math.sqrt(960000 / (innerWidth * innerHeight))) : Infinity;
  renderer.setPixelRatio(
    min(devicePixelRatio, budget, renderer.capabilities.maxTextureSize / max(innerWidth, innerHeight)),
  );
  renderer.setSize(innerWidth, innerHeight);
}
addEventListener('resize', resize);
resize();
function distance(a, b) {
  return hypot(a.x - b.x, a.z - b.z);
}
function pose(u) {
  const { x, z, angle, body } = u;
  // Fit the body to the ground under both tracks. A narrow pit between them
  // must not pull the entire hull down to the lowest point of the bowl.
  let height = onDeck(x, z) ? 1.52 : terrainHeight(x, z);
  const c = cos(angle),
    s = sin(angle);
  let forwardGrade = onDeck(x, z) ? 0 : gradeAt(x, z, s, -c, terrainHeight);
  let rightGrade = onDeck(x, z) ? 0 : gradeAt(x, z, c, s, terrainHeight);
  if (impactTiles.size) {
    let right = 0,
      rear = 0;
    for (const w of [-1.57, 1.57])
      for (const l of [-2.1, 0, 2.1]) {
        const px = x + w * c - l * s,
          pz = z + w * s + l * c;
        const offset = onDeck(px, pz) ? 0 : craterAt(px, pz);
        height += offset / 6;
        right += (offset * w) / (6 * 1.57 ** 2);
        rear += (offset * l) / (4 * 2.1 ** 2);
      }
    rightGrade += right;
    forwardGrade -= rear;
  }
  body.position.set(x, height + u.lift, z);
  // The moving sun shadow remains visible when the tracks leave the ground.
  u.contactShadow.visible = !u.airborne && u.lift < 0.12;
  const tilt = Math.atan(forwardGrade) + u.nose;
  body.rotation.set(tilt, -angle, Math.atan(rightGrade * cos(tilt)), 'YXZ');
  if (u.enemy) u.turret.rotation.y = angle - u.bearing;
  u.gun.position.z = -1.26 + u.kick * 0.53;
}
function freeSpawn(u, x, z, angle) {
  return locateSpawn(x, z, (px, pz) => vehicleContact(u, px, pz, angle));
}
function leaveBattle() {
  cancelAnimationFrame(battleFrame);
  clearBattle();
  unloadMap();
  renderer.renderLists.dispose();
}
function clearBattle() {
  pad.cancel();
  for (let e of [...rounds, ...particles]) removeEffect(e);
  rounds.length = particles.length = 0;
  clearPrints();
  for (const wake of wakes) wake.set(0, 0, 0, 0);
  resetFences();
  resetImpacts();
  resetDestruction();
  wrecks.clear();
  for (const u of units) {
    restoreVehicle(u);
    u.hp = 0;
    u.body.visible = false;
    if (u.marker) u.marker.hidden = true;
  }
  units.length = foes.length = 0;
}
function reset(nextMode = 'play', story = chapter) {
  clearBattle();
  switchMap(story);
  if (chapter === 2) resetFort();
  if (chapter === 3) resetTitan();
  if (chapter !== 3) initializeRoutes();
  navGoal = -1;
  const variant = campaign ? 0 : deployment.variant;
  player = fleet[variant] ??= tank(false, variant);
  const starts =
    chapter === 3
      ? [[0, 195, 0]]
      : chapter === 2
        ? iceStarts
        : campaign
          ? chapterStarts
          : [
              [deployment.x, deployment.z, 0],
              [-14, -44, 2.8],
              [22, 35, -1.9],
              [-141, 106, 1],
              [355, -158, -2.8],
              [-360, -275, 2.2],
              [648, 392, -1.1],
              [-625, 560, 0.35],
              [70, -735, 2.94],
              [765, -632, -2.1],
              [-585, -722, 2.45],
            ];
  if (chapter !== 3)
    foes.push(...(campaign ? storyEnemies(starts.length - 1) : customEnemies(deployment.count)));
  units.push(player, ...foes);
  units.forEach((u, i) => {
    const [sx, sz, angle] = starts[i];
    const { x, z } = freeSpawn(u, sx, sz, angle);
    Object.assign(u, {
      x,
      z,
      angle,
      bearing: i ? angle : 0,
      alerted: false,
      nextRoute: 0,
      orbit: 1,
      bumpUntil: 0,
      wallUntil: 0,
      ramUntil: 0,
      bloom: 0,
      throttle: 0,
      slip: 0,
      crossings: new Set(),
      lift: 0,
      liftSpeed: 0,
      nose: 0,
      airborne: false,
      wakeTime: 0,
      reverseUntil: 0,
      stuck: 0,
      hp: 100,
      speed: 0,
      wait: i ? (campaign ? 1.6 : 9 + i * 2) : 0,
      kick: 0,
    });
    u.previousX = x;
    u.previousZ = z;
    u.previousAngle = angle;
    for (const node of [u.modules.left, u.modules.right]) {
      node.lastPrint = null;
      node.belt.userData.phase.value = node.userData.spin.value = 0;
    }
    resetArmor(u);
    u.body.visible = true;
    pose(u);
  });
  repairTime = warningUntil = 0;
  $('warning').textContent = '';
  yaw = pendingYaw = edgePan = desiredScopePitch = 0;
  pitch = chapter === 3 ? 0.016 : chapter === 2 ? 0.004 : campaign ? 0.066 : 0.145;
  ride = travelPhase = scopePitch = 0;
  boomLength = 1;
  scoped = false;
  player.turret.rotation.y = player.angle;
  player.gun.rotation.x = 0;
  updateLens();
  recoil = damage = clock = noticeTime = 0;
  aimTime = -1;
  flash.intensity = 0;
  $('feedback').textContent = '';
  $('menu').hidden = true;
  mode = nextMode;
  dirty = true;
  active = false;
  last = performance.now();
}
let motor, volume;
function enableAudio() {
  if (!window.AudioContext || muted) return;
  if (!audio) {
    audio = new AudioContext();
    motor = audio.createOscillator();
    volume = audio.createGain();
    motor.type = 'triangle';
    motor.frequency.value = 35;
    volume.gain.value = 0.03;
    motor.connect(volume).connect(audio.destination);
    motor.start();
  }
  audio.resume();
}
function boom(strength) {
  if (!audio || muted) return;
  const buffer = audio.createBuffer(1, audio.sampleRate * 0.85, audio.sampleRate),
    data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const source = audio.createBufferSource(),
    gain = audio.createGain(),
    filter = audio.createBiquadFilter();
  source.buffer = buffer;
  filter.type = 'lowpass';
  const t = audio.currentTime;
  filter.frequency.setValueAtTime(1800, t);
  filter.frequency.exponentialRampToValueAtTime(70, t + 0.42);
  gain.gain.setValueAtTime(strength, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.84);
  source.connect(filter).connect(gain).connect(audio.destination);
  source.start();
}
function stop(state) {
  mode = state;
  pendingYaw = edgePan = 0;
  repairTime = 0;
  keys.clear();
  pad.cancel();
  $('atlas').hidden = true;
  trigger = false;
  audio?.suspend();
  if (document.pointerLockElement) document.exitPointerLock();
  $('menu').hidden = false;
  $('nextChapter').hidden = !((chapter === 1 || chapter === 2) && state === 'victory');
  $('resume').hidden = state !== 'paused';
  $('headline').textContent = {
    paused: '战斗暂停',
    victory:
      chapter === 3
        ? '首脑风暴 · 通关'
        : chapter === 2
          ? '冲锋陷阵 · 通关'
          : campaign
            ? '初露锋芒 · 通关'
            : '山谷已占领',
    defeat: '战车被击毁',
  }[state];
  $('debrief').hidden = !campaign;
  if (chapter === 3) {
    $('debrief').textContent =
      state === 'victory'
        ? '镇岳已倒下。电台里终于传来了车队的呼叫，风鸣平原恢复通行。'
        : '摧毁镇岳。击毁一条腿即可阻止升空，屏障期间瞄准驾驶舱。';
    $('result').textContent =
      '机甲剩余耐久 ' + titan.hp + ' / ' + titanLife + '　 ·　整车耐久 ' + player.hp + '%';
    return;
  }
  $('debrief').textContent =
    chapter === 2
      ? state === 'victory'
        ? '冰峡的炮声停了。补给车队已安全通过霜脊。'
        : fortOrder()
      : state === 'victory'
        ? '赤峰哨站：环山公路已畅通。第一支车队正驶入南麓镇。'
        : '任务目标　消灭赤峰周围全部 12 辆敌车';
  $('result').textContent =
    (chapter === 2 ? '已摧毁目标 ' + fortCount() + '/3　 ·　守军 ' : '已击毁 ') +
    foes.filter((u) => !u.hp).length +
    ' / ' +
    foes.length +
    '　 ·　 整车耐久 ' +
    player.hp +
    '%';
}
function capture() {
  if (document.pointerLockElement) return;
  try {
    $('world')
      .requestPointerLock?.()
      ?.catch(() => {});
  } catch {}
}
function resume(event) {
  mode = 'play';
  dirty = true;
  $('menu').hidden = true;
  enableAudio();
  if (!document.documentElement.classList.contains('touch') || event?.pointerType === 'mouse') capture();
  last = performance.now();
}
$('sound').onclick = toggleAudio;
$('pause').onclick = () => stop('paused');
$('resume').onclick = resume;
$('restart').onclick = (event) => {
  reset();
  resume(event);
};
addEventListener('keydown', (e) => {
  if (e.code === 'Tab' && mode === 'play') {
    pad.cancel();
    pendingYaw = edgePan = 0;
    trigger = false;
    e.preventDefault();
    if (!e.repeat) {
      $('atlas').hidden = false;
      drawAtlas();
    }
    return;
  }
  if (e.repeat) return;
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) repairTime = 0;
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (mode === 'play') stop('paused');
    else if (mode === 'paused' && e.code === 'KeyP') resume();
  } else if (mode === 'play') {
    keys.add(e.code);
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) active = true;
    enableAudio();
  }
});
addEventListener('keyup', (e) => {
  if (e.code === 'Tab') $('atlas').hidden = true;
  keys.delete(e.code);
  if (e.code === 'KeyR') repairTime = 0;
});
addEventListener('blur', () => {
  if (mode === 'play') stop('paused');
});
document.addEventListener('pointerlockchange', () => {
  edgePan = 0;
  if (!document.pointerLockElement && mode === 'play') stop('paused');
});
function toggleScope() {
  pendingYaw = edgePan = 0;
  scoped = !scoped;
  if (scoped) {
    // Start looking along the current turret, including any unfinished rotation.
    yaw = player.bearing;
    desiredScopePitch = scopePitch = -Math.asin(clamp(gunAxis.y, -1, 1));
  }
  player.body.visible = !scoped;
  aimTime = clock;
  updateLens();
}
$('world').addEventListener('contextmenu', (e) => e.preventDefault());
$('world').addEventListener('mousedown', (e) => {
  if (e.sourceCapabilities?.firesTouchEvents) return;
  if (!$('atlas').hidden || mode !== 'play' || (e.button !== 0 && e.button !== 2)) return;
  e.preventDefault();
  enableAudio();
  capture();
  if (e.button === 2) {
    toggleScope();
    return;
  }
  startFiring();
});
function startFiring() {
  active = true;
  repairTime = 0;
  trigger = true;
  if (!player.wait) shoot(player);
}
addEventListener('mouseup', (e) => {
  if (!e.sourceCapabilities?.firesTouchEvents && e.button === 0) trigger = false;
});
// Keep the view close to the turret, but retain motion from fast swipes between
// frames. Only the relative bearing wraps, so a drag may span several turns.
function advanceView(dt) {
  const lead = scoped ? 0.075 : 0.44;
  const gap = wrap(yaw - player.bearing);
  const step = clamp(pendingYaw, min(0, -lead - gap), max(0, lead - gap));
  pendingYaw -= step;
  yaw = wrap(yaw + step);
  if (edgePan && !pendingYaw) {
    const pan =
      (edgePan * dt * traverseSpeed * aimFactor[player.wear.gun]) / (scoped ? magnification : 1);
    yaw = wrap(yaw + clamp(pan, min(0, -lead - gap - step), max(0, lead - gap - step)));
    aimTime = clock;
  }
  if (edgePan || pendingYaw) dirty = true;
  if (scoped) {
    const current = -Math.asin(clamp(gunAxis.y, -1, 1));
    scopePitch = clamp(desiredScopePitch, current - 0.05, current + 0.05);
  }
}
// Locked mouse events are relative. With a free cursor, only genuine mouse
// pointers may pan at the edge. Touch contacts are owned by touch.js.
document.addEventListener('mousemove', (e) => {
  if (
    document.pointerLockElement &&
    !e.sourceCapabilities?.firesTouchEvents &&
    $('atlas').hidden &&
    mode === 'play'
  )
    lookAround(e.movementX, e.movementY);
});
$('world').addEventListener('pointermove', (e) => {
  if (document.pointerLockElement || e.pointerType !== 'mouse' || !$('atlas').hidden || mode !== 'play')
    return;
  edgePan = e.clientX < 18 ? -1 : e.clientX >= innerWidth - 18 ? 1 : 0;
  lookAround(e.movementX, e.movementY);
});
$('world').addEventListener('pointerleave', (e) => {
  if (e.pointerType === 'mouse') edgePan = 0;
});
function lookAround(dx, dy) {
  dirty = true;
  const scale = (normalSensitivity * aimFactor[player.wear.gun]) / (scoped ? magnification : 1);
  dy *= 0.0017 * scale;
  if (dx * pendingYaw < 0) pendingYaw = 0;
  pendingYaw += dx * 0.0026 * scale;
  if (scoped) desiredScopePitch = clamp(desiredScopePitch + dy, chapter === 3 ? -1.44 : -0.25, 0.18);
  pitch = clamp(pitch + dy, chapter === 3 ? -1.31 : chapter === 2 ? -0.205 : -0.025, 0.39);
  advanceView(0);
  aimTime = clock;
}
// Build up drive torque gradually. Reversing has a braking phase before
// the opposite direction can engage, including for computer-controlled vehicles.
function accelerate(u, target, dt) {
  const power = mobility(u);
  if (!power || !u.hp) {
    u.speed = u.throttle = 0;
    return;
  }
  const factor = wadingFactor(waterDepth(u.x, u.z));
  target *= factor;
  const reversing = target * u.speed < 0;
  const slowing = reversing || abs(target) < abs(u.speed);
  if (reversing) target = 0;
  u.throttle = slowing || !target ? 0 : min(1, u.throttle + dt * 1.75);
  const rate = slowing
    ? reversing
      ? 10
      : 6.8
    : power * (1.3 + 3.55 * u.throttle) * (1 - (0.36 * abs(u.speed)) / 13);
  const response = slowing ? rate + (1 - factor) * 8 : rate * factor;
  u.speed += clamp(target - u.speed, -dt * response, dt * response);
}
function drive(u, dt) {
  moveVehicle(u, u.speed * dt);
  suspension(u, dt);
  updateTreads(u, u.slip * 3.6 * dt);
  if (u.airborne) return;
  if (waterDepth(u.x, u.z) > 0) {
    if (u.hp && abs(u.speed) > 0.5 && distance(player, u) < 80) {
      u.wakeTime -= dt;
      if (u.wakeTime <= 0) {
        u.wakeTime = 0.13;
        bowSpray(u);
      }
    }
  } else if ((u.slip || abs(u.speed) > 2) && Math.random() < dt * 12) {
    const p = new V(rand(-1.7, 1.7), 0.34, 2.55).applyMatrix4(u.body.matrixWorld);
    puff(p, 0xbfa783, 1.45, 0.68, 0.28);
  }
}
function wrap(a) {
  return atan2(sin(a), cos(a));
}
function steer(dt) {
  const key = (k) => Number(keys.has('Key' + k)),
    p = player;
  const movement = mobility(p);
  const turnInput = clamp(key('D') - key('A') + pad.turn, -1, 1);
  const driveInput = clamp(key('W') - key('S') + pad.drive, -1, 1);
  const turn = turnVehicle(
    p,
    turnInput * dt * 1.13 * movement * Math.sqrt(wadingFactor(waterDepth(p.x, p.z))),
  );
  // Stabilise the view while aiming or steering by touch. Only keyboard
  // driving without manual aim engages automatic camera follow.
  const follow = !scoped && !pad.engaged && !edgePan && !pendingYaw && clock - aimTime > 0.25;
  if (follow) yaw += turn;
  else p.turret.rotation.y += turn;
  if (follow && clock - aimTime > 1.1 && driveInput > 0 && !turn && abs(wrap(p.angle - yaw)) < 0.55)
    yaw += wrap(p.angle - yaw) * (1 - Math.exp(-1.45 * dt));
  accelerate(p, driveInput * (driveInput > 0 ? 13 : 8) * movement, dt);
  $('alert').textContent = max(abs(p.x), abs(p.z)) > 970 ? '接近战区边界' : '';
  const oldX = p.x,
    oldZ = p.z,
    oldHeight = p.body.position.y;
  if (chapter === 3) landingPush(dt);
  drive(p, dt);
  pose(p);
  const moved = hypot(p.x - oldX, p.z - oldZ);
  travelPhase += moved * 1.18;
  const bumps = sin(travelPhase) * 0.008 + sin(travelPhase * 2.34) * 0.003;
  const climb = (p.body.position.y - oldHeight) / max(dt, 0.001);
  const motion = (bumps * moved) / max(13 * dt, 0.001) + clamp(climb * 0.005, -0.012, 0.012);
  ride += (motion - ride) * (1 - Math.exp(-13 * dt));

  pivot.set(0, 0.48, 0);
  p.turret.localToWorld(pivot);
  centerShadows(p.body.position);
  advanceView(dt);
  if (scoped) {
    camera.position.copy(pivot);
    camera.rotation.set(-scopePitch + recoil * 0.016, -yaw, 0, 'YXZ');
  } else {
    chaseCamera(p, dt);
  }
  camera.updateMatrixWorld();
  sky.position.copy(camera.position);
  streamWorld(p, dt);

  const crossY = (scoped ? 0 : 0.18) + ride * (scoped ? 2.8 : 2.1);
  $('sight').style.top = (1 - crossY) * 50 + '%';
  ray.set(0, crossY, 0.5).unproject(camera).sub(camera.position).normalize();
  const range = scoped ? 100 : max(targetRange(), camera.position.distanceTo(pivot) + 2);
  aim.copy(camera.position).addScaledVector(ray, range);
  trackAim(p, dt);
  if (trigger && !p.wait) shoot(p);
}
let boomLength = 1;
function chaseCamera(p, dt) {
  const zoom = 13.35 + abs(p.speed) * 0.105 + recoil * 0.55;
  const lift = 5.45 + sin(pitch - 0.145) * 9.6 + sin(clock * 6) * abs(p.speed) * 0.003;
  const dx = -sin(yaw) * zoom,
    dz = cos(yaw) * zoom;
  const desired = cameraLimit(p, dx, dz, lift);
  boomLength = min(desired, boomLength + (desired - boomLength) * (1 - Math.exp(-6 * dt)));
  const fraction = boomLength;
  camera.position.set(
    p.x + dx * fraction,
    p.body.position.y + 2 + (lift - 2) * fraction + 1.65 * (1 - smooth(0.18, 0.5, fraction)),
    p.z + dz * fraction,
  );
  camera.position.y = max(camera.position.y, ground(camera.position.x, camera.position.z) + 1.3);
  camera.rotation.set(-pitch + recoil * 0.028, -yaw, 0, 'YXZ');
}
function targetRange() {
  let d = trace(camera.position, ray, 260);
  for (let u of foes) {
    if (!u.hp) continue;
    const contact = contactWith(u, camera.position, ray, d);
    if (contact) d = contact.distance;
  }
  return d;
}
function trackAim(p, dt) {
  // Resolve aim in the tilted hull's local space before limiting the two axes.
  temp.copy(aim);
  p.body.worldToLocal(temp).sub(p.turret.position);
  temp.y -= 0.48;
  const horizontal = hypot(temp.x, temp.z);
  const slew = traverseSpeed * rotationFactor[p.wear.turret];
  const turn = wrap(atan2(-temp.x, -temp.z) - p.turret.rotation.y);
  const lift = clamp(atan2(temp.y, horizontal), -0.2, chapter === 3 ? 1.46 : 0.29) - p.gun.rotation.x;
  p.turret.rotation.y += clamp(turn, -slew * dt, slew * dt);
  p.gun.rotation.x += clamp(lift, -elevationSpeed * dt, elevationSpeed * dt);
  // Keep rendering until the gun settles even before the first drive or shot.
  if (abs(turn) > slew * dt || abs(lift) > elevationSpeed * dt) dirty = true;
  p.gun.updateWorldMatrix(true, false);
  gunAxis.set(0, 0, -1).transformDirection(p.gun.matrixWorld);
  p.bearing = atan2(gunAxis.x, -gunAxis.z);
  // The gold marker and the projectile share the same direction.
  temp.copy(pivot).addScaledVector(gunAxis, pivot.distanceTo(aim)).project(camera);
  const edge = scoped ? 0.78 : 0.88;
  const x = clamp(temp.x, -edge / max(1, camera.aspect), edge / max(1, camera.aspect));
  const y = clamp(temp.y, -edge, edge);
  $('impact').style.left = (1 + x) * 50 + '%';
  $('impact').style.top = (1 - y) * 50 + '%';
  $('impact').classList.toggle(
    'tracking',
    abs(turn) > slew * dt + 0.012 || abs(lift) > elevationSpeed * dt + 0.009,
  );
}
function trace(from, dir, limit) {
  const d = sceneRange(from, dir, limit);
  for (let t = 1; t < d; t += 1.25)
    if (from.y + dir.y * t < ground(from.x + t * dir.x, from.z + t * dir.z)) return t;
  return d;
}
function enemyAI(u, dt, i) {
  const d = distance(player, u);
  // The radius activates each guard once. Only a new round clears its alert.
  if (u.profile && !u.alerted) {
    if (d > alertRadius) return;
    u.alerted = true;
  }
  const wanted = atan2(player.x - u.x, u.z - player.z);
  const maxTurn = dt * traverseSpeed * rotationFactor[u.wear.turret];
  u.bearing += clamp(wrap(wanted - u.bearing), -maxTurn, maxTurn);
  const movement = mobility(u);
  const crossingNeeded =
    !campaign && (abs(u.z - river(u.x)) < 75 || (u.z - river(u.x)) * (player.z - river(player.x)) < 0);
  const follow = d > 48 || (crossingNeeded && d > 26);
  if (follow && (u.nextRoute === undefined || clock >= u.nextRoute || u.lastGoal !== navGoal)) {
    u.course = routeHeading(u, player);
    u.nextRoute = clock + 0.32;
    u.lastGoal = navGoal;
  }
  const orbit = (i % 2 ? 1 : -1) * (u.orbit || 1);
  const desired = follow ? u.course : u.bearing + (d < 26 ? 1.9 : 0.87) * orbit;
  const angleError = wrap(desired - u.angle);
  const backing = clock < u.reverseUntil;
  const turn = backing
    ? 0
    : turnVehicle(
        u,
        movement *
          Math.sqrt(wadingFactor(waterDepth(u.x, u.z))) *
          clamp(angleError, -dt * 0.95, dt * 0.95),
      );
  const cruise = u.profile?.speed ?? (d > 175 ? 6.8 : 3.3);
  const requestedSpeed =
    !campaign && clock < 4
      ? 0
      : movement *
        (backing ? -3.6 : cruise * (follow ? max(0, cos(min(pi, abs(angleError) * 1.55))) : 1));
  accelerate(u, requestedSpeed, dt);
  const oldX = u.x,
    oldZ = u.z;
  drive(u, dt);
  if (
    !backing &&
    (campaign || clock > 4) &&
    movement &&
    abs(turn) < dt * 0.05 &&
    hypot(u.x - oldX, u.z - oldZ) < dt * 0.4
  ) {
    u.stuck += dt;
    if (u.stuck > 0.45) {
      u.reverseUntil = clock + 1.05;
      u.nextRoute = u.reverseUntil;
      u.orbit = -u.orbit;
      u.stuck = 0;
    }
  } else u.stuck = 0;
  pose(u);
  if (u.hp && player.hp && d < 90 && !u.wait && u.wear.gun < 3 && abs(wrap(wanted - u.bearing)) < 0.12) {
    const target = player.body.position.clone();
    target.y += rand(0.45, 2.7);
    const from = u.body.position.clone();
    from.y += 2.2;
    const dir = target.clone().sub(from).normalize();
    if (trace(from, dir, d) >= d - 1) {
      // Give small, animated parts a chance to receive hits in ordinary play.
      if (player.wear.gun < 3 && rand() < 0.11) {
        target.set(rand(-0.16, 0.16), rand(-0.15, 0.15), rand(-4.5, -1));
        player.gun.localToWorld(target);
      } else {
        target.x += rand(-3.5, 3.5);
        target.z += rand(-3.5, 3.5);
      }
      shoot(u, target);
    } else u.wait = 0.6;
  }
}
const orb = new T.SphereGeometry(0.15, 8, 6),
  tracer = new T.MeshBasicMaterial({ color: 0xffec88 });
// Independent visual noise keeps smoke variation out of the simulation RNG.
// Two channels of periodic fractal noise let the opacity field roll over itself.
const fxRandom = sequence(71, 612);
function cloudNoise() {
  const size = 256,
    data = new Uint8Array(size * size * 4);
  const curve = (t) => t * t * (3 - 2 * t);
  for (let channel = 0; channel < 2; channel++) {
    const field = new Float32Array(size * size);
    for (let cells = 4; cells <= 128; cells *= 2) {
      const values = Float32Array.from({ length: cells * cells }, () => fxRandom(-1, 1));
      const get = (x, y) => values[(x % cells) + (y % cells) * cells];
      const weight = 0.3 * (4 / cells) ** 0.68;
      for (let y = 0; y < size; y++) {
        const v = (y * cells) / size,
          j = Math.floor(v),
          ty = curve(v - j);
        for (let x = 0; x < size; x++) {
          const u = (x * cells) / size,
            i = Math.floor(u),
            tx = curve(u - i);
          const a = (1 - tx) * get(i, j) + tx * get(i + 1, j);
          const b = (1 - tx) * get(i, j + 1) + tx * get(i + 1, j + 1);
          field[y * size + x] += weight * ((1 - ty) * a + ty * b);
        }
      }
    }
    for (let i = 0; i < field.length; i++) data[i * 4 + channel] = clamp((field[i] + 0.5) * 255, 0, 255);
  }
  const map = new T.DataTexture(data, size, size);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}
const cloudMap = cloudNoise();
function billow(material, fire) {
  const state = new T.Vector4(fxRandom(), fxRandom(), 0, 0);
  material.customProgramCacheKey = () => (fire ? 'flame' : 'smoke');
  material.onBeforeCompile = (s) => {
    s.uniforms.state = { value: state };
    s.fragmentShader =
      'uniform vec4 state;\n' +
      s.fragmentShader.replace(
        '#include <map_fragment>',
        `
      vec2 p=vMapUv*2.-1.;
      float age=state.z;
      vec2 uv=state.xy+vMapUv*.68;
      vec2 curl=texture2D(map,uv+age*vec2(.14,-.24)).rg-.5;
      float v=texture2D(map,uv*1.73+curl*.26-age*vec2(.09,.32)).g;
      float density=.87-length(p+curl*.35)+.65*curl.y+.63*(v-.5);
      float falloff=1.-smoothstep(.75,1.,length(p));
      ${
        fire
          ? `
        float heat=smoothstep(-.03,1.,density-age*.24);
        diffuseColor.rgb=mix(diffuseColor.rgb*vec3(1.9,.39,.05),vec3(6.8,3.2,.84),heat*heat);
        diffuseColor.a*=falloff*smoothstep(.02,.45,density)*(.47+.53*heat);
      `
          : `
        float sunlit=clamp(.64+.33*p.y+curl.x*.67+v*.51,.27,1.48);
        diffuseColor.rgb*=sunlit;
        diffuseColor.rgb+=vec3(.85,.32,.095)*state.w*(.5+density);
        diffuseColor.a*=falloff*smoothstep(-.09,.63,density)*(.62+.38*v);
      `
      }
    `,
      );
  };
  return state;
}
function puff(p, color, size, maxAge, opacity = 1, fire = false) {
  const m = new T.Sprite(
    new T.SpriteMaterial({
      map: cloudMap,
      color,
      depthWrite: false,
      transparent: true,
      blending: fire ? T.AdditiveBlending : T.NormalBlending,
    }),
  );
  m.position.copy(p);
  scene.add(m);
  m.material.rotation = fxRandom(-pi, pi);
  m.material.opacity = opacity;
  m.scale.setScalar(0.45 * size);
  particles.push({
    m,
    fire,
    state: billow(m.material, fire),
    spin: fxRandom(-1.3, 1.3),
    size,
    maxAge,
    opacity,
    age: 0,
    velocity: new V(rand(-1, 1), rand(1, 3.7), rand(-1, 1)),
  });
}
function removeEffect(e) {
  scene.remove(e.m);
  if (e.m.isSprite || e.ring || e.crown) e.m.material.dispose();
}
const streakGeometry = new T.CylinderGeometry(0.018, 0.069, 1, 6).translate(0, 0.5, 0);
const streakMaterial = new T.MeshBasicMaterial({
  color: 0xffb84d,
  transparent: true,
  opacity: 0.75,
  depthWrite: false,
  blending: T.AdditiveBlending,
});
function spawnRound(u, from, velocity) {
  const m = new T.Mesh(orb, tracer);
  m.position.copy(from);
  scene.add(m);
  const trail = new T.Mesh(streakGeometry, streakMaterial);
  trail.visible = false;
  m.add(trail);
  const round = { m, velocity, u, left: 245, trail };
  rounds.push(round);
  return round;
}
function shoot(u, target) {
  if (!u.hp || u.wear.gun === 3 || u.wait > 0) return;
  u.wait = u.enemy ? rand(5.5, 8) : cooldown;
  u.kick = 1;
  const from = u.gun.localToWorld(new V(0, 0, -0.5)),
    tip = u.gun.localToWorld(new V(0, 0, -5.8));
  const dir = u.enemy ? target.clone().sub(from).normalize() : gunAxis.clone();
  const velocity = scatterShot(u, dir).multiplyScalar(u.profile?.shotSpeed ?? (u.enemy ? 64 : 112));
  spawnRound(u, from, velocity);
  u.bloom = min(1.6, u.bloom + 1);
  puff(tip, 0xff9e24, 5, 0.16, 1, true);
  puff(tip, 0xffe3a0, 3, 0.11, 1, true);
  puff(tip, 0xada59a, 3, 0.69, 0.55);
  if (!u.enemy) {
    recoil = 1;
    flash.position.copy(tip);
    flash.intensity = 240;
  }
  boom(u.enemy ? 0.38 : 1.6);
}
function explode(p, big) {
  boom(big ? 1.4 : 0.5);
  for (let i = 0; i < (big ? 18 : 6); i++) {
    const azimuth = i * 2.4,
      radius = Math.sqrt(rand()) * (big ? 2.16 : 1.12);
    const pos = p.clone().add(new V(radius * cos(azimuth), rand(-0.36, 1.4), radius * sin(azimuth)));
    puff(pos, 0xff761a, big ? 5.8 : 3.6, rand(0.17, 0.53), 1, true);
    puff(pos, 0x3a3934, big ? 6 : 3, rand(0.65, 2), 0.82);
    for (const e of particles.slice(-2)) {
      e.velocity.x += radius * cos(azimuth) * 1.83;
      e.velocity.z += radius * sin(azimuth) * 1.83;
    }
  }
}
// Arcade flight is integrated in short swept segments, with the nearest
// scenery, terrain or vehicle contact winning each segment.
const shellDrop = 3.25;
function shotSpread(u) {
  return 0.0016 + 0.008 * u.bloom + (0.0025 * abs(u.speed)) / 13;
}
function scatterShot(u, dir) {
  const a = rand(0, 2 * pi),
    r = Math.sqrt(rand()) * shotSpread(u);
  const horizontal = new V().crossVectors(dir, upAxis).normalize();
  const vertical = new V().crossVectors(horizontal, dir);
  return dir
    .addScaledVector(horizontal, cos(a) * r)
    .addScaledVector(vertical, sin(a) * r + 0.0018 * u.bloom)
    .normalize();
}
function advanceRound(r, dt) {
  const p = r.m.position;
  while (dt > 1e-8) {
    const h = min(dt, 1 / 45);
    dt -= h;
    const delta = r.heavy ? heavyStep(r, h) : r.velocity.clone().multiplyScalar(h);
    if (!r.heavy) {
      delta.y -= 0.5 * shellDrop * h * h;
      r.velocity.y -= shellDrop * h;
    }
    const length = min(r.left, delta.length()),
      dir = delta.normalize(),
      result = {};
    let d = sceneRange(p, dir, length, result, r.u);
    let vehicle = null,
      zone = null,
      hitNormal = null;
    for (const u of units) {
      if (!u.hp || u.enemy === r.u.enemy) continue;
      const contact = contactWith(u, p, dir, d);
      if (contact) {
        d = contact.distance;
        vehicle = u;
        zone = contact.object.userData.module;
        hitNormal = contact.face.normal.clone().transformDirection(contact.object.matrixWorld);
      }
    }
    function below(t) {
      return p.y + dir.y * t <= ground(p.x + t * dir.x, p.z + t * dir.z);
    }
    const land = below(d);
    if (land) {
      let lo = 0,
        hi = d;
      for (let j = 0; j < 7; j++) {
        const mid = (lo + hi) / 2;
        if (below(mid)) hi = mid;
        else lo = mid;
      }
      d = hi;
    }
    // Water is a crossing event, not a solid impact. Only inspect the
    // segment up to the nearest surface, so a dry hit never produces spray
    // from the continuation of its trajectory behind the target.
    if (!r.throughWater && min(p.y, p.y + dir.y * d) <= waterY) {
      const entry = p.y <= waterY ? 0 : (waterY - p.y) / dir.y;
      const splash = p.clone().addScaledVector(dir, entry);
      if (waterDepth(splash.x, splash.z) > 0) {
        r.throughWater = true;
        riverSplash(splash, r.heavy ? 2.4 : 1);
        // Limit the otherwise invisible continuation to a short game range.
        r.left = min(r.left, entry + 8);
        if (r.trail) r.trail.visible = false;
      }
    }
    if (d > r.left) {
      p.addScaledVector(dir, r.left);
      r.left = 0;
      return true;
    }
    p.addScaledVector(dir, d);
    r.left -= d;
    if (!land && !vehicle && !result.object) {
      if (r.left <= 1e-6) return true;
      continue;
    }
    if (r.spray) {
      if (vehicle && !land) titanDamage(3, '扫射');
      burstSparks(p, upAxis, 8, 5);
      puff(p, 0xffae60, 1.1, 0.18, 0.86, true);
      dustCloud(p, 0xb19478, 2, 0.65);
      return true;
    }
    if (!land) {
      if (vehicle) {
        if (r.u === player && vehicle.profile) vehicle.alerted = true;
        applyHit(
          vehicle,
          zone,
          0,
          true,
          vehicle.modules[zone].worldToLocal(p.clone()),
          r.throughWater,
          r.heavy ? 52 : r.u.profile?.damage,
        );
      } else {
        const o = result.object;
        if (o.kind === 'titan' && r.u === player) hitTitan(result.titanPart, p);
        if (o.kind === 'fort' && r.u === player) hitFort(o, p);
        if (o.kind === 'house') damageHouse(o, p);
        if (o.kind === 'tree') topple(o, dir.x, dir.z);
        if (o.kind === 'fence') knockPanel(o, dir.x);
        if (r.u === player && (o.kind === 'tree' || o.kind === 'house')) {
          $('feedback').textContent =
            o.kind === 'tree' ? '树木倒伏' : ['', '屋顶受损', '墙体坍塌', '建筑倒塌'][o.stage];
          noticeTime = clock + 1.16;
        }
      }
    }
    const surface = land ? null : vehicle ? { kind: 'vehicle' } : result.object;
    // The entry plume already describes the underwater impact. Avoid a
    // second splash, fire sparks or excavating a crater in the riverbed.
    if (!r.throughWater || p.y > waterY) {
      if (r.heavy) heavyImpact(p, surface, vehicle && !land);
      if (!r.heavy || surface) projectileBurst(p, dir, surface, hitNormal || result.normal, r.heavy);
    } else boom(0.29);
    if (vehicle && !land && !vehicle.hp) explode(p.y < waterY ? new V(p.x, waterY, p.z) : p, true);
    return true;
  }
  if (r.trail && !r.throughWater) {
    r.trail.visible = true;
    r.trail.scale.y = r.heavy ? min(6, r.age * 30) : min(245 - r.left, r.velocity.length() * 0.034);
    r.trail.quaternion.setFromUnitVectors(upAxis, r.velocity.clone().normalize().negate());
  }
  return false;
}
function updateWakes(dt) {
  for (const [i, u] of units.entries()) {
    const wake = wakes[i];
    const magnitude = u.hp ? clamp(u.speed / 5, -1, 1) * smooth(0, 0.44, waterDepth(u.x, u.z)) : 0;
    const blend = 1 - Math.exp(-5 * dt);
    wake.x = u.x;
    wake.y = u.z;
    wake.z += (magnitude * sin(u.angle) - wake.z) * blend;
    wake.w += (-magnitude * cos(u.angle) - wake.w) * blend;
  }
}
function effects(dt) {
  updateWakes(dt);
  advanceTrees(dt);
  updateForest(camera.position);
  for (const u of units) smoke(u, dt);
  advanceVisuals(dt);
  advanceShots(dt);
}
function advanceVisuals(dt) {
  advanceDebris(dt);
  updateSparks(dt);
  for (let i = particles.length - 1; i >= 0; i--) {
    const e = particles[i];
    e.age += dt;
    const t = e.age / e.maxAge;
    if (t >= 1) {
      removeEffect(e);
      particles.splice(i, 1);
      continue;
    }
    if (e.ring || e.crown || e.drop) {
      advanceWaterParticle(e, dt, t);
      continue;
    }
    if (e.dust) e.velocity.multiplyScalar(Math.exp(-0.94 * dt));
    e.m.position.addScaledVector(e.velocity, dt);
    e.m.position.x += dt * t * (e.fire ? 0.24 : 1.23);
    e.m.position.z += dt * t * 0.32 * sin(e.spin * 4 + e.age);
    e.state.z = t;
    e.state.w = min(
      1,
      (hitGlow.intensity * 0.017) / (1 + e.m.position.distanceToSquared(hitGlow.position)) +
        (flash.intensity * 0.008) / (1 + e.m.position.distanceToSquared(flash.position)),
    );
    e.m.material.rotation += e.spin * dt * (1 - t);
    const extent = e.size * (0.41 + (e.fire ? 0.74 : 1.31) * Math.sqrt(t));
    e.m.scale.set(extent, extent * (e.dust ? 0.8 : e.fire ? 1.25 : 1.07), 1);
    e.m.material.opacity = e.opacity * (1 - t * t) * (e.dust ? smooth(0, 0.095, t) : 1);
  }
}
function advanceShots(dt) {
  for (let i = rounds.length - 1; i >= 0; i--) {
    const r = rounds[i];
    if (!r.cancelled && !advanceRound(r, dt)) {
      if (!r.throughWater)
        puff(r.m.position, 0xffbb44, r.heavy ? 3.8 : 0.8, r.heavy ? 0.32 : 0.1, 1, true);
      continue;
    }
    removeEffect(r);
    rounds.splice(i, 1);
  }
  if (mode !== 'play') return;
  const cleared =
    chapter === 3
      ? titan.phase === 'fallen'
      : chapter === 2
        ? fortCount() === 3
        : !foes.some((e) => e.hp);
  if (!player.hp || cleared) stop(player.hp ? 'victory' : 'defeat');
}
const compass = $('compass').getContext('2d'),
  radar = $('radar').getContext('2d');
function instruments() {
  const c = compass,
    deg = ((((yaw * 180) / pi) % 360) + 360) % 360;
  c.clearRect(0, 0, 920, 140);
  c.textAlign = 'center';
  c.fillStyle = 'white';
  for (let i = Math.floor(deg / 5) * 5 - 55; i <= deg + 55; i += 5) {
    const x = 460 + (i - deg) * 8.5,
      v = (i + 360) % 360;
    c.globalAlpha = clamp((450 - abs(x - 460)) / 107, 0, 1);
    c.fillRect(x, 59, 2, v % 15 ? 9 : 17);
    if (!(v % 15)) {
      c.font = v % 45 ? 'bold 22px Arial' : 'bold 29px Arial';
      c.fillText(v % 45 ? v : ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][v / 45], x, 47);
    }
  }
  c.fillStyle = '#ffca48';
  c.globalAlpha = 1;
  c.beginPath();
  c.moveTo(460, 67);
  c.lineTo(450, 88);
  c.lineTo(470, 88);
  c.fill();
  c.font = 'bold 26px Arial';
  c.fillText((Math.round(deg) % 360) + '°', 460, 119);
  const r = radar;
  r.clearRect(0, 0, 440, 440);
  r.save();
  r.translate(220, 220);
  function circle(x, y, radius, fill, stroke, width = 2) {
    r.beginPath();
    r.arc(x, y, radius, 0, pi * 2);
    if (fill) {
      r.fillStyle = fill;
      r.fill();
    }
    if (stroke) {
      r.strokeStyle = stroke;
      r.lineWidth = width;
      r.stroke();
    }
  }
  circle(0, 0, 207, '#111c20b8', '#ffffffaa', 3);
  circle(0, 0, 197, '#2d3830e6', '#ffffff73');
  r.clip();
  r.save();
  r.rotate(-yaw);
  r.scale(radarScale, radarScale);
  r.translate(-player.x, -player.z);
  r.drawImage(reliefMap, -extent, -extent, 2 * extent, 2 * extent);
  r.restore();
  r.strokeStyle = '#ffffff41';
  r.lineWidth = 1;
  for (let i = -180; i <= 180; i += 60) {
    r.beginPath();
    r.moveTo(i, -200);
    r.lineTo(i, 200);
    r.moveTo(-200, i);
    r.lineTo(200, i);
    r.stroke();
  }
  circle(0, 0, 98, null, '#ffffff5c');
  r.beginPath();
  r.moveTo(0, 0);
  const arc = Math.atan(camera.aspect * Math.tan((camera.fov * pi) / 360));
  r.arc(0, 0, 197, -pi / 2 - arc, -pi / 2 + arc);
  r.closePath();
  r.fillStyle = '#fff6b326';
  r.fill();
  r.stroke();
  r.font = 'bold 25px Arial';
  r.textAlign = 'center';
  r.fillStyle = '#fff';
  r.fillText('N', -sin(yaw) * 172, -cos(yaw) * 172 + 9);
  for (let u of foes) {
    if (!u.hp) continue;
    const angle = atan2(u.x - player.x, player.z - u.z) - yaw,
      d = min(185, distance(player, u) * radarScale);
    r.save();
    r.translate(sin(angle) * d, -cos(angle) * d);
    r.rotate(pi / 4);
    r.fillStyle = '#ff5448';
    if (distance(player, u) < 200) r.fillRect(-8, -8, 16, 16);
    r.strokeStyle = '#ffb1a1';
    r.strokeRect(-8, -8, 16, 16);
    r.restore();
  }
  if (chapter === 2) fortRadar(r);
  if (chapter === 3) titanRadar(r);
  r.rotate(player.angle - yaw);
  r.beginPath();
  r.moveTo(0, -21);
  r.lineTo(14, 15);
  r.lineTo(0, 9);
  r.lineTo(-14, 15);
  r.closePath();
  r.strokeStyle = '#282718';
  r.lineWidth = 4;
  r.stroke();
  r.fillStyle = '#ffcf49';
  r.fill();
  r.restore();
}
function armorHud() {
  const disabled = player.wear.gun === 3;
  const stopped = !mobility(player);
  let damaged = false;
  for (const id of zoneIDs) {
    const row = $('zone-' + id),
      stage = player.wear[id];
    if (stage) damaged = true;
    if (Number(row.dataset.stage) === stage) continue;
    row.dataset.stage = stage;
    row.querySelector('b').textContent = stage === 3 ? '×' : 3 - stage;
    row.style.setProperty('--armor', ((3 - stage) * 100) / 3 + '%');
  }
  $('fix').hidden = $('repair').hidden = !damaged;
  $('fix').textContent = repairTime
    ? '抢修 ' + (repairDuration - repairTime).toFixed(1) + 's'
    : '按住抢修';
  $('fix').style.setProperty('--progress', (100 * repairTime) / repairDuration + '%');
  $('fire').style.setProperty('--loaded', (1 - player.wait / cooldown) * 360 + 'deg');
  $('fire').setAttribute('aria-disabled', String(disabled));
  $('repair').textContent = repairTime
    ? '抢修中　' + (repairDuration - repairTime).toFixed(1) + ' s'
    : '停车长按 R 抢修';
  $('repair').style.setProperty('--progress', (100 * repairTime) / repairDuration + '%');
  if (clock > warningUntil)
    $('warning').textContent = [
      stopped ? '履带断裂 · 无法移动' : '',
      disabled ? '炮身失效 · 无法开火' : '',
    ]
      .filter(Boolean)
      .join('　');
  $('warning').hidden = !$('warning').textContent;
  $('hud').classList.toggle('disabled', disabled);
  $('ready').textContent = disabled
    ? '无法开火'
    : player.wait
      ? '装填 ' + player.wait.toFixed(1) + 's'
      : '已装填';
}
function drawTerrainMap(m) {
  m.drawImage(reliefMap, 0, 0);
  m.save();
  m.strokeStyle = '#ffffff44';
  m.lineWidth = 1;
  for (let i = 0; i <= 1000; i += 100) {
    m.beginPath();
    m.moveTo(i, 0);
    m.lineTo(i, 1000);
    m.moveTo(0, i);
    m.lineTo(1000, i);
    m.stroke();
  }
  m.textAlign = 'center';
  m.font = 'bold 21px sans-serif';
  m.lineWidth = 5;
  m.lineJoin = 'round';
  m.strokeStyle = '#142926cc';
  m.fillStyle = '#fff9e8';
  for (const [name, x, z] of villages) {
    const mx = 500 + x / 2 + (abs(z) < 80 ? 54 : 0),
      my = 500 + z / 2 + (abs(z) < 80 ? 10 : -22);
    m.strokeText(name, mx, my);
    m.fillText(name, mx, my);
  }
  m.restore();
}
function drawAtlas() {
  const m = $('mapView').getContext('2d');
  drawTerrainMap(m);
  m.save();
  m.lineWidth = 5;
  m.lineJoin = 'round';
  m.strokeStyle = '#142926cc';
  for (const e of foes)
    if (e.hp) {
      m.save();
      m.translate(500 + e.x / 2, 500 + e.z / 2);
      m.rotate(pi / 4);
      m.fillStyle = '#ff5346';
      m.strokeRect(-7, -7, 14, 14);
      m.fillRect(-7, -7, 14, 14);
      m.restore();
    }
  if (chapter === 2) fortAtlas(m);
  if (chapter === 3) titanAtlas(m);
  m.translate(500 + player.x / 2, 500 + player.z / 2);
  m.rotate(yaw);
  m.fillStyle = '#ffde5e3d';
  m.beginPath();
  m.moveTo(0, 0);
  m.arc(0, 0, 100, -2.2, -0.94);
  m.fill();
  m.rotate(player.angle - yaw);
  m.beginPath();
  m.moveTo(0, -16);
  m.lineTo(12, 14);
  m.lineTo(0, 8);
  m.lineTo(-12, 14);
  m.closePath();
  m.stroke();
  m.fillStyle = '#ffcf49';
  m.fill();
  m.restore();
}
function hud() {
  if (!$('atlas').hidden) drawAtlas();
  instruments();
  if (chapter === 3) titanHud();
  else if (chapter === 2) {
    fortHud();
    $('countLabel').textContent = '目标';
    $('remaining').textContent = fortCount() + '/3';
  } else {
    const alive = foes.filter((u) => u.hp).length;
    $('countLabel').textContent = campaign ? '已击毁' : '剩余敌军';
    $('remaining').textContent = campaign
      ? foes.length - alive + '/' + foes.length
      : String(alive).padStart(2, '0');
  }
  $('hp').textContent = player.hp;
  $('health').style.width = player.hp + '%';
  $('health').style.backgroundColor = player.hp > 30 ? '' : '#ff6044';
  $('speed').textContent = Math.round(abs(player.speed) * 3.6);
  const depth = waterDepth(player.x, player.z);
  $('ford').hidden = depth < 0.01;
  if (depth >= 0.01) {
    $('soundings').textContent = depth.toFixed(2) + ' m';
    $('drag').textContent = '限速 ' + Math.round(wadingFactor(depth) * 100) + '%';
  }
  armorHud();
  $('spread').setAttribute('transform', 'scale(' + (1 + (shotSpread(player) - 0.0016) * 17) + ')');
  $('reload').style.strokeDashoffset = (157.1 * player.wait) / cooldown;
  $('damage').style.opacity = damage;
  if (clock > noticeTime) $('feedback').textContent = '';
  for (let e of foes) {
    const d = distance(e, player),
      marker = e.marker;
    temp.copy(e.body.position);
    temp.y += 3.35;
    const dir = temp.clone().sub(camera.position),
      len = dir.length();
    temp.project(camera);
    marker.hidden =
      !e.hp ||
      d > 175 ||
      abs(temp.x) > 0.97 ||
      (scoped && hypot(temp.x * camera.aspect, temp.y) > 0.86) ||
      abs(temp.y) > 0.9 ||
      temp.z >= 1 ||
      trace(camera.position, dir.normalize(), len) < len - 2;
    if (marker.hidden) continue;
    marker.style.left = (temp.x + 1) * 50 + '%';
    marker.style.top = 'calc(' + (1 - temp.y) * 50 + '% - 26px)';
    marker.style.setProperty('--life', e.hp + '%');
    marker.lastChild.textContent =
      (e.profile ? (e.alerted ? '! ' : '') + e.profile.name + '  ' : '') + Math.round(d) + ' m';
  }
}
let battleFrame,
  last = performance.now();
function loop(now) {
  battleFrame = requestAnimationFrame(loop);
  const interval = (now - last) / 1000,
    dt = clamp(interval, 0, 0.1);
  last = now;
  if (mode === 'victory' || mode === 'defeat') {
    if (particles.length || debris.length || sparks.length || movingTrees.size || falling.size) {
      advanceVisuals(dt);
      updateWakes(dt);
      advanceTrees(dt);
      advanceFences(dt);
      updateForest(camera.position);
      flash.intensity *= Math.exp(-24 * dt);
      renderFrame();
    }
    return;
  }
  if (mode !== 'play') return;
  if (!active && !dirty) {
    // Filling off-screen tiles must not redraw a stationary scene.
    if (queue.length) streamWorld(player, 0);
    return;
  }
  drawBattle(dt);
}
function drawBattle(dt) {
  dirty = false;
  if (active) clock += dt;
  recoil *= Math.exp(-10 * dt);
  damage *= Math.exp(-3 * dt);
  flash.intensity *= Math.exp(-24 * dt);
  for (const u of units) {
    if (active && (!u.profile || u.alerted)) {
      u.wait = max(0, u.wait - dt);
      u.bloom *= Math.exp(-0.77 * dt);
    }
    u.kick *= Math.exp(-6 * dt);
  }
  steer(dt);
  updateRepair(dt);
  if (audio) {
    motor.frequency.value = 35 + abs(player.speed) * 2.6;
    volume.gain.value = 0.024 + abs(player.speed) * 0.004;
  }
  if (chapter === 1) summit.animate(clock);
  if (chapter === 2) updateFort(dt);
  if (chapter === 3) updateTitan(dt);
  if (
    active &&
    (!campaign || foes.some((e) => e.hp && (e.alerted || distance(player, e) <= alertRadius)))
  )
    routesTo(player);
  foes.forEach((e, i) => {
    if (player.hp && e.hp && active) enemyAI(e, dt, i);
    const gap = distance(e, player);
    e.body.visible = !!(e.hp || e.wreck) && gap < 285;
    const detail = gap / lensScale.value < (e.trim[0].visible ? 66 : 57);
    for (const trim of e.trim) trim.visible = detail;
  });
  advanceFences(dt);
  effects(dt);
  hud();
  renderFrame();
}
