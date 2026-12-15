() => {
  let count = 0;
  function check(ok, name) {
    if (!ok) throw new Error(name);
    count++;
  }
  check(campaign && summit.g.visible && !onDeck(0, 0) && !riverMap.value, 'chapter terrain');
  check(
    player.variant === 0 && player.x === 0 && player.z === 355 && foes.length === 12,
    'fixed mission roster',
  );
  check(
    foes.every((e) => !vehicleContact(e, e.x, e.z) && hypot(e.x, e.z) > 180 && hypot(e.x, e.z) < 260),
    'ring deployment',
  );
  check(
    chapterTypes.every(
      (profile) =>
        foes.filter((e) => e.profile === profile && e.variant === profile.variant).length === 4,
    ),
    'four per enemy class',
  );
  check(
    new Set(foes.map((e) => e.variant)).size === 3 && foes.every((e) => e.variant > 2),
    'unique enemy models',
  );
  check(
    ground(0, 22) > 85 &&
      ground(0, 115) > ground(0, 178) + 8 &&
      !terrainBlocked(0, 110) &&
      terrainBlocked(0, 91),
    'mountain relief',
  );
  check(
    obstacles.some((o) => o.collider?.kind === 'house') &&
      [...woodland.values()].some((list) => list.length),
    'plain scenery',
  );
  check($('remaining').textContent === '0/12', 'mission HUD starts at zero');
  const before = foes.map((e) => [e.x, e.z, e.bearing, e.angle].join());
  clock = 40;
  for (let step = 0; step < 20; step++) foes.forEach((e, i) => enemyAI(e, 0.1, i));
  check(
    foes.every((e, i) => !e.alerted && [e.x, e.z, e.bearing, e.angle].join() === before[i]),
    'idle outside radius',
  );
  check(rounds.length === 0, 'no distant fire');
  const guard = foes[0];
  const m = new T.Mesh(orb, tracer);
  m.position.copy(guard.body.position).add(new V(0, 1.18, 6));
  const shot = { m, velocity: new V(0, 0, -112), u: player, left: 245 };
  check(
    distance(player, guard) > alertRadius && advanceRound(shot, 0.1) && guard.hp < 100,
    'hit beyond 120 m',
  );
  check(guard.alerted && !foes.slice(1).some((e) => e.alerted), 'only struck guard pursues');
  reset();
  Object.assign(player, { x: 0, z: 165, angle: 0, speed: 10 });
  moveVehicle(player, 100);
  pose(player);
  check(
    player.z < peakLimit && player.speed === 0 && abs((player.body.rotation.x * 180) / pi - 32) < 0.1,
    'lower slope reachable, upper blocked',
  );
  const stall = player.z;
  const track = player.modules.left;
  drive(player, 0.05);
  const phase = track.belt.userData.phase.value,
    spin = track.userData.spin.value;
  for (let i = 0; i < 20; i++) {
    accelerate(player, 13, 0.05);
    drive(player, 0.05);
  }
  check(
    abs(stall - player.z) < 0.002 && player.speed === 0 && player.hp === 100 && player.slip,
    'held uphill with no creep',
  );
  check(
    phase !== track.belt.userData.phase.value && spin !== track.userData.spin.value,
    'wheels and tracks spin at stall',
  );
  accelerate(player, 0, 0.05);
  drive(player, 0.05);
  check(!player.slip, 'release throttle');
  moveVehicle(player, -22);
  check(player.z > peakLimit + 10, 'reverse downhill');

  const speeds = [],
    shots = [],
    losses = [];
  for (let i = 0; i < 3; i++) {
    reset();
    const unit = foes[i];
    Object.assign(unit, { x: 0, z: 225, angle: pi, bearing: pi, wait: 0 });
    pose(unit);
    player.z = 346;
    pose(player);
    enemyAI(unit, 0.1, i);
    check(!unit.alerted && !unit.speed, 'standby at 121 m');
    player.z = 345;
    pose(player);
    routesTo(player);
    for (let k = 0; k < 38; k++) {
      clock += 0.1;
      enemyAI(unit, 0.1, i);
    }
    check(unit.alerted && unit.z > 225 && unit.speed > 0, 'pursuit at 120 m');
    speeds.push(unit.speed);
    const previousZ = unit.z;
    player.z = 600;
    pose(player);
    if (i === 0) {
      // Exercise shared pathfinding when all enemies are outside the trigger radius.
      active = true;
      drawBattle(0.1);
      active = false;
      check(navGoal === cellAt(player.x, player.z), 'distant pursuit updates the route');
      check(
        foes.every((e) => e === unit || !e.alerted),
        'other guards remain idle',
      );
    }
    for (let k = 0; k < 20; k++) {
      clock += 0.1;
      enemyAI(unit, 0.1, i);
    }
    check(unit.alerted && unit.speed > 0 && unit.z > previousZ, 'pursuit continues beyond 120 m');
    player.z = unit.z + 15;
    pose(player);
    unit.wait = 0;
    shoot(unit, player.body.position.clone().add(new V(0, 1, 0)));
    const round = rounds.at(-1);
    shots.push(round.velocity.length());
    // Compare identical in-game contacts without random dispersion or travel time.
    round.m.position.copy(player.body.position).add(new V(0, 1, 6));
    round.velocity.set(0, 0, -64);
    advanceRound(round, 0.09);
    losses.push(100 - player.hp);
  }
  check(speeds[0] > speeds[2] && speeds[2] > speeds[1], 'vehicle speeds ' + speeds);
  check(shots[0] > shots[2] && shots[2] > shots[1], 'shot speeds ' + shots);
  check(losses[1] > losses[2] && losses[2] > losses[0] && losses[0] > 0, 'hit damage ' + losses);

  reset();
  applyHit(player, 'hull', 500);
  advanceShots(0);
  check(mode === 'defeat', 'chapter defeat');
  reset();
  check(
    campaign && foes.every((e) => e.hp === 100 && !e.alerted) && !rounds.length,
    'clean chapter restart',
  );
  for (const e of foes.slice(0, 11)) applyHit(e, 'hull', 500, false);
  advanceShots(0);
  hud();
  check(mode === 'play' && $('remaining').textContent === '11/12', 'all 12 required');
  applyHit(foes[11], 'hull', 500, false);
  advanceShots(0);
  hud();
  check(
    mode === 'victory' &&
      $('remaining').textContent === '12/12' &&
      $('headline').textContent.includes('通关'),
    'chapter complete',
  );
  return count;
};
