() => {
  let count = 0;
  function check(ok, label) {
    if (!ok) throw Error(label);
    count++;
  }
  reset();
  const u = player;
  const frames = (n) => {
    for (let i = 0; i < n; i++) steer(0.05);
  };
  // Multiple device events can arrive before the next animation frame.
  for (let i = 0; i < 18; i++) lookAround(-100, 0);
  check(abs(yaw) <= 0.441 && pendingYaw < -3, 'limited lead, retained input');
  frames(90);
  check(
    !pendingYaw &&
      abs(wrap(yaw + 1800 * 0.0026 * normalSensitivity)) < 0.001 &&
      abs(wrap(u.bearing - yaw)) < 0.025,
    'continuous turn across north',
  );
  lookAround(900, 0);
  lookAround(-35, 0);
  check(!pendingYaw, 'immediate direction change');
  frames(12);
  toggleScope();
  const start = yaw;
  lookAround(1100, 0);
  frames(18);
  check(
    abs(wrap(yaw - start) - (1100 * 0.0026 * normalSensitivity) / magnification) < 0.001 && !pendingYaw,
    'scope follows long swipe',
  );
  toggleScope();
  const mouse = (type, x) =>
    $('world').dispatchEvent(new PointerEvent(type, { pointerType: 'mouse', clientX: x }));
  const before = yaw;
  mouse('pointermove', 1);
  frames(28);
  mouse('pointerleave', 1);
  check(wrap(yaw - before) < -1, 'unlocked edge pan');
  const stopped = yaw;
  frames(4);
  check(yaw === stopped && !edgePan, 'leave canvas stops pan');

  reset();
  Object.assign(u, { x: 0, z: 0, angle: pi / 2, speed: 6 });
  moveVehicle(u, 6);
  check(u.hp === 100 && !u.wear.hull && !u.speed, 'threshold contact');
  Object.assign(u, { x: 0, z: 0, angle: pi / 2, speed: 6.1 });
  moveVehicle(u, 6);
  check(u.hp < 100 && u.wear.hull === 1, 'above threshold');
  reset();
  const other = foes[0];
  Object.assign(other, { x: 0, z: 0, angle: pi, speed: 2 });
  Object.assign(u, { x: 0, z: 12, angle: 0, speed: 4 });
  moveVehicle(u, 8);
  check(u.hp === 100 && other.hp === 100, 'gentle vehicle contact');
  // Find real isolated boulders with a clear approach and exit in the valley.
  const stones = [...new Set([...blocks.values()].flat())].filter((o) => o.kind === 'rock' && !o.loose);
  function findRock(low, high) {
    return stones.find((o) => {
      if (o.rise < low || o.rise > high || abs(o.z) > 950) return false;
      for (let i = -16; i <= 10; i++) {
        const hit = vehicleContact(u, o.x, o.z + i, 0);
        if (hit && hit.object !== o) return false;
      }
      return true;
    });
  }
  function cross(o, speed, fps = 60) {
    Object.assign(u, {
      x: o.x,
      z: o.z + 8,
      angle: 0,
      speed,
      previousX: o.x,
      previousZ: o.z + 8,
      previousAngle: 0,
    });
    let peak = 0,
      nose = 0,
      flew = false;
    for (let i = 0; i < Math.ceil((22 * fps) / speed); i++) {
      drive(u, 1 / fps);
      pose(u);
      peak = max(peak, u.lift);
      nose = max(nose, u.nose);
      flew ||= u.airborne;
      if (!u.speed) break;
    }
    return { peak, nose, flew };
  }
  const small = findRock(0.25, clearance),
    medium = findRock(0.95, 1.25),
    large = findRock(2, 3);
  check(small && medium && large, 'rock test sites');
  const roll = cross(small, 3);
  check(
    roll.peak > 0.1 && roll.nose > 0.02 && !roll.flew && u.z < small.z - 6 && !u.lift,
    'low rock undulation',
  );
  cross(medium, 5);
  check(!u.speed && u.z > medium.z && u.hp === 100, 'slow approach blocked');
  const jump = cross(medium, 13);
  check(
    jump.flew && jump.peak > medium.rise && jump.nose > 0.12 && u.speed < 13 && u.hp === 100,
    'vault clears rock',
  );
  check(u.z < medium.z - 6 && !u.lift && !u.airborne && !u.crossings.size, 'land and clear crossing');
  for (const fps of [15, 120]) {
    const replay = cross(medium, 13, fps);
    check(
      replay.flew && abs(replay.peak - jump.peak) < 0.04 && !u.lift && !u.crossings.size,
      'vault at ' + fps + 'fps',
    );
  }
  Object.assign(u, { x: medium.x, z: medium.z + 8, angle: 0, speed: 13 });
  while (u.z > medium.z && u.speed) drive(u, 1 / 60);
  u.speed = 0;
  for (let i = 0; i < 90; i++) drive(u, 1 / 60);
  check(!u.airborne && u.lift > 0 && u.crossings.has(medium), 'stop on rock');
  u.speed = -3;
  for (let i = 0; i < 160; i++) drive(u, 1 / 60);
  check(u.z > medium.z + 6 && !u.crossings.size, 'reverse off rock');
  cross(large, 13);
  check(u.z > large.z && !u.speed && u.hp < 100, 'large boulder remains solid');
  reset();
  return count;
};
