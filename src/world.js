'use strict';
// All positions, roads, water crossings and both maps share the same metre grid.
const extent = 1000,
  tileSize = 100,
  bridgeXs = [-720, -360, 0, 360, 720];
const smooth = (a, b, t) => {
  const v = clamp((t - a) / (b - a), 0, 1);
  return v * v * (3 - 2 * v);
};
const river = (x) => 46 * sin((pi * x) / 360) ** 3 + 7 * sin((pi * x) / 180) ** 3;
const crossing = (x) => clamp(Math.round(x / 360), -2, 2) * 360;
const roadBend = (z) => smooth(63, 131, abs(z)) * (16 * sin(z * 0.026) + 7 * sin(z * 0.049));
const sideBend = (x) => 16 * sin(x * 0.018) + 9 * cos(x * 0.032);
function roadDistance(x, z) {
  const dx = abs(x - roadBend(z) - crossing(x - roadBend(z)));
  const dz = abs(z - sideBend(x) - 150 - 300 * Math.round((z - sideBend(x) - 150) / 300));
  return dx < dz ? -dx : dz;
}
function terrainHeight(x, z) {
  const bank = abs(z - river(x));
  if (bank < 27) return -4.5 + 6 * smooth(11, 27, bank);
  const ridge =
    12 + 6 * sin(0.008 * x + 0.014 * z) + 5 * cos(0.012 * z - 0.016 * x) + 3 * sin(0.024 * x + 0.02 * z);
  const hills = max(0, ridge) * smooth(35, 200, bank);
  const rough =
    0.48 * sin(0.085 * x + 0.042 * z) +
    0.53 * sin(0.111 * z) * cos(0.088 * x) +
    0.15 * sin(0.22 * x + 0.17 * z);
  return (
    1.5 +
    hills +
    rough * smooth(33, 78, bank) +
    smooth(70, 165, bank) * (0.5 + 0.5 * sin(0.024 * x - 0.017 * z)) ** 2 * (6 + 8 * cos(0.014 * z) ** 2)
  );
}
function ground(x, z) {
  return abs(z) <= 28 && abs(x - crossing(x)) < 7.5 ? 1.5 : terrainHeight(x, z);
}
function outOfBounds(x, z) {
  return max(abs(x), abs(z)) > extent;
}
function inRiver(x, z) {
  if (abs(z) < 28 && abs(x - crossing(x)) <= 4.65) return false;
  return abs(z - river(x)) < 23 || (abs(z) < 28 && abs(x - crossing(x)) < 8.8);
}
function forestDensity(x, z) {
  return clamp(
    0.46 +
      0.26 * sin(x * 0.032 + z * 0.017) +
      0.28 * cos(z * 0.042 - x * 0.023) +
      0.23 * sin(x * 0.013 - z * 0.007),
    0,
    1,
  );
}
// Tile-local random sequences keep scenery stable on revisit without touching game RNG.
function sequence(x, z) {
  let n = (((x + 32) * 73856093) ^ ((z + 32) * 19349663)) >>> 0;
  return (a = 0, b = 1) => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    return a + ((b - a) * n) / 4294967296;
  };
}
const villages = [
  ['桥头村', 0, 52],
  ['松溪镇', -360, 155],
  ['河湾村', 360, -156],
  ['白桦坡', -720, -450],
  ['北岭村', 0, -750],
  ['东哨镇', 720, -750],
  ['石谷村', -360, -450],
  ['青松村', 360, -450],
  ['西渡口', -720, 56],
  ['东渡口', 720, 55],
  ['杉木村', 0, 450],
  ['牧场镇', 720, 450],
  ['西坡村', -720, 450],
  ['南溪镇', 360, 750],
  ['南岭村', -360, 750],
  ['北岸村', 0, -104],
];
// Collision metadata is always available, even to vehicles in unloaded tiles.
const obstacles = [],
  objectsByTile = new Map();
const tileIndex = (n) => Math.round(n / tileSize);
const tileKey = (x, z) => x + ',' + z;
function addObject(x, z, r, height, angle, kind) {
  const key = tileKey(tileIndex(x), tileIndex(z));
  const o = { x, z, r, h: ground(x, z) + height, angle, kind };
  obstacles.push(o);
  if (!objectsByTile.has(key)) objectsByTile.set(key, []);
  objectsByTile.get(key).push(o);
}
for (const [, x, z] of villages) {
  const roll = sequence(x, z);
  for (let k = -3; k <= 3; k++) {
    for (const side of [-1, 1]) {
      const pz = z + k * 20 + roll(-3, 3),
        px = x + roadBend(pz) + side * roll(18, 36);
      if (abs(pz - river(px)) < 34 || abs(roadDistance(px, pz)) < 13 || roll() < 0.18) continue;
      if (hypot(px - 23, pz - 40) < 15 || hypot(px + 18, pz - 48) < 11) continue;
      addObject(px, pz, 6.15, 7, (side * pi) / 2 + roll(-0.18, 0.18), roll() < 0.42 ? 'slate' : 'red');
    }
  }
}
const scatter = sequence(13, 21);
for (let i = 0; i < 870; i++) {
  const x = scatter(-1000, 1000),
    z = scatter(-1000, 1000),
    size = scatter(1, 4);
  if (abs(roadDistance(x, z)) < 11 || abs(z - river(x)) < 33 || hypot(x, z - 55) < 75) continue;
  if (obstacles.some((o) => hypot(x - o.x, z - o.z) < o.r + size + 3)) continue;
  addObject(x, z, size * 0.86, size * 0.78, scatter(0, pi), 'rock');
}
function nearby(x, z) {
  return objectsByTile.get(tileKey(tileIndex(x), tileIndex(z))) || [];
}
const houseTypes = {};
for (const [name, color] of [
  ['red', 0xb86445],
  ['slate', 0x616a74],
]) {
  houseTypes[name] = [chalet(true, color), chalet(false, color)];
}
function bridgeModel() {
  const g = new T.Group(),
    concrete = 0x887f71,
    steel = 0x424e52;
  box(g, concrete, 0, 1.05, 0, 14, 0.8, 56);
  box(g, 0x635d53, 0, 1.45, 0, 12.4, 0.1, 56);
  for (const side of [-1, 1]) {
    box(g, concrete, side * 6.52, 1.73, 0, 0.9, 0.47, 56);
    for (const height of [2.25, 2.78]) box(g, steel, side * 6.52, height, 0, 0.17, 0.17, 56);
    for (let z = -28; z <= 28; z += 4) {
      box(g, steel, side * 6.52, 2.34, z, 0.21, 1.19, 0.21);
      box(g, 0xe5b349, side * 6.52, 2.94, z, 0.25, 0.18, 0.25);
    }
    for (let z of [-27, 27]) {
      box(g, 0xd8cdb6, side * 6.52, 2.22, z, 1.05, 1.6, 1.3);
      for (let j = -1; j <= 1; j++) box(g, 0x342f27, side * 6.52, 2.21 + j * 0.36, z, 1.08, 0.18, 1.33);
    }
    // Riveted side spans and striped end posts make each crossing legible at range.
    for (let z = -20; z <= 20; z += 4) {
      box(g, steel, side * 6.48, 3.45, z, 0.29, 3.8, 0.32);
      if (z < 20) {
        box(g, steel, side * 6.48, 3.6, z + 2, 0.22, 0.23, 5.1).rotation.x =
          (z % 8 === 0 ? 1 : -1) * 0.68;
      }
    }
    box(g, 0x576059, side * 6.48, 5.34, 0, 0.4, 0.34, 40.4);
    for (let end of [-1, 1]) {
      box(g, steel, side * 6.48, 4.03, end * 23.7, 0.35, 0.31, 7.95).rotation.x = end * 0.34;
      box(g, 0xffcd4a, side * 6.48, 2.05, end * 28.3, 0.84, 1.37, 0.21);
      for (let i = -1; i <= 1; i++)
        box(g, 0x222825, side * 6.48, 2.04 + i * 0.42, end * 28.43, 0.82, 0.18, 0.05).rotation.z =
          side * end * 0.42;
    }
    for (let z of [-14, 0, 14]) box(g, concrete, side * 4.8, -1.76, z, 1.6, 4.92, 2.4);
    for (let z = -25; z < 28; z += 3.5) box(g, 0xd3c7a2, side * 5.45, 1.51, z, 0.11, 0.01, 2.6);
  }
  for (let z = -24; z <= 24; z += 8) box(g, steel, 0, 1.51, z, 12.4, 0.01, 0.08);
  bake(g);
  return g;
}
const bridgeAsset = bridgeModel();
// Shared roadside details use one baked mesh at each bridge approach.
function approachModel() {
  const g = new T.Group();
  for (const side of [-1, 1]) {
    for (let i = 0; i <= 13; i++) {
      const z = 28 + i * 3,
        x = side * 8;
      box(g, 0x59402b, x, 0.7, z, 0.2, 1.5, 0.21);
      if (i < 13) for (const y of [0.51, 1.16]) box(g, 0x88654a, x, y, z + 1.5, 0.09, 0.17, 3.12);
    }
  }
  for (let i = 0; i < 3; i++) {
    const z = 31 + i * 18;
    cyl(g, 0x564536, 11, 4.2, z, 0.13, 9);
    box(g, 0x433c2c, 11, 8.25, z, 2.94, 0.16, 0.16);
    for (const k of [-1, 1]) {
      cyl(g, 0x4a5055, 11 + k * 1.2, 8.5, z, 0.1, 0.4);
      if (i < 2) {
        const cord = new T.QuadraticBezierCurve3(
          new V(11 + k * 1.2, 8.7, z),
          new V(11 + k * 1.2, 6.8, z + 9),
          new V(11 + k * 1.2, 8.7, z + 18),
        );
        part(g, new T.TubeGeometry(cord, 8, 0.022, 4), 0x312c23, 0, 0, 0);
      }
    }
  }
  bake(g);
  return g;
}
const approachAsset = approachModel();
const water = new T.MeshPhongMaterial({
  color: 0x347886,
  shininess: 65,
  specular: 0xb6dbe9,
  side: T.DoubleSide,
});
const waterTime = { value: 0 };
water.onBeforeCompile = (s) => {
  s.uniforms.waves = { value: grit };
  s.uniforms.time = waterTime;
  s.vertexShader =
    'varying vec2 flow;\n' +
    s.vertexShader.replace(
      '#include <begin_vertex>',
      `
 #include <begin_vertex>
 flow=(modelMatrix*vec4(position,1.)).xz;`,
    );
  s.fragmentShader =
    'uniform sampler2D waves; uniform float time; varying vec2 flow;\n' +
    s.fragmentShader
      .replace(
        '#include <normal_fragment_maps>',
        `
 vec2 ripple=texture2D(waves,flow*vec2(.026,.08)+vec2(time*.015,0.)).rg+
 texture2D(waves,flow*vec2(.08,.034)-time*.009).rg-1.;
 normal=normalize(normal+mat3(viewMatrix)*vec3(ripple.x,0.,ripple.y)*.34);`,
      )
      .replace(
        '#include <opaque_fragment>',
        `
 float fresnel=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
 outgoingLight+=.045*(sin(flow.y*2.1+sin(flow.x*.38+time)*1.7)+.65)*vec3(.45,.84,1.);
 outgoingLight=mix(outgoingLight,vec3(.29,.56,.71),.63*fresnel);
 #include <opaque_fragment>`,
      );
};
const waterPlane = new T.PlaneGeometry(tileSize, tileSize).rotateX(-pi / 2);
const rocks = [new T.DodecahedronGeometry(1, 1), new T.DodecahedronGeometry(1)];
const rockMat = new T.MeshLambertMaterial({ color: 0x746f64 });
const shadeMat = new T.MeshBasicMaterial({
  map: soft,
  color: 0x251d14,
  transparent: true,
  opacity: 0.74,
  depthWrite: false,
});
const shadePlane = new T.PlaneGeometry(1, 1).rotateX(-pi / 2);

// Add a short skirt to hide seams between adjacent terrain resolutions.
function terrainMesh(cx, cz, level) {
  const steps = [50, 25, 10][level],
    stride = steps + 1;
  const coords = [],
    colors = [],
    uv = [],
    faces = [];
  for (let j = 0; j <= steps; j++)
    for (let i = 0; i <= steps; i++) {
      const x = cx + tileSize * (i / steps - 0.5),
        z = cz + tileSize * (j / steps - 0.5);
      const y = terrainHeight(x, z),
        road = roadDistance(x, z);
      coords.push(x, y, z);
      uv.push(x * 0.1, z * 0.1);
      colors.push(
        1 - smooth(3.7, 6.2, abs(road)),
        0.9 + 0.095 * sin(0.4 * x) * cos(0.25 * z),
        0.5 + clamp(road, -15, 15) / 32,
      );
      const k = j * stride + i;
      if (i * j) faces.push(k - stride - 1, k - 1, k - stride, k - 1, k, k - stride);
    }
  const landFaceCount = faces.length;
  const rim = [];
  for (let i = 0; i < steps; i++) rim.push(i);
  for (let i = 0; i < steps; i++) rim.push(steps + i * stride);
  for (let i = 0; i < steps; i++) rim.push(stride * stride - 1 - i);
  for (let i = 0; i < steps; i++) rim.push((steps - i) * stride);
  const low = coords.length / 3;
  for (const [i, k] of rim.entries()) {
    coords.push(coords[k * 3], coords[k * 3 + 1] - 4, coords[k * 3 + 2]);
    colors.push(...colors.slice(3 * k, 3 * k + 3));
    uv.push(uv[2 * k], uv[2 * k + 1]);
    const next = (i + 1) % rim.length;
    faces.push(k, rim[next], low + i, rim[next], low + next, low + i);
  }
  const geo = new T.BufferGeometry();
  geo.setIndex(faces.slice(0, landFaceCount));
  for (const [key, data, size] of [
    ['position', coords, 3],
    ['color', colors, 3],
    ['uv', uv, 2],
  ])
    geo.setAttribute(key, new T.Float32BufferAttribute(data, size));
  geo.computeVertexNormals();
  // Derive edge normals from the same height function at every LOD. The vertical
  // seam skirts must never participate in the shading of the ground above them.
  for (const [i, k] of rim.entries()) {
    const x = coords[k * 3],
      z = coords[k * 3 + 2];
    const n = new V(
      terrainHeight(x - 1, z) - terrainHeight(x + 1, z),
      2,
      terrainHeight(x, z - 1) - terrainHeight(x, z + 1),
    ).normalize();
    for (const index of [k, low + i]) geo.attributes.normal.setXYZ(index, n.x, n.y, n.z);
  }
  geo.setIndex(faces);
  const mesh = new T.Mesh(geo, earth);
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  return mesh;
}
function batch(g, geometry, material, list, casts) {
  if (!list.length) return;
  const mesh = new T.InstancedMesh(geometry, material, list.length);
  list.forEach(([matrix, color], i) => {
    mesh.setMatrixAt(i, matrix);
    if (color) mesh.setColorAt(i, color);
  });
  mesh.castShadow = casts;
  mesh.receiveShadow = true;
  g.add(mesh);
}
function loadTile(ix, iz, level) {
  const cx = ix * tileSize,
    cz = iz * tileSize,
    randLocal = sequence(ix, iz);
  const g = new T.Group(),
    land = terrainMesh(cx, cz, level);
  g.add(land);
  if (abs(cz) <= 100) {
    const surface = new T.Mesh(waterPlane, water);
    surface.position.set(cx, -0.55, cz);
    surface.receiveShadow = true;
    g.add(surface);
  }
  if (iz === 0)
    for (const x of bridgeXs)
      if (tileIndex(x) === ix) {
        const bridge = bridgeAsset.clone();
        bridge.position.x = x;
        g.add(bridge);
        for (const end of [-1, 1]) {
          const approach = approachAsset.clone();
          approach.position.set(x, 1.5, 0);
          approach.rotation.y = end === 1 ? 0 : pi;
          g.add(approach);
        }
      }
  const shades = [],
    stones = [];
  if (!level && abs(cz) <= 100) {
    const shoreRoll = sequence(ix + 13, iz + 61);
    for (let i = 0; i < 125; i++) {
      const px = cx + shoreRoll(-50, 50),
        pz = river(px) + (i % 2 ? 1 : -1) * shoreRoll(18.5, 24.5);
      if (tileIndex(pz) !== iz || abs(px - crossing(px)) < 9) continue;
      const r = shoreRoll(0.13, 0.85);
      dummy.position.set(px, terrainHeight(px, pz), pz);
      dummy.rotation.set(0, shoreRoll(0, pi), 0.2);
      dummy.scale.set(1.5 * r, 0.82 * r, r);
      dummy.updateMatrix();
      stones.push([dummy.matrix.clone()]);
    }
  }
  for (const o of nearby(cx, cz)) {
    const { x, z, r, kind } = o,
      y = ground(x, z);
    if (kind === 'rock') {
      dummy.position.set(x, y - 0.22, z);
      dummy.scale.set(r * 1.18, r * 0.91, r);
      dummy.rotation.set(0.17, o.angle, 0.14);
      dummy.updateMatrix();
      stones.push([dummy.matrix.clone()]);
    } else {
      const house = houseTypes[kind][level ? 1 : 0].clone();
      house.position.set(x, y - 0.84, z);
      house.rotation.y = o.angle;
      if (level) house.children.forEach((m) => (m.castShadow = false));
      g.add(house);
    }
    if (!level) {
      dummy.position.set(x, y + 0.1, z);
      dummy.scale.set(r * 3.2, 1, r * 3.2);
      dummy.rotation.set(
        -Math.atan(ground(x, z + 0.5) - ground(x, z - 0.5)),
        0,
        Math.atan(ground(x + 0.5, z) - ground(x - 0.5, z)),
      );
      dummy.updateMatrix();
      shades.push([dummy.matrix.clone()]);
    }
  }
  batch(g, rocks[level ? 1 : 0], rockMat, stones, !level);
  batch(g, shadePlane, shadeMat, shades, false);
  const trees = [[], [], []],
    grassClumps = [];
  for (const x of bridgeXs)
    if (tileIndex(x) === ix && iz === 0) {
      for (let side of [-1, 1])
        for (let end of [-1, 1]) {
          for (let k = 0; k < 4; k++) {
            const px = x + side * (15 + k * 3.6),
              pz = end * (33 + 5 * sin(k * 2.1 + side) + k * 1.9),
              h = 11 + 4 * cos(k * 3.7 + side);
            if (nearby(px, pz).some((o) => hypot(px - o.x, pz - o.z) < o.r + 2)) continue;
            for (let a of [0.44, 2.01])
              place(
                trees[k % 3],
                px,
                ground(px, pz) - 0.44,
                pz,
                h * 0.56,
                h,
                a,
                new T.Color(0.84, 0.86, 0.74),
              );
          }
        }
    }
  for (let i = 0; i < 155; i++) {
    const x = cx + randLocal(-50, 50),
      z = cz + randLocal(-50, 50);
    const density = forestDensity(x, z);
    if (abs(z - river(x)) < 27 || abs(roadDistance(x, z)) < 9 || randLocal() > density ** 1.5) continue;
    if (nearby(x, z).some((o) => abs(o.x - x) < o.r + 2 && abs(o.z - z) < o.r + 2)) continue;
    if (abs(x) < 15 && abs(z) < 80) continue;
    const slot = Math.floor(randLocal(0, 3)),
      angle = randLocal(0, pi);
    const h = randLocal(6, 18),
      c = new T.Color(0xffffff).multiplyScalar(randLocal(0.53, 0.98));
    if (level === 2 && i % 2) continue;
    const y = terrainHeight(x, z) - 0.4;
    for (let j = 0; j < 2; j++)
      place(trees[level === 2 ? 0 : slot], x, y, z, h * 0.55, h, angle + (j * pi) / 2, c);
  }
  trees.forEach((list, i) => batch(g, plane, firMaterials[i], list, !level));
  if (!level) {
    for (let i = 0; i < 1500; i++) {
      const x = cx + randLocal(-50, 50),
        z = cz + randLocal(-50, 50);
      if (abs(z - river(x)) < 21 || abs(roadDistance(x, z)) < randLocal(3.9, 5.6)) continue;
      const h = randLocal(0.33, 0.9),
        light = randLocal(0.39, 0.91);
      place(
        grassClumps,
        x,
        ground(x, z) - 0.055,
        z,
        h * 2,
        h,
        randLocal(0, pi),
        new T.Color(light * 0.8, light, light * 0.81),
      );
    }
    batch(g, plane, meadow, grassClumps, false);
  }
  scene.add(g);
  return {
    level,
    dispose() {
      scene.remove(g);
      land.geometry.dispose();
      g.traverse((o) => {
        if (o.isInstancedMesh) o.dispose();
      });
    },
  };
}
const tiles = new Map();
let lastTile = '',
  queue = [];
function streamWorld(p, dt) {
  waterTime.value += dt;
  const ix = tileIndex(p.x),
    iz = tileIndex(p.z),
    center = tileKey(ix, iz);
  if (center !== lastTile) {
    const wanted = new Set();
    queue = [];
    for (let dz = -3; dz <= 3; dz++)
      for (let dx = -3; dx <= 3; dx++) {
        const x = ix + dx,
          z = iz + dz,
          key = tileKey(x, z),
          d = max(abs(dx), abs(dz));
        const level = max(0, d - 1);
        wanted.add(key);
        if (tiles.get(key)?.level !== level) queue.push({ key, x, z, level, d });
      }
    for (const [key, tile] of tiles)
      if (!wanted.has(key)) {
        tile.dispose();
        tiles.delete(key);
      }
    queue.sort((a, b) => a.d - b.d);
  }
  // Fill immediately on spawn/teleport, amortize normal travel over several frames.
  const budget = !lastTile || tiles.size < 30 ? 49 : 3;
  lastTile = center;
  for (let i = 0; i < budget && queue.length; i++) {
    const { key, x, z, level } = queue.shift();
    tiles.get(key)?.dispose();
    tiles.set(key, loadTile(x, z, level));
  }
}

// A shared grid supplies a route to the player's vicinity for distant AI.
// The ten-metre lattice includes the centreline of every bridge.
const navN = 201,
  cells = navN * navN,
  solid = new Uint8Array(cells),
  cost = new Int32Array(cells);
const pathQueue = new Int32Array(cells);
const cellAt = (x, z) =>
  clamp(Math.round(x / 10) + 100, 0, 200) + navN * clamp(Math.round(z / 10) + 100, 0, 200);
const cellX = (i) => ((i % navN) - 100) * 10,
  cellZ = (i) => (Math.floor(i / navN) - 100) * 10;
for (let i = 0; i < cells; i++) solid[i] = Number(inRiver(cellX(i), cellZ(i)));
for (const o of obstacles) {
  const c = cellAt(o.x, o.z);
  for (let x = -1; x <= 1; x++)
    for (let z = -1; z <= 1; z++) {
      const i = c + x + z * navN;
      if (hypot(cellX(i) - o.x, cellZ(i) - o.z) < o.r + 5) solid[i] = 1;
    }
}
const directions = [1, -1, navN, -navN];
let navGoal = -1;
function routesTo(p) {
  const goal = cellAt(p.x, p.z);
  if (goal === navGoal) return;
  navGoal = goal;
  cost.fill(-1);
  let head = 0,
    tail = 1;
  pathQueue[0] = goal;
  cost[goal] = 0;
  while (head < tail) {
    const a = pathQueue[head++];
    for (const offset of directions) {
      const b = a + offset;
      if (b < 0 || b >= cells || solid[b] || cost[b] !== -1 || abs((b % navN) - (a % navN)) > 1) continue;
      cost[b] = cost[a] + 1;
      pathQueue[tail++] = b;
    }
  }
}
function routeHeading(u, p) {
  const center = cellAt(u.x, u.z);
  let best = Infinity,
    angle = atan2(p.x - u.x, u.z - p.z);
  for (let dz = -2; dz <= 2; dz++)
    for (let dx = -2; dx <= 2; dx++) {
      const i = center + dx + dz * navN;
      if (i < 0 || i >= cells || cost[i] < 0) continue;
      const x = cellX(i),
        z = cellZ(i),
        gap = hypot(x - u.x, z - u.z);
      if (gap < 3 || gap > 24) continue;
      const score = cost[i] * 10 + gap * 0.6 + hypot(x - p.x, z - p.z) * 0.35;
      if (score >= best) continue;
      let pass = true;
      for (let t = 1; t <= 6; t++) {
        if (terrainBlocked(u.x + ((x - u.x) * t) / 6, u.z + ((z - u.z) * t) / 6)) {
          pass = false;
          break;
        }
      }
      if (pass) {
        best = score;
        angle = atan2(x - u.x, u.z - z);
      }
    }
  return angle;
}
function terrainBlocked(x, z) {
  if (outOfBounds(x, z) || inRiver(x, z)) return true;
  for (let dz = -1; dz <= 1; dz++)
    for (let dx = -1; dx <= 1; dx++) {
      const objects = objectsByTile.get(tileKey(tileIndex(x) + dx, tileIndex(z) + dz));
      if (objects && objects.some((o) => (x - o.x) ** 2 + (z - o.z) ** 2 < (o.r + 2) ** 2)) return true;
    }
  return false;
}

// Static relief and roads are drawn once, then cropped by the rotating radar.
function atlasBase() {
  const map = document.createElement('canvas');
  map.width = map.height = 1000;
  const c = map.getContext('2d');
  for (let y = 0; y < 1000; y += 4)
    for (let x = 0; x < 1000; x += 4) {
      const a = x * 2 - 1000,
        b = y * 2 - 1000,
        h = terrainHeight(a, b),
        woods = forestDensity(a, b);
      const light = 35 + h * 0.49 - woods * 14 + (h - terrainHeight(a - 6, b - 6)) * 2;
      c.fillStyle = 'hsl(' + (85 + woods * 58 - h) + ',20%,' + light + '%)';
      c.fillRect(x, y, 4, 4);
    }
  c.translate(500, 500);
  c.scale(0.5, 0.5);
  function stroke(fn, color, width) {
    c.beginPath();
    for (let n = -1000; n <= 1000; n += 4) c.lineTo(...fn(n));
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }
  stroke((x) => [x, river(x)], '#76bfcd', 42);
  stroke((x) => [x, river(x)], '#347f99', 34);
  for (let z = -750; z <= 750; z += 300) stroke((x) => [x, z + sideBend(x)], '#d5c298', 7);
  for (const x of bridgeXs) stroke((z) => [x + roadBend(z), z], '#dfcda3', 8);
  for (const o of obstacles)
    if (o.kind !== 'rock') {
      c.fillStyle = '#1b2827';
      c.fillRect(o.x - 6, o.z - 5, 12, 10);
    }
  for (const x of bridgeXs) {
    c.fillStyle = '#172527';
    c.fillRect(x - 12, -33, 24, 66);
    c.fillStyle = '#ffce62';
    c.fillRect(x - 7, -31, 14, 62);
  }
  c.strokeStyle = '#e7d9b5';
  c.lineWidth = 7;
  c.strokeRect(-1000, -1000, 2000, 2000);
  return map;
}
const reliefMap = atlasBase();
