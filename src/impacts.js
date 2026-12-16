'use strict';

// Store each disturbance in every touched terrain tile. The base elevation stays
// immutable, so destroying the road surface never moves a building or boulder.
const impactTiles = new Map(),
  craterRadius = 3.25;
function onDeck(x, z) {
  return !campaign && abs(z) <= 28 && abs(x - crossing(x)) < 7.5;
}
function craterAt(x, z, marks = impactTiles.get(tileKey(tileIndex(x), tileIndex(z)))) {
  if (!marks) return 0;
  let offset = 0,
    floor = -1.15;
  for (const mark of marks) {
    const dx = x - mark.x,
      dz = z - mark.z;
    const scale = mark.scale || 1;
    if (abs(dx) > craterRadius * scale || abs(dz) > craterRadius * scale) continue;
    if (scale > 1) floor = min(floor, -mark.depth);
    const rough = sin(4.2 * x + 1.7 * z) * cos(4.6 * z - 2.5 * x);
    const r = (hypot(dx, dz) * (1 + 0.055 * rough)) / scale;
    const bowl = 1 - smooth(0.1, 2.23, r);
    const lip = smooth(1.47, 2.12, r) * (1 - smooth(2.12, 3.04, r));
    offset += lip * (0.19 + 0.07 * rough) - bowl * mark.depth;
  }
  return clamp(offset, floor, 0.32);
}
function surfaceHeight(x, z) {
  return terrainHeight(x, z) + (impactTiles.size ? craterAt(x, z) : 0);
}
// Densify only the grid lines near a crater. All resolutions share tile borders.
function terrainAxis(center, steps, marks, axis, level) {
  const start = center - tileSize / 2;
  const axisPoints = Array.from({ length: steps + 1 }, (_, i) => start + i * (tileSize / steps));
  if (!marks) return axisPoints;
  const points = new Set(axisPoints),
    interval = [0.25, 0.5, 1][level];
  for (const m of marks) {
    const radius = craterRadius * (m.scale || 1);
    const lo = max(start, Math.floor(m[axis] - radius));
    const hi = min(start + tileSize, Math.ceil(m[axis] + radius));
    for (let x = lo; x <= hi; x += interval) points.add(x);
  }
  return [...points].sort((a, b) => a - b);
}
function excavate(p, heavy = false, laser = false) {
  if (
    (chapter === 1 && hypot(p.x, p.z) < peakLimit) ||
    onDeck(p.x, p.z) ||
    terrainHeight(p.x, p.z) <= waterY
  )
    return;
  // Coalesce repeated strikes at the same spot, including across tile seams.
  const old = impactTiles
    .get(tileKey(tileIndex(p.x), tileIndex(p.z)))
    ?.find((m) => hypot(m.x - p.x, m.z - p.z) < 0.46);
  if (old && old.depth >= (laser ? 4.6 : heavy ? 1.85 : 1.15)) return;
  const mark = old || { x: p.x, z: p.z, depth: 0.72 };
  if (old) mark.depth = min(1.15, old.depth + 0.32);
  if (laser) {
    mark.scale = 5;
    mark.depth = 4.6;
  } else if (heavy) {
    mark.scale = 2.34;
    mark.depth = 1.85;
  }
  const radius = craterRadius * (mark.scale || 1);
  const { x, z } = mark;
  const touched = [];
  for (let i = tileIndex(x - radius); i <= tileIndex(x + radius); i++)
    for (let j = tileIndex(z - radius); j <= tileIndex(z + radius); j++) {
      const key = tileKey(i, j);
      if (!impactTiles.has(key)) impactTiles.set(key, []);
      const marks = impactTiles.get(key);
      if (!marks.includes(mark)) marks.push(mark);
      touched.push(key);
    }
  for (const key of touched) tiles.get(key)?.refreshLand();
  // Existing track stamps would otherwise bridge the hollow in mid-air.
  for (let i = 0; i < prints.count; i++) {
    const data = prints.instanceMatrix.array;
    if (hypot(data[i * 16 + 12] - p.x, data[i * 16 + 14] - p.z) < radius + 0.6) {
      data[i * 16 + 13] = -100;
      prints.instanceMatrix.needsUpdate = true;
    }
  }
}
function clearCraters() {
  const keys = [...impactTiles.keys()];
  impactTiles.clear();
  for (const key of keys) tiles.get(key)?.refreshLand();
}

// Project the chipped ring and fractures onto the boulder's real facets.
const stoneScars = [];
function fractureTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d'),
    roll = sequence(93, 71);
  ctx.translate(256, 256);
  const shadow = ctx.createRadialGradient(0, 0, 24, 0, 0, 204);
  shadow.addColorStop(0, '#160f09');
  shadow.addColorStop(0.38, '#2b241dd1');
  shadow.addColorStop(1, '#3c352700');
  ctx.fillStyle = shadow;
  ctx.fillRect(-210, -210, 420, 420);
  for (let i = 0; i < 15; i++) {
    const angle = (2 * pi * i) / 15 + roll(-0.14, 0.14),
      length = roll(118, 236);
    ctx.save();
    ctx.rotate(angle);
    let x = 20,
      y = 0;
    for (let j = 1; j <= 7; j++) {
      const nx = (j * length) / 7,
        ny = y + roll(-17, 17);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(nx, ny);
      if (j === 4) {
        ctx.moveTo(nx, ny);
        ctx.lineTo(nx + 15, ny - 26);
        ctx.lineTo(nx + 32, ny - 36);
      }
      ctx.lineWidth = 10 - j * 1.17;
      ctx.strokeStyle = '#201c18dc';
      ctx.stroke();
      x = nx;
      y = ny;
    }
    ctx.restore();
  }
  // A broken rim with separately shaded facets, darker along the overhang.
  const edges = Array.from({ length: 43 }, (_, i) => {
    const a = (2 * pi * i) / 43,
      radius = roll(66, 94) + 11 * sin(a * 3) + 9 * cos(a * 5);
    const point = (r, offset = 0) => [cos(a) * r, sin(a) * r + offset];
    return [
      point(radius * roll(1.02, 1.47)),
      point(radius),
      point(radius * roll(0.58, 0.81), -6),
      point(radius * 0.45, -11),
    ];
  });
  function polygon(points, fill) {
    ctx.beginPath();
    for (const p of points) ctx.lineTo(...p);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }
  polygon(
    edges.map((e) => e[1]),
    '#211c17',
  );
  for (const [i, left] of edges.entries()) {
    const right = edges[(i + 1) % edges.length];
    const light = left[1][1] * 0.39;
    for (let j = 0; j < 3; j++) {
      const grey = Math.round([116, 145, 65][j] + light + roll(-40, 34));
      const alpha = j === 0 ? roll(0.08, 0.49) : roll(0.73, 0.99);
      const shade = 'rgba(' + grey + ',' + (grey - 5) + ',' + (grey - 14) + ',' + alpha + ')';
      polygon([left[j], right[j], right[j + 1], left[j + 1]], shade);
    }
  }
  for (let i = 0; i < 1050; i++) {
    const a = roll(0, 2 * pi),
      d = roll(24, 178),
      n = roll(0.5, 5.2);
    ctx.fillStyle = i % 3 ? '#ddd2bf64' : '#14120fa1';
    ctx.fillRect(cos(a) * d, sin(a) * d, n, n * 0.72);
  }
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}
let scarMaterial;
function scarStone(o, point, normal, heavy) {
  scarMaterial ??= new T.MeshBasicMaterial({
    map: fractureTexture(),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const geo = rocks[0].clone().applyMatrix4(o.matrix);
  const { position, uv } = geo.attributes,
    p = new V(),
    a = new V(),
    b = new V(),
    c = new V();
  const right = new V().crossVectors(abs(normal.y) > 0.91 ? new V(1, 0, 0) : upAxis, normal).normalize();
  const vertical = new V().crossVectors(normal, right);
  const size = min(heavy ? 5.2 : 1.98, o.r * 1.65);
  const triangles = [];
  for (let i = 0; i < position.count; i += 3) {
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, i + 1);
    c.fromBufferAttribute(position, i + 2);
    if (T.Triangle.getNormal(a, b, c, p).dot(normal) < 0.28) continue;
    triangles.push(i, i + 1, i + 2);
    for (let j = i; j < i + 3; j++) {
      p.fromBufferAttribute(position, j).sub(point);
      uv.setXY(j, 0.5 + p.dot(right) / size, 0.5 + p.dot(vertical) / size);
    }
  }
  geo.setIndex(triangles);
  const m = new T.Mesh(geo, scarMaterial);
  scene.add(m);
  m.userData.rock = o;
  stoneScars.push(m);
  if (stoneScars.length > 64) dropScar(stoneScars.shift());
}
function dropScar(m) {
  scene.remove(m);
  m.geometry.dispose();
}

// Each glowing streak follows a moving point. Short, hot cores and softer halos
// share the same trajectory, so sparks remain three-dimensional when orbiting.
const sparks = [],
  sparkLimit = 460;
function sparkLayer() {
  const mesh = new T.InstancedMesh(
    new T.CylinderGeometry(0.95, 0.08, 1, 10),
    new T.MeshBasicMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false }),
    sparkLimit,
  );
  mesh.material.defines = { USE_UV: '' };
  mesh.material.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <color_fragment>',
      `
       #include <color_fragment>
       diffuseColor.rgb*=mix(vec3(1.8,1.38,1.01),vec3(.76,.21,.03),1.-vUv.y);
       diffuseColor.a*=smoothstep(0.,.64,vUv.y);`,
    );
  };
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  return mesh;
}
const sparkCores = sparkLayer(),
  sparkHalos = sparkLayer();
const hitGlow = new T.PointLight(0xffb255, 0, 7);
scene.add(hitGlow);
function burstSparks(point, n, count, power) {
  const tangent = new V().crossVectors(abs(n.y) > 0.9 ? new V(1, 0, 0) : upAxis, n).normalize(),
    vertical = new V().crossVectors(n, tangent);
  for (let j = 0; j < count && sparks.length < sparkLimit; j++) {
    const a = rand(0, 2 * pi),
      spread = rand(0.45, 1.45);
    const v = n
      .clone()
      .multiplyScalar(rand(0.13, 1.15))
      .addScaledVector(tangent, cos(a) * spread)
      .addScaledVector(vertical, sin(a) * spread)
      .normalize()
      .multiplyScalar(power * rand(0.34, 1.17));
    v.y += rand(0.4, 3.2);
    sparks.push({
      point: point.clone().addScaledVector(n, 0.08),
      v,
      age: 0,
      life: rand(0.39, 1.33),
      size: rand(0.006, 0.024),
      phase: rand(0, 6),
      bounce: 0,
    });
  }
  hitGlow.position.copy(point).addScaledVector(n, 0.51);
  hitGlow.intensity = power * 11;
}
const sparkDummy = new T.Object3D(),
  sparkColor = new T.Color(),
  sparkAxis = new V();
function updateSparks(dt) {
  hitGlow.intensity *= Math.exp(-13 * dt);
  let k = 0;
  for (let i = sparks.length - 1; i >= 0; i--) {
    const f = sparks[i],
      p = f.point,
      v = f.v;
    f.age += dt;
    const t = f.age / f.life;
    if (t >= 1) {
      sparks[i] = sparks[sparks.length - 1];
      sparks.pop();
      continue;
    }
    v.y -= 15 * dt;
    v.multiplyScalar(Math.exp(-1.63 * dt));
    p.addScaledVector(v, dt);
    const floor = ground(p.x, p.z) + 0.045;
    if (p.y < floor && v.y < 0) {
      p.y = floor;
      v.y *= -0.46;
      v.x *= 0.62;
      v.z *= 0.62;
      f.bounce++;
    }
    const speed = v.length();
    const width = f.size * (1 - 0.68 * t);
    const length = max(0.036, speed * (0.035 + 0.018 * (1 - t)));
    sparkDummy.position.copy(p);
    sparkDummy.quaternion.setFromUnitVectors(upAxis, sparkAxis.copy(v).normalize());
    const light = (1 - t) ** 1.45 * (0.92 + 0.08 * sin(f.phase + f.age * 23));
    sparkColor.setRGB(3.2, 1.8 * (1 - t), 0.72 * (1 - t) ** 3).multiplyScalar(light);
    for (const layer of [sparkCores, sparkHalos]) {
      const r = layer === sparkCores ? width : width * 3.12;
      sparkDummy.scale.set(r, length, r);
      sparkDummy.updateMatrix();
      layer.setMatrixAt(k, sparkDummy.matrix);
      layer.setColorAt(k, sparkColor);
      sparkColor.multiplyScalar(0.13);
    }
    k++;
  }
  for (const layer of [sparkCores, sparkHalos]) {
    layer.count = k;
    if (k) layer.instanceMatrix.needsUpdate = layer.instanceColor.needsUpdate = true;
  }
}

const chipGeometry = new T.IcosahedronGeometry(1, 1);
const chipPosition = chipGeometry.attributes.position;
for (let i = 0; i < chipPosition.count; i++) {
  const x = chipPosition.getX(i),
    y = chipPosition.getY(i),
    z = chipPosition.getZ(i);
  const scale = 0.89 + 0.23 * sin(11 * x + 5 * y) * cos(8 * z - 2 * y);
  chipPosition.setXYZ(i, x * scale, y * scale, z * scale);
}
chipGeometry.computeVertexNormals();
function ejectChips(p, normal, count, material, energy) {
  const metal = material === 'metal';
  const colors = metal
    ? [0x535442, 0x99968b, 0x3d3832, 0x827258]
    : material === 'ice'
      ? [0x88cfeb, 0xade5f4, 0x63aaca, 0xe8fdff]
      : material === 'rock'
        ? [0x695f54, 0xaaa08b, 0x817b70, 0xcfc7b8]
        : [0x563c26, 0x825c38, 0x9d8158, 0x51402f];
  for (let i = 0; i < count; i++) {
    const chip = fragment(p, colors[i % 4], metal);
    if (!chip) break;
    const size = rand(0.035, 0.14) * (material === 'ice' ? 3 : 1);
    chip.m.geometry = metal ? cube : chipGeometry;
    chip.m.scale.set(size * rand(0.65, 1.55), metal ? 0.018 : size * 0.65, size * (metal ? 2 : 0.92));
    chip.m.rotation.set(rand(0, pi), rand(0, pi), rand(0, pi));
    chip.spin *= 2.4;
    chip.velocity
      .set(rand(-1, 1), rand(0.18, 1.45), rand(-1, 1))
      .addScaledVector(normal, rand(0.25, 1.1))
      .multiplyScalar(energy * rand(0.43, 1.1));
    chip.m.receiveShadow = true;
  }
}
function dustCloud(point, color, count, scale) {
  for (let i = 0; i < count; i++) {
    const a = i * 2.4,
      r = rand(0.05, 0.83) * scale;
    const p = point.clone().add(new V(r * cos(a), rand(0.05, 0.34), r * sin(a)));
    puff(p, color, scale * rand(1.4, 2.52), rand(1.14, 2.68), rand(0.35, 0.69));
    const e = particles[particles.length - 1];
    e.velocity.set(1.3 * cos(a), rand(0.5, 2.1), 1.3 * sin(a));
    e.dust = true;
  }
}
function contactBurst(u, hit, speed, p) {
  const normal = new V(hit.nx, 0.18, hit.nz).normalize();
  const floor = new V(p.x, ground(p.x, p.z) + 0.18, p.z);
  const heavy = speed >= 4;
  const steel = ['rail', 'wreck', 'vehicle'].includes(hit.kind);
  const hard = steel || ['house', 'rock', 'pole'].includes(hit.kind);
  dustCloud(floor, 0xc1a781, heavy ? 5 : 2, heavy ? 1.37 : 0.68);
  ejectChips(floor, normal, heavy ? 10 : 4, 'dirt', heavy ? 4 : 2.4);
  if (hard && heavy) {
    ejectChips(p, normal, 8, 'metal', 4.6);
    if (!steel) ejectChips(p, normal, 6, 'rock', 3.86);
    burstSparks(p, normal, steel ? 38 : 16, steel ? 8 : 6);
  }
  if (u === player || hit.other === player) ride += min(0.04, speed * 0.003);
}
const rippleBand = new T.RingGeometry(0.93, 1, 112).rotateX(-pi / 2);
// The hollow sheet rises first. Detached droplets follow separate arcs,
// then the slower ripples and mist remain after the sheet has collapsed.
function makeCrown() {
  const geo = new T.CylinderGeometry(1, 0.58, 1, 160, 6, true);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i),
      a = atan2(z, x),
      t = p.getY(i) + 0.5;
    const rise = 0.81 + 0.11 * sin(11 * a) + 0.12 * cos(17 * a) + 0.09 * sin(39 * a);
    const width = 1 + 0.08 * cos(7 * a) + 0.14 * t * sin(14 * a);
    p.setXYZ(i, x * width, t * rise, z * width);
  }
  geo.computeVertexNormals();
  return geo;
}
const waterCrown = makeCrown(),
  dropShape = new T.SphereGeometry(1, 8, 6);
const dropFinish = new T.MeshStandardMaterial({
  color: 0xe4faff,
  roughness: 0.16,
  envMapIntensity: 1.5,
  emissive: 0x334e59,
  transparent: true,
  opacity: 0.83,
  depthWrite: false,
});
function sprayDrop(p, v, size) {
  const m = new T.Mesh(dropShape, dropFinish);
  m.position.copy(p);
  m.scale.setScalar(size);
  scene.add(m);
  particles.push({ m, velocity: v, size, age: 0, maxAge: 2.1, drop: true });
}
function bowSpray(u) {
  const c = cos(u.angle),
    s = sin(u.angle),
    travel = Math.sign(u.speed);
  const power = min(1, abs(u.speed) / 5);
  for (const side of [-1, 1]) {
    const point = new V(
      u.x + side * 1.72 * c + travel * 3 * s,
      waterY + 0.06,
      u.z + side * 1.72 * s - travel * 3 * c,
    );
    if (!waterDepth(point.x, point.z)) continue;
    for (let i = 0; i < 6; i++) {
      const across = side * fxRandom(0.6, 2.6) * power;
      const forward = travel * fxRandom(0.4, 2.1) * power;
      sprayDrop(
        point,
        new V(c * across + s * forward, fxRandom(1.1, 3.35) * power, s * across - c * forward),
        fxRandom(0.016, 0.052),
      );
    }
  }
}
function advanceWaterParticle(e, dt, t) {
  const m = e.m;
  if (e.drop) {
    e.velocity.y -= 13 * dt;
    m.position.addScaledVector(e.velocity, dt);
    if (m.position.y <= waterY) {
      e.age = e.maxAge;
      m.visible = false;
      return;
    }
    m.quaternion.setFromUnitVectors(upAxis, temp.copy(e.velocity).normalize());
    m.scale.set(e.size, e.size * (1 + 0.24 * e.velocity.length()), e.size);
  } else if (e.crown) {
    const width = (0.32 + 1.64 * Math.sqrt(t)) * (e.scale || 1);
    m.scale.set(width, 2.37 * (e.scale || 1) * sin(pi * Math.sqrt(t)), width);
    e.ageUniform.value = t;
    m.material.opacity = 0.79 * (1 - smooth(0.23, 1, t));
  } else {
    m.scale.setScalar((0.28 + 5.4 * Math.sqrt(t)) * (e.scale || 1));
    m.material.opacity = 0.48 * (1 - t) ** 2;
  }
}
function riverSplash(p, scale = 1) {
  const origin = new V(p.x, waterY + 0.025, p.z);
  const sheet = new T.Mesh(
    waterCrown,
    new T.MeshStandardMaterial({
      color: 0xd9f1f2,
      alphaMap: cloudMap,
      roughness: 0.24,
      emissive: 0x27454f,
      transparent: true,
      opacity: 0.76,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  );
  // Tear the upper sheet into narrow streams with the same noise field
  // as the mist. Scrolling the field breaks up its outline as it falls.
  const ageUniform = { value: 0 };
  sheet.material.onBeforeCompile = (shader) => {
    shader.uniforms.splashAge = ageUniform;
    shader.fragmentShader =
      'uniform float splashAge;\n' +
      shader.fragmentShader.replace(
        '#include <alphamap_fragment>',
        `
      vec2 flowUV=vAlphaMapUv*vec2(11.,.83)-vec2(0.,splashAge*.53);
      vec2 foam=texture2D(alphaMap,flowUV).rg;
      float bubbles=texture2D(alphaMap,flowUV*vec2(1.72,4.2)).r;
      float rim=foam.r*.74+bubbles*.48+foam.g*.32;
      diffuseColor.a*=smoothstep(.09,.52,rim-vAlphaMapUv.y*.69-.14*splashAge);
      diffuseColor.a*=1.-smoothstep(.77,1.,vAlphaMapUv.y);
      diffuseColor.rgb*=.6+.98*bubbles;`,
      );
  };
  sheet.position.copy(origin);
  sheet.scale.set(0.28, 0.05, 0.28);
  scene.add(sheet);
  particles.push({ m: sheet, crown: true, scale, ageUniform, age: 0, maxAge: 0.7 * Math.sqrt(scale) });
  for (let i = 0; i < 182 * Math.sqrt(scale); i++) {
    const a = i * 2.4,
      speed = fxRandom(1.1, 6.8);
    const v = new V(cos(a) * speed, fxRandom(4, 14) - speed * 0.51, sin(a) * speed);
    sprayDrop(origin, v.multiplyScalar(Math.sqrt(scale)), scale * fxRandom(0.009, 0.043));
  }
  for (let i = 0; i < 3; i++) {
    const m = new T.Mesh(
      rippleBand,
      new T.MeshBasicMaterial({
        transparent: true,
        color: 0xe1faf7,
        depthWrite: false,
        opacity: 0.55,
        side: T.DoubleSide,
      }),
    );
    m.position.set(p.x, waterY + 0.024, p.z);
    scene.add(m);
    particles.push({ m, ring: true, scale, age: 0, maxAge: 1.45 + i * 0.58 });
  }
  dustCloud(origin, 0xe0f4f6, 12, 1.56 * scale);
  for (const e of particles.slice(-12)) {
    e.velocity.y *= 2.35;
    e.maxAge *= 0.72;
  }
}
function projectileBurst(p, dir, object, normal, heavy = false) {
  const kind = object?.kind;
  const n = normal || dir.clone().negate();
  if (!kind) {
    if (onDeck(p.x, p.z)) {
      burstSparks(p, upAxis, 36, 9);
      ejectChips(p, upAxis, 12, 'rock', 4);
      dustCloud(p, 0x96877b, 5, 1.45);
    } else if (waterDepth(p.x, p.z) > 0) {
      riverSplash(p);
    } else {
      excavate(p);
      ejectChips(p, upAxis, 32, chapter === 2 ? 'ice' : 'dirt', 5.1);
      dustCloud(p, chapter === 2 ? 0xb8dfeb : 0xa48761, 10, 2.32);
      puff(p, 0xffb356, 2.72, 0.16, 0.82, true);
    }
  } else if (kind === 'rock') {
    scarStone(object, p, n, heavy);
    ejectChips(p, n, 27, object.ice ? 'ice' : 'rock', 5.4);
    dustCloud(p, object.ice ? 0xb8f3ff : 0xb1a899, 7, 1.45);
    burstSparks(p, n, 11, 6);
  } else if (['vehicle', 'wreck', 'rail', 'fort', 'titan'].includes(kind)) {
    burstSparks(p, n, 78, 12.4);
    ejectChips(p, n, 17, 'metal', 5.6);
    puff(p, 0xffce71, 3.65, 0.18, 0.96, true);
    puff(p, 0xff7123, 2.35, 0.36, 0.85, true);
    dustCloud(p, 0x504c46, 5, 1.13);
  } else {
    dustCloud(p, kind === 'house' ? 0xb5a491 : 0x94724f, 4, 1.18);
    puff(p, 0xffac4e, 1.87, 0.21, 0.82, true);
    if (kind !== 'house') fragments(p, 11, 0x745137, 1.35);
  }
  boom(0.47);
}
function resetImpacts() {
  clearCraters();
  for (const m of stoneScars) dropScar(m);
  stoneScars.length = sparks.length = sparkCores.count = sparkHalos.count = hitGlow.intensity = 0;
}
