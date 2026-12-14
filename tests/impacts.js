() => {
  let count = 0;
  function check(ok, label) {
    if (!ok) throw Error(label);
    count++;
  }
  function put(u, x, z, angle, speed) {
    Object.assign(u, { x, z, angle, bearing: angle, speed });
    pose(u);
  }
  function fire(from, velocity) {
    const m = new T.Mesh(orb, tracer);
    m.position.copy(from);
    const round = { m, velocity, u: player, left: 245 };
    for (let j = 0; j < 24; j++) if (advanceRound(round, 0.05)) return m.position;
    throw Error('missing impact');
  }
  function stream(x, z) {
    do streamWorld({ x, z }, 0);
    while (queue.length);
    updateForest({ x, z });
  }
  reset();
  const v = player;
  const stone = obstacles.find(
    (o) =>
      o.kind === 'rock' &&
      o.r > 3 &&
      abs(o.z) < 800 &&
      !vehicleContact(v, o.x, o.z + 10, 0) &&
      !vehicleContact(v, o.x, o.z + 8, 0),
  );
  function collide(speed) {
    put(v, stone.x, stone.z + 10, 0, speed);
    moveVehicle(v, 6);
  }
  collide(2);
  check(v.hp === 100 && !v.wear.hull, 'gentle rock contact');
  clock += 1;
  collide(8);
  const loss = 100 - v.hp;
  check(loss > 0 && v.wear.hull === 1, 'rock damage and armor');
  check(
    sparks.length &&
      debris.some((f) => f.m.geometry === chipGeometry) &&
      debris.some((f) => f.m.geometry === cube),
    'stone and metal debris',
  );
  const damaged = v.surfaces.filter((m) => m.userData.module === 'hull');
  check(
    damaged.every((m) => m.userData.dents[0].w > 0),
    'body scrapes',
  );
  for (let j = 0; j < 40; j++) {
    clock += 0.05;
    accelerate(v, 13, 0.05);
    moveVehicle(v, v.speed * 0.05);
  }
  check(v.hp === 100 - loss, 'pushing a rock causes no repeated damage');
  reset();
  check(
    damaged.every((m) => m.userData.dents.every((d) => d.w === 0)),
    'paint restored',
  );
  collide(13);
  check(100 - v.hp > loss, 'faster crash costs more');
  reset();
  const house = obstacles.find((o) => o.kind !== 'rock' && o.x < 0 && abs(o.x) < 40 && o.z > 55).collider;
  put(v, house.x - 12 * house.s, house.z + 12 * house.c, atan2(house.s, house.c), 11);
  moveVehicle(v, 8);
  check(v.hp < 100 && v.wear.hull && house.stage === 1, 'building and car damaged together');
  reset();
  put(v, 0, 18, 0.25, 13);
  moveVehicle(v, 19);
  check(v.hp === 100, 'glancing bridge scrape');
  put(v, 0, 0, pi / 2, 13);
  moveVehicle(v, 5);
  check(v.hp < 100 && v.wear.hull, 'direct bridge crash');
  reset();
  v.hp = 1;
  collide(12);
  effects(0.01);
  check(mode === 'defeat' && !v.hp, 'lethal scenery impact');
  reset();

  const x = 0,
    z = 50;
  const base = terrainHeight(x, z);
  put(v, x + 1.57, z, 0, 0);
  const roadRoll = v.body.rotation.z;
  put(v, x - 1.57, z, 0, 0);
  const oppositeRoll = v.body.rotation.z;
  fire(new V(x, base + 5, z), new V(0, -50, 0));
  check(
    ground(x, z) < base - 0.6 && ground(x + 2.2, z) > terrainHeight(x + 2.2, z),
    'lowered bowl and raised lip',
  );
  function seamCheck() {
    for (const key of ['0,0', '0,1']) {
      const geo = tiles.get(key).land.geometry;
      const { position, cut } = geo.attributes;
      let found = false;
      for (let i = 0; i < position.count; i++) {
        if (
          position.getX(i) === x &&
          position.getZ(i) === z &&
          abs(position.getY(i) - ground(x, z)) < 0.001 &&
          cut.getX(i) < -0.6
        )
          found = true;
      }
      check(found, 'shared crater seam ' + key);
    }
  }
  seamCheck();
  put(v, x, z, 0, 0);
  check(v.body.position.y > ground(x, z) + 0.4, 'tracks bridge the crater centre');
  put(v, x + 1.57, z, 0, 0);
  check(v.body.rotation.z - roadRoll > 0.03, 'left track rolls through the crater');
  put(v, x - 1.57, z, 0, 0);
  check(v.body.rotation.z - oppositeRoll < -0.03, 'right track rolls through the crater');
  const first = ground(x, z);
  fire(new V(x, base + 5, z), new V(0, -50, 0));
  check(ground(x, z) < first && impactTiles.get('0,0').length === 1, 'deepen same crater');
  stream(910, 920);
  stream(0, 57);
  seamCheck();
  check(debris.length > 0 && particles.some((e) => e.dust), 'surface blast');
  fire(new V(0, 6, 0), new V(0, -50, 0));
  check(ground(0, 0) === 1.52 && !craterAt(0, 0), 'intact deck');
  fire(new V(45, 6, river(45)), new V(0, -50, 0));
  check(!craterAt(45, river(45)), 'no underwater pit');
  reset();
  check(!impactTiles.size && ground(x, z) === base, 'terrain restored');
  const pebble = [...blocks.values()].flat().find((o) => o.loose && o.r > 0.58 && o.h > 1);
  const probe = {};
  sceneRange(new V(pebble.x, pebble.h + 2, pebble.z), new V(0, -1, 0), 4, probe);
  check(probe.object?.kind === 'rock', 'shore stone surface detected');
  const sy = terrainHeight(stone.x, stone.z) + 1;
  const point = fire(new V(stone.x, sy, stone.z + 7), new V(0, 0, -90));
  check(
    stoneScars.length === 1 && stoneScars[0].geometry.index.count > 0 && point.z > stone.z,
    'projected rock scar',
  );
  for (let j = 0; j < 40; j++) advanceVisuals(0.1);
  check(
    stoneScars[0].parent === scene && !debris.length && !sparks.length,
    'persistent cracks and temporary debris',
  );
  reset();
  check(!stoneScars.length, 'rock reset');
  const e = foes[0];
  put(e, 0, 37, 1.76, 0);
  fire(new V(0, 2.78, 47), new V(0, 0, -112));
  check(e.hp < 100 && sparks.length > 40, 'tank impact');
  advanceVisuals(0.06);
  const s = sparks[0],
    start = s.point.clone(),
    brightness = hitGlow.intensity;
  check(sparkCores.count === sparks.length && sparkHalos.count === sparks.length, '3D cores and halos');
  advanceVisuals(0.08);
  check(start.distanceTo(s.point) > 0.05 && hitGlow.intensity < brightness, 'gradual motion and fading');
  check(sparks.some((f) => f.v.x > 0) && sparks.some((f) => f.v.x < 0), 'spatial dispersion');
  for (let j = 0; j < 34; j++) advanceVisuals(0.1);
  check(!sparks.length && !sparkCores.count && !debris.length && !particles.length, 'effects cleaned up');
  reset();
  return count;
};
