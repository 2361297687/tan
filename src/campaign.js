'use strict';
// Chapter one uses the same world coordinates as the valley, with its own scenery index.
let chapter = 0,
  campaign = false;
const peakLimit = 110,
  alertRadius = 120;
const chapterTypes = [
  { name: '疾影', variant: 3, speed: 8.6, damage: 8, shotSpeed: 90 },
  { name: '铁壁', variant: 4, speed: 2.7, damage: 23, shotSpeed: 46 },
  { name: '赤卫', variant: 5, speed: 5.3, damage: 14, shotSpeed: 64 },
];
const chapterStarts = [[0, 355, 0]];
for (let i = 0; i < 12; i++) {
  const angle = (i * pi) / 6 + 0.155,
    radius = [209, 248, 193, 227][i % 4];
  chapterStarts.push([Math.round(radius * sin(angle)), Math.round(radius * cos(angle)), pi - angle]);
}
const outposts = [
  ['南麓镇', 80, 320],
  ['落日村', -215, 228],
  ['西林场', -317, -54],
  ['北风坡', -124, -284],
  ['灰岩村', 196, -260],
  ['东哨站', 292, 103],
  ['松原', -520, 550],
  ['牧草地', 476, -566],
];

function plainHeight(x, z) {
  const r = hypot(x, z);
  const plain =
    2.8 + 0.7 * sin(x * 0.015 + z * 0.008) + 0.55 * cos(z * 0.029) + 0.24 * cos(x * 0.079 - z * 0.06);
  if (r >= 185) return plain;
  const lower = plain + 12 * smooth(0, 1, (185 - r) / 81);
  if (r >= peakLimit) return lower;
  const a = atan2(x, z),
    t = clamp((peakLimit - r) / 88, 0, 1);
  const ridge =
    6.3 * sin(a * 9 + t * 3) +
    4.6 * sin(a * 17 - t * 5) +
    3 * cos(31 * a + r * 0.05) +
    1.8 * sin(57 * a + r * 0.17);
  const noise = 1.4 * sin(x * 0.92 + sin(z)) * cos(z * 0.7) + 0.65 * cos(x * 2 - z * 1.6);
  return (
    lower +
    90 * Math.pow(t, 1.32) +
    (ridge * (1 - 0.53 * smooth(0.73, 1, t)) + noise) * smooth(0, 0.38, t) * smooth(10, 21, r) -
    22 * smooth(0, 1, (22 - r) / 10)
  );
}
function roadRadius(a) {
  return 220 + 10 * sin(5 * a) + 6 * cos(8 * a);
}
function ringRoad(x, z) {
  const r = hypot(x, z);
  if (r < 160) return 30;
  const a = atan2(x, z);
  const belt = abs(r - roadRadius(a));
  return r < 210 ? belt : min(belt, abs(x), abs(z));
}
function chapterScenery() {
  for (const [, x, z] of villages) {
    const roll = sequence(x, z);
    for (let k = -2; k <= 2; k++)
      for (const side of [-1, 1]) {
        const px = x + side * roll(13, 23),
          pz = z + k * 19 + roll(-3, 3);
        if (ringRoad(px, pz) < 12 || hypot(px, pz) < 178) continue;
        addObject(px, pz, 6.15, 7, (side * pi) / 2 + roll(-0.25, 0.25), roll() < 0.45 ? 'slate' : 'red');
      }
  }
  const roll = sequence(80, 48);
  for (let i = 0; i < 660; i++) {
    const x = roll(-extent, extent),
      z = roll(-extent, extent),
      r = roll(1, 3.2);
    if (
      hypot(x, z) < 135 ||
      ringRoad(x, z) < 10 ||
      obstacles.some((o) => hypot(x - o.x, z - o.z) < o.r + r + 2)
    )
      continue;
    addObject(x, z, r, r * 0.86, roll(0, pi), 'rock');
  }
}
function chapterMap(c) {
  c.strokeStyle = '#d5be90';
  c.lineWidth = 8;
  c.beginPath();
  for (let i = 0; i <= 256; i++) {
    const a = (i * pi) / 128,
      r = roadRadius(a);
    c.lineTo(r * sin(a), r * cos(a));
  }
  for (let i = 0; i < 4; i++) {
    const a = (i * pi) / 2;
    c.moveTo(210 * sin(a), 210 * cos(a));
    c.lineTo(extent * sin(a), extent * cos(a));
  }
  c.stroke();
  for (const r of [peakLimit, 80, 56, 24]) {
    c.beginPath();
    c.arc(0, 0, r, 0, 2 * pi);
    c.strokeStyle = r === peakLimit ? '#f9b077' : '#ffcea084';
    c.lineWidth = 3;
    c.stroke();
    if (r === 24) {
      c.fillStyle = '#ef6735';
      c.fill();
    }
  }
}

// The central cone has a permanent high-detail mesh independent of streamed ground LOD.
// Sampling the same height field keeps the skyline, projectiles and camera in agreement.
function makeSummit() {
  const g = group(scene),
    vertices = [],
    colors = [],
    uv = [],
    faces = [];
  const n = 320;
  for (let j = 0; j <= 116; j++)
    for (let i = 0; i <= n; i++) {
      const a = (i * 2 * pi) / n,
        x = j * sin(a),
        z = j * cos(a),
        y = plainHeight(x, z);
      vertices.push(x, y + 0.18 - 1.5 * smooth(110, 116, j), z);
      const k = j * (n + 1) + i;
      if (i && j) faces.push(k - n - 2, k - 1, k - n - 1, k - 1, k, k - n - 1);
      uv.push(x * 0.055, z * 0.055);
      const shade = 0.76 + 0.18 * sin(13 * a + j * 0.064) + 0.18 * cos(22 * a + j * 0.1);
      colors.push(shade * 0.83, shade * 0.78, shade * 0.75);
    }
  const geo = new T.BufferGeometry();
  geo.setIndex(faces);
  for (const [id, list, size] of [
    ['position', vertices, 3],
    ['color', colors, 3],
    ['uv', uv, 2],
  ])
    geo.setAttribute(id, new T.Float32BufferAttribute(list, size));
  geo.computeVertexNormals();
  const mat = new T.MeshStandardMaterial({
    map: soil,
    vertexColors: true,
    roughness: 0.94,
    fog: true,
    side: T.DoubleSide,
  });
  mat.onBeforeCompile = (s) => {
    s.uniforms.gritMap = { value: grit };
    s.fragmentShader =
      'uniform sampler2D gritMap;\n' +
      s.fragmentShader
        .replace(
          '#include <opaque_fragment>',
          `
      vec2 p=vMapUv/.055;
      vec2 chips=texture2D(gritMap,p*.095).rg;
      float r=length(p);
      float a=atan(p.x,p.y);
      float fracture=abs(sin(a*7.+.35*sin(3.*a+r*.22)+.11*cos(r*.69)+.26*(chips.r-.5)));
      float molten=(1.-smoothstep(.012,.12,fracture))*(1.-smoothstep(26.,61.+17.*sin(a*3.),r));
      molten=max(molten,1.-smoothstep(20.,23.2,r+chips.g*1.5));
      outgoingLight=outgoingLight*(.44+chips.g*.81)+vec3(3.4,.42,.025)*molten*(.6+chips.r);
      #include <opaque_fragment>
    `,
        )
        .replace(
          '#include <fog_fragment>',
          `
      // Ease into the ground fog at the foot. High ridges remain visible over the plain.
      float haze=mix(.00148,fogDensity,smoothstep(65.,113.,r))*vFogDepth;
      gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,1.-exp(-haze*haze));
    `,
        );
  };
  g.add(new T.Mesh(geo, mat));
  const plume = [];
  for (let i = 0; i < 23; i++) {
    const m = new T.SpriteMaterial({
      map: cloudMap,
      transparent: true,
      depthWrite: false,
      fog: false,
      color: 0x504947,
    });
    const sprite = new T.Sprite(m);
    g.add(sprite);
    plume.push({ sprite, state: billow(m, false) });
  }
  return {
    g,
    animate(time) {
      for (const [i, { sprite, state }] of plume.entries()) {
        const t = (i / plume.length + time * 0.035) % 1,
          width = 24 + 100 * t;
        sprite.position.set(115 * t * t + 5 * sin(i * 3 + t * 8), 99 + 84 * t, 7 * sin(19 * i + t * 7));
        sprite.scale.setScalar(width);
        state.z = t;
        state.w = 0.8 * (1 - smooth(0, 0.23, t));
        sprite.material.rotation = i * 2.37 + t;
        sprite.material.opacity = 0.83 * (1 - smooth(0.48, 1, t)) * smooth(0, 0.05, t);
      }
    },
  };
}

let summit;
function unloadMap() {
  for (const tile of tiles.values()) tile.dispose();
  tiles.clear();
  queue = [];
  lastTile = '';
  lastWoodX = Infinity;
  obstacles.length = 0;
  objectsByTile.clear();
  woodland.clear();
  blocks.clear();
  shoreStones.clear();
  for (const { mesh } of fences.values()) mesh.dispose();
  fences.clear();
  if (summit) {
    scene.remove(summit.g);
    summit.g.traverse((o) => {
      if (o.isMesh) o.geometry.dispose();
      o.material?.dispose();
    });
    summit = null;
  }
  if (chapter === 2) disposeGlacier();
  if (chapter === 3) disposeTitan();
  chapter = 0;
  reliefMap = villages = null;
  campaign = false;
}
function switchMap(level) {
  level = Number(level);
  // Restarts reuse the current map. Returning to the lobby leaves no active map.
  if (reliefMap && chapter === level) return;
  if (villages) unloadMap();
  chapter = level;
  campaign = chapter !== 0;
  villages = campaign ? outposts : valleyVillages;
  if (chapter === 3) {
    titanScenery();
  } else if (chapter === 2) {
    villages = iceVillages;
    glacierScenery();
  } else if (campaign) {
    chapterScenery();
    summit = makeSummit();
  } else {
    valleyScenery();
    indexShore();
    indexBridges();
  }
  indexLandObjects();
  reliefMap = atlasBase();
  camera.far = campaign ? 1900 : 620;
  sky.scale.setScalar(campaign ? 3.6 : 1);
  scene.fog.density = chapter === 2 ? 0.00235 : campaign ? 0.0038 : 0.0059;
  scene.fog.color.setHex(chapter === 2 ? 0xc1d9e7 : 0xb1bfca);
  sun.color.setHex(chapter === 2 ? 0xfff1d8 : 0xffe0a7);
  terrainStyle.value = chapter === 3 ? 0 : chapter;
  $('mapTitle').textContent = $('area').textContent = ['松岭山谷', '赤峰平原', '霜脊冰原', '风鸣平原'][
    chapter
  ];
  $('legend').textContent = ['▰ 桥梁', '◎ 火山坡面', '★ 基地　● 巨炮', '◆ 镇岳　◎ 警戒范围'][chapter];
  $('menuTitle').textContent = $('loadingTitle').textContent;
}
