'use strict';
// All geometry, encounter state and effects in this file belong to chapter 3.
const titanLife = 1000,
  legLife = 160,
  wakeRadius = 150,
  slamRadius = 21,
  laserRadius = 10;
let titan;
function meadowHeight(x, z) {
  return (
    7 +
    0.68 * sin(x * 0.023 + z * 0.013) +
    0.53 * cos(z * 0.025) +
    0.16 * sin(x * 0.082 - z * 0.043) +
    smooth(220, 700, hypot(x, z)) * (5 + 3 * cos(z * 0.01) + 2 * sin(x * 0.019))
  );
}
function titanRoad(x, z) {
  return min(abs(x), abs(z), abs(hypot(x, z) - 115));
}
function titanScenery() {
  villages = [
    ['南风集', -71, 135],
    ['东车站', 131, 59],
    ['灯塔村', 64, -128],
    ['灰草场', -120, -71],
    ['石桥镇', -391, 345],
    ['北沟', 255, -378],
    ['新营', 500, 280],
    ['高地', -367, -436],
  ];
  const roll = sequence(551, 89);
  for (const [, x, z] of villages)
    for (const side of [-1, 1])
      for (let i = -2; i <= 2; i++) {
        const px = x + side * roll(11, 18),
          pz = z + 21 * i + roll(-3, 3);
        if (titanRoad(px, pz) > 10)
          addObject(px, pz, 6.15, 7, (side * pi) / 2 + roll(-0.15, 0.15), roll() > 0.5 ? 'red' : 'slate');
      }
  for (let i = 0; i < 550; i++) {
    const x = roll(-995, 995),
      z = roll(-995, 995),
      r = roll(1, 3);
    if (
      hypot(x, z) < 55 ||
      titanRoad(x, z) < 13 ||
      obstacles.some((o) => hypot(o.x - x, o.z - z) < o.r + r + 4)
    )
      continue;
    addObject(x, z, r, r * 0.86, roll(0, pi), 'rock');
  }
}
function titanMap(c, stroke) {
  stroke((x) => [x, 0], '#d6bc86', 8);
  stroke((z) => [0, z], '#d6bc86', 8);
  c.beginPath();
  c.arc(0, 0, 115, 0, 2 * pi);
  c.stroke();
}
function buildTitan() {
  const root = group(scene),
    torso = group(root, 0, 12),
    hips = group(torso),
    chest = group(torso),
    cabin = group(torso, 0, 10, 1.4);
  const legs = [],
    arms = [],
    emitters = [],
    towers = [],
    targets = [];
  const iron = 0x283443,
    steel = 0x70808a,
    bone = 0xc2bda9,
    gold = 0xe88223,
    dark = 0x101922,
    ruby = 0xff2812,
    white = 0xffe7a8;
  const plates = new T.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.54,
    roughness: 0.55,
    envMapIntensity: 1.25,
    map: grit,
  });
  plates.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
      vec3 gritSample=texture2D(map,vMapUv*.145).rgb;
      diffuseColor.rgb *= .65 + .8 * gritSample.r;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.26,.23,.2),.36*smoothstep(.73,.94,gritSample.g));
    `,
    );
  };
  const lamps = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const soot = new T.MeshStandardMaterial({ color: 0x291f19, roughness: 0.92, metalness: 0.46 });
  const materials = [plates, lamps, soot];
  function plate(g, c, x, y, z, w, h, l, tilt = 0, roll = 0, mat = plates) {
    const m = box(g, c, x, y, z, w, h, l, mat);
    m.rotation.set(tilt, 0, roll);
    return m;
  }
  function disk(g, c, x, y, z, r, h, axis = 'z', mat = plates, n = 16) {
    return cyl(g, c, x, y, z, r, h, axis, mat, n);
  }
  function finish(g, part = 'body') {
    bake(g, true);
    for (const m of g.children)
      if (m.isMesh) {
        m.userData.part = part;
        targets.push(m);
      }
  }
  // Separate pivots keep both feet planted when the chassis crouches.
  for (const side of [-1, 1]) {
    const id = side === 1 ? 'left' : 'right';
    const leg = group(root, side * 4.65, 0, 0),
      foot = group(leg),
      shin = group(leg),
      thigh = group(leg, 0, 7);
    plate(foot, dark, 0, 0.65, 0.65, 5.6, 1.16, 8);
    plate(foot, steel, 0, 1.55, 0.15, 5, 1.35, 6.3, -0.1);
    for (let i = -1; i <= 1; i++) {
      plate(foot, iron, i * 1.82, 1.23, 3.56, 1.65, 1.58, 3.5, -0.21);
      plate(foot, bone, i * 1.82, 1.45, 4.96, 1.57, 0.5, 0.62, -0.21);
      for (let j = 0; j < 3; j++) plate(foot, steel, i * 1.82, 0.54, 3 + j * 0.91, 1.75, 0.77, 0.34);
    }
    for (const k of [-1, 1]) {
      disk(shin, dark, k * 1.29, 4.5, -0.75, 0.69, 5.8, 'y');
      disk(shin, steel, k * 1.29, 5, -0.75, 0.47, 5.9, 'y');
      disk(shin, iron, k * 2.1, 7, 0.7, 1.94, 0.86, 'x');
      disk(shin, gold, k * 2.56, 7, 0.7, 1.3, 0.32, 'x');
      disk(shin, dark, k * 2.77, 7, 0.7, 0.78, 0.29, 'x');
    }
    plate(shin, iron, 0, 4.55, 0.4, 3.88, 5.9, 3.46, 0.16);
    plate(shin, gold, 0, 5.13, 2.2, 4.5, 4.77, 1.3, 0.16);
    for (let i = 0; i < 4; i++)
      plate(shin, dark, 0, 3.7 + i * 0.51, 2.72 + i * 0.087, 3.12, 0.22, 0.25, 0.16);
    plate(shin, bone, 0, 7.24, 2.5, 4.64, 1.78, 2.28, -0.32);
    plate(shin, ruby, 0, 7.26, 3.73, 2.56, 0.32, 0.17, 0, 0, lamps);
    plate(thigh, iron, 0, 2.9, 0, 3.4, 6.7, 3.4, -0.18, -side * 0.15);
    plate(thigh, steel, side * 0.85, 3.54, 1, 3.3, 4, 2, -0.17, -side * 0.15);
    for (let i = 0; i < 3; i++)
      plate(thigh, dark, side * 0.81, 2.24 + i * 0.54, 2.26 - i * 0.1, 2.38, 0.21, 0.2);
    for (const g of [foot, shin, thigh]) finish(g, id);
    legs.push({ leg, foot, shin, thigh, side, id });
  }
  disk(hips, dark, 0, 1, 0, 4.8, 4.1, 'y');
  plate(hips, steel, 0, 0, 0, 11.8, 2.38, 5.7);
  for (let i = -3; i <= 3; i++) plate(hips, iron, i * 1.43, 0, 3.14, 1.28, 2.54, 0.89, 0.14);
  finish(hips);
  plate(chest, iron, 0, 5.74, 0, 13.85, 7.9, 7.61);
  plate(chest, dark, 0, 6.25, -3.67, 9.9, 7.66, 3.3);
  for (let j = 0; j < 10; j++) plate(chest, steel, 0, 3.6 + j * 0.54, -5.4, 8.5, 0.18, 0.62, -0.24);
  // Concentric rotating core, armoured collar and flanking heat exchangers.
  for (const [z, r, c] of [
    [3.4, 3.81, steel],
    [4, 3.55, dark],
    [4.35, 2.92, gold],
    [4.68, 2.55, iron],
    [4.9, 2.12, dark],
  ])
    disk(chest, c, 0, 5.5, z, r, 0.81);
  const core = group(chest, 0, 5.5, 5.4);
  disk(core, ruby, 0, 0, 0, 1.86, 0.28, 'z', lamps);
  disk(core, white, 0, 0, 0.18, 1.14, 0.24, 'z', lamps);
  for (let i = 0; i < 12; i++) {
    const a = (i * pi) / 6;
    plate(core, iron, 2.05 * sin(a), 2.05 * cos(a), 0.22, 0.44, 1, 0.32, 0, -a);
    plate(core, white, 3.08 * sin(a), 3.08 * cos(a), -0.75, 0.19, 0.36, 0.25, 0, -a, lamps);
  }
  finish(core);
  for (const side of [-1, 1]) {
    plate(chest, bone, side * 5.33, 7.54, 3.85, 5.38, 2.96, 2.03, 0.15, side * 0.26);
    plate(chest, iron, side * 5.37, 4.33, 3.91, 3.44, 3.03, 1.64, 0.09, side * 0.16);
    for (let i = 0; i < 5; i++)
      plate(chest, steel, side * 5.39, 3.4 + 0.45 * i, 4.97, 2.38, 0.2, 0.44, 0.21, side * 0.13);
    const x = side * 9.47;
    disk(chest, dark, x, 6, 0, 3.16, 6.44, 'x');
    plate(chest, gold, x, 8.13, 0, 6.19, 4.95, 7.9, 0.08, side * -0.18);
    plate(chest, iron, x, 10.57, -0.17, 6.64, 0.93, 7.26, 0.08, side * -0.18);
    plate(chest, dark, x, 7.37, 3.95, 5.4, 1.7, 0.51);
    for (let j = -2; j <= 2; j++) plate(chest, gold, x + j, 7.39, 4.26, 0.48, 1.48, 0.18, 0, -0.44);
    for (let j = 0; j < 5; j++) plate(chest, iron, side * 12.45, 7 + j * 0.53, 0.6, 1, 0.24, 4.91);
    const arm = group(torso, side * 10.46, 4.54, 0);
    disk(arm, steel, 0, 0, 0, 2.44, 4.9, 'x');
    disk(arm, iron, side * 2.58, 0, 0, 1.78, 0.42, 'x');
    disk(arm, gold, side * 2.87, 0, 0, 0.91, 0.27, 'x');
    disk(arm, dark, 0, 0, 3.41, 2.32, 6.08);
    disk(arm, steel, 0, 0, 3.1, 2.42, 2.39);
    for (let j = 0; j < 6; j++) {
      const a = (j * pi) / 3;
      disk(arm, iron, 1.21 * sin(a), 1.21 * cos(a), 8.6, 0.54, 7.38);
      disk(arm, steel, 1.21 * sin(a), 1.21 * cos(a), 12.1, 0.46, 0.66);
      disk(arm, dark, 1.21 * sin(a), 1.21 * cos(a), 12.46, 0.31, 0.12);
    }
    for (const z of [6.8, 9.6, 11.62]) disk(arm, z === 9.6 ? gold : iron, 0, 0, z, 2.04, 0.59);
    finish(arm);
    arms.push(arm);
    const tower = group(torso, side * 5.9, 7.6, -4.65);
    tower.rotation.z = -side * 0.15;
    towers.push(tower);
    plate(tower, iron, 0, 1.53, 0, 3.68, 9.57, 4.61);
    plate(tower, gold, 0, 4.73, 0, 4.15, 4.47, 4.96);
    for (let i = 0; i < 4; i++) plate(tower, dark, 0, 3.1 + i * 0.76, 2.49, 3.44, 0.32, 0.3);
    for (const k of [-1, 1]) {
      const offset = k * 1.1;
      disk(tower, dark, offset, 9.23, 0, 1, 6.55, 'y');
      for (let j = 0; j < 5; j++)
        disk(tower, j === 4 ? steel : iron, offset, 7.48 + j * 1.14, 0, 1.13, 0.63, 'y');
      disk(tower, ruby, offset, 12.55, 0, 0.86, 0.22, 'y', lamps);
      emitters.push(group(tower, offset, 12.7, 0));
    }
    disk(tower, steel, 0, -3.78, 0, 1.86, 3, 'y');
    disk(tower, dark, 0, -5.18, 0, 2.41, 1.45, 'y');
    finish(tower);
  }
  finish(chest);
  // The collar slides into the chest as the cockpit rises above the shield.
  const fittings = group(cabin);
  disk(fittings, dark, 0, -1.65, 0, 2.14, 3.6, 'y');
  for (let i = 0; i < 4; i++)
    disk(fittings, i === 0 ? gold : steel, 0, -0.48 - i * 0.64, 0, 2.43, 0.24, 'y');
  plate(cabin, iron, 0, 1.86, 0, 6.92, 4.42, 5.96);
  plate(cabin, bone, 0, 4.1, -0.16, 7.26, 0.86, 6.4);
  plate(cabin, dark, 0, 2.1, 3.02, 6.26, 3.07, 1.1);
  plate(cabin, 0xff4b16, 0, 2.23, 3.62, 5.88, 1.85, 0.24, 0.1, 0, lamps);
  for (const side of [-1, 1]) {
    plate(cabin, steel, side * 3.31, 1.6, 1, 1.12, 3.91, 5.28, 0, side * -0.13);
    plate(cabin, dark, side * 1.7, 2.26, 3.86, 0.31, 2.33, 0.2, 0, -side * 0.37);
    disk(fittings, steel, side * 2.74, 5.15, -1, 0.12, 3.32, 'y');
    disk(fittings, ruby, side * 2.74, 6.81, -1, 0.24, 0.32, 'y', lamps);
  }
  disk(fittings, iron, 0, 4.52, 2.47, 0.84, 4.71);
  disk(fittings, dark, 0, 4.52, 4.93, 0.59, 0.32);
  finish(fittings);
  finish(cabin, 'cabin');
  const jets = [];
  for (const side of [-1, 1]) {
    const plume = new T.Mesh(
      new T.ConeGeometry(2.14, 12, 12),
      new T.MeshBasicMaterial({
        color: 0x86eaff,
        transparent: true,
        opacity: 0.77,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    );
    plume.rotation.z = pi;
    plume.position.set(side * 5.54, -3, -4.65);
    torso.add(plume);
    jets.push(plume);
    materials.push(plume.material);
  }
  // A rounded canopy with a narrow opening at the cockpit. Retract the
  // shoulder emitters into the chassis when the canopy rises.
  const canopy = new T.SphereGeometry(1, 64, 36, 0, 2 * pi, 0.21, pi / 2 - 0.21);
  const surface = canopy.attributes.position;
  for (let i = 0; i < surface.count; i++) {
    const h = surface.getY(i);
    surface.setY(i, h * (1.97 - 1.28 * h + 0.31 * h * h));
  }
  canopy.computeVertexNormals();
  const shield = new T.Mesh(
    canopy,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      uniforms: { time: { value: 0 } },
      vertexShader: `varying vec3 p; varying float rim;
      void main(){p=position; vec4 v=modelViewMatrix*vec4(position,1.);
        rim=1.-abs(dot(normalize(normalMatrix*normal),normalize(-v.xyz))); gl_Position=projectionMatrix*v;}`,
      fragmentShader: `varying vec3 p; varying float rim; uniform float time;
      void main(){
        vec2 q=vec2(atan(p.x,p.z)*6.366,p.y*10.);
        q.x+=.5*mod(floor(q.y),2.);
        vec2 f=abs(fract(q)-.5);
        float grid=smoothstep(.477,.495,max(f.x,f.y));
        float pulse=pow(max(0.,cos(p.y*13.-time*4.)),14.);
        gl_FragColor=vec4(.11,.74,1.,.07+.28*grid+.15*pulse+.48*rim*rim);
      }`,
    }),
  );
  shield.scale.set(21, 18.2, 21);
  root.add(shield);
  materials.push(shield.material);
  const beams = [];
  for (let i = 0; i < 4; i++) {
    const beam = group(scene);
    for (const [r, color, opacity] of [
      [0.36, 0xfff6bd, 1],
      [0.78, 0xff2620, 0.85],
      [1.44, 0xff2306, 0.26],
    ]) {
      const mat = new T.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        blending: T.AdditiveBlending,
        depthWrite: false,
      });
      beam.add(new T.Mesh(new T.CylinderGeometry(r, r, 1, 10), mat));
      materials.push(mat);
    }
    beams.push(beam);
  }
  const warning = titanWarning();
  materials.push(warning.material);
  return {
    root,
    torso,
    core,
    cabin,
    chest,
    legs,
    arms,
    targets,
    towers,
    shield,
    jets,
    emitters,
    beams,
    warning,
    materials,
    soot,
    lamps,
  };
}
// Conform the warning to the current ground, including earlier craters.
// Its outer edge stays fixed while the darker inner disk expands.
function titanWarning() {
  const geometry = new T.PlaneGeometry(2, 2, 68, 68);
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: { progress: { value: 0 }, slam: { value: 0 } },
    vertexShader: `varying vec2 q;void main(){q=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 q;uniform float progress,slam;
    void main(){
      float d=length(q); if(d>1.) discard;
      float inside=1.-smoothstep(progress-.015,progress,d);
      float edge=smoothstep(.96,.976,d);
      float ticks=step(.84,d)*step(.82,cos(atan(q.x,q.y)*32.));
      float band=1.-smoothstep(.005,.021,abs(d-progress));
      float crosshair=(1.-step(.009,min(abs(q.x),abs(q.y))))*(1.-slam);
      float flare=max(max(ticks,edge),max(band,crosshair));
      vec3 base=mix(vec3(1.,.026,.012),vec3(.53,.003,.025),inside);
      gl_FragColor=vec4(mix(base,vec3(1.,.18,.075),flare),max(.34+.37*inside,.94*flare));
    }`,
  });
  const disk = new T.Mesh(geometry, material);
  disk.renderOrder = 4;
  scene.add(disk);
  return disk;
}
function markDanger(x, z, radius, slam) {
  const disk = titan.warning,
    { position, uv } = disk.geometry.attributes;
  disk.position.set(x, 0, z);
  for (let i = 0; i < position.count; i++) {
    const dx = (uv.getX(i) * 2 - 1) * radius,
      dz = (uv.getY(i) * 2 - 1) * radius;
    position.setXYZ(i, dx, ground(x + dx, z + dz) + 0.16, dz);
  }
  position.needsUpdate = true;
  disk.geometry.computeBoundingSphere();
  disk.material.uniforms.progress.value = 0;
  disk.material.uniforms.slam.value = Number(slam);
  disk.visible = true;
}
function resetTitan() {
  if (titan) disposeTitan();
  titan = {
    ...buildTitan(),
    kind: 'titan',
    enemy: true,
    x: 0,
    z: 0,
    r: 9,
    hp: titanLife,
    left: legLife,
    right: legLife,
    altitude: 0,
    angle: 0,
    stride: 0,
    cycle: 0,
    slow: 0,
    crouch: 0,
    crushed: new Set(),
    phase: 'idle',
    elapsed: 0,
    duration: 0,
    wait: 0,
    profile: chapterTypes[2],
  };
  titan.warning.visible = false;
  for (const beam of titan.beams) beam.visible = false;
  $('titanStatus').hidden = false;
  poseTitan(0);
}
function disposeTitan() {
  if (!titan) return;
  for (const o of titan.crushed) {
    o.down = false;
    syncCrushedRock(o);
  }
  for (const node of [titan.root, titan.warning, ...titan.beams]) {
    scene.remove(node);
    node.traverse((m) => m.geometry?.dispose());
  }
  for (const material of titan.materials) material.dispose();
  $('titanStatus').hidden = true;
  titan = null;
}
function poseTitan(dt) {
  const b = titan,
    air = b.altitude > 0,
    down = b.phase === 'fall' || b.phase === 'fallen';
  b.crouch += clamp(Number(b.phase === 'shield') - b.crouch, -dt * 3.6, dt * 3.6);
  const fall = down ? smooth(0.34, 2.15, b.elapsed) : 0;
  const walk = b.phase === 'walk' && (b.left || b.right) && distance(b, player) > 35;
  b.root.position.set(b.x, ground(b.x, b.z) + b.altitude + fall * 4.1, b.z);
  b.root.rotation.set(-1.56 * fall, b.angle, 0.08 * fall, 'YXZ');
  b.torso.position.y =
    12 - 4.4 * b.crouch + (0.15 * sin(clock * 3) + 0.39 * abs(sin(b.stride))) * Number(!!walk);
  b.core.rotation.z = clock * 1.26;
  b.chest.position.y = -2.35 * b.crouch;
  for (const tower of b.towers) {
    tower.scale.y = 1 - 0.62 * b.crouch;
    tower.position.y = 7.6 - 3.3 * b.crouch;
  }
  b.shield.visible = b.phase === 'shield';
  b.shield.material.uniforms.time.value = clock;
  for (const leg of b.legs) {
    const step = walk && b[leg.id] ? leg.side * sin(b.stride) : 0;
    leg.leg.position.set(leg.side * 4.65, max(0, step) * 1.22, step * 2.45);
    leg.thigh.rotation.x = -0.78 * b.crouch - step * 0.36;
    leg.shin.rotation.x = 0.28 * b.crouch + (b[leg.id] ? 0 : -0.19);
    leg.leg.rotation.x = air ? -0.37 : 0;
    if (!b[leg.id] && !down && fxRandom() < dt * 4)
      puff(leg.shin.localToWorld(new V(0, 6, 2)), 0x28282a, 4, 1.3, 0.85);
  }
  for (const jet of b.jets) {
    jet.visible = air;
    jet.scale.y = 0.81 + 0.19 * sin(clock * 52);
  }
  for (const arm of b.arms) {
    arm.position.y = 4.54 - 1.65 * b.crouch;
    if (b.phase === 'spray' && b.aimPoint) {
      arm.rotation.set(0, 0, 0);
      arm.lookAt(b.aimPoint);
    } else arm.rotation.set(air ? 1.17 : 0.36 + 0.49 * b.crouch + 0.015 * sin(clock * 4), 0, 0);
  }
  b.root.updateMatrixWorld(true);
}
// Cast against the articulated, baked surfaces only. FX and the translucent
// dome never hide a valid cockpit hit.
const titanRay = new T.Raycaster();
function titanContact(from, dir, limit) {
  const b = titan;
  if (!b.hp || from.distanceToSquared(b.root.position) > (limit + 40) ** 2) return null;
  titanRay.set(from, dir);
  titanRay.far = limit;
  return titanRay.intersectObjects(b.targets, false)[0];
}
function titanDamage(amount, name) {
  if (!player.hp) return;
  player.hp = max(0, player.hp - amount);
  damage = 1;
  repairTime = 0;
  $('warning').textContent = name + '　耐久 −' + amount;
  warningUntil = clock + 1.6;
  if (!player.hp) explode(player.body.position, true);
}
function titanPhase(phase, duration) {
  const b = titan;
  b.phase = phase;
  b.elapsed = 0;
  b.duration = duration;
  b.warning.visible = false;
  b.shield.visible = phase === 'shield';
  for (const beam of b.beams) beam.visible = false;
  if (phase === 'walk') {
    b.wait = 1.6;
    b.altitude = 0;
  }
  if (phase === 'laser') {
    b.lock = new V(player.x, ground(player.x, player.z), player.z);
    markDanger(b.lock.x, b.lock.z, laserRadius, false);
    boom(0.45);
  }
  if (phase === 'rise') {
    b.start = new V(b.x, 0, b.z);
    b.destination = new V(
      clamp(player.x + rand(-4, 4), -985, 985),
      0,
      clamp(player.z + rand(-4, 4), -985, 985),
    );

    dustCloud(b.root.position, 0xb79b78, 16, 4);
    boom(1.2);
  }
  if (phase === 'spray') {
    b.burst = -1;
    b.aimPoint = null;
  }
  if (phase === 'charge') markDanger(b.x, b.z, slamRadius, true);
  if (phase === 'shield') {
    b.wait = 1;
    boom(0.4);
  }
  if (phase === 'fall') {
    b.dropHeight = b.altitude;
    b.explosions = 0;
    // Shots already in flight must not turn the victory animation into a defeat.
    for (const r of rounds) if (r.u === b) r.cancelled = true;
    for (const mesh of b.targets) if (mesh.material === b.lamps) mesh.material = b.soot;
    explode(b.core.getWorldPosition(new V()), true);
  }
}
function hitTitan(part, p) {
  const b = titan;
  if (!b.hp) return;
  const leg = part === 'left' || part === 'right';
  noticeTime = clock + 1.25;
  if (b.phase === 'idle' || (b.phase === 'shield' && part !== 'cabin') || (leg && !b[part])) {
    $('feedback').textContent =
      b.phase === 'idle'
        ? '进入 150 米内激活机甲'
        : b.phase === 'shield'
          ? '屏障阻挡 · 瞄准驾驶舱'
          : '机械腿已损毁';
    return;
  }
  const amount = min(b.hp, leg ? min(b[part], 40) : part === 'cabin' ? 75 : 44);
  b.hp -= amount;
  const name = leg ? (part === 'left' ? '左腿' : '右腿') : part === 'cabin' ? '驾驶舱' : '机体';
  $('feedback').textContent = name + '　−' + amount;
  if (leg) {
    b[part] -= amount;
    if (!b[part]) {
      for (const m of b.targets) if (m.userData.part === part) m.material = b.soot;
      explode(p, true);
      $('feedback').textContent = name + '损毁 · ' + (b.left || b.right ? '飞行失效' : '移动失效');
      if (['rise', 'spray', 'charge', 'slam'].includes(b.phase)) {
        b.dropHeight = b.altitude;
        titanPhase('abort', 0.85);
      }
    }
  }
  if (!b.hp) titanPhase('fall', 3.2);
}
function syncCrushedRock(o) {
  const bind = o.binding;
  if (!bind) return;
  const zero = new T.Matrix4().makeScale(0, 0, 0);
  bind.stoneBatch.setMatrixAt(bind.index, o.down ? zero : o.matrix);
  bind.stoneBatch.instanceMatrix.needsUpdate = true;
  if (bind.shadow) {
    bind.shadeBatch.setMatrixAt(bind.shade, o.down ? zero : bind.shadow);
    bind.shadeBatch.instanceMatrix.needsUpdate = true;
  }
}
function titanCrush(x, z, radius) {
  const seen = new Set();
  nearbySolids(x, z, radius + 7, (o) => {
    if (seen.has(o) || hypot(o.x - x, o.z - z) > radius + o.r) return;
    seen.add(o);
    if (o.kind === 'tree') topple(o, o.x - x, o.z - z);
    if (o.kind === 'house') {
      const point = new V(o.x, ground(o.x, o.z) + 1, o.z);
      while (!o.down) damageHouse(o, point);
    }
    if (o.kind === 'rock') {
      o.down = true;
      for (let i = stoneScars.length - 1; i >= 0; i--) {
        if (stoneScars[i].userData.rock === o) dropScar(stoneScars.splice(i, 1)[0]);
      }
      titan.crushed.add(o);
      syncCrushedRock(o);
      ejectChips(new V(o.x, o.h, o.z), upAxis, 20, 'rock', 8);
    }
  });
}
function titanImpact(laser) {
  const b = titan;
  const center = laser ? b.lock : new V(b.x, ground(b.x, b.z), b.z);
  const radius = laser ? laserRadius : slamRadius;
  if (laser) excavate(center, true, true);
  titanCrush(center.x, center.z, radius);
  if (distance(player, center) <= radius) {
    titanDamage(laser ? 42 : 18, laser ? '激光轰击' : '落地震击');
    if (!laser) {
      b.slow = 3.5;
      b.knock = 0.45;
      player.speed *= 0.32;
    }
  }
  explode(center, true);
  burstSparks(center, upAxis, 150, 23);
  ejectChips(center, upAxis, 75, 'dirt', 15);
  for (let i = 0; i < 18; i++) {
    const a = (2 * pi * i) / 18,
      x = center.x + radius * 0.78 * cos(a),
      z = center.z + radius * 0.78 * sin(a);
    const pos = new V(x, ground(x, z) + 0.35, z);
    puff(pos, laser ? 0xff421e : 0xd0b598, laser ? 12 : 9, 0.72, 0.95, laser);
    dustCloud(pos, 0x977960, 3, 3);
  }
}
// Move an overlapping hull out from under a landing foot over several
// frames. Leave tanks outside the footprint where they stopped.
function landingPush(dt) {
  const b = titan;
  if (!b.knock) return;
  const gap = distance(player, b);
  const angle = gap > 0.01 ? atan2(player.x - b.x, player.z - b.z) : b.angle;
  const step = min(max(0, 14 - gap), 36 * dt);
  b.knock = max(0, b.knock - dt);
  const x = player.x + sin(angle) * step,
    z = player.z + cos(angle) * step;
  if (step && !vehicleContact(player, x, z, player.angle, true)) {
    player.x = x;
    player.z = z;
  }
}
function stretchBeam(beam, start, end) {
  const delta = end.clone().sub(start);
  beam.position.lerpVectors(start, end, 0.5);
  beam.scale.y = max(0.01, delta.length());
  beam.quaternion.setFromUnitVectors(upAxis, delta.normalize());
  beam.visible = true;
}
function laserBeams() {
  const b = titan,
    t = b.elapsed;
  for (let i = 0; i < 4; i++) {
    const start = b.emitters[i].getWorldPosition(new V());
    if (t < 0.9) {
      const delta = new V((i % 2 ? 1 : -1) * 10, 96, 0).applyAxisAngle(upAxis, b.angle);
      const top = start.clone().addScaledVector(delta, smooth(0, 0.65, t));
      start.addScaledVector(delta, smooth(0.58, 0.9, t));
      stretchBeam(b.beams[i], start, top);
    } else if (t > 2.37) {
      const point = b.lock.clone().add(new V(i < 2 ? -2.6 : 2.6, 0, i % 2 ? -2.6 : 2.6));
      const top = point.clone().add(new V(0, 105, 0));
      const bottom = top.clone().lerp(point, smooth(2.37, 2.9, t));
      stretchBeam(b.beams[i], top, bottom);
    } else b.beams[i].visible = false;
  }
}
function titanShot(spray) {
  const b = titan;
  const from = spray
    ? b.arms[b.shotIndex++ % 2].localToWorld(new V(0, 0, 12.5))
    : b.cabin.localToWorld(new V(0, 4.52, 5.12));
  const target = spray ? b.aimPoint.clone() : player.body.position.clone().add(new V(0, 1.35, 0));
  const speed = spray ? 138 : b.profile.shotSpeed;
  if (spray) {
    target.x += rand(-0.65, 0.65);
    target.z += rand(-0.65, 0.65);
  }
  target.y += 0.5 * shellDrop * (from.distanceTo(target) / speed) ** 2;
  const velocity = target.sub(from).normalize().multiplyScalar(speed);
  const round = spawnRound(b, from, velocity);
  round.spray = spray;
  if (spray) round.m.scale.setScalar(0.67);
  puff(from, 0xffb246, spray ? 2.4 : 5, 0.17, 1, true);
  boom(spray ? 0.08 : 0.38);
}
function updateSpray() {
  const b = titan;
  const index = min(4, Math.floor(b.elapsed / 0.6));
  if (index !== b.burst) {
    b.burst = index;
    const angle = rand(0, 2 * pi),
      r = Math.sqrt(rand()) * (slamRadius - 0.8);
    const x = b.x + r * cos(angle),
      z = b.z + r * sin(angle);
    b.aimPoint = new V(x, ground(x, z), z);
    b.toFire = rand() < 0.5 ? 3 : 4;
    b.wait = index * 0.6;
    poseTitan(0);
  }
  while (b.toFire && b.elapsed >= b.wait) {
    titanShot(true);
    b.toFire--;
    b.wait += 0.12;
  }
}
function chooseTitanSkill() {
  const b = titan;
  if (b.cycle === 1 && (!b.left || !b.right)) b.cycle = 2;
  const next = b.cycle;
  b.cycle = (next + 1) % 3;
  if (next === 0) titanPhase('laser', 2.9);
  if (next === 1) titanPhase('rise', 1.65);
  if (next === 2) titanPhase('shield', 10);
}
function updateTitan(dt) {
  const b = titan;
  const gap = distance(b, player);
  if (b.phase === 'idle') {
    if (gap > wakeRadius) return;
    active = true;
    titanPhase('walk', 3.4);
  }
  b.slow = max(0, b.slow - dt);
  b.elapsed += dt;
  const t = clamp(b.elapsed / b.duration, 0, 1);
  const finished = b.elapsed + 1e-7 >= b.duration;
  if (b.hp) {
    const wanted = atan2(player.x - b.x, player.z - b.z);
    if (b.phase === 'walk' && (b.left || b.right))
      b.angle += clamp(wrap(wanted - b.angle), -dt * 1.42, dt * 1.42);
    // The chassis stays planted in defence. Only the upper assembly turns.
    b.torso.rotation.y += clamp(wrap(wanted - b.angle - b.torso.rotation.y), -dt * 1.8, dt * 1.8);
  }
  switch (b.phase) {
    case 'walk':
      if ((b.left || b.right) && gap > 35) {
        const step = dt * (b.left && b.right ? 3.1 : 1.65);
        b.x += ((player.x - b.x) * step) / gap;
        b.z += ((player.z - b.z) * step) / gap;
        b.stride += step * 0.94;
        titanCrush(b.x, b.z, 7);
      }
      if (finished) chooseTitanSkill();
      break;
    case 'laser':
      laserBeams();
      b.warning.material.uniforms.progress.value = t;
      if (finished) {
        titanImpact(true);
        titanPhase('afterglow', 0.4);
        for (const beam of b.beams) beam.visible = true;
      }
      break;
    case 'afterglow':
      for (const beam of b.beams) beam.scale.x = beam.scale.z = 1 - t;
      if (finished) {
        for (const beam of b.beams) beam.scale.x = beam.scale.z = 1;
        titanPhase('walk', 4);
      }
      break;
    case 'rise': {
      const p = b.start.clone().lerp(b.destination, smooth(0.18, 1, t));
      b.x = p.x;
      b.z = p.z;
      b.altitude = 36 * smooth(0, 0.76, t);
      if (finished) {
        titanPhase('spray', 3);
        b.shotIndex = 0;
        updateSpray();
      }
      break;
    }
    case 'spray':
      updateSpray();
      if (finished) titanPhase('charge', 3.5);
      break;
    case 'charge':
      b.warning.material.uniforms.progress.value = t;
      if (finished) {
        titanPhase('slam', 0.4);
        b.warning.visible = true;
      }
      break;
    case 'slam':
      b.altitude = 36 * (1 - t * t);
      if (finished) {
        titanImpact(false);
        titanPhase('walk', 4);
      }
      break;
    case 'abort':
      b.altitude = b.dropHeight * (1 - t * t);
      if (finished) {
        titanCrush(b.x, b.z, 8);
        b.knock = 0.45;
        titanPhase('walk', 4);
      }
      break;
    case 'shield':
      if (finished) {
        // Include the tenth volley before returning to pursuit.
        if (b.wait <= 10) titanShot(false);
        titanPhase('walk', 4);
      }
      break;
    case 'fall':
      b.altitude = b.dropHeight * (1 - smooth(0, 0.72, b.elapsed));
      if (b.explosions < 6 && b.elapsed >= 0.29 * (b.explosions + 1)) {
        b.explosions++;
        const pos = b.root.localToWorld(new V(rand(-7, 7), rand(9, 23), rand(-3, 4)));
        explode(pos, true);
        burstSparks(pos, upAxis, 82, 17);
      }
      if (b.explosions === 6 && b.elapsed >= 2.12) {
        b.explosions++;
        const pos = b.root.localToWorld(new V(0, 17, 0));
        dustCloud(pos, 0x5b4936, 28, 6);
        explode(pos, true);
      }
      if (finished) b.phase = 'fallen';
      break;
  }
  poseTitan(dt);
  if ((b.phase === 'walk' || b.phase === 'shield') && b.elapsed + 1e-7 >= b.wait) {
    titanShot(false);
    b.wait += b.phase === 'shield' ? 1 : 3;
  }
}
function titanSymbol(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(pi / 4);
  ctx.fillStyle = '#d93924';
  ctx.strokeStyle = '#fff0c1';
  ctx.lineWidth = 2.8;
  ctx.fillRect(-11, -11, 22, 22);
  ctx.strokeRect(-11, -11, 22, 22);
  ctx.fillStyle = '#fff0c1';
  ctx.fillRect(-4, -4, 8, 8);
  ctx.restore();
}
function titanAtlas(ctx) {
  const x = 500 + titan.x / 2,
    z = 500 + titan.z / 2;
  if (titan.phase === 'idle') {
    ctx.beginPath();
    ctx.arc(x, z, wakeRadius / 2, 0, pi * 2);
    ctx.strokeStyle = '#ff8f51';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  titanSymbol(ctx, x, z);
}
function titanRadar(ctx) {
  const angle = atan2(titan.x - player.x, player.z - titan.z) - yaw;
  const d = min(177, distance(titan, player) * radarScale);
  const x = sin(angle) * d,
    z = -cos(angle) * d;
  if (titan.phase === 'idle') {
    ctx.beginPath();
    ctx.arc(x, z, wakeRadius * radarScale, 0, pi * 2);
    ctx.strokeStyle = '#f28b54';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  titanSymbol(ctx, x, z);
}
const titanLabels = {
  idle: '休眠 · 接近至 150 m',
  walk: '追击',
  laser: '激光锁定 · 驶离红圈',
  afterglow: '激光轰击',
  rise: '升空',
  spray: '空中扫射',
  charge: '震击蓄力 · 驶离红圈',
  slam: '震击',
  abort: '飞行中断',
  shield: '屏障 · 瞄准驾驶舱',
  fall: '核心崩溃',
  fallen: '已摧毁',
};
function titanHud() {
  const b = titan;
  $('countLabel').textContent = '距离';
  $('remaining').textContent = Math.round(distance(player, b)) + ' m';
  $('titanLife').textContent = b.hp + ' / ' + titanLife;
  $('titanBar').style.setProperty('--hp', (100 * b.hp) / titanLife + '%');
  $('titanLeft').textContent = '左腿 ' + (b.left || '损毁');
  $('titanRight').textContent = '右腿 ' + (b.right || '损毁');
  const timed = ['laser', 'charge', 'shield'].includes(b.phase);
  $('titanStatus').dataset.phase = b.phase;
  $('titanPhase').textContent =
    (!b.left && !b.right && b.phase === 'walk' ? '驻守' : titanLabels[b.phase]) +
    (timed ? ' ' + max(0, b.duration - b.elapsed).toFixed(1) + 's' : '');
  if (b.slow > 0) $('alert').textContent = '震击减速　' + b.slow.toFixed(1) + 's';
}
