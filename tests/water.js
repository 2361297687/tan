() => {
  let count = 0;
  const check = (ok, msg) => {
    if (!ok) throw Error(msg);
    count++;
  };
  const placeUnit = (u, x, z, speed = 0) => {
    Object.assign(u, {
      x,
      z,
      angle: 0,
      bearing: 0,
      speed,
      throttle: 0,
      previousX: x,
      previousZ: z,
      previousAngle: 0,
    });
    pose(u);
  };
  const fire = (position, velocity, owner = player) => {
    const m = new T.Mesh(orb, tracer);
    m.position.copy(position);
    const shot = { m, velocity, u: owner, left: 245 };
    for (let i = 0; i < 100; i++) if (advanceRound(shot, 0.013)) return shot;
    throw Error('shot not resolved');
  };
  const v = player,
    e = foes[0];
  reset();
  mode = 'paused';
  const x = 45,
    z = river(x);
  check(!vehicleContact(v, x, z) && !terrainBlocked(x, z), 'navigable channel');
  check(!solid[cellAt(x, z)], 'AI path through the water');
  placeUnit(v, x, z);
  check(waterY - v.body.position.y > 1 && v.body.position.y + 1.64 > waterY, 'partially immersed hull');
  check(
    waterDepth(x, z + 17) > 0 && waterDepth(x, z + 17) < waterDepth(x, z),
    'depth falls towards shore',
  );
  check(!waterDepth(x, z + 29), 'dry bank');
  for (const bx of bridgeXs) {
    placeUnit(v, bx, 0);
    for (let i = 0; i < 60; i++) accelerate(v, 13, 0.1);
    check(waterDepth(bx, 0) === 0 && v.speed === 13 && v.body.position.y === 1.52, 'dry bridge ' + bx);
  }
  // Locate an unobstructed path between rocks on both shores.
  let lane;
  for (let a = 20; a < 170; a += 2) {
    let clear = true;
    for (let offset = -30; offset <= 30; offset += 0.2)
      if (vehicleContact(v, a, river(a) + offset, 0)) {
        clear = false;
        break;
      }
    if (clear) {
      lane = a;
      break;
    }
  }
  check(lane !== undefined, 'open crossing');
  placeUnit(v, lane, river(lane) + 28, 13);
  let midSpeed = Infinity,
    entered = false;
  for (let i = 0; i < 270 && v.z > river(lane) - 28; i++) {
    accelerate(v, 13, 0.05);
    drive(v, 0.05);
    pose(v);
    advanceVisuals(0.05);
    updateWakes(0.05);
    if (waterDepth(v.x, v.z) > 1.25) {
      if (!entered) {
        hud();
        check(!$('ford').hidden && $('soundings').textContent.includes('m'), 'depth HUD');
        entered = true;
      }
      midSpeed = min(midSpeed, v.speed);
    }
  }
  hud();
  check(entered && midSpeed > 5 && midSpeed < 6, 'gradual water speed limit');
  check(
    v.z <= river(lane) - 28 && $('ford').hidden && v.speed > midSpeed && v.hp === 100,
    'exit and recover',
  );
  placeUnit(v, x, z);
  for (let i = 0; i < 60; i++) accelerate(v, -8, 0.1);
  check(abs(v.speed + 8 * 0.43) < 0.01, 'reverse in water');
  drive(v, 0.1);
  updateWakes(0.1);
  check(particles.some((f) => f.drop) && wakes[0].w > 0, 'reverse spray and wake');
  v.wear.left = 3;
  accelerate(v, 13, 0.1);
  check(v.speed === 0, 'immobility still enforced');
  reset();
  mode = 'paused';
  placeUnit(e, x, z);
  for (let i = 0; i < 60; i++) accelerate(e, 6.8, 0.1);
  check(abs(e.speed - 6.8 * 0.43) < 0.01, 'same slowdown for AI');
  const shot = fire(new V(x + 8, waterY + 0.42, z), new V(-64, -9, 0));
  const loss = 100 - e.hp;
  const zone = zoneIDs.find((id) => e.wear[id] === 1);
  check(shot.throughWater && loss > 0 && zone && shot.m.position.y < waterY, 'hit submerged surface');
  check(
    particles.filter((f) => f.crown).length === 1 && particles.filter((f) => f.ring).length === 3,
    'one plume per shot',
  );
  check(!sparks.length && !impactTiles.size, 'no dry effects below surface');
  resetArmor(e);
  e.hp = 100;
  applyHit(e, zone);
  check(abs(loss * 2 - (100 - e.hp)) <= 1, 'reduced hit points after water entry');
  reset();
  mode = 'paused';
  placeUnit(e, x, z);
  const dry = fire(new V(x + 8, waterY + 0.94, z), new V(-64, 0, 0));
  check(
    !dry.throughWater && e.hp < 100 && sparks.length && !particles.some((f) => f.crown),
    'exposed parts still take dry hits',
  );
  reset();
  mode = 'paused';
  const miss = fire(new V(x, 4, z), new V(0, -50, 0));
  check(
    miss.throughWater && !impactTiles.size && particles.filter((f) => f.crown).length === 1,
    'water splash without crater',
  );
  const drops = particles.filter((f) => f.drop),
    sheet = particles.find((f) => f.crown);
  advanceVisuals(0.12);
  check(
    sheet.m.scale.y > 1 && drops.some((f) => f.m.position.y > waterY + 0.5),
    'rising sheet and drops',
  );
  for (let i = 0; i < 35; i++) advanceVisuals(0.1);
  check(!particles.length && !sheet.m.parent && drops.every((f) => !f.m.parent), 'water effects expire');
  const deck = fire(new V(0, 5, 0), new V(0, -50, 0));
  check(!deck.throughWater && !particles.some((f) => f.crown), 'deck intercepts before water');
  reset();
  check(!particles.length && wakes.every((w) => w.lengthSq() === 0), 'reset water effects');
  return count;
};
