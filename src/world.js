'use strict';
// All positions, roads, water crossings and both maps share the same metre grid.
const tileSize = 100,
  waterY = -0.55,
  channelDepth = 1.35,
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
  if (chapter === 3) return titanRoad(x, z);
  if (chapter === 2) return iceRoad(x, z);
  if (campaign) return ringRoad(x, z);
  const dx = abs(x - roadBend(z) - crossing(x - roadBend(z)));
  const dz = abs(z - sideBend(x) - 150 - 300 * Math.round((z - sideBend(x) - 150) / 300));
  return dx < dz ? -dx : dz;
}
function terrainHeight(x, z) {
  if (chapter === 3) return meadowHeight(x, z);
  if (chapter === 2) return glacierHeight(x, z);
  if (campaign) return plainHeight(x, z);
  const bank = abs(z - river(x));
  // A shallow channel and a rounded bank meet the dry plain at y=1.5.
  // The deck has its own elevation and never pulls the riverbed upwards.
  if (bank < 27) {
    const bed = waterY - channelDepth + 0.85 * smooth(5, 21, bank);
    return bed + (1.5 - bed) * smooth(17, 27, bank);
  }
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
  return onDeck(x, z) ? 1.52 : surfaceHeight(x, z);
}
function outOfBounds(x, z) {
  return max(abs(x), abs(z)) > extent;
}
function waterDepth(x, z) {
  return max(0, waterY - ground(x, z));
}
function wadingFactor(depth) {
  return 1 - 0.57 * smooth(0, channelDepth, depth);
}
function forestDensity(x, z) {
  if (chapter === 2) return glacierForest(x, z);
  if (campaign) {
    const r = hypot(x, z);
    const grove = 0.22 + 0.23 * sin(x * 0.034 + z * 0.026) + 0.28 * cos(z * 0.047 - x * 0.014);
    if (chapter === 3) return smooth(35, 105, r) * clamp(grove, 0.09, 0.56);
    return smooth(146, 216, r) * clamp(grove, 0.11, 0.72);
  }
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
let villages;
const valleyVillages = [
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
function valleyScenery() {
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
}
function nearby(x, z) {
  return objectsByTile.get(tileKey(tileIndex(x), tileIndex(z))) || [];
}
// The trees are generated once per tile. The same records feed instancing and physics.
const woodland = new Map();
function treesIn(ix, iz) {
  const key = tileKey(ix, iz);
  if (woodland.has(key)) return woodland.get(key);
  const roll = sequence(ix, iz),
    trees = [];
  function plant(x, z, height, angle, variant, light) {
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const group = objectsByTile.get(tileKey(tileIndex(x) + i, tileIndex(z) + j));
        if (group?.some((o) => hypot(x - o.x, z - o.z) < o.r + 2)) return;
      }
    if (trees.some((t) => hypot(t.x - x, t.z - z) < 2.3)) return;
    if (
      chapter === 1 &&
      (hypot(x, z) < 149 ||
        (abs(x) < 27 && z > 146 && z < 380) ||
        chapterStarts.some(([sx, sz]) => hypot(sx - x, sz - z) < 10))
    )
      return;
    const y = terrainHeight(x, z) - 0.38;
    trees.push({
      kind: 'tree',
      x,
      z,
      y,
      height,
      h: y + height * 0.8,
      angle,
      variant,
      light,
      r: height * 0.019,
    });
  }
  if (!campaign && iz === 0)
    for (const center of bridgeXs)
      if (tileIndex(center) === ix)
        for (const side of [-1, 1])
          for (const end of [-1, 1])
            for (let k = 0; k < 4; k++) {
              const x = center + side * (15 + k * 3.6),
                z = end * (33 + 5 * sin(k * 2.1 + side) + k * 1.9);
              if (hypot(x - 22, z - 35) < 4.6 || hypot(x + 14, z + 44) < 4.6) continue;
              plant(x, z, 11 + 4 * cos(k * 3.7 + side), k * 1.57 + end, k % 3, 0.92);
            }
  for (let i = 0; i < 155; i++) {
    const x = ix * tileSize + roll(-50, 50),
      z = iz * tileSize + roll(-50, 50);
    if (
      (!campaign && abs(z - river(x)) < 27) ||
      abs(roadDistance(x, z)) < 9 ||
      roll() > forestDensity(x, z) ** 1.5
    )
      continue;
    if (
      !campaign &&
      ((abs(x - crossing(x)) < 14 && abs(z) < 78) ||
        hypot(x - 22, z - 35) < 4.6 ||
        hypot(x + 14, z + 44) < 4.6)
    )
      continue;
    plant(x, z, roll(7, 18), roll(0, 2 * pi), Math.floor(roll(0, 3)), roll(0.67, 1.08));
  }
  woodland.set(key, trees);
  return trees;
}

// Solid, tapered bark and overlapping whorls of boughs. Smaller sprays retract
// into their parent branches before the outer tile drops the detail instance.
function conifer(variant) {
  const roots = sequence(35, variant),
    roll = sequence(72, variant),
    bark = new T.Color(0x654634),
    leaf = new T.Color([0x627f47, 0x47745a, 0x60794b][variant]);
  const core = { p: [], c: [] },
    sprays = { p: [], c: [], root: [] },
    needles = { p: [], c: [], root: [] };
  const radial = (a, y, r) => [r * cos(a), y, r * sin(a)];
  function face(mesh, a, b, c, tint, light, root) {
    mesh.p.push(...a, ...b, ...c);
    for (const shade of [1, 0.66, 0.84]) {
      const f = shade * light;
      mesh.c.push(tint.r * f, tint.g * f, tint.b * f);
      if (root) mesh.root.push(...root);
    }
  }
  for (let j = 0; j < 9; j++) {
    const a = (j * 2 * pi) / 9,
      b = ((j + 1) * 2 * pi) / 9;
    const base = radial(a, 0, 0.024),
      high = radial(a, 0.84, 0.004),
      next = radial(b, 0.84, 0.004),
      f = roll(0.6, 1.2);
    face(core, high, base, next, bark, f);
    face(core, next, base, radial(b, 0, 0.024), bark, f);
    const buttress = radial(a, 0, roots(0.046, 0.076)),
      collar = radial(a, roots(0.085, 0.166), 0.019);
    face(core, collar, base, buttress, bark, f * 0.72);
    face(core, collar, buttress, radial(b, 0, 0.024), bark, f * 0.57);
  }
  const twigs = sequence(42, variant),
    fine = sequence(132, variant);
  const tiers = 12 + variant,
    start = 0.17 + 0.045 * variant;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers,
      y = start + t * (1 - start),
      r = (0.218 - variant * 0.017) * (1 - t) ** 0.62,
      n = 11 - Math.floor(t * 5),
      phase = i * 2.4;
    for (let j = 0; j < n; j++) {
      const a = phase + ((j + roll(-0.18, 0.18)) * 2 * pi) / n,
        length = r * roll(0.68, 1.08),
        width = roll(1.63, 3.02) / n,
        low = y + roll(-0.034, 0.04),
        light = roll(0.56, 1.24) * (0.68 + 0.6 * t);
      const peak = radial(a, min(1, y + roll(0.064, 0.125)), 0.003),
        tip = radial(a, low, length),
        left = radial(a - width, y + 0.035, length * 0.43),
        right = radial(a + width, y + 0.035, length * 0.43);
      face(core, peak, tip, left, leaf, light);
      face(core, peak, right, tip, leaf, light * 0.85);
      face(core, left, tip, right, leaf, light * 0.42);
      const root = radial(a, (peak[1] + low) * 0.5, length * 0.51);
      // Uneven branch ends break up the contour near the camera.
      for (let k = 0; k < 4; k++) {
        const s = k % 2 ? 1 : -1,
          f = k < 2 ? 0.7 : 0.85;
        const base = radial(a, low + 0.046, length * (f - 0.22));
        const tip = radial(
          a + s * width * twigs(0.24, 0.84),
          low + twigs(-0.053, 0.037),
          length * (f + twigs(0.14, 0.45)),
        );
        face(
          sprays,
          base,
          tip,
          radial(a + s * width * 0.16, low - 0.004, length * f),
          leaf,
          light * twigs(0.65, 1.45),
          root,
        );
      }
      for (const side of [-1, 1])
        for (let k = 0; k < 3; k++) {
          const offset = side * width * (1.15 - k * 0.24),
            scale = 0.61 + k * 0.19,
            rise = (1 - k * 0.5) * 0.052;
          const fork = radial(a + offset * 0.22, low + rise + 0.054, length * (scale - 0.38)),
            end = radial(
              a + offset,
              low + rise - roll(-0.018, 0.042),
              length * (scale + roll(0.04, 0.29)),
            ),
            mid = radial(a + offset * 0.58, low + rise + 0.017, length * scale);
          face(sprays, fork, end, mid, leaf, light * roll(0.81, 1.35), root);
          // Short splayed shoots follow the fork. Their roots collapse into the
          // parent twig, keeping the branch silhouette continuous as it recedes.
          for (let n = 0; n < 5; n++) {
            const side = n % 2 ? 1 : -1,
              f = 0.32 + 0.135 * n,
              span = fine(0.009, 0.026) * (1 - 0.52 * t);
            const stem = fork.map((v, i) => v + (end[i] - v) * f);
            const start = stem.map((v, i) => v - 0.15 * (end[i] - fork[i]));
            const theta = a + offset + side * fine(0.48, 1.31);
            const bud = [
              stem[0] + cos(theta) * span,
              stem[1] + fine(-0.031, 0.014),
              stem[2] + sin(theta) * span,
            ];
            face(needles, bud, start, stem, leaf, light * fine(0.76, 1.68), stem);
            // Short drooping fans extend beyond each fork in several planes.
            for (let j = 0; j < 4; j++) {
              const direction = theta + fine(-1.1, 1.1);
              const reach = fine(0.009, 0.026) * (1 - 0.38 * t);
              const point = [
                bud[0] + reach * cos(direction),
                bud[1] + fine(-0.028, 0.009),
                bud[2] + reach * sin(direction),
              ];
              const spur = bud.map((v, l) => v + 0.32 * (stem[l] - v));
              face(needles, point, bud, spur, leaf, light * fine(0.88, 1.94), stem);
            }
          }
          face(
            sprays,
            fork,
            mid,
            radial(a + offset * 0.42, low + rise - 0.04, length * (scale + 0.17)),
            leaf,
            light * 0.81,
            root,
          );
        }
    }
  }
  return [core, sprays, needles].map(({ p, c, root }) => {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(c, 3));
    if (root) geo.setAttribute('root', new T.Float32BufferAttribute(root, 3));
    geo.computeVertexNormals();
    return geo;
  });
}
const pines = [0, 1, 2].map(conifer);
function pineMaterial(detail) {
  const mat = new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true });
  mat.customProgramCacheKey = () => 'pine' + detail;
  mat.onBeforeCompile = (s) => {
    s.uniforms.grain = { value: grit };
    s.uniforms.lensScale = lensScale;
    s.vertexShader =
      'uniform float lensScale; varying vec3 localPt;\n' +
      (detail ? 'attribute vec3 root;\n' : '') +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nlocalPt=position;\n' +
          (detail
            ? detail === 2
              ? 'transformed=mix(position,root,smoothstep(16.,38.,length((modelViewMatrix*instanceMatrix)[3].xyz)/lensScale));'
              : 'transformed=mix(position,root,smoothstep(38.,80.,length((modelViewMatrix*instanceMatrix)[3].xyz)/lensScale));'
            : ''),
      );
    s.fragmentShader =
      'uniform sampler2D grain; varying vec3 localPt;\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
      vec2 p=vec2(localPt.x+localPt.z*.7,localPt.y-localPt.z*.43);
      vec2 grainUV=vec2(localPt.x-localPt.z*.71,localPt.y);
      float bark=step(vColor.g,vColor.r);
      vec2 uvP=mix(p*vec2(4.,9.),grainUV*vec2(17.,1.2),bark);
      float noise=texture2D(grain,uvP).r;
      float fine=texture2D(grain,uvP*3.4).g;
      float clump=texture2D(grain,p*.87).g;
      float light=clamp(1.05+1.75*(noise-.5)+1.55*(fine-.5)+1.4*(clump-.5),.24,2.);
      float strand=texture2D(grain,vec2(p.x*36.,p.y*6.)).r;
      float furrow=texture2D(grain,grainUV*vec2(47.,1.9)).g;
      diffuseColor.rgb*=light*mix(.44+strand*1.19,.12+1.71*furrow,bark);
      diffuseColor.rgb+=vec3(.035,.052,.021)*max(.0,light-1.)*(1.-bark);`,
      );
    distanceTextures(s);
  };
  return mat;
}
const pineMaterials = [0, 1, 2].map(pineMaterial);
function renderForest(g, ix, iz, level, shades) {
  const lists = pines.map(() => []);
  for (const t of treesIn(ix, iz)) {
    const { x, y, z, height, light } = t;
    const matrix = treeMatrix(t, new T.Matrix4());
    lists[t.variant].push([matrix, new T.Color(light, light, light), t]);
    if (!level) {
      dummy.position.set(x, y + 0.46, z);
      dummy.rotation.set(
        -Math.atan(ground(x, z + 0.5) - ground(x, z - 0.5)),
        0,
        Math.atan(ground(x + 0.5, z) - ground(x - 0.5, z)),
      );
      dummy.scale.set(height * 0.56, 1, height * 0.56);
      dummy.updateMatrix();
      shades.push([dummy.matrix.clone()]);
    }
  }
  lists.forEach((list, i) => {
    const mesh = batch(g, pines[i][0], pineMaterials[0], list, !level);
    list.forEach(([matrix, , t], index) => {
      t.binding = { mesh, index, matrix };
    });
    if (list.length)
      for (const detail of [1, 2]) {
        g.userData.sprays.push({
          list,
          geometry: pines[i][detail],
          material: pineMaterials[detail],
          radius: detail === 1 ? 80 : 38,
        });
      }
  });
}

const houseTypes = {};
for (const [name, color] of [
  ['red', 0xb86445],
  ['slate', 0x616a74],
]) {
  houseTypes[name] = [chalet(true, color), chalet(false, color)];
}
const weathered = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.49, roughness: 0.61 });
weathered.onBeforeCompile = (shader) => {
  shader.uniforms.wearTex = { value: grit };
  shader.fragmentShader =
    'uniform sampler2D wearTex;\n' +
    shader.fragmentShader
      .replace(
        '#include <color_fragment>',
        `
    #include <color_fragment>
    float tarnish=texture2D(wearTex,vUv*vec2(.27,.09)).r;
    vec2 pitting=texture2D(wearTex,vUv*.93).rg-.5;
    float grain=pitting.x+.5;
    float oxide=smoothstep(.49,.72,tarnish+.22*grain);
    float asphalt=step(vColor.g,vColor.r);
    diffuseColor.rgb*=.32+.66*tarnish+.77*grain;
    diffuseColor.rgb*=1.+.9*(texture2D(wearTex,vUv*2.1).g-.5);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.155,.073,.031),.43*smoothstep(.61,.9,tarnish));`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `
       normal=normalize(normal+mat3(viewMatrix)*vec3(pitting.x,.0,pitting.y)*(.14+.59*asphalt));`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `float metalnessFactor=metalness*(1.-asphalt)*(1.-oxide);`,
      )
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor=.42+.21*oxide+.28*asphalt;`);
  distanceTextures(shader);
};
weathered.defines = { USE_UV: '' };
function bridgeModel() {
  const g = new T.Group(),
    concrete = 0x887f71,
    steel = 0x424e52;
  box(g, concrete, 0, 1.05, 0, 14, 0.8, 56);
  box(g, 0x635d53, 0, 1.46, 0, 12.4, 0.12, 56, weathered);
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
    for (const z of [-14, 0, 14]) {
      box(g, concrete, side * 4.8, 0.27, z, 2.65, 0.66, 3.21, weathered);
      box(g, steel, side * 5.65, 0.02, z, 1.12, 0.32, 1.12, weathered);
    }
    for (const y of [0.04, 0.61]) box(g, steel, side * 6.5, y, 0, 0.66, 0.12, 55.9, weathered);
    box(g, steel, side * 6.5, 0.34, 0, 0.2, 0.6, 55.84, weathered);
    for (let z = -24; z <= 24; z += 4) {
      box(g, steel, side * 6.5, 0.36, z, 0.67, 0.74, 0.12, weathered);
      box(g, 0x47453d, side * 6.0, 1.543, z, 0.24, 0.038, 0.64);
      for (let j = -2; j <= 2; j++) box(g, 0x1d2525, side * 6.0, 1.566, z + j * 0.11, 0.19, 0.012, 0.048);
    }
    // Riveted side spans and striped end posts make each crossing legible at range.
    for (let z = -20; z <= 20; z += 4) {
      box(g, steel, side * 6.48, 3.45, z, 0.29, 3.8, 0.32, weathered);
      for (const y of [2.06, 5.04]) {
        box(g, 0x59605b, side * 6.27, y, z, 0.115, 0.55, 0.73, weathered);
        for (const k of [-1, 1])
          for (const j of [-1, 1])
            cyl(g, 0x8a8777, side * 6.19, y + j * 0.16, z + k * 0.21, 0.056, 0.08, 'x', metal, 6);
      }
      for (const k of [-1, 1])
        box(g, steel, side * 6.48, 3.49, z + k * 0.18, 0.41, 3.32, 0.065, weathered);
      if (z < 20) {
        box(g, steel, side * 6.48, 3.6, z + 2, 0.22, 0.23, 5.1, weathered).rotation.x =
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
    for (let z = -25; z < 28; z += 3.5) box(g, 0xd3c7a2, side * 5.45, 1.531, z, 0.11, 0.01, 2.6);
  }
  for (let z = -24; z <= 24; z += 8) box(g, steel, 0, 1.531, z, 12.4, 0.01, 0.08);
  for (const side of [-1, 1]) {
    for (const x of [1.54, 1.99]) box(g, 0x494540, x * side, 1.523, 0, 0.35, 0.004, 55.8, weathered);
  }
  for (const m of g.children) {
    const color = m.userData.tint.getHex();
    if (color === steel || color === concrete) m.material = weathered;
  }
  bake(g);
  return g;
}
let bridgeAsset;
// Shared roadside details use one baked mesh at each bridge approach.
function approachModel() {
  const g = new T.Group();
  for (let i = 0; i < 3; i++) {
    const z = 31 + i * 18;
    cyl(g, 0x564536, 11, 4.2, z, 0.13, 9);
    box(g, 0x433c2c, 11, 8.25, z, 2.94, 0.16, 0.16);
    for (const k of [-1, 1]) {
      for (let j = 0; j < 4; j++) cyl(g, 0x7b8b81, 11 + k * 1.2, 8.38 + j * 0.085, z, 0.137, 0.048);
      cyl(g, 0x4a5055, 11 + k * 1.2, 8.5, z, 0.1, 0.4);
      if (i < 2) {
        const cord = new T.QuadraticBezierCurve3(
          new V(11 + k * 1.2, 8.7, z),
          new V(11 + k * 1.2, 6.8, z + 9),
          new V(11 + k * 1.2, 8.7, z + 18),
        );
        part(g, new T.TubeGeometry(cord, 32, 0.022, 8), 0x312c23, 0, 0, 0);
      }
    }
  }
  bake(g);
  return g;
}
let approachAsset;
const riverMap = { value: null },
  riverMatrix = { value: new T.Matrix4() };
const water = new T.MeshPhongMaterial({
  color: 0x234b50,
  shininess: 65,
  specular: 0xb6dbe9,
  side: T.DoubleSide,
});
const waterTime = { value: 0 };
water.onBeforeCompile = (s) => {
  s.uniforms.waves = { value: grit };
  s.uniforms.wakes = { value: wakes };
  s.uniforms.time = waterTime;
  s.uniforms.riverMap = riverMap;
  s.uniforms.riverMatrix = riverMatrix;
  s.vertexShader =
    'varying vec2 flow;\n' +
    s.vertexShader.replace(
      '#include <begin_vertex>',
      `
 #include <begin_vertex>
 flow=(modelMatrix*vec4(position,1.)).xz;`,
    );
  s.fragmentShader =
    `uniform vec4 wakes[${wakes.length}];` +
    'uniform sampler2D waves,riverMap; uniform mat4 riverMatrix; uniform float time; varying vec2 flow;\n' +
    s.fragmentShader
      .replace(
        '#include <normal_fragment_maps>',
        `
 vec2 ripple=texture2D(waves,flow*vec2(.026,.08)+vec2(time*.015,0.)).rg+
 texture2D(waves,flow*vec2(.08,.034)-time*.009).rg-1.;
 ripple+=.43*(texture2D(waves,flow*vec2(.21,.48)+vec2(.013,-.027)*time).rg-.5);
 // Wake direction follows travel, including reverse. The bow pushes a
 // curved ridge outwards and the two track streams fan out behind it.
 float foam=0.;
 vec2 froth=texture2D(waves,flow*.56+vec2(time*.07,0.)).rg-.5;
 for(int i=0;i<${wakes.length};i++){
   vec4 wake=wakes[i];
   float strength=length(wake.zw);
   vec2 offset=flow-wake.xy;
   if(strength<.01 || dot(offset,offset)>196.) continue;
   vec2 dir=wake.zw/strength, side=vec2(-dir.y,dir.x);
   float along=dot(offset,dir);
   float across=dot(offset,side);
   float edge=abs(across)-1.86-.28*max(0.,2.-along);
   float bow=along-3.38+.16*across*across;
   float trail=smoothstep(-13.,-1.,along)*(1.-smoothstep(1.,3.3,along));
   float front=exp(-bow*bow*2.1)*(1.-smoothstep(1.5,3.4,abs(across)));
   float crest=exp(-edge*edge*1.7)*trail;
   float pulse=sin(6.*edge-4.*time+froth.g*2.);
   ripple+=strength*(side*sign(across)*pulse*crest+dir*front*sin(7.*bow-time*5.))*.91;
   foam+=strength*(front+.83*crest)*clamp(.51+froth.r*2.6+ripple.x*.54,.02,1.);
 }
 normal=normalize(normal+mat3(viewMatrix)*vec3(ripple.x,0.,ripple.y)*.24);`,
      )
      .replace(
        '#include <opaque_fragment>',
        `
 float fresnel=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
 vec4 mirrorUV=riverMatrix*vec4(flow.x,${waterY},flow.y,1.);
 vec2 uvRiver=mirrorUV.xy/mirrorUV.w*.5+.5;
 vec3 reflected=texture2D(riverMap,clamp(uvRiver+ripple*vec2(.025,.105),.001,.999)).rgb;
 float valid=step(.0001,dot(reflected,reflected));
 reflected=mix(vec3(.32,.46,.51),reflected,valid);
 outgoingLight=mix(outgoingLight,reflected*vec3(.8,.95,1.),.22+.66*fresnel)+reflectedLight.directSpecular*.48;
 outgoingLight=mix(outgoingLight,vec3(.82,.98,1.),min(.92,foam));
 #include <opaque_fragment>`,
      );
};
const waterPlane = new T.PlaneGeometry(tileSize, tileSize).rotateX(-pi / 2);
function boulder(detail) {
  const geo = new T.DodecahedronGeometry(1, detail),
    p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const edge = 0.97 + 0.07 * sin(7 * x + 5 * y) * cos(5 * z - 3 * x) + 0.039 * sin(11 * z + 8 * y);
    p.setXYZ(i, x * edge, min(0.84 + 0.104 * x - 0.07 * z, y * edge), z * edge);
  }
  geo.computeVertexNormals();
  return geo;
}
const rocks = [boulder(4), boulder(1)];
const rockMat = new T.MeshStandardMaterial({ color: 0x88847e, roughness: 0.84 });
rockMat.onBeforeCompile = (shader) => {
  shader.uniforms.mineral = { value: grit };
  shader.uniforms.stain = { value: soil };
  shader.vertexShader =
    'varying vec3 vStone;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
    #include <begin_vertex>
    vStone=(instanceMatrix*vec4(position,1.)).xyz;`,
    );
  shader.fragmentShader =
    'varying vec3 vStone; uniform sampler2D mineral,stain;\n' +
    shader.fragmentShader
      .replace(
        '#include <color_fragment>',
        `
    #include <color_fragment>
    vec3 weights=abs(normalize(cross(dFdx(vStone),dFdy(vStone))));
    weights=pow(weights,vec3(4.));
    weights/=dot(weights,vec3(1.));
    vec2 uvStone=vStone.xy+vec2(.47,.69)*vStone.z;
    vec3 grains=texture2D(mineral,vStone.xy*.49).rgb*weights.z
               +texture2D(mineral,vStone.xz*.49).rgb*weights.y
               +texture2D(mineral,vStone.yz*.49).rgb*weights.x;
    float mottle=texture2D(stain,vStone.zy*.22+vStone.x*.11).r;
    float strata=texture2D(stain,uvStone*vec2(.11,.28)).r;
    float vein=texture2D(mineral,uvStone*vec2(.11,.35)+strata*.24).r;
    float bands=smoothstep(.45,.61,vein);
    diffuseColor.rgb*=mix(vec3(.72,.68,.60),vec3(1.13,1.09,1.01),bands);
    diffuseColor.rgb*=clamp(.39+1.17*mottle+1.03*strata+.89*(grains.r-.5),.38,1.56);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `
      normal=normalize(normal+mat3(viewMatrix)*vec3(grains.rg-.5,vein-.5)*.69);`,
      );
  distanceTextures(shader);
};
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
  const cliff = chapter === 2 && abs(cx) <= 200 && cz <= -100 && cz >= -300;
  const steps = cliff ? (level === 0 ? 100 : 50) : [50, 25, 10][level],
    marks = impactTiles.get(tileKey(tileIndex(cx), tileIndex(cz))),
    xs = terrainAxis(cx, steps, marks, 'x', level),
    zs = terrainAxis(cz, steps, marks, 'z', level),
    stride = xs.length,
    rows = zs.length;
  const coords = [],
    colors = [],
    uv = [],
    faces = [],
    cuts = [];
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < stride; i++) {
      const x = xs[i],
        z = zs[j],
        cut = marks ? craterAt(x, z, marks) : 0;
      // The permanent summit replaces the inner terrain grid.
      const y = (chapter === 1 && hypot(x, z) < peakLimit ? 5 : terrainHeight(x, z)) + cut,
        road = roadDistance(x, z);
      cuts.push(cut);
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
  for (let i = 0; i < stride - 1; i++) rim.push(i);
  for (let i = 0; i < rows - 1; i++) rim.push(stride - 1 + i * stride);
  for (let i = 0; i < stride - 1; i++) rim.push(stride * rows - 1 - i);
  for (let i = 0; i < rows - 1; i++) rim.push((rows - 1 - i) * stride);
  const low = coords.length / 3;
  for (const [i, k] of rim.entries()) {
    coords.push(coords[k * 3], coords[k * 3 + 1] - 4, coords[k * 3 + 2]);
    colors.push(...colors.slice(3 * k, 3 * k + 3));
    uv.push(uv[2 * k], uv[2 * k + 1]);
    cuts.push(cuts[k]);
    const next = (i + 1) % rim.length;
    faces.push(k, rim[next], low + i, rim[next], low + next, low + i);
  }
  const geo = new T.BufferGeometry();
  geo.setIndex(faces.slice(0, landFaceCount));
  for (const [key, data, size] of [
    ['position', coords, 3],
    ['color', colors, 3],
    ['uv', uv, 2],
    ['cut', cuts, 1],
  ])
    geo.setAttribute(key, new T.Float32BufferAttribute(data, size));
  geo.computeVertexNormals();
  // Derive edge normals from the same height function at every LOD. The vertical
  // seam skirts must never participate in the shading of the ground above them.
  for (const [i, k] of rim.entries()) {
    const x = coords[k * 3],
      z = coords[k * 3 + 2];
    const n = new V(
      surfaceHeight(x - 0.25, z) - surfaceHeight(x + 0.25, z),
      0.5,
      surfaceHeight(x, z - 0.25) - surfaceHeight(x, z + 0.25),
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
  return mesh;
}
// Clumps use bent, tapered leaves with darker roots. A tile's random
// sequence is independent of the clump mesh and of combat effects.
function tuftGeometry() {
  const roll = sequence(49, 52),
    p = [],
    tints = [];
  for (let i = 0; i < 32; i++) {
    const angle = roll(0, 2 * pi),
      radius = roll(0.02, 0.42),
      x = radius * cos(angle),
      z = radius * sin(angle);
    const h = roll(0.29, 0.92) * (1 - radius * 0.78),
      width = roll(0.007, 0.016),
      lean = roll(0.047, 0.23);
    const tip = new T.Color(roll() > 0.78 ? 0xcfb559 : 0x94a345);
    function add(t, side) {
      const w = width * side * (1 - 0.73 * t);
      p.push(
        x + cos(angle) * t * t * lean - sin(angle) * w,
        h * t,
        z + sin(angle) * t * t * lean + cos(angle) * w,
      );
      const shade = 0.16 + 0.92 * t;
      tints.push(tip.r * shade, tip.g * shade, tip.b * shade);
    }
    add(0, -1);
    add(0, 1);
    add(0.58, -1);
    add(0.58, -1);
    add(0, 1);
    add(0.58, 1);
    add(0.58, -1);
    add(0.58, 1);
    add(1, 0);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(tints, 3));
  geo.computeVertexNormals();
  return geo;
}
const tuft = tuftGeometry(),
  meadow = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
meadow.onBeforeCompile = (s) => {
  s.uniforms.wind = waterTime;
  s.uniforms.lensScale = lensScale;
  s.vertexShader =
    'uniform float wind,lensScale;\n' +
    s.vertexShader.replace(
      '#include <begin_vertex>',
      `
    #include <begin_vertex>
    vec3 base=instanceMatrix[3].xyz;
    transformed.x+=position.y*position.y*.13*sin(wind*2.3+base.z*.41+base.x*.82);
    float end=28.+30.*fract(dot(base.xz,vec2(.738,.963)));
    transformed*=1.-smoothstep(end-9.,end,distance(cameraPosition,base)/lensScale);`,
    );
  s.fragmentShader = s.fragmentShader.replace(
    '#include <normal_fragment_begin>',
    `
    #include <normal_fragment_begin>
    normal=normalize(mat3(viewMatrix)*vec3(0.,1.,0.)+.36*normal);`,
  );
};
function loadTile(ix, iz, level) {
  const cx = ix * tileSize,
    cz = iz * tileSize,
    houses = [];
  const g = new T.Group(),
    land = terrainMesh(cx, cz, level);
  const bindings = [...treesIn(ix, iz)];
  g.userData.sprays = [];
  g.add(land);
  if (
    (!campaign && abs(cz) <= 100) ||
    (chapter === 2 &&
      iceLakes.some(([x, z, w, l]) => abs(cx - x) < 50 + w * 1.6 && abs(cz - z) < 50 + l * 1.6))
  ) {
    const surface = new T.Mesh(waterPlane, water);
    surface.position.set(cx, waterY, cz);
    surface.receiveShadow = true;
    // The water plane runs under the banks. Draw the ground first so
    // invisible water fragments fail the depth test before sampling waves.
    surface.renderOrder = 2;
    g.add(surface);
  }
  if (!campaign && iz === 0)
    for (const x of bridgeXs)
      if (tileIndex(x) === ix) {
        const bridge = (bridgeAsset ??= bridgeModel()).clone();
        bridge.position.x = x;
        g.add(bridge, fences.get(x).mesh);
        for (const end of [-1, 1]) {
          const approach = (approachAsset ??= approachModel()).clone();
          approach.position.set(x, 1.5, 0);
          approach.rotation.y = end === 1 ? 0 : pi;
          g.add(approach);
        }
      }
  const shades = [],
    stones = [],
    ice = [];
  const shore = !campaign && shoreStones.get(tileKey(ix, iz));
  let shoreBatches = null;
  if (shore) {
    const near = detailBatch(g, rocks[0], rockMat, shore.length);
    const far = detailBatch(g, rocks[1], rockMat, shore.length);
    near.castShadow = !level;
    shoreBatches = { near, far, list: shore };
  }
  for (const o of nearby(cx, cz)) {
    const { x, z, r, kind } = o,
      y = terrainHeight(x, z);
    if (kind === 'rock') {
      if (chapter === 3) {
        const rock = o.collider;
        rock.binding = { index: stones.length, shade: !level ? shades.length : -1 };
        bindings.push(rock);
      }
      (o.ice ? ice : stones).push([o.matrix]);
    } else {
      const root = group(g, x, y - 0.84, z);
      root.rotation.y = o.angle;
      o.collider.binding = { root, level };
      bindings.push(o.collider);
      houses.push(o.collider);
      syncHouse(o.collider);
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
  const stoneBatch = batch(g, rocks[level === 2 ? 1 : 0], rockMat, stones, !level);
  if (ice.length) batch(g, rocks[level === 2 ? 1 : 0], iceMaterial, ice, !level);
  renderForest(g, ix, iz, level, shades);
  const shadeBatch = batch(g, shadePlane, shadeMat, shades, false);
  if (chapter === 3)
    for (const rock of bindings)
      if (rock.kind === 'rock') {
        const b = rock.binding;
        Object.assign(b, { stoneBatch, shadeBatch, shadow: shades[b.shade]?.[0] });
        if (rock.down) syncCrushedRock(rock);
      }
  const cells = [];
  for (let dx = -40; dx <= 40; dx += grassCellSize)
    for (let dz = -40; dz <= 40; dz += grassCellSize) {
      const x = cx + dx,
        z = cz + dz;
      cells.push({ x, z, y: terrainHeight(x, z) });
    }
  let baseGeometry = land.geometry;
  let fineGeometry = null;
  function invalidateFine() {
    fineGeometry?.dispose();
    fineGeometry = null;
  }
  scene.add(g);
  return {
    level,
    group: g,
    cx,
    cz,
    cy: terrainHeight(cx, cz),
    cells,
    houses,
    shore: shoreBatches,
    land,
    focusTerrain(high) {
      if (!level) return;
      if (high) fineGeometry ??= terrainMesh(cx, cz, 0).geometry;
      land.geometry = high ? fineGeometry : baseGeometry;
    },
    refreshLand() {
      baseGeometry.dispose();
      invalidateFine();
      baseGeometry = land.geometry = terrainMesh(cx, cz, level).geometry;
      lastWoodX = Infinity;
    },
    sprays: g.userData.sprays,
    dispose() {
      scene.remove(g);
      for (const o of bindings) o.binding = null;
      baseGeometry.dispose();
      invalidateFine();
      for (const mesh of [...g.children]) if (mesh.userData.persistent) g.remove(mesh);
      g.traverse((o) => {
        if (o.isInstancedMesh && !o.userData.persistent) o.dispose();
      });
    },
  };
}
// Grass is deterministic per 20 m square. Only create the squares the
// current lens can resolve. Keep them until their parent tile streams out.
const grassCellSize = 20,
  clumpsPerCell = 224;
function growGrass(x, z) {
  if (chapter === 2) return [];
  const roll = sequence(x, z),
    list = [];
  for (let i = 0; i < clumpsPerCell; i++) {
    const px = x + roll(-10, 10),
      pz = z + roll(-10, 10);
    if (
      (campaign ? chapter === 1 && hypot(px, pz) < 133 : abs(pz - river(px)) < 21) ||
      abs(roadDistance(px, pz)) < roll(3.9, 5.6)
    )
      continue;
    const h = roll(0.28, 0.94),
      light = roll(0.39, 0.91);
    place(
      list,
      px,
      terrainHeight(px, pz) - 0.055,
      pz,
      h * 2,
      h,
      roll(0, pi),
      new T.Color(light * 0.8, light, light * 0.81),
    );
  }
  return list;
}
function detailBatch(parent, geo, material, capacity) {
  const mesh = new T.InstancedMesh(geo, material, capacity);
  mesh.count = 0;
  mesh.visible = false;
  mesh.frustumCulled = false; // individual instances have already passed the lens test
  mesh.receiveShadow = true;
  mesh.layers.set(1);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  parent.add(mesh);
  return mesh;
}
function finishBatch(mesh, count) {
  mesh.count = count;
  mesh.visible = count > 0;
  if (count) {
    // Only the compacted prefix is drawn. Avoid uploading the whole tile
    // when a narrow sight shows a handful of grass clumps.
    for (const attribute of [mesh.instanceMatrix, mesh.instanceColor]) {
      if (!attribute) continue;
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, count * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  }
}
const detailFrustum = new T.Frustum(),
  viewProjection = new T.Matrix4(),
  candidateSphere = new T.Sphere();
function visibleDetail(x, y, z, radius) {
  candidateSphere.center.set(x, y, z);
  candidateSphere.radius = radius;
  return detailFrustum.intersectsSphere(candidateSphere);
}
function fillGrass(tile, position, zoom) {
  let n = 0;
  const radius = 58 * zoom + 4;
  for (const cell of tile.cells) {
    const { x, z } = cell;
    if (hypot(x - position.x, z - position.z) > radius + 15 || !visibleDetail(x, cell.y, z, 20)) continue;
    cell.list ??= growGrass(x, z);
    for (const [matrix, color] of cell.list) {
      const m = matrix.elements,
        px = m[12],
        pz = m[14];
      const dx = px - position.x,
        dz = pz - position.z;
      // Stable, staggered disappearances, with a scale fade in the vertex shader.
      const hash = px * 0.738 + pz * 0.963;
      const end = (28 + 30 * (hash - Math.floor(hash))) * zoom + 4;
      if (dx * dx + dz * dz > end * end || !visibleDetail(px, m[13], pz, 3)) continue;
      if (impactTiles.size && abs(craterAt(px, pz)) > 0.015) continue;
      const mesh = (tile.blades ??= detailBatch(
        tile.group,
        tuft,
        meadow,
        tile.cells.length * clumpsPerCell,
      ));
      mesh.setMatrixAt(n, matrix);
      mesh.setColorAt(n++, color);
    }
  }
  if (tile.blades) finishBatch(tile.blades, n);
}
function fillBranches(tile, position, zoom) {
  for (const batch of tile.sprays) {
    const { list, radius, geometry, material } = batch;
    const range = radius * zoom + 4;
    let n = 0;
    for (const [matrix, color, tree] of list) {
      const { x, y, z, height } = tree;
      if ((position.x - x) ** 2 + (position.z - z) ** 2 > range * range) continue;
      if (!visibleDetail(x, y + height * 0.5, z, height * (tree.down ? 1.55 : 0.72) + 3)) continue;
      const mesh = (batch.mesh ??= detailBatch(tile.group, geometry, material, list.length));
      mesh.setMatrixAt(n, matrix);
      mesh.setColorAt(n++, color);
    }
    if (batch.mesh) finishBatch(batch.mesh, n);
  }
}
function updateStructures(tile, position, zoom) {
  for (const house of tile.houses) {
    const b = house.binding;
    const gap = hypot(house.x - position.x, house.z - position.z);
    const visible = visibleDetail(house.x, house.h - 3, house.z, 14);
    const level = gap < 48 || (visible && gap / zoom < (b.level ? 78 : 92)) ? 0 : 1;
    if (b.level !== level) {
      b.level = level;
      if (!house.stage) syncHouse(house);
    }
  }
  if (!tile.shore) return;
  let fine = 0,
    low = 0;
  const { near, far, list } = tile.shore;
  for (const [matrix] of list) {
    const m = matrix.elements;
    const d = hypot(m[12] - position.x, m[14] - position.z);
    if (d > 44 && !visibleDetail(m[12], m[13], m[14], 4)) continue;
    if (d / zoom < 50) near.setMatrixAt(fine++, matrix);
    else far.setMatrixAt(low++, matrix);
  }
  finishBatch(near, fine);
  finishBatch(far, low);
}
const tiles = new Map();
let lastWoodX = Infinity,
  lastWoodZ = Infinity,
  lastWoodY = Infinity,
  lastZoom = 0,
  lastAspect = 0;
const lastView = new T.Quaternion();
function updateForest(position) {
  const zoom = lensScale.value;
  const y = position.y ?? camera.position.y;
  // Padding covers small head movements. A lens change invalidates the
  // selection even when a stationary player only turns the camera.
  if (
    hypot(position.x - lastWoodX, position.z - lastWoodZ, y - lastWoodY) < 2 &&
    lastZoom === zoom &&
    lastAspect === camera.aspect &&
    lastView.angleTo(camera.quaternion) < 0.025 / zoom
  )
    return;
  lastWoodX = position.x;
  lastWoodY = y;
  lastWoodZ = position.z;
  lastZoom = zoom;
  lastAspect = camera.aspect;
  lastView.copy(camera.quaternion);
  camera.updateMatrixWorld();
  const view = renderLens();
  detailFrustum.setFromProjectionMatrix(
    viewProjection.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse),
  );
  for (const tile of tiles.values()) {
    updateStructures(tile, position, zoom);
    tile.focusTerrain(
      zoom > 1.1 &&
        visibleDetail(tile.cx, tile.cy, tile.cz, 82) &&
        hypot(tile.cx - position.x, tile.cz - position.z) < zoom * 70 + 55,
    );
    if (
      hypot(tile.cx - position.x, tile.cz - position.z) > 80 * zoom + 78 ||
      !visibleDetail(tile.cx, tile.cy, tile.cz, 91)
    ) {
      if (tile.blades) finishBatch(tile.blades, 0);
      for (const b of tile.sprays) if (b.mesh) finishBatch(b.mesh, 0);
      continue;
    }
    fillBranches(tile, position, zoom);
    fillGrass(tile, position, zoom);
  }
}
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
    // Keep the platform under its landmarks when it lies just beyond the streamed area.
    if (chapter === 2 && hypot(p.x, p.z + 210) < 600) {
      for (let x = -3; x <= 3; x++)
        for (let z = -5; z <= -1; z++) {
          if (z >= -2 && abs(x) > 1) continue;
          const key = tileKey(x, z);
          if (wanted.has(key)) continue;
          wanted.add(key);
          if (!tiles.has(key)) queue.push({ key, x, z, level: 2, d: 5 });
        }
    }
    for (const [key, tile] of tiles)
      if (!wanted.has(key)) {
        tile.dispose();
        tiles.delete(key);
      }
  }
  // Re-rank pending tiles after a turn, even while staying in the same tile.
  // Physics uses the world records and never waits for this queue.
  if (queue.length) {
    const view = renderLens();
    detailFrustum.setFromProjectionMatrix(
      viewProjection.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse),
    );
    for (const item of queue) {
      const x = item.x * tileSize,
        z = item.z * tileSize;
      item.urgent = item.d <= 1 || visibleDetail(x, terrainHeight(x, z), z, 86);
    }
    queue.sort((a, b) => Number(b.urgent) - Number(a.urgent) || a.d - b.d);
  }
  // Fill gaps in the visible landscape immediately. Upgrades to existing
  // tiles and loading behind the player can be spread over multiple frames.
  const budget = max(3, queue.filter((item) => item.urgent && !tiles.has(item.key)).length);
  lastTile = center;
  for (let i = 0; i < budget && queue.length; i++) {
    const { key, x, z, level } = queue.shift();
    tiles.get(key)?.dispose();
    tiles.set(key, loadTile(x, z, level));
    lastWoodX = Infinity;
  }
}

// A shared grid supplies a route to the player's vicinity for distant AI.
// Build this after collision.js has registered the static world.
const navStep = 5,
  halfGrid = extent / navStep,
  navN = halfGrid * 2 + 1,
  cells = navN * navN,
  solid = new Uint8Array(cells),
  cost = new Int32Array(cells);
const pathQueue = new Int32Array(cells);
const navIndex = (x) => clamp(Math.round(x / navStep) + halfGrid, 0, navN - 1);
const cellAt = (x, z) => navIndex(x) + navN * navIndex(z);
const cellX = (i) => ((i % navN) - halfGrid) * navStep,
  cellZ = (i) => (Math.floor(i / navN) - halfGrid) * navStep;
function initializeRoutes() {
  for (let i = 0; i < cells; i++) solid[i] = Number(terrainBlocked(cellX(i), cellZ(i), 3.95));
}
const directions = [1, -1, navN, -navN];
let navGoal = -1;
function routesTo(p) {
  let goal = cellAt(p.x, p.z);
  if (solid[goal]) {
    let closest = Infinity;
    for (let i = -3; i <= 3; i++)
      for (let j = -3; j <= 3; j++) {
        const at = cellAt(p.x + i * navStep, p.z + j * navStep);
        const d = hypot(cellX(at) - p.x, cellZ(at) - p.z);
        if (!solid[at] && d < closest) {
          closest = d;
          goal = at;
        }
      }
  }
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
  for (let dz = -4; dz <= 4; dz++)
    for (let dx = -4; dx <= 4; dx++) {
      const i = center + dx + dz * navN;
      if (i < 0 || i >= cells || cost[i] < 0) continue;
      const x = cellX(i),
        z = cellZ(i),
        gap = hypot(x - u.x, z - u.z);
      if (gap < 3 || gap > 24) continue;
      const score = cost[i] * navStep + gap * 0.48 + hypot(x - p.x, z - p.z) * 0.12;
      if (score >= best) continue;
      let pass = true;
      const steps = Math.ceil(gap / 1.6);
      for (let t = 1; t <= steps; t++) {
        if (
          terrainBlocked(
            u.x + ((x - u.x) * t) / steps,
            u.z + ((z - u.z) * t) / steps,
            min(3.68, 2.11 + t * 0.47),
          )
        ) {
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
function terrainBlocked(x, z, radius = 2.35) {
  if (hypot(gradeAt(x, z, 1, 0), gradeAt(x, z, 0, 1)) > maxGrade) return true;
  if (max(abs(x), abs(z)) > extent - radius) return true;
  return nearbySolids(x, z, radius, (o) => {
    const dx = x - o.x,
      dz = z - o.z;
    if (o.kind === 'rock' && o.rise <= clearance) return false;
    if (!o.w) return dx * dx + dz * dz < (o.r + radius) ** 2;
    return abs(dx * o.c + dz * o.s) < o.w + radius && abs(dz * o.c - dx * o.s) < o.l + radius;
  });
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
      if (chapter === 2) {
        c.fillStyle =
          h <= waterY ? '#207896' : h < 1 ? '#80bdcb' : 'hsl(201,26%,' + clamp(light + 19, 32, 83) + '%)';
      } else if (chapter === 1 && hypot(a, b) < 158) {
        const v = clamp(50 - 0.28 * h + (h - terrainHeight(a - 5, b - 5)) * 2, 13, 62);
        c.fillStyle = 'hsl(25,19%,' + v + '%)';
      } else c.fillStyle = 'hsl(' + (85 + woods * 58 - h) + ',20%,' + light + '%)';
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
  if (chapter === 2) glacierAtlas(c);
  else if (chapter === 3) titanMap(c, stroke);
  else if (campaign) chapterMap(c);
  else {
    stroke((x) => [x, river(x)], '#76bfcd', 42);
    stroke((x) => [x, river(x)], '#347f99', 34);
    for (let z = -750; z <= 750; z += 300) stroke((x) => [x, z + sideBend(x)], '#d5c298', 7);
    for (const x of bridgeXs) stroke((z) => [x + roadBend(z), z], '#dfcda3', 8);
  }
  for (const o of obstacles)
    if (o.kind !== 'rock') {
      c.fillStyle = '#1b2827';
      c.fillRect(o.x - 6, o.z - 5, 12, 10);
    }
  if (!campaign)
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
let reliefMap;
