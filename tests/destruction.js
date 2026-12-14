() => {
  const v = player,
    e = foes[0];
  let checks = 0;
  function check(ok, name) {
    if (!ok) throw Error(name);
    checks++;
  }
  function put(u, x, z, angle, speed = 0) {
    Object.assign(u, { x, z, angle, speed, bearing: angle });
    pose(u);
  }
  function shell(x, y, z, angle, speed = 112) {
    const m = new T.Mesh(orb, tracer);
    m.position.set(x, y, z);
    return { m, u: v, velocity: new V(sin(angle) * speed, 0, -cos(angle) * speed), left: 245 };
  }
  function stream(x, z) {
    do streamWorld({ x, z }, 0);
    while (queue.length);
    updateForest({ x, z });
  }
  reset();
  for (let frame = 0; frame < 300; frame++) {
    const old = v.speed;
    accelerate(v, 13, 1 / 60);
    if (frame === 0) check(v.speed > 0 && v.speed < 0.1, 'gentle start');
    if (frame === 59) check(v.speed > 2 && v.speed < 5, 'gradual acceleration');
    if (v.speed < old || v.speed > 13) throw Error('speed limiter');
  }
  check(v.speed === 13, 'reach cruising speed');
  accelerate(v, -8, 0.1);
  check(v.speed > 0 && v.speed < 13, 'brake before reversing');
  for (let i = 0; i < 40; i++) accelerate(v, -8, 0.1);
  check(v.speed === -8, 'reverse limit');
  for (let i = 0; i < 3; i++) applyHit(v, 'left');
  accelerate(v, 13, 0.1);
  check(v.speed === 0, 'track immobilization');

  reset();
  const t = treesIn(0, 0).find((t) => t.x === 15 && t.z > 0);
  put(v, t.x, t.z + 10, 0, 13);
  moveVehicle(v, 10);
  check(t.down && v.speed < 13 && v.z < t.z + 2, 'tree knocked over with speed loss');
  advanceTrees(0.42);
  check(t.fall > 0 && t.fall < 1, 'animated fall');
  advanceTrees(2);
  check(t.fall === 1 && !vehicleContact(v, t.x, t.z), 'fallen tree does not block');
  check(t.binding.matrix.elements[6] < -t.height * 0.8, 'direction of fall');

  const h = obstacles.find((o) => o.kind !== 'rock' && o.x < 0 && abs(o.x) < 40 && o.z > 55).collider;
  const a = atan2(h.s, h.c);
  const approach = (speed) => put(v, h.x - 12 * h.s, h.z + 12 * h.c, a, speed);
  approach(2);
  moveVehicle(v, 8);
  check(!h.stage && v.speed === 0, 'gentle wall bump');
  for (let stage = 1; stage <= 3; stage++) {
    clock += 3;
    approach(11);
    moveVehicle(v, 8);
    check(h.stage === stage && v.speed === 0, 'one stage per impact ' + stage);
    check(
      h.binding.root.children[0].children[0].geometry === houseAsset(h, 0).children[0].geometry,
      'matching ruin model',
    );
    for (let i = 0; i < 12; i++) {
      clock += 0.1;
      accelerate(v, 13, 0.1);
      moveVehicle(v, v.speed * 0.1);
    }
    check(h.stage === stage, 'no continuous damage');
  }
  check(!vehicleContact(v, h.x, h.z) && h.down, 'rubble traversable');
  stream(800, 800);
  check(!h.binding && !t.binding, 'unloaded bindings');
  stream(0, 57);
  check(h.binding && h.down && h.stage === 3, 'persistent ruins');
  check(t.down && t.binding.matrix.elements[6] < -t.height * 0.8, 'persistent fallen tree');
  reset();
  check(!t.down && !t.fall && !h.down && !h.stage, 'reset scenery');
  check(debris.length === 0 && !altered.size, 'reset debris');

  const treeShot = shell(t.x, ground(t.x, t.z) + 1.4, t.z + 6, 0);
  check(advanceRound(treeShot, 0.1) && t.down, 'projectile topples tree');
  const houseShot = shell(h.x - 8 * h.s, ground(h.x, h.z) + 1.5, h.z + 8 * h.c, a);
  check(advanceRound(houseShot, 0.1) && h.stage === 1, 'projectile breaks house');
  check(debris.length > 0, 'falling debris');
  const fast = shell(0, 5, 20, 0, 112),
    slow = shell(0, 5, 20, 0, 56);
  check(!advanceRound(fast, 0.2) && !advanceRound(slow, 0.4), 'clear flight');
  check(
    abs(fast.m.position.z - slow.m.position.z) < 1e-5 &&
      slow.m.position.y < fast.m.position.y &&
      fast.m.position.y < 5,
    'speed-dependent arc',
  );
  const split = shell(0, 5, 20, 0, 112);
  for (let i = 0; i < 12; i++) advanceRound(split, 1 / 60);
  check(split.m.position.distanceTo(fast.m.position) < 1e-5, 'frame independent trajectory');
  reset();
  steer(0.016);
  const before = shotSpread(v);
  shoot(v);
  check(rounds.length === 1 && shotSpread(v) > before, 'recoil widens spread');
  check(rounds[0].velocity.clone().normalize().angleTo(gunAxis) > 0, 'shot dispersion');
  reset();
  put(e, 0, 0, pi, 0);
  put(v, 0, 12, 0, 12);
  moveVehicle(v, 10);
  check(e.hp < 100 && v.hp < 100 && e.wear.hull && v.wear.hull, 'two-sided ram damage');
  const hp = e.hp;
  for (let i = 0; i < 30; i++) {
    clock += 0.1;
    accelerate(v, 13, 0.1);
    moveVehicle(v, v.speed * 0.1);
  }
  check(e.hp === hp, 'no resting contact damage');
  while (e.hp) applyHit(e, 'hull');
  check(e.wreck && e.body.visible && !e.label.visible && e.modules.left.broken.visible, 'visible wreck');
  check(vehicleContact(v, 0, 5)?.kind === 'wreck', 'wreck blocks driving');
  const blocked = shell(0, ground(0, 0) + 1.12, 10, 0);
  check(advanceRound(blocked, 0.1) && blocked.m.position.z > 2, 'wreck stops incoming shots');
  check(!e.hp && wrecks.size === 1, 'wreck not counted twice');
  stream(-820, -820);
  stream(0, 0);
  check(vehicleContact(v, 0, 5)?.kind === 'wreck', 'persistent wreck');
  reset();
  check(
    !wrecks.size && !e.wreck && e.hp === 100 && e.label.visible && !e.modules.left.broken.visible,
    'restored vehicle',
  );
  put(e, 0, 0, pi, 0);
  e.hp = 1;
  put(v, 0, 12, 0, 10);
  moveVehicle(v, 10);
  check(!e.hp && e.wreck, 'lethal ram');
  for (const u of foes) while (u.hp) applyHit(u, 'hull');
  effects(0.016);
  check(mode === 'victory' && wrecks.size === foes.length, 'victory with wrecks');
  reset();
  return checks;
};
