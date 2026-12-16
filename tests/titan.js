() => {
  let checks = 0;
  function check(ok, name) {
    if (!ok) throw Error(name);
    checks++;
  }
  function park(x, z) {
    Object.assign(player, { x, z, speed: 0 });
    pose(player);
  }
  function tick(n, dt = 0.05) {
    for (let i = 0; i < n; i++) {
      clock += dt;
      updateTitan(dt);
    }
  }
  function shot(x, y) {
    const m = new T.Mesh(orb, tracer);
    m.position.set(x, ground(0, 0) + y, 34);
    return advanceRound({ m, u: player, velocity: new V(0, 0, -112), left: 80 }, 0.4);
  }
  reset();
  steer(0);
  hud();
  check(chapter === 3 && !foes.length && units.length === 1 && !summit, 'isolated chapter');
  check(
    !$('titanStatus').hidden && ground(0, 0) < 10 && obstacles.some((o) => o.kind !== 'rock'),
    'plain and HUD',
  );
  advanceShots(0);
  park(0, 151);
  tick(100);
  check(mode === 'play' && titan.phase === 'idle' && !rounds.length, 'idle until 150 m');
  shot(0, 17);
  check(titan.hp === titanLife, 'cannot snipe dormant boss');
  park(0, 150);
  tick(2);
  check(titan.phase === 'walk' && titan.z > 0, 'exact activation radius');
  park(0, 165);
  tick(33);
  check(titan.z > 4 && rounds.length === 1 && rounds[0].u === titan, 'pursuit and regular shot');
  const normal = rounds[0];
  check(advanceRound(normal, 3) && player.hp < 100, 'ordinary shot damages player');
  tick(34);
  check(
    titan.phase === 'laser' && titan.warning.visible && titan.beams.every((o) => o.visible),
    'four beams',
  );
  const lock = titan.lock.clone(),
    hp = player.hp;
  park(16, 165);
  tick(58);
  check(
    titan.phase === 'afterglow' && player.hp === hp && craterAt(lock.x, lock.z) < -4,
    'fixed laser target and dodge',
  );
  check(!titan.warning.visible && !craterAt(player.x, player.z), 'laser clearance');
  reset();
  const house = obstacles.find((o) => o.kind !== 'rock').collider;
  const tree = [...woodland.values()].flat().find((o) => hypot(o.x, o.z) < 180);
  const stone = obstacles.find((o) => o.kind === 'rock').collider;
  scarStone(stone, new V(stone.x, stone.h, stone.z), upAxis);
  check(stoneScars.length === 1, 'rock initially scarred');
  for (const o of [house, tree, stone]) {
    park(o.x, o.z);
    titanPhase('laser', 2.9);
    titanImpact(true);
    check(o.down && craterAt(o.x, o.z) < -4, 'laser destroys ' + o.kind);
    player.hp = 100;
  }
  check(!stoneScars.length, 'rock scar removed with rock');
  check(house.stage === 3, 'house fully collapsed');
  reset();
  check(!house.down && !tree.down && !stone.down && !impactTiles.size, 'scenery restored');
  park(0, 100);
  titanPhase('laser', 2.9);
  tick(58);
  check(player.hp === 58, 'laser damage once');
  reset();
  park(0, 108);
  titanPhase('rise', 1.65);
  tick(33);
  check(
    titan.phase === 'spray' && titan.altitude > 30 && distance(titan, player) < 7,
    'flight near player',
  );
  const groups = new Map();
  let hiddenDuringSpray = true;
  for (let i = 0; i < 60; i++) {
    hiddenDuringSpray &&= titan.phase === 'spray' && !titan.warning.visible;
    const target = titan.aimPoint;
    if (distance(target, titan) > slamRadius) throw Error('outside random disk');
    groups.set(titan.burst, target);
    tick(1);
  }
  check(hiddenDuringSpray, 'no red circle while firing');
  check(groups.size === 5 && new Set(groups.values()).size === 5, 'five random bursts');
  check(
    rounds.length >= 15 &&
      rounds.length <= 20 &&
      rounds.every((r) => r.spray && r.velocity.length() > 125),
    'rapid fire volume',
  );
  check(titan.phase === 'charge' && titan.warning.visible, 'telegraph after final burst');
  const bullet = new T.Mesh(orb, tracer);
  bullet.position.set(player.x, ground(player.x, player.z) + 10, player.z);
  advanceRound({ m: bullet, u: titan, left: 40, velocity: new V(0, -138, 0), spray: true }, 0.1);
  check(player.hp === 97 && !player.wear.hull, 'small hit');
  tick(35);
  check(abs(titan.warning.material.uniforms.progress.value - 0.5) < 0.01, 'expanding shockwave');
  tick(35);
  check(titan.phase === 'slam' && player.hp === 97, 'damage waits for touchdown');
  tick(8);
  check(!titan.altitude && player.hp === 79 && mobility(player) < 0.5, 'landing damage and slow');
  for (let i = 0; i < 10; i++) landingPush(0.05);
  check(
    distance(player, titan) > 13 && !vehicleContact(player, player.x, player.z, player.angle, true),
    'clear feet on landing',
  );
  tick(72);
  check(!titan.slow && mobility(player) === 1, 'slow wears off');
  reset();
  park(0, 100);
  titan.altitude = 36;
  titanPhase('charge', 3.5);
  tick(78);
  check(!titan.slow && player.hp === 100, 'leaving landing area avoids damage');
  reset();
  park(0, 100);
  titanPhase('shield', 10);
  tick(10);
  check(titan.crouch === 1 && titan.shield.visible && titan.z === 0, 'stationary shield pose');
  shot(0, 13);
  shot(4.65, 5);
  check(titan.hp === titanLife && titan.left === legLife, 'shield stops body and leg hits');
  check(shot(0, 22.12) && titan.hp === titanLife, 'roof equipment is shielded');
  check(shot(0, 19.7) && titan.hp === titanLife - 75, 'cockpit exposed');
  tick(189);
  check(titan.phase === 'shield' && rounds.length === 9, 'nine shots before tenth second');
  tick(1);
  check(titan.phase === 'walk' && !titan.shield.visible && rounds.length === 10, 'ten one-second shots');
  reset();
  titanPhase('walk', 4);
  for (let i = 0; i < 4; i++) shot(4.65, 5);
  check(!titan.left && titan.right === legLife && titan.hp === titanLife - legLife, 'leg counts once');
  shot(4.65, 5);
  check(titan.hp === titanLife - legLife, 'spent leg cannot drain core');
  titan.cycle = 1;
  chooseTitanSkill();
  check(titan.phase === 'shield', 'skip disabled flight');
  titanPhase('walk', 4);
  tick(10);
  check(titan.z > 0, 'one-legged pursuit');
  for (let i = 0; i < 4; i++) shot(-4.65, 5);
  check(!titan.right && titan.hp === titanLife - 2 * legLife, 'other leg');
  const fixed = titan.z;
  tick(70);
  check(titan.z === fixed && titan.phase === 'laser', 'immobile laser');
  reset();
  titanPhase('rise', 1.65);
  tick(24);
  for (let i = 0; i < 4; i++) hitTitan('left', titan.root.position);
  check(titan.phase === 'abort' && !titan.warning.visible, 'midair disable');
  tick(18);
  check(titan.phase === 'walk' && !titan.altitude && player.hp === 100, 'safe forced landing');
  titan.hp = 10;
  titanShot(false);
  hitTitan('body', titan.root.position);
  advanceShots(0.1);
  check(titan.phase === 'fall' && mode === 'play' && !rounds.length, 'no immediate victory');
  tick(45);
  advanceShots(0);
  check(titan.root.rotation.x < -1.45 && mode === 'play', 'fallen before debrief');
  tick(20);
  advanceShots(0);
  check(
    mode === 'victory' && $('headline').textContent.includes('首脑风暴') && $('nextChapter').hidden,
    'victory',
  );
  reset();
  check(
    titan.phase === 'idle' && titan.hp === titanLife && !titan.slow && !particles.length,
    'clean replay',
  );
  player.hp = 0;
  advanceShots(0);
  check(mode === 'defeat', 'player defeat');
  return checks;
};
