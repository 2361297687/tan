'use strict';

// Keep simulation state on world records. A streamed tile only holds bindings
// to its current meshes, so leaving an area cannot restore a destroyed object.
const altered = new Set(),
  movingTrees = new Set(),
  debris = [];
function refreshRoads(o) {
  if (chapter === 3) return; // No ground patrols on the boss map.
  for (let dx = -3; dx <= 3; dx++)
    for (let dz = -3; dz <= 3; dz++) {
      const i = cellAt(o.x + dx * navStep, o.z + dz * navStep);
      solid[i] = Number(terrainBlocked(cellX(i), cellZ(i), 3.95));
    }
  navGoal = -1;
}
function treeMatrix(t, matrix) {
  const k = t.fall || 0;
  dummy.position.set(t.x, t.y + k * (0.38 + t.r), t.z);
  dummy.rotation.set(0, t.angle, 0);
  if (k) dummy.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(t.axis, t.tilt * k));
  dummy.scale.setScalar(t.height);
  dummy.updateMatrix();
  matrix.copy(dummy.matrix);
  // Settle soft branches into the grass without changing the trunk length.
  const flatten = 1 - 0.48 * smooth(0.68, 1, k);
  for (const i of [1, 5, 9]) matrix.elements[i] *= flatten;
  return matrix;
}
function syncTree(t) {
  if (!t.binding) return;
  const { mesh, index, matrix } = t.binding;
  mesh.setMatrixAt(index, treeMatrix(t, matrix));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.boundingSphere = null;
  lastWoodX = Infinity;
}
function topple(t, dx, dz) {
  if (t.down) return;
  const length = hypot(dx, dz) || 1;
  dx /= length;
  dz /= length;
  if (!dx && !dz) dz = 1;
  t.down = true;
  t.axis = new V(dz, 0, -dx);
  t.elapsed = 0;
  t.duration = 0.64 + t.height * 0.029;
  const run = t.height * 0.72,
    rise = ground(t.x + dx * run, t.z + dz * run) - ground(t.x, t.z);
  t.tilt = pi / 2 - clamp(atan2(rise, run * 0.52), -0.45, 0.45);
  movingTrees.add(t);
  altered.add(t);
  refreshRoads(t);
  fragments(t, 6, 0x795137, 1);
}
function advanceTrees(dt) {
  for (const t of movingTrees) {
    t.elapsed += dt;
    const s = min(1, t.elapsed / t.duration);
    t.fall = s * s * (1 + 0.4 * (1 - s));
    syncTree(t);
    if (s >= 1) {
      movingTrees.delete(t);
      if (distance(t, player) < 85)
        for (let j = 1; j <= 5; j++) {
          const reach = t.height * j * 0.16;
          const x = t.x - t.axis.z * reach,
            z = t.z + t.axis.x * reach;
          puff(new V(x, ground(x, z) + 0.35, z), 0x8b845c, 2.6, 0.85, 0.44);
        }
    }
  }
}

// Three persistent ruin meshes per roof colour, shared across the map.
// Wall courses, exposed roof beams and fragments replace each lost storey.
function ruin(stage, roof) {
  const g = new T.Group(),
    roll = sequence(47, stage),
    wood = 0x523828;
  const brick = [0x8a543b, 0xa36c4e, 0x865541, 0x6c4936];
  const pick = () => brick[Math.floor(roll(0, 4))];
  const last = stage === 3;
  box(g, 0x827970, 0, 0.52, 0, 10.16, last ? 0.85 : 1.33, 7.1, stone);
  if (!last) {
    const full = stage === 1;
    // A charred interior and broken courses leave genuine openings in the walls.
    box(g, 0x43372a, 0, 1.12, 0, 9.8, 0.19, 6.91);
    for (const side of [-1, 1]) {
      for (let i = -4; i <= 4; i++) {
        const height = full ? 4.28 : clamp(2.15 - i * 0.36 + roll(-0.44, 0.8), 0.52, 3.65);
        const x = i * 1.11;
        const opening = full ? i === 2 || (side === -1 && i === 3) : side === 1 && i > 0;
        const h = opening ? height * 0.26 : height;
        box(g, 0xd3b796, x, 1.09 + h / 2, side * 3.4, 1.11, h, 0.26, plaster);
        if (!full || opening)
          for (const k of [-1, 1])
            box(
              g,
              pick(),
              x + k * 0.26,
              1.1 + h + roll(0.03, 0.14),
              side * 3.4,
              0.5,
              roll(0.13, 0.38),
              0.31,
            ).rotation.z = roll(-0.18, 0.18);
        if (i % 2 === 0 && !opening)
          for (const y of [2.12, 4.04]) {
            if (y + 0.5 > h + 1.09) continue;
            box(g, wood, x, y, side * 3.55, 1, 1.28, 0.12);
            box(g, 0x1c2427, x, y, side * 3.63, 0.81, 1.09, 0.09);
            box(g, 0x947050, x, y, side * 3.69, 0.052, 1.1, 0.05).rotation.z = roll(-0.36, 0.36);
            box(g, wood, x, y - 0.67, side * 3.65, 1.17, 0.12, 0.31);
          }
      }
      for (let i = -3; i <= 3; i++) {
        const h = full ? 4.28 : side === 1 ? roll(0.1, 0.74) : roll(2.6, 3.6);
        box(g, 0xc3ad8c, side * 4.94, 1.09 + h / 2, i, 0.26, h, 1, plaster);
        if (full)
          box(g, wood, side * 4.94, 5.37 + (3.5 - abs(i)) * 0.29, i, 0.24, (3.5 - abs(i)) * 0.58, 1);
      }
      const roofSpan = full ? (side === 1 ? 6.05 : 7.2) : 2.18;
      const x = -5.56 + roofSpan * 0.5;
      const y = full ? 6.32 : 4.25;
      box(g, roof, x, y, side * 2, roofSpan, 0.22, 4.85, plaster).rotation.set(
        side * 0.54,
        0,
        full ? 0 : -0.47,
      );
      for (let i = -5; i <= 4; i++) {
        if (!full && i > -2) break;
        const fallen = !full || i > (side === 1 ? 0 : 1);
        const beam = box(
          g,
          wood,
          i,
          fallen ? y - roll(0.5, 1.87) : y - 0.22,
          side * 1.93,
          0.17,
          0.21,
          4.7,
        );
        beam.rotation.set(side * (fallen ? roll(0.48, 1.05) : 0.54), fallen ? roll(-0.2, 0.2) : 0, 0);
      }
      if (full) {
        box(g, 0x443127, -1.84, 3.05, side * 3.57, 6.18, 0.18, 0.18);
        box(g, 0x513522, 2.8, 2.74, side * 3.64, 3.48, 0.16, 0.22).rotation.z = 0.41;
        box(g, wood, 1.6, 4.23, side * 3.31, 0.23, 3.19, 0.18).rotation.z = 0.25;
        box(g, roof, 3.99, 5.86, side * 1.59, 2.47, 0.26, 4.31, plaster).rotation.set(
          side * 0.82,
          0.21,
          -0.2,
        );
      } else {
        box(g, wood, 1.35, 2.01, side * 2.32, 5.76, 0.25, 0.27).rotation.set(0.42, 0.31, -0.29);
        box(g, roof, 1.87, 1.88, side * 1.41, 4, 0.23, 3.2, plaster).rotation.set(
          side * 0.37,
          0.1,
          -0.26,
        );
      }
    }
    if (full) {
      box(g, roof, 2.46, 4.99, -2.43, 1.9, 0.2, 3.59, plaster).rotation.set(-0.65, -0.24, -1.05);
      box(g, wood, -0.8, 7.61, 0, 9.8, 0.24, 0.22);
      box(g, 0x875a48, 3, 6.89, 0.52, 0.85, 1.93, 0.87, stone).rotation.z = -0.29;
    }
  }
  for (let i = 0; i < stage * 49; i++) {
    const x = roll(-5.52, 5.52),
      z = roll(-3.96, 3.96);
    const size = roll(0.3, 1.2);
    const chunk = box(
      g,
      i % 4 === 0 ? 0xa89578 : pick(),
      x,
      0.92 + roll(0, last ? 0.18 : 0.45),
      z,
      size,
      roll(0.15, 0.41),
      size * 0.62,
    );
    chunk.rotation.set(roll(-0.42, 0.42), roll(0, pi), roll(-0.46, 0.46));
  }
  for (let i = 0; i < stage * 4; i++) {
    const plank = box(g, wood, roll(-4, 4), last ? 1.12 : 1.52, roll(-3, 3), roll(1.5, 3.7), 0.14, 0.23);
    plank.rotation.set(0.12, roll(0, pi), roll(-0.12, 0.12));
  }
  for (const m of g.children) if (m.userData.tint.getHex() === wood) m.material = timber;
  bake(g);
  return g;
}
const ruins = { red: [], slate: [] };
function houseAsset(o, level) {
  if (!o.stage) return houseTypes[o.asset][level ? 1 : 0];
  return (ruins[o.asset][o.stage] ??= ruin(o.stage, o.asset === 'red' ? 0xb86445 : 0x616a74));
}
function syncHouse(o) {
  if (!o.binding) return;
  const { root, level } = o.binding;
  root.clear();
  if (chapter === 3) root.position.y = ground(o.x, o.z) - 0.84;
  // The final rubble mat follows the local hillside instead of floating on the downhill edge.
  root.rotation.set(0, -atan2(o.s, o.c), 0);
  if (o.down) {
    const slopeX = (ground(o.x + 4, o.z) - ground(o.x - 4, o.z)) / 8;
    const slopeZ = (ground(o.x, o.z + 4) - ground(o.x, o.z - 4)) / 8;
    root.rotation.set(-Math.atan(slopeZ), 0, Math.atan(slopeX));
    root.rotateY(-atan2(o.s, o.c));
  }
  const model = houseAsset(o, level).clone();
  if (level) model.children.forEach((m) => (m.castShadow = false));
  root.add(model);
}
function damageHouse(o, point) {
  if (o.down) return;
  o.stage = (o.stage || 0) + 1;
  o.down = o.stage === 3;
  o.h = ground(o.x, o.z) + [7, 6.9, 5, 0.5][o.stage];
  altered.add(o);
  syncHouse(o);
  if (o.down) refreshRoads(o);
  if (distance(o, player) > 95) return;
  // Give the displaced roof panels independent pivots. The large sections
  // fold under their own weight before the smaller fragments hit the ground.
  for (const side of [-1, 1]) {
    const span = [0, 4.38, 4.08, 2.15][o.stage];
    const height = [0, 6.34, 6.2, 4.2][o.stage];
    const x = [0, 3.34, -1.38, -4.36][o.stage];
    const m = new T.Mesh(cube, slabMaterial[o.asset]);
    m.scale.set(span, 0.25, 4.64);
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
    const start = new V(o.x + o.c * x, ground(o.x, o.z) - 0.84 + height, o.z + o.s * x);
    const angle = -atan2(o.s, o.c);
    m.position.copy(start);
    m.rotation.set(side * 0.54, angle, 0, 'YXZ');
    m.translateZ(side * 2.35);
    m.position.y = start.y;
    debris.push({ m, slab: true, age: 0, side, angle, start: m.position.clone() });
  }
  fragments(point, 11, 0xa96d4b, 1.5);
  // Separate roof sections and masonry tumble while the new walls settle.
  for (let j = 0; j < 6 + o.stage * 3; j++) {
    const x = rand(-4.6, 4.6),
      z = rand(-3.2, 3.2);
    const pos = new V(
      o.x + x * o.c - z * o.s,
      ground(o.x, o.z) + (o.stage === 3 ? 3.3 : 5.8) + rand(-1, 0.75),
      o.z + x * o.s + z * o.c,
    );
    const part = fragment(pos, j % 3 === 0 ? 0x493020 : o.asset === 'red' ? 0x92462e : 0x585762);
    if (!part) break;
    part.m.scale.set(rand(1, 2.7), 0.19, j % 3 === 0 ? 0.18 : rand(0.53, 1.56));
    part.velocity.y = rand(-1, 1);
    part.velocity.x *= 0.52;
    part.velocity.z *= 0.52;
    part.m.rotation.set(z > 0 ? 0.54 : -0.54, -atan2(o.s, o.c), rand(-0.4, 0.4));
  }
  for (let j = 0; j < o.stage * 4; j++) {
    const p = new V(o.x + rand(-5, 5), ground(o.x, o.z) + rand(0.1, 2.5), o.z + rand(-4, 4));
    puff(p, 0xb19a82, rand(3, 6), rand(1.2, 2.3), 0.7);
  }
  boom(0.23 * o.stage);
}
const slabMaterial = {
  red: new T.MeshLambertMaterial({ color: 0x95482b }),
  slate: new T.MeshLambertMaterial({ color: 0x414445 }),
};
const fragmentMaterials = new Map();
function fragment(pos, color, metallic = false) {
  if (debris.length >= 100) return;
  const key = metallic ? color + 0x1000000 : color;
  if (!fragmentMaterials.has(key)) {
    fragmentMaterials.set(
      key,
      new T.MeshStandardMaterial({
        color,
        roughness: metallic ? 0.37 : 0.9,
        metalness: metallic ? 0.74 : 0.01,
        bumpMap: soil,
        bumpScale: 0.018,
      }),
    );
  }
  const m = new T.Mesh(cube, fragmentMaterials.get(key));
  m.position.copy(pos);
  m.castShadow = true;
  scene.add(m);
  const f = {
    m,
    velocity: new V(rand(-3.6, 3.6), rand(2, 6), rand(-3.6, 3.6)),
    spin: rand(-6, 6),
    age: 0,
  };
  debris.push(f);
  return f;
}
function fragments(point, n, color, size) {
  if (distance(player, point) > 95) return;
  const y = point.y ?? ground(point.x, point.z);
  const origin = new V(point.x, max(ground(point.x, point.z) + 0.6, y), point.z);
  for (let j = 0; j < n; j++) {
    const f = fragment(origin, color);
    if (!f) break;
    f.m.scale.set(rand(0.13, 0.46) * size, 0.12 * size, rand(0.08, 0.22) * size);
  }
  puff(origin, 0xb69a75, 2 * size, 0.76, 0.6);
}
function advanceDebris(dt) {
  for (let i = debris.length - 1; i >= 0; i--) {
    const f = debris[i],
      p = f.m.position;
    f.age += dt;
    if (f.slab) {
      const s = min(1, f.age / 0.92);
      const tilt = f.side * (0.54 + 1.3 * s * s);
      f.m.rotation.set(tilt, f.angle + s * 0.14, f.side * s * 0.52, 'YXZ');
      p.copy(f.start);
      p.y += (ground(p.x, p.z) - f.start.y - 0.24) * s * s;
      if (s > 0.74) f.m.scale.multiplyScalar(Math.exp(-dt * 9));
      if (s === 1) {
        scene.remove(f.m);
        debris.splice(i, 1);
      }
      continue;
    }
    f.velocity.y -= 15 * dt;
    p.addScaledVector(f.velocity, dt);
    const floor = ground(p.x, p.z) + 0.1;
    if (p.y < floor) {
      p.y = floor;
      f.velocity.multiplyScalar(0.49);
      f.velocity.y *= -0.52;
      f.spin *= 0.45;
    }
    f.m.rotation.x += f.spin * dt;
    f.m.rotation.z += f.spin * 0.64 * dt;
    if (f.age > 1.36) f.m.scale.multiplyScalar(Math.exp(-6 * dt));
    if (f.age > 2) {
      scene.remove(f.m);
      debris.splice(i, 1);
    }
  }
}
function resetDestruction() {
  for (const o of altered) {
    o.down = false;
    if (o.kind === 'tree') {
      o.fall = 0;
      syncTree(o);
    } else {
      o.stage = 0;
      o.h = ground(o.x, o.z) + 7;
      syncHouse(o);
    }
  }
  movingTrees.clear();
  altered.clear();
  for (const f of debris) scene.remove(f.m);
  debris.length = 0;
}

// A wreck keeps the original mesh hierarchy (including the collision surfaces).
// Swap only this unit's materials so burnt paint and extinguished lights reset together.
const burntMetal = new T.MeshStandardMaterial({
  color: 0x786859,
  vertexColors: true,
  map: soil,
  roughness: 0.86,
  metalness: 0.36,
  envMapIntensity: 0.49,
});
burntMetal.onBeforeCompile = (s) => {
  s.fragmentShader = s.fragmentShader.replace(
    '#include <color_fragment>',
    `
    #include <color_fragment>
    float ash=texture2D(map,vMapUv*.26).g;
    float grime=texture2D(map,vMapUv*1.91).r;
    vec3 charcoal=vec3(.021,.022,.023)+vec3(.073,.067,.055)*smoothstep(.16,.47,ash);
    diffuseColor.rgb=mix(charcoal,diffuseColor.rgb,.43)*(.47+grime*1.84);
  `,
  );
};
function wreckVehicle(u) {
  if (u.wreck) return;
  u.speed = u.kick = 0;
  if (u.airborne) {
    u.airborne = false;
    u.liftSpeed = u.nose = 0;
    suspension(u, 0);
    pose(u);
  }
  if (!u.enemy) return;
  for (const id of zoneIDs) showDamage(u, id, 3);
  u.originals = new Map();
  u.body.traverse((m) => {
    if (m.isMesh && !m.material.transparent) {
      u.originals.set(m, m.material);
      m.material = burntMetal;
    }
  });
  u.label.visible = false;
  u.turret.rotation.z = 0.15;
  u.turret.position.y = 1.49;
  u.turret.position.x = 0.22;
  u.gun.rotation.x = 0.09;
  u.burnTime = 0;
  u.nextSmoke = 0;
  u.wreck = { ...vehicleBox(u), kind: 'wreck', unit: u, h: ground(u.x, u.z) + 2.96 };
  wrecks.add(u.wreck);
  refreshRoads(u);
  u.marker.hidden = true;
}
function restoreVehicle(u) {
  if (!u.wreck) return;
  for (const [mesh, material] of u.originals) mesh.material = material;
  u.originals.clear();
  u.label.visible = true;
  u.turret.rotation.z = 0;
  u.turret.position.set(0, 1.72, -0.32);
  u.gun.rotation.x = 0;
  u.wreck = null;
}
function wreckSmoke(u, dt) {
  u.burnTime += dt;
  if (u.burnTime > 42 || distance(player, u) > 115) return;
  if (u.burnTime >= u.nextSmoke) {
    u.nextSmoke = u.burnTime + (u.burnTime < 9 ? 0.15 : 0.34);
    const p = u.body.localToWorld(new V(rand(-0.65, 0.65), 1.68, rand(0.75, 2.7)));
    puff(p, 0x282524, 3.35, 2.6, 0.78 * (1 - u.burnTime / 45));
    if (u.burnTime < 10) {
      const fire = p.clone();
      fire.y += 0.35;
      puff(fire, 0xff761a, 1.8, 0.5, 0.95, true);
      puff(fire, 0xffcf46, 0.81, 0.34, 1, true);
    }
  }
}
function closingSpeed(hit, speed) {
  const v = hit.other;
  return max(0, speed + (v ? v.speed * (sin(v.angle) * hit.nx - cos(v.angle) * hit.nz) : 0));
}
// Soft objects yield more readily. The normal component, not dashboard speed,
// drives both the collision threshold and the severity of the impact.
const resistance = {
  fort: 1.1,
  titan: 1.1,
  rock: 1.13,
  house: 0.92,
  rail: 0.83,
  pole: 0.62,
  tree: 0.48,
  wreck: 1,
  vehicle: 1,
};
function ram(u, hit, speed) {
  const v = hit.other;
  const factor = resistance[hit.kind];
  if (!factor) return;
  const closing = closingSpeed(hit, speed);
  if (closing <= impactThreshold || clock < u.ramUntil || (v && clock < v.ramUntil)) return;
  const loss = Math.round(clamp((closing - 2) * 1.45 * factor, 2, 32));
  function dent(unit, nx, nz) {
    unit.ramUntil = clock + 0.8;
    const side = nx * cos(unit.angle) + nz * sin(unit.angle);
    const zone = abs(side) > 0.72 ? (side > 0 ? 'right' : 'left') : 'hull';
    const rear = nz * cos(unit.angle) - nx * sin(unit.angle);
    const local =
      zone === 'hull'
        ? new V(side * 1.65, 1.17, Math.sign(rear) * 3.23)
        : new V(Math.sign(side) * 2, 0.94, rear * 2.9);
    applyHit(unit, zone, loss, u === player || v === player, local);
    if (!unit.hp) explode(unit.body.position, true);
  }
  dent(u, -hit.nx, -hit.nz);
  if (v) {
    dent(v, hit.nx, hit.nz);
    v.speed = 0;
  }
  if (distance(player, u) < 60) boom(0.26);
}
