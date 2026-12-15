'use strict';
// The southern edge curves north at the centre. Beyond the northern rim the
// same height field fans out into a broad ramp. Coordinates increase south.
const iceStarts = [
  [0, 124, 0],
  [-48, -46, 2.8],
  [170, -142, -2.4],
  [-232, -272, 2.35],
  [229, -265, -2.3],
  [-173, -158, 2.4],
  [53, -61, -2.85],
];
const iceVillages = [
  ['南风哨', -72, 89],
  ['风雪镇', 106, 109],
  ['西岸站', -231, -84],
  ['北麓营地', -98, -563],
  ['东冰隘', 287, -216],
  ['冷杉林', -535, 469],
  ['冻土村', 442, 480],
];
let snowfield;
const iceLakes = [
  [-114, -2, 37, 24],
  [134, 9, 46, 30],
  [-332, -390, 50, 34],
];
function iceFront(x) {
  return -147 + 0.0041 * x * x + 2.6 * sin(0.19 * x) + 1.52 * sin(0.53 * x) + 0.87 * cos(1.31 * x);
}
function iceRim(x, z) {
  return z < -224 ? 104 - hypot(x, z + 224) : min(iceFront(x) - z, 104 - abs(x));
}
function rampSpan(z) {
  return 10 + clamp((-224 - z) * 1.4, 0, 195);
}
function steepIce(x, z, r) {
  if (z < -310 || z > -78 || abs(x) > 245) return false;
  const rim = iceRim(x, z);
  return rim < 4 + r && rim > -rampSpan(z) - r;
}
function iceWall(x, z) {
  const side = iceRim(x, z) > 0 ? 1 : -1;
  const dx = iceRim(x + 0.3, z) - iceRim(x - 0.3, z),
    dz = iceRim(x, z + 0.3) - iceRim(x, z - 0.3);
  const k = side / max(0.001, hypot(dx, dz));
  return { kind: 'slope', nx: dx * k, nz: dz * k, depth: 0.1 };
}
function iceRoad(x, z) {
  const track = 8 * sin(z * 0.031);
  if (z > -80) return min(abs(x - track), abs(z - 64 - 6 * sin(x * 0.04)), abs(abs(x) - 198));
  if (z < -230) return min(abs(x), abs(hypot(x, z + 225) - 324));
  return min(abs(abs(x) - 198), abs(x) + max(0, z + 173));
}
function glacierHeight(x, z) {
  const flat =
    2.7 + 0.77 * sin(x * 0.029 + z * 0.01) + 0.54 * cos(0.04 * z) + 0.18 * sin(x * 0.089 - z * 0.08);
  if (z < -73 && z > -540 && abs(x) < 320) {
    const t = smooth(-rampSpan(z), 4, iceRim(x, z));
    if (t > 0)
      return (
        flat + (42 - flat) * t + t * (1 - t) * sin(x * 1.35 + z * 0.46) * 4.4 * smooth(-300, -220, z)
      );
  }
  for (const [cx, cz, w, l] of iceLakes) {
    if (abs(x - cx) > w * 2 || abs(z - cz) > l * 2) continue;
    const d = hypot((x - cx) / w, (z - cz) / l) + 0.07 * sin(0.18 * x) * cos(0.15 * z);
    if (d < 1.85) return -1.8 + 1.9 * smooth(0.48, 1.11, d) + (flat - 0.1) * smooth(1.33, 1.85, d);
  }
  return flat;
}
function glacierForest(x, z) {
  if ((abs(x) < 320 && z > -555 && z < 158) || glacierHeight(x, z) < 1.6) return 0;
  return clamp(0.28 + 0.19 * cos(0.028 * z) + 0.16 * sin(0.022 * x), 0.04, 0.58);
}
function glacierScenery() {
  const roll = sequence(123, 41);
  function clear(x, z, r) {
    return (
      glacierHeight(x, z) > 1.5 &&
      glacierHeight(x, z) < 6 &&
      iceStarts.every(([a, b]) => hypot(a - x, b - z) > r + 11) &&
      obstacles.every((o) => hypot(o.x - x, o.z - z) > o.r + r + 4)
    );
  }
  for (const [, x, z] of iceVillages) {
    for (const side of [-1, 1])
      for (let i = -2; i <= 2; i++) {
        const a = x + i * 19 + roll(-2, 2),
          b = z + side * 15 + roll(-3, 3);
        if (clear(a, b, 7) && iceRoad(a, b) > 8)
          addObject(a, b, 6.15, 7, roll(-0.18, 0.18), roll() < 0.6 ? 'slate' : 'red');
      }
  }
  // Blue glacial outcrops use the same solid shape as the rendered rock.
  function stoneAt(x, z, r, ice) {
    if (!clear(x, z, r)) return;
    const size = ice ? r * 1.86 : r * 0.86;
    addObject(x, z, r, size, roll(0, pi), 'rock');
    obstacles.at(-1).ice = ice;
  }
  for (const [x, z, r] of [
    [-28, 63, 6],
    [35, 39, 7],
    [-42, -8, 5],
    [26, -71, 6],
    [-78, -82, 5],
    [84, -74, 6],
  ])
    stoneAt(x, z, r, false);
  for (let i = 0; i < 85; i++) {
    const side = i % 2 ? 1 : -1;
    const x = side * roll(92, 225),
      z = roll(-245, 50);
    if (iceRoad(x, z) > 15) stoneAt(x, z, roll(2, 7), true);
  }
  for (let i = 0; i < 1100; i++) {
    const x = roll(-extent, extent),
      z = roll(-extent, extent);
    if ((abs(x) < 260 && z > -555 && z < 155) || iceRoad(x, z) < 13) continue;
    stoneAt(x, z, roll(1.4, 6), z < -200 && roll() < 0.65);
  }
  // Extending the snow below the streaming grid hides the far edge from the summit.
  const far = new T.PlaneGeometry(4800, 4800).rotateX(-pi / 2);
  snowfield = new T.Mesh(far, new T.MeshLambertMaterial({ color: 0xb2c9d9 }));
  snowfield.position.y = -3.8;
  scene.add(snowfield);
  createFort();
}
function glacierAtlas(c) {
  c.lineWidth = 9;
  c.strokeStyle = '#dfc59b';
  c.beginPath();
  for (let z = -80; z < 990; z += 4) c.lineTo(8 * sin(z * 0.031), z);
  for (const s of [-1, 1]) {
    c.moveTo(198 * s, 64);
    c.lineTo(198 * s, -230);
  }
  c.moveTo(-980, 64);
  for (let x = -980; x <= 980; x += 5) c.lineTo(x, 64 + 6 * sin(x * 0.04));
  c.moveTo(0, -980);
  c.lineTo(0, -240);
  c.stroke();
  c.strokeStyle = '#ffb268';
  c.beginPath();
  c.moveTo(-104, -230);
  for (let x = -104; x <= 104; x += 2) c.lineTo(x, iceFront(x));
  c.lineTo(104, -230);
  c.stroke();
  c.strokeStyle = '#82ebfc';
  c.lineWidth = 6;
  for (const r of [155, 222, 290]) {
    c.beginPath();
    c.arc(0, -224, r, pi * 1.18, pi * 1.82);
    c.stroke();
  }
  c.lineWidth = 11;
  c.strokeStyle = '#e5fbff';
  c.beginPath();
  c.moveTo(0, -535);
  c.lineTo(0, -342);
  c.moveTo(-22, -373);
  c.lineTo(0, -342);
  c.lineTo(22, -373);
  c.stroke();
}

const lakeSections = iceLakes.map(
  ([x, z, w, l]) => new T.Box3(new V(x - w, waterY - 0.1, z - l), new V(x + w, waterY + 0.1, z + l)),
);
const iceMaterial = new T.MeshStandardMaterial({
  color: 0x82cbdf,
  roughness: 0.29,
  bumpMap: grit,
  bumpScale: 0.07,
  envMapIntensity: 1.3,
});
iceMaterial.onBeforeCompile = (s) => {
  s.vertexShader =
    'varying vec3 shard;\n' +
    s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nshard=position;');
  s.fragmentShader =
    'varying vec3 shard;\n' +
    s.fragmentShader.replace(
      '#include <color_fragment>',
      `
    #include <color_fragment>
    float band=sin(32.*shard.y+5.*sin(shard.z*8.)+5.*sin(shard.x*4.))*sin(20.*shard.x+2.*shard.y);
    float cap=smoothstep(.48,.71,shard.y+.08*band);
    diffuseColor.rgb=mix(diffuseColor.rgb*(.43+.17*band+.21*shard.y),vec3(.79,.9,.98),cap);
  `,
    );
};
const iceLamp = new T.MeshBasicMaterial({ vertexColors: true });
const fortTargets = [];
const fortRange = 250;
const icePalette = {
  concrete: 0xa3a8a7,
  steel: 0x455765,
  dark: 0x202c37,
  orange: 0xd95424,
  snow: 0xe6f1ff,
};
function buildBattery(o) {
  const g = o.intact,
    { concrete, steel, dark, orange, snow } = icePalette;
  cyl(g, concrete, 0, 1, 0, 8.6, 2.7, 'y', metal, 12);
  cyl(g, steel, 0, 2.5, 0, 7.5, 0.6);
  cyl(g, dark, 0, 3.1, 0, 6.7, 0.75);
  for (let i = 0; i < 24; i++) {
    const a = (i * pi) / 12;
    box(g, i % 3 ? steel : orange, 7.5 * sin(a), 1.6, 7.5 * cos(a), 1.36, 3.4, 1.36).rotation.y = a;
    box(g, snow, 7.5 * sin(a), 3.31, 7.5 * cos(a), 1.38, 0.12, 1.38).rotation.y = a;
  }
  const head = (o.head = group(g, 0, 3.6, 0));
  cyl(head, steel, 0, 0.36, 0, 6.5, 1.2, 'y', weathered, 16);
  box(head, dark, 0, 3, -2.4, 10, 5.2, 6.9, weathered);
  box(head, steel, 0, 5.7, -2.55, 10.5, 0.44, 7.35);
  box(head, snow, 0, 5.98, -2.55, 10, 0.16, 7);
  for (let i = -4; i <= 4; i++) {
    box(head, steel, i, 3, -5.97, 0.7, 3.8, 0.56);
    box(head, 0xff883e, i, 4.6, -6.27, 0.5, 0.14, 0.12, iceLamp);
  }
  for (const side of [-1, 1]) {
    box(head, steel, side * 4.6, 3.05, 1.3, 3.25, 5, 8.7, weathered);
    box(head, orange, side * 4.6, 3.15, 5.28, 3.2, 3.7, 1.1).rotation.x = -0.31;
    box(head, snow, side * 4.6, 5.58, 1.25, 3.28, 0.26, 7.1);
    cyl(head, dark, side * 6.23, 3.35, 1.4, 2, 0.41, 'x');
    cyl(head, orange, side * 6.52, 3.35, 1.4, 1.45, 0.28, 'x');
    cyl(head, steel, side * 6.72, 3.35, 1.4, 0.82, 0.32, 'x');
    for (let i = 0; i < 6; i++) box(head, dark, side * 6.31, 3, -1.7 - i * 0.52, 0.34, 3.7, 0.34);
    for (const x of [3.65, 4.48, 5.31])
      box(head, 0xffbd50, side * x, 3.9, 5.67, 0.51, 0.25, 0.12, iceLamp);
  }
  const tube = (o.tube = group(head, 0, 3.4, 0.4));
  cyl(tube, dark, 0, 0, 5, 2.18, 10, 'z', weathered);
  cyl(tube, steel, 0, 0, 12, 1.34, 9, 'z', weathered);
  for (let j = 0; j < 8; j++) {
    const a = (j * pi) / 4;
    box(tube, steel, 2.1 * cos(a), 2.1 * sin(a), 5.3, 0.54, 0.78, 8).rotation.z = a;
  }
  for (const z of [3, 7, 9, 10, 14, 15.8])
    cyl(tube, z === 9 || z === 14 ? orange : dark, 0, 0, z, z < 10 ? 2.51 : 1.6, 0.59, 'z');
  cyl(tube, steel, 0, 0, 17.1, 1.96, 2.4, 'z', weathered, 12);
  cyl(tube, orange, 0, 0, 18.35, 1.85, 0.19, 'z');
  cyl(tube, 0x10161b, 0, 0, 18.51, 1.51, 0.18, 'z');
  bake(g);
  bake(head);
  bake(tube);
  o.lamp = new T.Mesh(new T.SphereGeometry(1.23, 16, 12), new T.MeshBasicMaterial({ color: 0xffba52 }));
  o.lamp.position.z = 18.62;
  tube.add(o.lamp);
}
function buildBase(o) {
  const g = o.intact,
    { concrete, steel, dark, orange, snow } = icePalette;
  for (const [y, w, h, l, c] of [
    [1, 34, 3, 24, steel],
    [6, 31, 9, 21, concrete],
    [11, 32, 0.85, 22, dark],
    [11.6, 32, 0.39, 22, snow],
    [14.4, 23, 5.6, 15, steel],
    [17.3, 25, 1.2, 16, orange],
    [18, 25, 0.29, 16, snow],
  ]) {
    box(g, c, 0, y, 0, w, h, l);
  }
  for (const side of [-1, 1]) {
    for (let j = -3; j <= 3; j++) {
      box(g, steel, side * 15.6, 5.8, j * 3, 1.7, 9, 1.2).rotation.z = side * 0.12;
      box(g, dark, j * 3, 14.8, side * 7.55, 2.65, 2.4, 0.3, pane);
      box(g, 0xffbf64, j * 3, 14.1, side * 7.77, 2.35, 0.18, 0.09, iceLamp);
    }
    for (const x of [-13.2, -9.7, -6.2, 6.2, 9.7, 13.2]) {
      box(g, steel, x, 5.7, side * 10.5, 1.45, 9.9, 2.1).rotation.x = -side * 0.14;
      box(g, orange, x, 7.9, side * 11.39, 1.47, 1.36, 0.23);
    }
    box(g, dark, 0, 4, side * 10.6, 10.9, 8.2, 0.82);
    for (let i = 0; i < 9; i++) box(g, steel, 0, 1.34 + i * 0.68, side * 11.1, 9.4, 0.53, 0.31);
    for (const x of [-4.9, 4.9]) box(g, 0xff8023, x, 4, side * 11.14, 0.2, 6.8, 0.22, iceLamp);
  }
  cyl(g, dark, 1, 19, 0, 5, 2.31);
  part(g, new T.IcosahedronGeometry(5.4, 2), 0xdde7e8, 1, 20, 0);
  for (const side of [-1, 1]) {
    const x = side * 10;
    cyl(g, steel, x, 22.5, 0, 0.32, 10);
    for (let i = 0; i < 5; i++)
      box(g, i % 2 ? orange : snow, x, 19 + i * 1.7, 0, 2.8 - i * 0.45, 0.41, 0.53);
    cyl(g, 0xff7040, x, 27.65, 0, 0.34, 0.61, 'y', iceLamp);
  }
  bake(g);
  o.shield = new T.Mesh(
    new T.SphereGeometry(1, 40, 20),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { time: { value: 0 }, pulse: { value: 0 } },
      vertexShader: `varying vec3 v; varying vec3 n;
    void main(){vec4 p=modelViewMatrix*vec4(position,1.);v=-p.xyz;n=normalMatrix*normal;gl_Position=projectionMatrix*p;}`,
      fragmentShader: `varying vec3 v; varying vec3 n; uniform float time,pulse;
    void main(){float rim=pow(1.-abs(dot(normalize(n),normalize(v))),2.);
    float wave=pow(.5+.5*sin(v.y*1.9+time*3.),7.);
    gl_FragColor=vec4(.24,.86,1.,(.045+.46*rim+.09*wave)+pulse*.44);}`,
    }),
  );
  // The bubble is a visual cue. Only the building itself catches hits.
  o.shield.raycast = () => {};
  o.shield.scale.set(24, 31, 21);
  g.add(o.shield);
}
function buildRuin(o) {
  const g = o.ruins,
    roll = sequence(o.x, o.z);
  if (o.base) {
    box(g, 0x45413c, 0, 1, 0, 33, 2.4, 24);
    for (const s of [-1, 1]) {
      box(g, 0x514f4b, s * 14, 3, 0, 2.2, 7, 21).rotation.z = s * 0.21;
      for (let j = -2; j <= 2; j++)
        box(g, 0x312d29, s * 12, 5, j * 4, 0.23, roll(4, 12), 0.23).rotation.z = roll(-0.4, 0.4);
    }
    box(g, 0x474a49, 0, 3, -4, 21, 1.1, 11).rotation.z = 0.22;
    cyl(g, 0x42281f, 3, 3, 4, 0.42, 18, 'x').rotation.z = 0.51;
  } else {
    cyl(g, 0x423f37, 0, 1, 0, 8.3, 2.3, 'y', metal, 12);
    cyl(g, 0x1d1d1b, 0, 2.3, 0, 5.7, 1.4).rotation.z = 0.24;
    box(g, 0x373639, -2.5, 3.6, -0.8, 5, 4.1, 8.3).rotation.z = -0.48;
    cyl(g, 0x2d2c28, 2.1, 2.7, 1, 1.48, 11, 'z').rotation.set(1.3, 0.3, 0.12);
    cyl(g, 0x803417, 2.7, 1.7, 5.6, 1.7, 0.48, 'z');
  }
  for (let i = 0; i < (o.base ? 80 : 36); i++) {
    const x = roll(-o.w, o.w),
      z = roll(-o.l, o.l);
    box(
      g,
      [0x292927, 0x383734, 0x64594c, 0x9d5629][i % 4],
      x,
      roll(1.1, 3.6),
      z,
      roll(0.4, 3.1),
      roll(0.3, 2),
      roll(0.81, 3.7),
    ).rotation.set(roll(-1, 1), roll(0, pi), roll(-0.9, 0.9));
    if (i % 5 === 0) box(g, 0xff500a, x, 3.25, z, 0.31, 0.25, 1.34, iceLamp);
  }
  bake(g);
}
function createFort() {
  for (const [x, z, name, base] of [
    [-65, -145, '西炮', false],
    [65, -145, '东炮', false],
    [0, -209, '基地', true],
  ]) {
    const o = {
      ...footprint(x, z, 0, base ? 17 : 8.5, base ? 12 : 8.5, 'fort'),
      name,
      base,
      enemy: true,
      maxHp: base ? 240 : 160,
    };
    o.root = group(scene, x, glacierHeight(x, z), z);
    o.intact = group(o.root);
    o.ruins = group(o.root);
    if (base) buildBase(o);
    else buildBattery(o);
    buildRuin(o);
    o.marker = document.createElement('div');
    o.marker.className = 'marker objective';
    o.marker.innerHTML = '<i></i><div></div><span></span>';
    $('markers').append(o.marker);
    fortTargets.push(o);
    register(o);
  }
}
function resetFort() {
  fortTargets.forEach((o, i) => {
    Object.assign(o, {
      hp: o.maxHp,
      h: o.root.position.y + (o.base ? 28 : 10),
      alerted: false,
      wait: 2.7 + i * 2.3,
      nextSmoke: 0,
      kick: 0,
    });
    o.intact.visible = true;
    o.ruins.visible = false;
    o.marker.hidden = true;
    if (o.base) {
      o.shield.visible = true;
      o.shield.material.uniforms.pulse.value = 0;
    } else {
      o.head.rotation.y = atan2(-o.x, 269);
      o.tube.position.z = 0.4;
      o.tube.rotation.x = 0;
      o.lamp.visible = false;
    }
  });
  $('fortStatus').hidden = false;
}
function disposeGlacier() {
  scene.remove(snowfield);
  snowfield.geometry.dispose();
  snowfield.material.dispose();
  snowfield = null;
  for (const o of fortTargets) {
    o.marker.remove();
    scene.remove(o.root);
    o.root.traverse((m) => m.geometry?.dispose());
    o.shield?.material.dispose();
    o.lamp?.material.dispose();
  }
  fortTargets.length = 0;
  $('fortStatus').hidden = true;
}
function fortCount() {
  return fortTargets.filter((o) => !o.hp).length;
}
function protectedBase() {
  return fortTargets.some((o) => !o.base && o.hp > 0);
}
function fortOrder() {
  return protectedBase() ? '摧毁两座巨炮，解除基地护盾' : '护盾已解除，摧毁基地';
}
function hitFort(o, point) {
  if (!o.hp) return;
  noticeTime = clock + 1.7;
  if (o.base && protectedBase()) {
    o.shield.material.uniforms.pulse.value = 1;
    $('feedback').textContent = '基地受保护 · 先摧毁巨炮';
    return;
  }
  o.hp = max(0, o.hp - 40);
  if (!o.base) o.alerted = true;
  $('feedback').textContent = o.name + '　−40';
  if (o.hp) return;
  o.intact.visible = false;
  o.ruins.visible = true;
  o.h = o.root.position.y + (o.base ? 9 : 6);
  o.marker.hidden = true;
  burstHeavy(point, false);
  for (let i = 0; i < (o.base ? 5 : 2); i++) {
    const p = o.root.position.clone().add(new V(rand(-o.w, o.w), rand(3, 8), rand(-o.l, o.l)));
    explode(p, true);
    ejectChips(p, upAxis, 13, 'metal', 11);
  }
  const exposed = !o.base && !protectedBase();
  if (exposed) fortTargets[2].shield.visible = false;
  $('feedback').textContent = exposed ? '巨炮全毁 · 基地护盾解除' : o.name + '已摧毁';
}

function updateFort(dt) {
  for (const o of fortTargets) {
    if (!o.hp || o.hp <= o.maxHp * 0.5) {
      if (active && clock >= o.nextSmoke) {
        const pos = o.root.position.clone().add(new V(rand(-3, 3), o.hp ? 8 : 4, rand(-3, 3)));
        puff(pos, 0x303d48, o.hp ? 4 : 8, 3.6, 0.71);
        if (!o.hp) puff(pos, 0xff6d1a, 3.2, 0.69, 0.95, true);
        o.nextSmoke = clock + (o.hp ? 0.36 : 0.14);
      }
      if (!o.hp) continue;
    }
    if (o.base) {
      const uniforms = o.shield.material.uniforms;
      uniforms.time.value = clock;
      uniforms.pulse.value *= Math.exp(-dt * 3);
      continue;
    }
    if (!active || !player.hp) continue;
    const range = distance(o, player);
    if (!o.alerted && range > fortRange) continue;
    o.alerted = true;
    const delta = wrap(atan2(player.x - o.x, player.z - o.z) - o.head.rotation.y);
    o.head.rotation.y += clamp(delta, -dt * 0.72, dt * 0.72);
    o.tube.rotation.x = clamp(
      (o.root.position.y + 7 - player.body.position.y) / max(20, range) - 0.16,
      -0.22,
      0.27,
    );
    o.kick *= Math.exp(-dt * 4.5);
    o.tube.position.z = 0.4 - o.kick * 1.65;
    o.wait = max(0, o.wait - dt);
    o.lamp.visible = o.wait < 1.5;
    if (o.lamp.visible) o.lamp.scale.setScalar(0.65 + 0.75 * (1 - o.wait / 1.5));
    if (o.wait === 0 && abs(delta) < 0.055) launchHeavy(o);
  }
}
// A bright, slow arcade orb travels through a fixed arc. Once launched, the
// endpoint stays put even as the player moves. Cover still intercepts it.
const heavyCore = new T.SphereGeometry(0.78, 16, 12);
const heavyLight = new T.MeshBasicMaterial({ color: 0xffdd79 });
const heavyHalo = new T.SpriteMaterial({
  map: soft,
  color: 0xff781a,
  blending: T.AdditiveBlending,
  transparent: true,
  depthWrite: false,
});
function launchHeavy(o) {
  o.wait = 7.8;
  o.kick = 1;
  const start = o.tube.localToWorld(new V(0, 0, 18.85));
  const end = player.body.position.clone();
  end.y += 1.35;
  const span = start.distanceTo(end);
  const duration = max(0.96, span / 36);
  const arc = clamp(span * 0.08, 4, 30);
  const m = new T.Mesh(heavyCore, heavyLight);
  m.position.copy(start);
  const trail = new T.Mesh(streakGeometry, streakMaterial);
  trail.scale.set(7, 1, 7);
  m.add(trail);
  const halo = new T.Sprite(heavyHalo);
  halo.scale.set(7, 7, 1);
  m.add(halo);
  scene.add(m);
  rounds.push({
    m,
    u: o,
    heavy: true,
    trail,
    left: span + arc * 2 + 20,
    age: 0,
    duration,
    arc,
    start,
    end,
    velocity: end
      .clone()
      .sub(start)
      .multiplyScalar(1 / duration),
  });
  puff(start, 0xff9937, 13, 0.45, 1, true);
  dustCloud(start, 0xb1afa6, 7, 3.5);
  boom(1.35);
}
function heavyStep(r, dt) {
  r.age += dt;
  const t = r.age / r.duration;
  const delta = r.start.clone().lerp(r.end, t);
  delta.y += 4 * r.arc * t * (1 - t);
  delta.sub(r.m.position);
  r.velocity.copy(delta).multiplyScalar(1 / dt);
  return delta;
}
function burstHeavy(p, ice) {
  explode(p, true);
  burstSparks(p, upAxis, 130, 19);
  dustCloud(p, ice ? 0xbdeaff : 0x82766c, 17, 4.35);
  for (let i = 0; i < 16; i++) {
    const v = new V(sin(i * 2.4) * rand(2, 9), rand(3, 14), cos(i * 2.4) * rand(2, 9));
    puff(p, i % 2 ? 0xff792a : 0xffb342, rand(6, 12), rand(0.46, 1.12), 1, true);
    particles.at(-1).velocity.copy(v);
  }
  ejectChips(p, upAxis, 42, ice ? 'ice' : 'rock', 12);
  if (distance(player, p) < 24) ride += 0.038;
}
function heavyImpact(p, surface, direct) {
  const ice = surface?.ice || (!surface && (terrainHeight(p.x, p.z) < 1.66 || steepIce(p.x, p.z, 1)));
  if (!surface) excavate(p, true);
  burstHeavy(p, ice);
  if (!direct && player.hp) {
    const d = p.distanceTo(player.body.position);
    if (d < 10)
      applyHit(
        player,
        'hull',
        0,
        true,
        null,
        waterDepth(player.x, player.z) > 0.5,
        Math.ceil(34 * (1 - d / 10)),
      );
  }
  const affected = new Set();
  nearbySolids(p.x, p.z, 12, (o) => {
    if (affected.has(o) || distance(o, p) > o.r + 6 || abs(p.y - o.h) > 12) return;
    affected.add(o);
    if (o.kind === 'house') {
      const hits = o === surface ? 3 : 2;
      for (let i = 0; i < hits && !o.down; i++) damageHouse(o, p);
    } else if (o.kind === 'tree') topple(o, o.x - p.x, o.z - p.z);
  });
}
function fortHud() {
  const labels = $('fortStatus').children;
  fortTargets.forEach((o, i) => {
    const locked = o.base && protectedBase();
    const warning = o.hp && !o.base && o.alerted && o.wait < 1.5;
    const label = labels[i];
    const status = !o.hp ? '已毁' : locked ? '护盾' : warning ? '蓄能' : o.hp;
    label.textContent = o.name + ' ' + status;
    label.style.setProperty('--life', (100 * o.hp) / o.maxHp + '%');
    label.className = locked ? 'protected' : warning ? 'charging' : !o.hp ? 'lost' : '';
    temp.copy(o.root.position);
    temp.y += o.base ? 30 : 11;
    const d = distance(o, player);
    temp.project(camera);
    const marker = o.marker;
    marker.hidden =
      !o.hp ||
      d > 365 ||
      abs(temp.x) > 0.96 ||
      abs(temp.y) > 0.91 ||
      abs(temp.z) >= 1 ||
      (scoped && hypot(temp.x * camera.aspect, temp.y) > 0.83);
    if (marker.hidden) return;
    marker.style.left = 50 * (1 + temp.x) + '%';
    marker.style.top = 'calc(' + 50 * (1 - temp.y) + '% - 22px)';
    marker.style.setProperty('--life', (100 * o.hp) / o.maxHp + '%');
    marker.classList.toggle('protected', locked);
    marker.lastChild.textContent = (o.alerted ? '! ' : '') + o.name + ' ' + Math.round(d) + ' m';
  });
}
function fortRadar(r) {
  for (const o of fortTargets) {
    if (!o.hp) continue;
    const a = atan2(o.x - player.x, player.z - o.z) - yaw,
      d = min(182, distance(o, player) * radarScale);
    r.fillStyle = o.base ? '#8feeff' : '#ffb137';
    r.font = 'bold 28px sans-serif';
    r.fillText(o.base ? '★' : '●', sin(a) * d, -cos(a) * d + 9);
  }
}
function fortAtlas(m) {
  m.font = 'bold 24px sans-serif';
  m.textAlign = 'center';
  for (const o of fortTargets) {
    const x = 500 + o.x / 2,
      y = 500 + o.z / 2;
    m.fillStyle = !o.hp ? '#adb4b7' : o.base ? '#96f4ff' : '#ffb743';
    const symbol = !o.hp ? '×' : o.base ? '★' : '●';
    m.strokeText(symbol, x, y + 8);
    m.fillText(symbol, x, y + 8);
  }
  m.fillStyle = '#e4fcff';
  m.strokeText('北坡', 540, 279);
  m.fillText('北坡', 540, 279);
}
