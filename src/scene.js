'use strict';
const $ = (id) => document.getElementById(id),
  T = THREE,
  V = T.Vector3,
  pi = Math.PI,
  { sin, cos, abs, hypot, max, min, atan2 } = Math,
  clamp = (x, a, b) => max(a, min(b, x));
let seed = 706;
function rand(a = 0, b = 1) {
  seed = (seed * 16807) % 2147483647;
  return a + ((b - a) * seed) / 2147483647;
}
function createRenderer() {
  try {
    return new T.WebGLRenderer({
      canvas: $('world'),
      antialias: true,
      powerPreference: 'high-performance',
    });
  } catch (error) {
    $('loading').textContent = '无法启动 3D 渲染，请在支持 WebGL 的浏览器中开启硬件加速。';
    throw error;
  }
}
const renderer = createRenderer();
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(54, 1, 0.18, 620);
scene.fog = new T.FogExp2(0xb9b6a5, 0.0053);
const resources = new Promise((resolve) => {
  T.DefaultLoadingManager.onLoad = resolve;
});
const loader = new T.TextureLoader();
function texture(name, repeat = 1) {
  const map = loader.load(window.embeddedImages?.[name] ?? 'assets/' + name);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.repeat.set(repeat, repeat);
  map.anisotropy = 2;
  return map;
}
const skyMap = texture('alpine.jpg'),
  armor = texture('armor.jpg', 0.23),
  soil = texture('road.jpg'),
  grass = texture('grass.jpg');
skyMap.wrapT = T.ClampToEdgeWrapping;
const sky = new T.Mesh(
  new T.SphereGeometry(490, 64, 32),
  new T.ShaderMaterial({
    uniforms: { panorama: { value: skyMap } },
    side: T.BackSide,
    depthWrite: false,
    vertexShader:
      'varying vec3 dir; void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform sampler2D panorama; varying vec3 dir;
 void main(){vec3 d=normalize(dir);gl_FragColor=texture2D(panorama,vec2(.5+atan(d.x,-d.z)/6.283185,(asin(d.y)*1.25+.315)/1.31));
 #include <colorspace_fragment>
 }`,
  }),
);
sky.renderOrder = -10;
scene.add(sky);
const sun = new T.DirectionalLight(0xffe1aa, 2.7);
sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, near: 1, far: 230 });
sun.shadow.mapSize.set(1536, 1536);
sun.shadow.bias = -0.00025;
sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target, new T.HemisphereLight(0xe3efff, 0xb29b7f, 1.62));
const mainRoad = (z) => 6 * sin((z - 52) * 0.051);
const trail = (x, z) => min(abs(x - mainRoad(z)), abs(z + 17 - 9 * sin(x * 0.033)) * 1.23);
function ground(x, z) {
  const outer = max(0, hypot(x, z) - 96);
  return (
    0.55 * sin(0.081 * x + 0.049 * z) +
    0.48 * sin(z * 0.14) * cos(0.095 * x) +
    0.17 * sin(x * 0.29 + z * 0.17) +
    min(1, abs(x) / 47) * 1.1 * sin(x * 0.096 - z * 0.078) +
    outer * (0.09 + 0.023 * sin(x * 0.16) + 0.027 * cos(z * 0.15))
  );
}
const field = new T.PlaneGeometry(380, 380, 210, 210).rotateX(-pi / 2),
  pos = field.attributes.position;
const shades = [];
for (let i = 0; i < pos.count; i++) {
  const x = pos.getX(i),
    z = pos.getZ(i),
    r = trail(x, z);
  pos.setY(i, ground(x, z));
  field.attributes.uv.setXY(i, x / 10, z / 10);
  const road = clamp((5.5 - r + rand(-0.8, 0.8)) * 0.8, 0, 1);
  const tint = 0.89 + 0.1 * sin(0.4 * x) * cos(0.25 * z) + rand(-0.06, 0.06);
  shades.push(road, tint, 1 - 0.25 * Math.exp(-((r - 2) ** 2) * 2));
}
field.setAttribute('color', new T.Float32BufferAttribute(shades, 3));
field.computeVertexNormals();
const earth = new T.MeshLambertMaterial({ map: grass, vertexColors: true });
earth.onBeforeCompile = (s) => {
  s.uniforms.dirt = { value: soil };
  s.fragmentShader =
    'uniform sampler2D dirt;\n' +
    s.fragmentShader
      .replace(
        '#include <map_fragment>',
        `
 vec3 turf=texture2D(map,vMapUv).rgb;
 vec3 sand=texture2D(dirt,vMapUv).rgb;
 vec2 world=vMapUv*10.;
 float roadWidth=min(abs(world.x-6.*sin((world.y-52.)*.051)),abs(world.y+17.-9.*sin(world.x*.033))*1.23);
 float track=1.-smoothstep(.13,.6,abs(roadWidth-1.6)+sand.g*.36);
 sand*=1.-track*(.23+.08*sin(world.y*22.));
 float weight=smoothstep(.06,.92,vColor.r+(sand.g-.22)*1.4);
 diffuseColor.rgb*=mix(turf,sand*vColor.b,weight)*vColor.g;
 `,
      )
      .replace('#include <color_fragment>', '');
};
const land = new T.Mesh(field, earth);
land.receiveShadow = true;
scene.add(land);
function group(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}
const metal = new T.MeshPhongMaterial({ vertexColors: true, shininess: 15, specular: 0x292824 }),
  paint = new T.MeshPhongMaterial({ map: armor, vertexColors: true, shininess: 13, specular: 0x25251e }),
  stone = new T.MeshLambertMaterial({ map: soil, vertexColors: true });
const cube = new T.BoxGeometry();
function part(parent, geo, c, x, y, z, mat = metal) {
  const m = new T.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.userData.tint = new T.Color(c);
  parent.add(m);
  return m;
}
function box(g, c, x, y, z, w, h, d, mat) {
  const m = part(g, cube, c, x, y, z, mat);
  m.scale.set(w, h, d);
  return m;
}
function cyl(g, c, x, y, z, r, h, axis = 'y', mat, n = 16) {
  const m = part(g, new T.CylinderGeometry(r, r, h, n), c, x, y, z, mat);
  if (axis === 'z') m.rotation.x = pi / 2;
  if (axis === 'x') m.rotation.z = pi / 2;
  return m;
}
// Bake fixed subassemblies into one draw per surface, with world-scale UVs.
function bake(g) {
  const batches = new Map();
  g.children.slice().forEach((m) => {
    if (!m.isMesh || !m.userData.tint) return;
    m.updateMatrix();
    const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    geo.applyMatrix4(m.matrix);
    const { position: p, normal: n } = geo.attributes;
    if (!batches.has(m.material))
      batches.set(m.material, { position: [], normal: [], color: [], uv: [] });
    const b = batches.get(m.material);
    for (let i = 0; i < p.count; i++) {
      b.position.push(p.getX(i), p.getY(i), p.getZ(i));
      b.normal.push(n.getX(i), n.getY(i), n.getZ(i));
      b.color.push(...m.userData.tint.toArray());
      const f = m.material === stone ? 0.18 : 1;
      b.uv.push(
        f * (abs(n.getX(i)) > 0.65 ? p.getZ(i) : p.getX(i)),
        f * (abs(n.getY(i)) > 0.65 ? p.getZ(i) : p.getY(i)),
      );
    }
    g.remove(m);
    geo.dispose();
  });
  for (const [mat, b] of batches) {
    const geo = new T.BufferGeometry();
    for (const key in b)
      geo.setAttribute(key, new T.Float32BufferAttribute(b[key], key === 'uv' ? 2 : 3));
    const mesh = new T.Mesh(geo, mat);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
  }
}
const scenery = group(scene),
  obstacles = [];
function block(x, z, r, h) {
  obstacles.push({ x, z, r, h: ground(x, z) + h });
}
function chalet(x, z, angle) {
  const g = group(scenery, x, ground(x, z) - 0.7, z);
  g.rotation.y = angle;
  const wall = 0xe0cfae,
    wood = 0x513828;
  box(g, wall, 0, 2.7, 0, 10, 5.4, 7);
  for (let s of [-1, 1]) {
    box(g, 0x713d2e, 0, 6.35, s * 2, 11.6, 0.32, 4.85).rotation.x = s * 0.54;
    for (let j = 0; j < 16; j++) {
      box(g, 0x543427, 0, 7.584 - j * 0.153, s * (0.03 + j * 0.254), 11.55, 0.056, 0.08).rotation.x =
        s * 0.54;
    }
    for (let j = -5; j <= 5; j++) box(g, wood, j, 4.94, s * 3.86, 0.18, 0.18, 0.85).rotation.x = s * 0.54;
    box(g, wood, 0, 3.03, s * 3.51, 10.05, 0.14, 0.13);
    box(g, 0x786f5f, 0, 0.68, s * 3.5, 10.1, 1.1, 0.16, stone);
    box(g, wood, 0, 4.85, s * 3.56, 10.35, 0.38, 0.23);
    for (let i = -4; i <= 4; i += 2) {
      for (let y of [2, 3.98]) {
        for (let side of [-1, 1]) box(g, 0x695344, i + side * 0.67, y, s * 3.55, 0.28, 1.36, 0.07);
        box(g, wood, i, y - 0.68, s * 3.63, 1.32, 0.105, 0.28);
        box(g, wood, i, y, s * 3.55, 1.05, 1.35, 0.13);
        box(g, 0x283139, i, y, s * 3.63, 0.84, 1.14, 0.06);
        box(g, wall, i, y, s * 3.69, 0.05, 1.14, 0.05);
        box(g, wall, i, y, s * 3.69, 0.84, 0.05, 0.05);
      }
    }
    for (let i = 0; i < 11; i++) box(g, wood, s * 4.99, 5.42 + i * 0.2, 0, 0.1, 0.21, 7 - i * 0.62);
    box(g, wood, s * 5, 2.25, 0, 0.15, 3.6, 2.6);
  }
  box(g, 0x8a7462, 3, 7, 0.7, 0.9, 3, 0.86, stone);
  box(g, wood, 3, 8.55, 0.7, 1.07, 0.18, 1.05);
  bake(g);
  block(x, z, 5.6, 7);
}
[
  [-19, 27, 0.37],
  [-32, 21, 0.41],
  [24, -3, -0.34],
  [39, -1, 0.2],
  [-27, -38, 0.6],
  [15, -64, -0.22],
  [-57, 50, 0.3],
  [61, 42, -0.7],
].forEach((a) => chalet(...a));
for (let i = 0; i < 108; i++) {
  let x = rand(-106, 106),
    z = rand(-106, 106),
    r = rand(0.6, 3.8);
  if (trail(x, z) < 8 || hypot(x, z - 52) < 17) continue;
  const m = part(scenery, new T.DodecahedronGeometry(1, 1), 0x98979a, x, ground(x, z) - 0.4, z, stone);
  m.scale.set(r, r * rand(0.52, 1.05), r * 0.94);
  m.rotation.set(rand(), rand(), rand());
  block(x, z, r * 0.82, r * 0.85);
}
for (let i = 0; i < 1250; i++) {
  const x = rand(-87, 87),
    z = rand(-87, 87),
    r = rand(0.04, 0.32) * (trail(x, z) < 4 ? 0.32 : 1);
  const m = part(scenery, new T.DodecahedronGeometry(1), 0x82745d, x, ground(x, z), z);
  m.scale.set(r, r * 0.53, r * 0.82);
}
// Telegraph line and split rail fencing
for (let j = 0; j < 9; j++) {
  const z = 69 - j * 20,
    x = mainRoad(z) + 11,
    y = ground(x, z);
  cyl(scenery, 0x493a28, x, y + 4, z, 0.14, 9);
  for (let s of [0, 1]) {
    box(scenery, 0x53442e, x, y + 8 - s * 0.74, z, 3, 0.14, 0.17);
    for (let k of [-1, 1])
      cyl(scenery, 0x40464a, x + k * (1.2 - s * 0.4), y + 8.2 - s * 0.74, z, 0.09, 0.35);
  }
  if (!j) continue;
  for (let k of [-1, 1]) {
    const xx = mainRoad(z + 20) + 11,
      yy = ground(xx, z + 20);
    const curve = new T.QuadraticBezierCurve3(
      new V(x + k * 1.2, y + 8.34, z),
      new V((x + xx) / 2 + k * 1.2, (y + yy) / 2 + 6, z + 10),
      new V(xx + k * 1.2, yy + 8.34, z + 20),
    );
    part(scenery, new T.TubeGeometry(curve, 12, 0.021, 4), 0x28251f, 0, 0, 0);
  }
}
for (let [x, z, count] of [
  [-9, 57, 12],
  [14, 43, 8],
  [-40, 16, 9],
  [16, -31, 11],
]) {
  for (let i = 0; i < count; i++) {
    const y = ground(x, z),
      dy = ground(x, z - 3) - y;
    box(scenery, 0x674b31, x, y + 0.6, z, 0.19, 1.46, 0.19).rotation.z = rand(-0.13, 0.13);
    for (let h of [0.48, 1.07])
      box(scenery, 0x886947, x, y + h + dy / 2, z - 1.5, 0.1, 0.16, 3.13).rotation.x = dy / 3;
    z -= 3;
  }
}
bake(scenery);
function instances(geo, mat, list, shadow) {
  if (list.length > 600) {
    const chunks = new Map();
    for (const item of list) {
      const e = item[0].elements,
        key = Math.floor(e[12] / 48) + ',' + Math.floor(e[14] / 48);
      if (!chunks.has(key)) chunks.set(key, []);
      chunks.get(key).push(item);
    }
    if (chunks.size > 1) {
      for (let chunk of chunks.values()) instances(geo, mat, chunk, shadow);
      return;
    }
  }
  const mesh = new T.InstancedMesh(geo, mat, list.length);
  list.forEach(([matrix, color], i) => {
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, color);
  });
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  scene.add(mesh);
}
const dummy = new T.Object3D();
function place(list, x, y, z, w, h, angle, color) {
  dummy.position.set(x, y, z);
  dummy.scale.set(w, h, 1);
  dummy.rotation.y = angle;
  dummy.updateMatrix();
  list.push([dummy.matrix.clone(), color]);
}
const trees = [[], [], []],
  plane = new T.PlaneGeometry(1, 1).translate(0, 0.5, 0);
function pine(x, z, h) {
  const list = trees[Math.floor(rand(0, 3))],
    a = rand(0, pi),
    c = new T.Color(0xffffff).multiplyScalar(rand(0.58, 1.25));
  for (let j = 0; j < 3; j++) place(list, x, ground(x, z) - 0.4, z, h * 0.48, h, a + (j * pi) / 3, c);
}
for (let i = 0; i < 1260; i++) {
  const x = rand(-165, 165),
    z = rand(-165, 165);
  if (hypot(x, z) < 101 && (trail(x, z) < 12 || rand() > 0.19 || hypot(x, z - 52) < 26)) continue;
  pine(x, z, rand(6, 18));
}
[
  [-13, 45, 15],
  [-16, 40, 13],
  [-20, 43, 11],
  [16, 38, 16],
  [19, 36, 11],
  [21, 31, 14],
  [-28, 31, 17],
  [35, -6, 18],
].forEach((a) => pine(...a));
trees.forEach((list, i) => {
  const treeMaterial = new T.MeshLambertMaterial({
    map: texture('fir' + i + '.png'),
    alphaTest: 0.43,
    side: T.DoubleSide,
  });
  // Cut away trees between the chase camera and the player.
  treeMaterial.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `
   #include <project_vertex>
   vec3 treeCenter=(modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz;
   if(abs(treeCenter.x)<4.5 && treeCenter.z > -17. && treeCenter.z<2.)
    gl_Position=vec4(2.,2.,2.,1.);`,
    );
  };
  instances(plane, treeMaterial, list, true);
});
const blades = [],
  bladeColors = [];
for (let j = 0; j < 10; j++) {
  const x = rand(-0.6, 0.6),
    z = rand(-0.6, 0.6),
    h = rand(0.16, 0.53);
  blades.push(x - 0.026, 0, z, x + 0.026, 0, z, x + rand(-0.26, 0.26), h, z + rand(-0.15, 0.15));
  bladeColors.push(0.42, 0.36, 0.18, 0.42, 0.36, 0.18, 1, 0.95, 0.61);
}
const patch = new T.BufferGeometry();
patch.setAttribute('position', new T.Float32BufferAttribute(blades, 3));
patch.setAttribute('color', new T.Float32BufferAttribute(bladeColors, 3));
const tufts = [];
for (let i = 0; i < 12500; i++) {
  let x = rand(-102, 102),
    z = rand(-102, 102);
  if (trail(x, z) < rand(3.9, 5.9)) continue;
  place(
    tufts,
    x,
    ground(x, z) - 0.06,
    z,
    rand(0.6, 1.4),
    rand(0.4, 1.5),
    rand(0, 6),
    new T.Color(rand(0.35, 0.69), rand(0.32, 0.57), 0.24),
  );
}
instances(patch, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }), tufts, false);
// Chamfered plates built from horizontal contours.
function plate(g, color, rows, z) {
  const path = rows.map(([y, w, d, c]) => [
    [-w + c, y, -d],
    [w - c, y, -d],
    [w, y, -d + c],
    [w, y, d - c],
    [w - c, y, d],
    [-w + c, y, d],
    [-w, y, d - c],
    [-w, y, -d + c],
  ]);
  const vertices = [];
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    for (let k = 1; k < path.length; k++) {
      const lo = path[k - 1],
        hi = path[k];
      vertices.push(...lo[i], ...hi[i], ...hi[j], ...lo[i], ...hi[j], ...lo[j]);
    }
    const top = path.at(-1);
    vertices.push(0, top[i][1], 0, ...top[j], ...top[i]);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geo.computeVertexNormals();
  part(g, geo, color, 0, 0, z, paint);
}
function radial() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d'),
    r = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let [i, a] of [
    [0, 1],
    [0.48, 0.76],
    [1, 0],
  ])
    r.addColorStop(i, 'rgba(255,255,255,' + a + ')');
  ctx.fillStyle = r;
  ctx.fillRect(0, 0, 128, 128);
  return new T.CanvasTexture(c);
}
const soft = radial();
const contact = new T.InstancedMesh(
  new T.PlaneGeometry(1, 1).rotateX(-pi / 2),
  new T.MeshBasicMaterial({
    color: 0x221a0f,
    map: soft,
    transparent: true,
    opacity: 0.76,
    depthWrite: false,
  }),
  obstacles.length,
);
obstacles.forEach(({ x, z, r }, i) => {
  dummy.position.set(x, ground(x, z) + 0.1, z);
  dummy.rotation.set(
    -Math.atan((ground(x, z + 2) - ground(x, z - 2)) / 4),
    0,
    Math.atan((ground(x + 2, z) - ground(x - 2, z)) / 4),
  );
  dummy.scale.set(r * 3.4, 1, r * 3.4);
  dummy.updateMatrix();
  contact.setMatrixAt(i, dummy.matrix);
});
scene.add(contact);
function tank(enemy) {
  const body = group(scene),
    hull = group(body),
    turret = group(body, 0, 1.72, -0.32),
    gun = group(turret, 0, 0.48, -1.26);
  const base = enemy ? 0xf6b09c : 0xffffff,
    edge = enemy ? 0x735247 : 0x555940,
    dark = 0x242722,
    rubber = 0x20211f;
  const shadow = new T.Mesh(
    new T.PlaneGeometry(7.4, 10),
    new T.MeshBasicMaterial({
      map: soft,
      color: 0x120f0b,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -pi / 2;
  shadow.position.y = 0.14;
  body.add(shadow);
  plate(
    hull,
    base,
    [
      [0.42, 1.42, 2.87, 0.24],
      [1.32, 1.88, 3.35, 0.21],
      [1.64, 1.82, 2.96, 0.3],
    ],
    0,
  );
  const left = group(body),
    right = group(body),
    engine = group(body);
  for (let s of [-1, 1]) {
    const x = s * 1.57;
    const track = s < 0 ? left : right;
    const belt = group(track);
    track.belt = belt;
    box(track, rubber, x, 0.73, 0, 0.76, 1.32, 5.72);
    for (let i = -3; i <= 3; i++) {
      const y = abs(i) === 3 ? 0.82 : 0.62;
      cyl(track, rubber, x, y, i * 0.9, 0.51, 0.79, 'x');
      cyl(track, edge, x + s * 0.4, y, i * 0.9, 0.39, 0.08, 'x');
      cyl(track, dark, x + s * 0.44, y, i * 0.9, 0.21, 0.1, 'x');
    }
    for (let i = -15; i <= 15; i++) {
      let a = (i * pi) / 30;
      for (let side of [-1, 1]) {
        box(
          belt,
          0x3b3b36,
          x,
          0.74 + 0.67 * sin(a),
          side * (2.7 + 0.67 * cos(a)),
          0.84,
          0.101,
          0.125,
        ).rotation.x = -side * a;
        if (i % 2 === 0)
          box(
            belt,
            0x171914,
            x,
            0.74 + 0.733 * sin(a),
            side * (2.7 + 0.733 * cos(a)),
            0.58,
            0.049,
            0.045,
          ).rotation.x = -side * a;
      }
    }
    bake(belt);
    for (let i = -4; i <= 4; i++) {
      box(track, base, s * 1.96, 1.21, i * 0.69, 0.13, 0.65, 0.67, paint);
      box(track, dark, s * 2.03, 1.4, i * 0.69, 0.04, 0.09, 0.29);
    }
    box(track, base, x, 1.48, 0, 0.98, 0.15, 6.76, paint);
    box(track, dark, x, 1.28, 3.32, 0.93, 0.52, 0.08);
    box(track, base, x, 1.6, 2.08, 0.76, 0.28, 1.82, paint);
    for (let z of [1.43, 2.65]) box(track, edge, x, 1.76, z, 0.78, 0.05, 0.075);
    box(track, dark, x, 1.48, 3.41, 0.57, 0.25, 0.11);
    box(track, 0xea3418, x, 1.48, 3.48, 0.32, 0.105, 0.04);
    bake(track);
    cyl(engine, dark, s * 0.94, 0.98, 3.21, 0.21, 0.42, 'z');
    cyl(engine, 0x10100e, s * 0.94, 0.98, 3.43, 0.15, 0.02, 'z');
    box(engine, 0x232620, s * 0.55, 1.651, 2.16, 1.03, 0.032, 1.34);
    for (let i = 0; i < 14; i++) box(engine, edge, s * 0.55, 1.69, 1.58 + i * 0.091, 1, 0.05, 0.043);
    for (let i = 0; i < 5; i++)
      cyl(engine, 0x858570, s * (0.23 + i * 0.17), 1.4, 3.29, 0.035, 0.08, 'z', metal, 6);
  }
  box(engine, dark, 0, 0.88, 3.24, 1.18, 0.31, 0.17);
  for (let i = -3; i <= 3; i++) box(engine, edge, i * 0.155, 0.88, 3.34, 0.073, 0.27, 0.09);
  box(hull, edge, 0, 1.24, 3.32, 1.48, 0.08, 0.12);
  for (let x of [-1, 1]) {
    box(hull, edge, x * 1.56, 1.04, 3.36, 0.83, 0.065, 0.1);
    for (let i = -2; i <= 2; i++)
      box(hull, 0x666352, x * 1.56 + i * 0.145, 1.04, 3.42, 0.05, 0.052, 0.034);
    box(turret, edge, x * 0.57, 0.96, 1.25, 0.75, 0.055, 0.045);
    for (let k of [0.23, 0.93]) box(turret, edge, x * k, 0.89, 1.25, 0.042, 0.19, 0.05);
  }
  cyl(hull, dark, 0, 1.67, -0.32, 1.35, 0.21);
  bake(engine);
  bake(hull);
  plate(
    turret,
    base,
    [
      [0, 1.39, 1.49, 0.49],
      [0.42, 1.68, 1.78, 0.54],
      [1.02, 1.24, 1.39, 0.45],
    ],
    0,
  );
  for (let s of [-1, 1]) {
    cyl(turret, dark, s * 0.61, 1.03, 0.07, 0.47, 0.09);
    cyl(turret, base, s * 0.61, 1.1, 0.07, 0.435, 0.12, 'y', paint);
    box(turret, edge, s * 0.61, 1.21, 0.08, 0.23, 0.08, 0.055);
    box(turret, edge, s * 0.58, 1.12, -0.59, 0.52, 0.22, 0.24);
    box(turret, 0x22312f, s * 0.58, 1.16, -0.72, 0.4, 0.1, 0.025);
    box(turret, base, s * 0.63, 0.52, 1.72, 1.21, 0.65, 0.59, paint);
    box(turret, edge, s * 0.63, 0.87, 1.72, 1.23, 0.07, 0.61);
    for (let i of [0.28, 0.98]) {
      box(turret, dark, s * i, 0.53, 2.02, 0.065, 0.66, 0.05);
      box(turret, 0x858470, s * i, 0.56, 2.056, 0.107, 0.12, 0.04);
    }
    for (let i = -1; i <= 1; i++) box(turret, base, s * 1.56, 0.54, i * 0.65, 0.24, 0.51, 0.61, paint);
    box(turret, 0xd8b34e, s * 1.691, 0.54, 0, 0.022, 0.48, 0.18);
    cyl(turret, edge, s * 1.02, 0.98, 1, 0.085, 0.38);
    cyl(turret, 0x22241f, s * 1.02, 1.87, 1, 0.014, 1.64).rotation.z = -s * 0.06;
  }
  box(turret, base, 0, 0.54, -1.55, 0.98, 0.83, 0.83, paint);
  for (let [z, r, d, c] of [
    [-2.89, 0.135, 5.64, base],
    [-0.87, 0.27, 0.98, base],
    [-1.42, 0.22, 0.18, edge],
    [-3.16, 0.2, 0.96, base],
    [-5.44, 0.195, 0.66, base],
    [-5.78, 0.143, 0.02, 0x111210],
  ]) {
    cyl(gun, c, 0, 0, z, r, d, 'z', c === base ? paint : metal);
  }
  bake(gun);
  bake(turret);
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#efeada';
  ctx.font = 'bold 58px monospace';
  ctx.fillText(enemy ? '18' : '01', 29, 53);
  const label = new T.Mesh(
    new T.PlaneGeometry(0.71, 0.355),
    new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true }),
  );
  label.position.set(0.62, 0.53, 2.055);
  turret.add(label);
  const modules = { left, right, gun, turret, engine, hull };
  const surfaces = [];
  // Only solid model geometry participates in hit testing. Exclude the ground shadow and decals.
  for (const [id, node] of Object.entries(modules)) {
    const meshes = node.children.filter((m) => m.isMesh && m !== label);
    if (node.belt) meshes.push(...node.belt.children);
    for (const mesh of meshes) {
      mesh.userData.module = id;
      mesh.material = mesh.material.clone();
      surfaces.push(mesh);
    }
    if (node.belt) {
      const s = id === 'left' ? -1 : 1;
      const broken = group(node);
      for (let i = 0; i < 10; i++) {
        const pad = box(
          broken,
          0x453831,
          s * (1.57 + i * 0.038),
          0.12 + max(0, 3 - i) * 0.23,
          3.18 + i * 0.2,
          0.85,
          0.13,
          0.206,
        );
        pad.rotation.set(i < 4 ? 0.82 : 0.08, s * i * 0.032, 0.12 * sin(i * 2));
      }
      bake(broken);
      broken.visible = false;
      node.broken = broken;
    }
  }
  return { body, turret, gun, enemy, modules, surfaces };
}

// Each vehicle owns its material tints. Damage must not recolor other tanks.
function showDamage(u, id, stage) {
  for (const mesh of u.surfaces) {
    if (mesh.userData.module !== id) continue;
    mesh.material.color.setHex([0xffffff, 0xbf9675, 0x775247, 0x443332][stage]);
    mesh.material.emissive.setHex([0, 0x130700, 0x260a02, 0x100300][stage]);
  }
  const node = u.modules[id];
  if (node.belt) {
    node.belt.visible = stage < 3;
    node.belt.position.y = -0.065 * stage;
    node.belt.position.x = (id === 'left' ? -1 : 1) * stage * 0.075;
    node.broken.visible = stage === 3;
  }
  if (id === 'gun') {
    // Visual deformation stays separate from the aiming pivot.
    for (const m of node.children) m.rotation.x = stage === 3 ? -0.28 : 0;
  }
}
