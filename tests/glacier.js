() => {
  let count = 0;
  function check(ok, label) {
    if (!ok) throw new Error(label);
    count++;
  }
  const [west, east, base] = fortTargets;
  check(chapter === 2 && !summit && !shoreStones.size && !fences.size, 'glacier only');
  check($('remaining').textContent === '0/3' && !$('fortStatus').hidden, 'three targets');
  check(
    foes.length === 6 &&
      chapterTypes.every((profile) => foes.filter((e) => e.profile === profile).length === 2),
    'guard pairs',
  );
  check(
    units.every((u) => !vehicleContact(u, u.x, u.z)),
    'clear spawn',
  );
  check(
    obstacles.some((o) => o.ice) &&
      obstacles.some((o) => o.collider) &&
      obstacles.some((o) => o.kind === 'rock' && !o.ice && o.r > 4),
    'ice rocks buildings',
  );
  check(iceFront(90) > iceFront(0) + 25 && iceFront(-90) > iceFront(0) + 25, 'concave front');
  check(
    ground(0, -186) > 35 && terrainBlocked(0, iceFront(0)) && !terrainBlocked(0, -390),
    'cliff and approach',
  );
  function park(x, z, angle = 0) {
    Object.assign(player, { x, z, angle, speed: 12 });
    pose(player);
  }
  park(0, -96);
  moveVehicle(player, 80);
  check(player.z > -147 && player.z < -122 && !player.speed, 'cannot climb straight up');
  park(0, -535, pi);
  let previous = ground(player.x, player.z),
    maxStep = 0;
  for (let i = 0; i < 275; i++) {
    moveVehicle(player, 1);
    const h = ground(player.x, player.z);
    maxStep = max(maxStep, abs(h - previous));
    previous = h;
  }
  check(
    player.z > -262 && previous > 41 && maxStep < 0.6,
    'drivable northern ramp ' + [player.z, previous, maxStep],
  );
  routesTo(player);
  check(
    foes.every((e) => cost[cellAt(e.x, e.z)] >= 0),
    'guard routes connect to plateau',
  );
  drawAtlas();
  reset();
  check(!foes.some((e) => e.alerted), 'new game waiting');
  const guard = foes[0];
  check(distance(player, guard) > alertRadius, 'distant guard');
  strike(guard.x, guard.body.position.y + 1.18, guard.z + 6, new V(0, 0, -112));
  check(
    guard.hp < 100 && guard.alerted && !foes.slice(1).some((e) => e.alerted),
    'distant hit wakes only one guard',
  );
  reset();
  active = true;
  updateFort(0.1);
  check(!west.alerted && !east.alerted && !rounds.length, 'battery dormant');
  park(-65, 105);
  updateFort(0.1);
  check(west.alerted && !east.alerted, 'independent 250 m ranges');
  park(-65, 130);
  for (let i = 0; i < 35; i++) updateFort(0.1);
  check(west.alerted && rounds.length === 1 && rounds[0].heavy, 'persistent lock beyond range');
  const shell = rounds[0];
  check(
    shell.m.geometry.parameters.radius > orb.parameters.radius * 3 && shell.duration > 6,
    'large and slow',
  );
  reset();
  park(0, 32);
  active = true;
  updateFort(0.1);
  launchHeavy(west);
  for (let i = 0; i < 160 && rounds.length; i++) advanceShots(0.07);
  check(
    player.hp < 80 && !rounds.length && sparks.length >= 100 && particles.length > 40,
    'heavy direct hit ' + player.hp,
  );
  reset();
  const home = obstacles.find((o) => o.collider).collider;
  heavyImpact(new V(home.x, home.h - 2, home.z), home, false);
  check(home.down && home.stage === 3, 'one heavy burst collapses house');
  const point = new V(50, ground(50, 40), 40);
  excavate(point);
  const normal = craterAt(50, 40);
  heavyImpact(point, null, false);
  check(craterAt(50, 40) < normal * 2 && craterAt(54, 40) < -0.08, 'wider deeper crater across seam');
  check(waterDepth(-114, -2) > 1 && waterDepth(-71, -2) === 0, 'meltwater and ice');
  const icePoint = new V(-71, ground(-71, -2), -2);
  heavyImpact(icePoint, null, false);
  check(craterAt(-71, -2) < -1.5, 'fractured ice');
  reset();
  park(-114, -2);
  updateFort(0);
  launchHeavy(west);
  park(0, 124);
  for (let i = 0; i < 145 && rounds.length; i++) advanceShots(0.07);
  check(
    particles.some((e) => e.crown && e.scale > 2) && particles.filter((e) => e.drop).length > 250,
    'heavy water plume ' +
      JSON.stringify([
        particles.filter((e) => e.crown).length,
        particles.filter((e) => e.drop).length,
        particles.length,
      ]),
  );
  reset();
  function strike(x, y, z, velocity) {
    const m = new T.Mesh(orb, tracer);
    m.position.set(x, y, z);
    const shell = { m, velocity, u: player, left: 245 };
    for (let i = 0; i < 50; i++) if (advanceRound(shell, 0.06)) return;
    throw Error('no contact with target');
  }
  function hit(o) {
    strike(o.x, o.root.position.y + 4, o.z + 29, new V(0, 0, -112));
  }
  hit(base);
  check(
    base.hp === base.maxHp && base.shield.visible && $('feedback').textContent.includes('保护'),
    'base locked',
  );
  hit(west);
  check(west.hp === 120 && west.alerted && !east.alerted, 'one battery hit');
  for (let i = 0; i < 3; i++) hit(west);
  hit(base);
  check(
    base.hp === base.maxHp && west.ruins.visible && !west.intact.visible && fortCount() === 1,
    'one down still locked',
  );
  check(vehicleContact(player, west.x, west.z, 0)?.kind === 'fort', 'solid ruins');
  for (let i = 0; i < 4; i++) hit(east);
  advanceShots(0);
  check(!base.shield.visible && mode === 'play' && fortCount() === 2, 'shield disabled');
  hit(base);
  check(base.hp === 200, 'base takes damage');
  for (let i = 0; i < 5; i++) hit(base);
  advanceShots(0);
  hud();
  check(
    mode === 'victory' &&
      foes.every((e) => e.hp) &&
      base.ruins.visible &&
      $('remaining').textContent === '3/3',
    'win without killing guards',
  );
  reset();
  check(
    !fortCount() &&
      base.shield.visible &&
      !fortTargets.some((o) => o.alerted || o.ruins.visible) &&
      !particles.length &&
      !impactTiles.size &&
      !rounds.length,
    'restart clears damage',
  );
  for (const e of foes) applyHit(e, 'hull', 500, false);
  advanceShots(0);
  check(mode === 'play', 'guards alone do not win');
  applyHit(player, 'hull', 500);
  advanceShots(0);
  check(mode === 'defeat', 'defeat');
  reset();
  for (const o of fortTargets) for (let j = 0; j < 6; j++) hitFort(o, o.root.position);
  advanceShots(0);
  check(mode === 'victory' && !$('nextChapter').hidden, 'route to chapter three');
  return count;
};
