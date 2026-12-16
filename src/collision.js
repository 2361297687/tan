'use strict';
// Horizontal footprints use a right axis (c,s) and a rearward axis (-s,c).
const hullWidth = 2.11,
  hullLength = 3.53,
  impactThreshold = 6, // normal closing speed, m/s
  clearance = 0.6,
  vaultHeight = 1.5,
  maxGrade = Math.tan((32 * pi) / 180),
  gravity = 12;
function gradeAt(x, z, dx, dz, sample = ground) {
  // Front and rear track contact patches, five metres apart.
  return (sample(x + dx * 2.5, z + dz * 2.5) - sample(x - dx * 2.5, z - dz * 2.5)) / 5;
}

function footprint(x, z, angle, w, l, kind) {
  return { x, z, c: cos(angle), s: sin(angle), w, l, kind, r: hypot(w, l) };
}
function vehicleBox(u, x = u.x, z = u.z, angle = u.angle) {
  return footprint(x, z, angle, hullWidth, hullLength, 'vehicle');
}
// Insert static objects into every 12 m cell touched by their bounds. This
// index stays live even where terrain and vegetation meshes aren't loaded.
const blocks = new Map();
const blockAt = (n) => Math.floor(n / 12),
  blockId = (i, j) => i * 1024 + j;
function register(o) {
  const dx = o.w ? abs(o.c) * o.w + abs(o.s) * o.l : o.r,
    dz = o.w ? abs(o.s) * o.w + abs(o.c) * o.l : o.r;
  for (let i = blockAt(o.x - dx); i <= blockAt(o.x + dx); i++)
    for (let j = blockAt(o.z - dz); j <= blockAt(o.z + dz); j++) {
      const key = blockId(i, j);
      if (!blocks.has(key)) blocks.set(key, []);
      blocks.get(key).push(o);
    }
}
const shoreStones = new Map();
function indexShore() {
  for (let ix = -10; ix <= 10; ix++)
    for (let iz = -1; iz <= 1; iz++) {
      const stones = [],
        cx = tileSize * ix;
      const shoreRoll = sequence(ix + 13, iz + 61);
      for (let i = 0; i < 125; i++) {
        const px = cx + shoreRoll(-50, 50),
          pz = river(px) + (i % 2 ? 1 : -1) * shoreRoll(18.5, 24.5);
        if (tileIndex(pz) !== iz || abs(px - crossing(px)) < 9) continue;
        const r = shoreRoll(0.13, 0.85);
        const y = terrainHeight(px, pz);
        dummy.position.set(px, y, pz);
        dummy.rotation.set(0, shoreRoll(0, pi), 0.2);
        dummy.scale.set(1.5 * r, 0.82 * r, r);
        dummy.updateMatrix();
        const matrix = dummy.matrix.clone();
        stones.push([matrix]);
        register({
          kind: 'rock',
          x: px,
          z: pz,
          r: r * 1.26,
          h: y + r * 0.88,
          rise: r * 0.88,
          matrix,
          loose: r < 0.68,
        });
      }
      if (stones.length) shoreStones.set(tileKey(ix, iz), stones);
    }
}
function indexLandObjects() {
  for (const o of obstacles) {
    if (o.kind === 'rock') {
      dummy.position.set(o.x, terrainHeight(o.x, o.z) - 0.22, o.z);
      dummy.rotation.set(0.17, o.angle, 0.14);
      dummy.scale.set(o.r * 1.18, o.r * (o.ice ? 2.24 : 0.91), o.r);
      dummy.updateMatrix();
      o.matrix = dummy.matrix.clone();
      // Use the exposed height of the scaled mesh, including its buried base.
      const vertices = rocks[0].attributes.position,
        m = o.matrix.elements;
      let rise = 0;
      for (let i = 0; i < vertices.count; i++)
        rise = max(
          rise,
          vertices.getX(i) * m[1] + vertices.getY(i) * m[5] + vertices.getZ(i) * m[9] - 0.22,
        );
      const rock = { ...o, rise, r: o.r * 1.06 };
      if (chapter === 3) o.collider = rock;
      register(rock);
    } else {
      o.collider = {
        ...footprint(o.x, o.z, -o.angle, 5.1, 3.62, 'house'),
        h: o.h,
        asset: o.kind,
        stage: 0,
      };
      register(o.collider);
    }
  }
  for (let i = -10; i <= 10; i++)
    for (let j = -10; j <= 10; j++) for (const t of treesIn(i, j)) register(t);
}
// One instanced mesh per crossing. A panel's pose and broken state survive
// unloading its terrain tile and are restored on a new game.
function panelModel() {
  const g = new T.Group();
  box(g, 0x59402b, 0, 0.7, -1.44, 0.2, 1.5, 0.21);
  for (const y of [0.51, 1.16]) {
    box(g, 0x88654a, 0, y, 0, 0.095, 0.17, 2.99);
    for (const side of [-1, 1]) cyl(g, 0x645546, side * 0.11, y, -1.44, 0.046, 0.04, 'x', metal, 6);
  }
  bake(g);
  return g.children[0];
}
let panelAsset;
const fences = new Map(),
  falling = new Set();
function posePanel(o) {
  const angle = o.fall * 1.54 * o.direction;
  dummy.position.set(o.x, o.base + 0.124 * o.fall, o.z);
  dummy.rotation.set(0, o.end < 0 ? pi : 0, angle * o.end);
  dummy.scale.setScalar(1);
  dummy.updateMatrix();
  o.mesh.setMatrixAt(o.index, dummy.matrix);
  o.mesh.instanceMatrix.needsUpdate = true;
}
function makeFence(x) {
  const mesh = new T.InstancedMesh(panelAsset.geometry, panelAsset.material, 52),
    panels = [];
  mesh.userData.persistent = true;
  mesh.castShadow = mesh.receiveShadow = true;
  for (const end of [-1, 1])
    for (const side of [-1, 1])
      for (let i = 0; i < 13; i++) {
        const px = x + side * 8,
          pz = end * (29.5 + i * 3),
          base = ground(px, pz);
        const panel = {
          ...footprint(px, pz, 0, 0.1, 1.51, 'fence'),
          base,
          h: base + 1.47,
          end,
          mesh,
          index: panels.length,
          fall: 0,
          direction: 1,
          down: false,
        };
        posePanel(panel);
        panels.push(panel);
        register(panel);
      }
  mesh.computeBoundingSphere();
  mesh.boundingSphere.radius += 2;
  fences.set(x, { mesh, panels });
}
function knockPanel(panel, dx) {
  panel.down = true;
  panel.direction = dx > 0 ? -1 : 1;
  falling.add(panel);
  refreshRoads(panel);
}
function advanceFences(dt) {
  for (const panel of falling) {
    panel.fall = min(1, panel.fall + dt * 3.7);
    posePanel(panel);
    if (panel.fall === 1) falling.delete(panel);
  }
}
function resetFences() {
  falling.clear();
  for (const { panels } of fences.values())
    for (const panel of panels)
      if (panel.down) {
        panel.down = false;
        panel.fall = 0;
        posePanel(panel);
      }
}

function indexBridges() {
  panelAsset ??= panelModel();
  for (const x of bridgeXs) {
    makeFence(x);
    for (const side of [-1, 1]) {
      register({ ...footprint(x + side * 6.52, 0, 0, 0.45, 28, 'rail'), h: 5.52, bridge: x });
      for (const end of [-1, 1]) {
        register({
          ...footprint(x + side * 6.52, end * 27.4, 0, 0.55, 1.09, 'rail'),
          h: 3.03,
          bridge: x,
        });
      }
    }
    for (const end of [-1, 1])
      for (const z of [31, 49, 67])
        register({ kind: 'pole', x: x + end * 11, z: z * end, r: 0.14, h: 10.2 });
  }
}
const wrecks = new Set();
function nearbySolids(x, z, r, visit, includeLoose = false) {
  for (const o of wrecks) if (abs(o.x - x) < r + o.r && abs(o.z - z) < r + o.r && visit(o)) return true;
  for (let i = blockAt(x - r); i <= blockAt(x + r); i++)
    for (let j = blockAt(z - r); j <= blockAt(z + r); j++) {
      const bucket = blocks.get(blockId(i, j));
      if (bucket)
        for (const o of bucket) if (!o.down && (includeLoose || !o.loose) && visit(o)) return true;
    }
  return false;
}
// SAT returns the shallowest overlap and an outward unit normal. Both tanks
// contribute their own axes, so corners are tested during pivot turns too.
function boxContact(a, b) {
  const dx = a.x - b.x,
    dz = a.z - b.z;
  if (dx * dx + dz * dz >= (a.r + b.r) ** 2) return null;
  const dot = abs(a.c * b.c + a.s * b.s),
    cross = abs(a.s * b.c - a.c * b.s);
  let depth = Infinity,
    nx,
    nz;
  function axis(x, z, span) {
    const distance = dx * x + dz * z,
      overlap = span - abs(distance);
    if (overlap <= 0) return false;
    if (overlap < depth) {
      depth = overlap;
      const sign = distance < 0 ? -1 : 1;
      nx = x * sign;
      nz = z * sign;
    }
    return true;
  }
  if (
    !axis(a.c, a.s, a.w + b.w * dot + b.l * cross) ||
    !axis(-a.s, a.c, a.l + b.l * dot + b.w * cross) ||
    !axis(b.c, b.s, b.w + a.w * dot + a.l * cross) ||
    !axis(-b.s, b.c, b.l + a.l * dot + a.w * cross)
  )
    return null;
  return { nx, nz, depth, kind: b.kind };
}
function roundContact(a, b) {
  const dx = a.x - b.x,
    dz = a.z - b.z;
  if (dx * dx + dz * dz >= (a.r + b.r) ** 2) return null;
  const x = dx * a.c + dz * a.s,
    z = -dx * a.s + dz * a.c;
  const rx = x - clamp(x, -a.w, a.w),
    rz = z - clamp(z, -a.l, a.l);
  const len = hypot(rx, rz);
  if (len >= b.r) return null;
  if (len === 0) return { nx: a.c, nz: a.s, depth: a.w + b.r - abs(x), kind: b.kind };
  return {
    nx: (rx * a.c - rz * a.s) / len,
    nz: (rx * a.s + rz * a.c) / len,
    depth: b.r - len,
    kind: b.kind,
  };
}
function vehicleContact(u, x, z, angle = u.angle, driving = false) {
  const a = vehicleBox(u, x, z, angle);
  const dx = abs(x) + a.w * abs(a.c) + a.l * abs(a.s) - extent,
    dz = abs(z) + a.w * abs(a.s) + a.l * abs(a.c) - extent;
  if (dx > 0 || dz > 0)
    return {
      kind: 'boundary',
      nx: dx > dz ? -Math.sign(x) : 0,
      nz: dx > dz ? 0 : -Math.sign(z),
      depth: max(dx, dz),
    };
  if (chapter === 3 && driving && titan.altitude < 4 && titan.hp) {
    const contact = roundContact(a, titan);
    if (contact && distance({ x, z }, titan) <= distance(u, titan)) return contact;
  }
  let hit = null;
  nearbySolids(x, z, a.r, (o) => {
    if (driving && o.kind === 'rock' && (o.rise <= clearance || u.crossings.has(o))) return;
    hit = o.w ? boxContact(a, o) : roundContact(a, o);
    if (hit) hit.object = o;
    return hit;
  });
  if (hit) return hit;
  for (const other of units)
    if (other !== u && other.hp > 0 && abs(x - other.x) < 9 && abs(z - other.z) < 9) {
      hit = boxContact(a, vehicleBox(other));
      if (hit) {
        hit.other = other;
        return hit;
      }
    }
  return null;
}
function turnVehicle(u, delta) {
  const steps = Math.ceil(abs(delta) / 0.024),
    before = u.angle;
  for (let i = 0; i < steps; i++) {
    const next = u.angle + delta / steps;
    if (vehicleContact(u, u.x, u.z, next, true)) break;
    u.angle = next;
  }
  return u.angle - before;
}
const contactText = {
  boundary: '已到达战区边界',
  slope: '坡度过陡，无法继续攀爬',
  house: '碰到房屋',
  fort: '碰到阵地工事',
  titan: '碰到机甲',
  tree: '碰到树干',
  rail: '碰到桥栏',
  rock: '碰到岩石',
  vehicle: '碰到车辆',
  wreck: '碰到残骸',
  fence: '碰到围栏',
  pole: '碰到电杆',
};
function impact(u, hit, speed) {
  if (!u.enemy) $('alert').textContent = contactText[hit.kind];
  if (hit.kind === 'boundary' || hit.kind === 'slope') return;
  if (speed < 1.6 || clock < u.bumpUntil || distance(u, player) > 65) return;
  u.bumpUntil = clock + 0.38;
  const d = min(
    hullWidth / max(0.001, abs(hit.nx * cos(u.angle) + hit.nz * sin(u.angle))),
    hullLength / max(0.001, abs(hit.nx * sin(u.angle) - hit.nz * cos(u.angle))),
  );
  const point = new V(u.x - hit.nx * d, ground(u.x, u.z) + 0.7, u.z - hit.nz * d);
  contactBurst(u, hit, speed, point);
}
// Keep the rock passable until the entire hull has cleared it, including
// when the driver stops, reverses or turns halfway through the crossing.
function beginVault(u, rock, speed) {
  if (rock.rise > vaultHeight || speed < 7 + 5 * (rock.rise - clearance)) return false;
  u.crossings.add(rock);
  if (!u.airborne) {
    u.liftSpeed = Math.sqrt(2 * gravity * (rock.rise + 0.15 + 0.04 * (speed - 7)));
    u.nose = Math.sign(u.speed) * (0.11 + 0.07 * rock.rise);
  }
  return true;
}
function suspension(u, dt) {
  const c = cos(u.angle),
    s = sin(u.angle);
  let front = 0,
    rear = 0;
  for (const o of u.crossings)
    if (
      abs((o.x - u.x) * c + (o.z - u.z) * s) > hullWidth + o.r + 0.25 ||
      abs((o.x - u.x) * s - (o.z - u.z) * c) > hullLength + o.r + 0.25
    )
      u.crossings.delete(o);
  // A rounded contact patch at either end lets the nose climb first and
  // the tail settle last. Maxima also deduplicate stones spanning grid cells.
  nearbySolids(
    u.x,
    u.z,
    4.5,
    (o) => {
      if (o.kind !== 'rock' || (o.rise > clearance && !u.crossings.has(o))) return;
      const dx = o.x - u.x,
        dz = o.z - u.z;
      const side = abs(dx * c + dz * s);
      if (side >= hullWidth + o.r) return;
      const along = dx * s - dz * c;
      const h = o.rise * (1 - smooth(hullWidth - 0.45, hullWidth + o.r, side));
      const span = hullLength + o.r - 1.55;
      front = max(front, h * (1 - smooth(o.r * 0.35, span, abs(along - 1.55))));
      rear = max(rear, h * (1 - smooth(o.r * 0.35, span, abs(along + 1.55))));
    },
    true,
  );
  const support = (front + rear) * 0.5;
  const wasAirborne = u.airborne;
  if (wasAirborne || u.liftSpeed > 0) {
    u.lift += u.liftSpeed * dt - 0.5 * gravity * dt * dt;
    u.liftSpeed -= gravity * dt;
    // The first upward step can be smaller than the suspension travel.
    // Land only on the descending branch of the jump.
    u.airborne = u.liftSpeed > 0 || u.lift > support;
  }
  if (!u.airborne) {
    u.lift = support;
    u.liftSpeed = 0;
    if (wasAirborne) u.nose = -0.065 * Math.sign(u.speed);
  }
  const tilt = u.airborne ? -0.08 * Math.sign(u.speed) : Math.atan2(front - rear, 4.2);
  u.nose += (tilt - u.nose) * (1 - Math.exp(-(u.airborne ? 2.6 : 13) * dt));
}
function moveVehicle(u, travel) {
  u.slip = 0;
  if (!travel) return;
  const steps = Math.ceil(abs(travel) / 0.24);
  let vx = (sin(u.angle) * travel) / steps,
    vz = (-cos(u.angle) * travel) / steps;
  const dx = sin(u.angle) * Math.sign(travel),
    dz = -cos(u.angle) * Math.sign(travel);
  function contact(x, z) {
    const grade = gradeAt(x, z, dx, dz);
    // Allow a retreat down the slope, but don't drive over a cliff lip.
    if (grade > maxGrade || (grade < -maxGrade && grade < gradeAt(u.x, u.z, dx, dz)))
      return { kind: 'slope' };
    return vehicleContact(u, x, z, u.angle, true);
  }
  for (let i = 0; i < steps; i++) {
    let hit = contact(u.x + vx, u.z + vz);
    while (hit && hit.kind !== 'slope') {
      const speed = abs((u.speed * (vx * hit.nx + vz * hit.nz)) / hypot(vx, vz));
      let factor;
      if (hit.kind === 'rock' && beginVault(u, hit.object, speed)) {
        factor = 0.84;
      } else if (hit.kind === 'fence' || hit.kind === 'tree') {
        const tree = hit.kind === 'tree';
        if (speed <= impactThreshold || (tree && speed < 3.6 + hit.object.r * 4)) break;
        if (tree) topple(hit.object, vx, vz);
        else knockPanel(hit.object, vx);
        impact(u, hit, speed);
        if (tree) ram(u, hit, speed);
        if (!u.hp || !mobility(u)) break;
        factor = tree ? 0.58 : 0.9;
      } else break;
      u.speed *= factor;
      vx *= factor;
      vz *= factor;
      hit = contact(u.x + vx, u.z + vz);
    }
    if (!u.hp || !mobility(u)) break;
    if (hit) {
      // Advance to first contact, then keep just the tangential displacement.
      let lo = 0,
        hi = 1;
      for (let j = 0; j < 8; j++) {
        const t = (lo + hi) * 0.5;
        if (contact(u.x + vx * t, u.z + vz * t)) hi = t;
        else lo = t;
      }
      u.x += vx * lo;
      u.z += vz * lo;
      if (hit.kind === 'slope') {
        u.speed = 0;
        u.slip = Math.sign(travel) * u.throttle;
        if (!u.enemy) $('alert').textContent = contactText.slope;
        break;
      }
      const dot = vx * hit.nx + vz * hit.nz,
        normalSpeed = abs(dot) / hypot(vx, vz);
      const speed = normalSpeed * abs(u.speed);
      const closing = closingSpeed(hit, speed);
      impact(u, hit, closing);
      ram(u, hit, speed);
      if (hit.kind === 'house' && speed > impactThreshold && clock >= u.wallUntil) {
        u.wallUntil = clock + 0.6;
        const wall = hit.object;
        damageHouse(wall, new V(u.x - hit.nx * 3, ground(u.x, u.z) + 1, u.z - hit.nz * 3));
        if (!u.enemy) $('alert').textContent = ['', '屋顶受损', '墙体坍塌', '建筑倒塌'][wall.stage];
        u.speed = 0;
        break;
      }
      if (!u.hp || !mobility(u)) break;
      const tangent = Math.sqrt(max(0, 1 - normalSpeed ** 2));
      if (tangent < 0.25 || dot >= 0) {
        u.speed = 0;
        break;
      }
      u.speed *= tangent;
      vx -= dot * hit.nx;
      vz -= dot * hit.nz;
      const x = u.x + vx * (1 - lo),
        z = u.z + vz * (1 - lo);
      if (contact(x, z)) {
        u.speed = 0;
        break;
      }
      u.x = x;
      u.z = z;
    } else {
      u.x += vx;
      u.z += vz;
    }
  }
}

// Sweep the chase camera towards the requested point. Leave trees in the
// scene and pull in ahead of branches, instead of toggling visibility.
function cameraLimit(p, dx, dz, lift) {
  const range = hypot(dx, dz),
    seen = new Set();
  let limit = range;
  if (campaign)
    for (let d = 1.5; d < range; d += 0.35) {
      const t = d / range;
      if (ground(p.x + dx * t, p.z + dz * t) > p.body.position.y + 1.35 + (lift - 2) * t) {
        limit = d;
        break;
      }
    }
  nearbySolids(p.x, p.z, range + 4, (o) => {
    if (seen.has(o)) return;
    seen.add(o);
    for (let d = 1.5; d < limit; d += 0.2) {
      const t = d / range,
        x = p.x + dx * t - o.x,
        z = p.z + dz * t - o.z,
        y = p.body.position.y + 2 + (lift - 2) * t;
      const crown = o.kind === 'tree';
      if (y > (crown ? o.y + o.height : o.h) + 0.35) continue;
      let gap;
      if (o.w) {
        const w = abs(x * o.c + z * o.s) - o.w,
          l = abs(z * o.c - x * o.s) - o.l;
        gap = max(w, l) - (o.kind === 'house' ? 0.7 : 0);
      } else {
        const radius = crown
          ? max(o.r, (o.y + o.height - y) * 0.24 * smooth(0.08, 0.22, (y - o.y) / o.height))
          : o.r;
        gap = hypot(x, z) - radius;
      }
      if (gap < 1.45) limit = min(limit, d + (range - d) * smooth(0.35, 1.45, gap));
    }
  });
  return limit / range;
}

// Ray tests use the actual gaps between bridge beams, roof shapes and fence
// boards. Reuse one local-space mesh per design, including for unloaded tiles.
const treeRayMeshes = pines.map(([core]) => new T.Mesh(core, pineMaterials[0]));
const stoneRayMesh = new T.Mesh(rocks[0], rockMat);
const sceneryRay = new T.Raycaster(),
  upAxis = new V(0, 1, 0);
function sceneRange(from, dir, limit, result, ignore) {
  let d = limit,
    nearest = null,
    candidate;
  function accept(t, normal) {
    if (t >= 0 && t <= d) {
      d = t;
      nearest = candidate;
      if (result) result.normal = normal;
    }
  }
  if (chapter === 3 && ignore !== titan) {
    const hit = titanContact(from, dir, d);
    if (hit) {
      candidate = titan;
      accept(hit.distance, hit.face.normal.clone().transformDirection(hit.object.matrixWorld));
      if (result) result.titanPart = hit.object.userData.part;
    }
  }
  const seen = new Set();
  function cast(asset, x, y, z, angle) {
    sceneryRay.ray.origin.set(from.x - x, from.y - y, from.z - z).applyAxisAngle(upAxis, angle);
    sceneryRay.ray.direction.copy(dir).applyAxisAngle(upAxis, angle);
    sceneryRay.far = d;
    const first = sceneryRay.intersectObject(asset, true)[0];
    if (first) accept(first.distance);
  }
  function visit(o) {
    if (o === ignore || seen.has(o)) return;
    seen.add(o);
    candidate = o;
    if (o.kind === 'fort') {
      const model = o.hp ? o.intact : o.ruins;
      model.updateWorldMatrix(true, true);
      sceneryRay.set(from, dir);
      sceneryRay.far = d;
      const hit = sceneryRay.intersectObject(model, true)[0];
      if (hit) accept(hit.distance, hit.face.normal.clone().transformDirection(hit.object.matrixWorld));
    } else if (o.kind === 'wreck') {
      const c = contactWith(o.unit, from, dir, d);
      if (c) accept(c.distance, c.face.normal.clone().transformDirection(c.object.matrixWorld));
    } else if (o.kind === 'rock') {
      if (hypot(o.x - from.x, o.z - from.z) > d + o.r * 1.25) return;
      stoneRayMesh.matrixWorld.copy(o.matrix);
      sceneryRay.set(from, dir);
      sceneryRay.far = d;
      const c = sceneryRay.intersectObject(stoneRayMesh, false)[0];
      if (c)
        accept(
          c.distance,
          c.face.normal.clone().applyNormalMatrix(new T.Matrix3().getNormalMatrix(o.matrix)),
        );
    } else if (o.kind === 'rail') {
      if (!seen.has(o.bridge)) {
        seen.add(o.bridge);
        cast((bridgeAsset ??= bridgeModel()), o.bridge, 0, 0, 0);
      }
    } else if (o.kind === 'house')
      cast(houseAsset(o, 0), o.x, terrainHeight(o.x, o.z) - 0.84, o.z, atan2(o.s, o.c));
    else if (o.kind === 'fence') cast(panelAsset, o.x, o.base, o.z, o.end < 0 ? pi : 0);
    else if (o.kind === 'pole') {
      const center = crossing(o.x),
        key = 'end' + center + Math.sign(o.z);
      if (!seen.has(key)) {
        seen.add(key);
        cast((approachAsset ??= approachModel()), center, 1.5, 0, o.z < 0 ? pi : 0);
      }
    } else {
      if (result && o.kind === 'tree') {
        const mesh = treeRayMeshes[o.variant];
        treeMatrix(o, mesh.matrixWorld);
        sceneryRay.set(from, dir);
        sceneryRay.far = d;
        const first = sceneryRay.intersectObject(mesh, false)[0];
        if (first) accept(first.distance);
        return;
      }
      const dx = o.x - from.x,
        dz = o.z - from.z;
      const along = dx * dir.x + dz * dir.z,
        flat = dir.x ** 2 + dir.z ** 2,
        det = o.r ** 2 * flat - (dx * dir.z - dz * dir.x) ** 2;
      if (det < 0 || flat < 1e-9) return;
      const t = (along - Math.sqrt(det)) / flat;
      if (t > 0 && t <= d && from.y + t * dir.y < o.h) accept(t);
    }
  }
  // A box of radius 7 around each sample covers the segment and roof overhang.
  for (let i = 0; i < d + 5; i += 10)
    nearbySolids(from.x + dir.x * i, from.z + dir.z * i, result ? 10 : 7, visit, true);
  if (result) result.object = nearest;
  return d;
}
