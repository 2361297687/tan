'use strict';
const T = THREE,
  V = T.Vector3,
  pi = Math.PI,
  { sin, cos, abs, hypot, max, min, atan2 } = Math,
  clamp = (x, a, b) => max(a, min(b, x));
let seed = 706;
function rand(a = 0, b = 1) {
  seed = (seed * 16807) % 2147483647;
  return a + ((b - a) * seed) / 2147483647;
}
const renderer = new T.WebGLRenderer({
  canvas: $('world'),
  antialias: !touchDevice,
  powerPreference: 'high-performance',
});
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(54, 1, 0.18, 620);
// Layer 1 holds sub-pixel decoration omitted from the reflection pass.
camera.layers.enable(1);
scene.fog = new T.FogExp2(0xb1bfca, 0.0059);
const resources = new Promise((resolve) => {
  T.DefaultLoadingManager.onLoad = resolve;
});
const loader = new T.TextureLoader();
function texture(name, repeat = 1) {
  const map = loader.load(window.embeddedImages?.[name] ?? 'assets/' + name);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.repeat.set(repeat, repeat);
  map.anisotropy = name === 'armor.jpg' ? min(4, renderer.capabilities.getMaxAnisotropy()) : 1;
  map.minFilter = T.LinearMipmapLinearFilter;
  return map;
}
const skyMap = texture('alpine.jpg'),
  armor = texture('armor.jpg', 0.23),
  soil = texture('road.jpg'),
  grass = texture('grass.jpg');
const grit = texture('grit.jpg');
grit.colorSpace = T.NoColorSpace;
skyMap.wrapT = T.ClampToEdgeWrapping;
const terrainStyle = { value: 0 };
const sky = new T.Mesh(
  new T.SphereGeometry(490, 64, 32),
  new T.ShaderMaterial({
    uniforms: { panorama: { value: skyMap }, terrainStyle },
    side: T.BackSide,
    depthWrite: false,
    vertexShader:
      'varying vec3 dir; void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform sampler2D panorama; uniform float terrainStyle; varying vec3 dir;
 void main(){
   vec3 d=normalize(dir);
   vec2 uv=vec2(.5+atan(d.x,-d.z)/6.283185,(asin(d.y)*1.27+.323)/1.31);
   vec3 skyColor=texture2D(panorama,uv).rgb;
   // Sunlit haze over the distant pass.
   float h=max(dot(d,normalize(vec3(-46.,31.,-87.))),0.);
   vec3 sunTint=vec3(1.,.75,.45);
   vec3 air=mix(vec3(.57,.67,.8),vec3(1.,.82,.55),pow(h,10.));
   skyColor=mix(skyColor*vec3(.77,.91,1.08),air,.47*exp(-max(d.y,0.)*10.));
   skyColor+=sunTint*(.33*pow(h,12.)+.7*pow(h,90.)+2.*pow(h,1100.)+9.*smoothstep(.99996,.99999,h));
   skyColor=mix(vec3(.112,.097,.069),skyColor,smoothstep(-.23,-.055,d.y));
   if(terrainStyle>1.5) skyColor=mix(vec3(.533,.694,.799),skyColor,smoothstep(-.025,.092,d.y));
   gl_FragColor=vec4(skyColor,1.);
 #include <colorspace_fragment>
 }`,
  }),
);
// Convolve the same sky that is visible in the valley for rough reflections.
resources.then(() => {
  if (!renderer.capabilities.isWebGL2 || !renderer.extensions.has('EXT_color_buffer_float')) return;
  const generator = new T.PMREMGenerator(renderer),
    dome = new T.Scene();
  dome.add(sky.clone());
  scene.environment = generator.fromScene(dome, 0, 0.1, 550).texture;
  generator.dispose();
});
sky.renderOrder = 10;
scene.add(sky);
const sun = new T.DirectionalLight(0xffe0a7, 4.65);
sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -37, right: 37, top: 37, bottom: -37, near: 1, far: 230 });
const shadowSize = min(
  touchDevice ? 1536 : innerWidth * devicePixelRatio > 1600 ? 3072 : 2048,
  renderer.capabilities.maxTextureSize,
);
sun.shadow.mapSize.set(shadowSize, shadowSize);
const lightOffset = new V(-46, 31, -87);
sun.shadow.bias = -0.000055;
sun.shadow.normalBias = 0.016;
const sunForward = lightOffset.clone().normalize(),
  sunRight = new V(0, 1, 0).cross(sunForward).normalize(),
  sunUp = sunForward.clone().cross(sunRight);
function centerShadows(position) {
  const target = sun.target.position.copy(position),
    pitch = 74 / shadowSize;
  for (const axis of [sunRight, sunUp]) {
    const d = target.dot(axis);
    target.addScaledVector(axis, Math.round(d / pitch) * pitch - d);
  }
  sun.position.copy(target).add(lightOffset);
}
scene.add(sun, sun.target, new T.HemisphereLight(0xc7deff, 0xb2977f, 1.52));
// The broad colour variation and close grain use different repeat periods.
// The relief map is linear data; the other maps are sRGB albedos.
// gl_FragCoord.w = 1 / eye-space depth for the perspective lenses.
// Keep the native texture footprint at close range. Interpolate between mip
// levels in the sampler instead of swapping maps or resizing the framebuffer.
const lensScale = { value: 1 };
// Crop only the hidden edges behind the round sight. Projection in the
// visible square stays pixel-for-pixel identical to the gameplay camera.
const sightCamera = new T.PerspectiveCamera();
function renderLens() {
  if (!scoped) return camera;
  sightCamera.copy(camera, false);
  const p = sightCamera.projectionMatrix;
  p.elements[0] *= max(1, camera.aspect);
  p.elements[5] *= max(1, 1 / camera.aspect);
  sightCamera.projectionMatrixInverse.copy(p).invert();
  return sightCamera;
}
function distanceTextures(shader, terrain = false) {
  shader.uniforms.lensScale = lensScale;
  shader.fragmentShader =
    `
    uniform float lensScale;
    float viewDepth(){return 1./max(.0001,gl_FragCoord.w*lensScale);}
    vec4 surfaceSample(sampler2D imageMap,vec2 uv){
      float d=viewDepth();
      float bias=mix(-.68,.88,smoothstep(26.,108.,d))+1.24*smoothstep(108.,245.,d);
      ${
        terrain
          ? `
        // Split the long pixel footprint along the ground. Keep close
        // gravel sharp without forcing high anisotropy on every surface.
        vec2 dx=dFdx(uv),dy=dFdy(uv);
        float xx=dot(dx,dx),yy=dot(dy,dy);
        vec2 axis=xx>yy?dx:dy;
        float split=smoothstep(1.,9.,max(xx,yy)/max(1.e-12,min(xx,yy)))
                    *(1.-smoothstep(40.,90.,d));
        vec2 delta=axis*.245*split;
        bias-=1.28*split;
        return .5*(texture2D(imageMap,uv+delta,bias)+texture2D(imageMap,uv-delta,bias));
      `
          : `return texture2D(imageMap,uv,bias);`
      }

    }
  ` + shader.fragmentShader.replaceAll('texture2D(', 'surfaceSample(');
}
const earth = new T.MeshPhongMaterial({
  map: grass,
  vertexColors: true,
  shininess: 12,
  specular: 0x302c27,
});
earth.onBeforeCompile = (shader) => {
  shader.vertexShader =
    'attribute float cut; varying float vCut; varying vec2 vIce;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n vCut=cut; vIce=vec2(position.y-cut,normal.y);',
    );
  shader.uniforms.terrainStyle = terrainStyle;
  shader.uniforms.dirt = { value: soil };
  shader.uniforms.relief = { value: grit };
  shader.fragmentShader =
    'varying float vCut; varying vec2 vIce; uniform float terrainStyle; uniform sampler2D dirt, relief;\n' +
    shader.fragmentShader
      .replace(
        '#include <map_fragment>',
        `
     vec2 world=vMapUv*10.;
     vec2 stoneUV=world*.27;
     vec3 turf=texture2D(map,vMapUv).rgb;
     vec3 broad=texture2D(map,world*.019).rgb;
     vec3 pebbles=texture2D(dirt,stoneUV).rgb;
     vec3 dirtColor=texture2D(dirt,world*.082).rgb;
     vec3 gritNormal=texture2D(relief,stoneUV).rgb*2.-1.;
     float across=abs(vColor.b-0.5)*32.+.23*(pebbles.g-.25);
     float along=vColor.b<.5?world.y:world.x;
     float rut=1.-smoothstep(.24,.59,abs(across-1.61)+.16*turf.r);
     float grooves=smoothstep(-.1,.55,sin(along*26.+across*3.));
     float road=smoothstep(.10,.78,vColor.r+1.8*(dirtColor.g-turf.g)-.22);
     vec3 meadow=turf*mix(vec3(.31,.54,.48),vec3(.86,.88,.56),smoothstep(.085,.29,broad.g));
     float fineDetail=1.-smoothstep(35.,88.,viewDepth());
     vec3 aggregate=vec3(.31);
     vec2 flakes=vec2(0.);
     if(fineDetail>0.){
       aggregate=mix(aggregate,texture2D(dirt,world*1.47).rgb,fineDetail);
       flakes=(texture2D(relief,world*1.1).rg-.5)*fineDetail;
     }
     vec3 gravel=mix(dirtColor,pebbles,.74)*(.52+broad.r*.98);
     gravel*=.71+aggregate.r*.94+flakes.x*.62;
     gritNormal.xy+=flakes*.61;
     if(fineDetail>0.)meadow*=mix(1.,.83+.81*texture2D(map,world*.59).g,fineDetail);
     gravel*=1.-rut*(.27+.24*grooves);
     gravel=mix(gravel,meadow,.58*smoothstep(.15,.38,turf.g)*(1.-smoothstep(.15,.95,across)));
     if(terrainStyle>1.5){
       float frost=clamp(.62+gritNormal.x*.1+(.32-dirtColor.r)*.36+sin(world.y*.17)*.037,.35,.82);
       vec3 snow=vec3(.71,.84,.97)*frost;
       vec2 fissure=world*.34+gritNormal.xy*.03;
       float vein=abs(sin(fissure.x+.35*sin(fissure.y*1.32)+fissure.y*.68));
       float seam=1.-smoothstep(.008,.055+fwidth(vein),vein);
       vec3 blue=mix(vec3(.045,.24,.36),vec3(.34,.68,.81),frost+gritNormal.y*.29);
       vec2 wallUV=vec2(world.x+world.y*.7,vIce.x);
       float fracture=texture2D(dirt,wallUV*vec2(.042,.012)).r;
       float fault=texture2D(relief,wallUV*vec2(.175,.029)+fracture*.16).r;
       float strand=smoothstep(.44,.62,fault+fracture*.095);
       float band=sin(vIce.x*1.26+2.1*sin(world.x*.16)+7.*fracture+1.3*gritNormal.x);
       float cracks=abs(sin(wallUV.x*.69+fracture*1.75+sin(vIce.x*.25)*.39));
       float rift=1.-smoothstep(.04,.26+fwidth(cracks),cracks);
       vec3 face=mix(vec3(.012,.069,.12),vec3(.28,.62,.76),.17+.52*strand+fracture*.44);
       face*=.82+band*.105-rift*.48;
       face=mix(face,snow,smoothstep(32.,45.,vIce.x+4.*fault+fracture*4.));
       blue=mix(face,blue,smoothstep(.35,.86,vIce.y));
       float ice=max(1.-smoothstep(.28,1.63,vIce.x),1.-smoothstep(.35,.88,vIce.y));
       meadow=mix(snow,blue*(.88+seam*.2),ice);
       gravel=mix(meadow,vec3(.17,.225,.26)*(.92+gritNormal.r*.4),.58-.29*ice+.18*rut);
       gritNormal*=.41;
     }else if(terrainStyle>0.5){
       float ash=1.-smoothstep(119.,162.,length(world)+gritNormal.x*5.);
       meadow=mix(meadow,gravel*vec3(.58,.48,.42),ash);
     }
     float scorched=smoothstep(.005,.12,abs(vCut)+.018*(pebbles.r-.32));
     vec3 exposed=pebbles*vec3(.57,.39,.25)*(.53+gritNormal.r*.24);
     if(terrainStyle>1.5) exposed=mix(vec3(.04,.16,.24),vec3(.8,.94,1.),smoothstep(-.21,.18,vCut+gritNormal.r*.35));
     exposed*=mix(.32,1.38,smoothstep(-.58,.18,vCut));
     diffuseColor.rgb*=mix(mix(meadow,gravel,road)*vColor.g,exposed,scorched);
   `,
      )
      .replace('#include <color_fragment>', '')
      .replace(
        '#include <normal_fragment_maps>',
        `
     vec3 reliefVector=mat3(viewMatrix)*vec3(gritNormal.x,0.,-gritNormal.y);
     normal=normalize(normal+reliefVector*mix(.19,.63,road));
   `,
      )
      .replace(
        '#include <specularmap_fragment>',
        `
     float specularStrength = terrainStyle>1.5 ? .12+.69*(1.-smoothstep(.35,1.35,vIce.x)) : road*(.16+.64*rut);
   `,
      );
  distanceTextures(shader, true);
};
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
const pane = new T.MeshStandardMaterial({
  vertexColors: true,
  metalness: 0.52,
  roughness: 0.14,
  envMapIntensity: 1.46,
});
const timber = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, map: soil });
timber.onBeforeCompile = (shader) => {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <map_fragment>',
    `
    vec2 grainUV=vMapUv*vec2(1.27,.13);
    float knots=texture2D(map,grainUV*.51).r;
    float fibre=texture2D(map,grainUV+knots*.012).g;
    diffuseColor.rgb*=.54+fibre*1.54+knots*.56;`,
  );
  distanceTextures(shader);
};
const plaster = new T.MeshStandardMaterial({ map: soil, vertexColors: true, roughness: 0.91 });
// Use the local wall and roof planes so the shingles follow each house's pitch.
plaster.onBeforeCompile = (shader) => {
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <map_fragment>',
      `
    vec3 mottling=texture2D(map,vMapUv).rgb;
    vec2 tileUV=vMapUv*vec2(17.,20.);
    tileUV.x+=mod(floor(tileUV.y),2.)*.5;
    vec2 tile=fract(tileUV);
    vec2 aa=max(fwidth(vMapUv)*vec2(17.,20.),vec2(.012));
    float joint=smoothstep(.0,.08+aa.x,tile.x)*smoothstep(.0,.15+aa.y,tile.y);
    float variation=fract(sin(dot(floor(tileUV),vec2(24.2,7.1)))*347.1);
    vec3 terracotta=vec3(.58+.16*variation+.17*tile.y)*(.47+.53*joint);
    vec3 stucco=vec3(.67,.61,.48)*(.65+.82*mottling.r);
    float discolour=texture2D(map,vMapUv*vec2(2.8,.47)).g;
    stucco*=.79+.76*discolour;
    terracotta*=.77+.98*mottling.g;
    diffuseColor.rgb*=mix(terracotta,stucco,step(.85,vColor.r));
  `,
    )
    .replace(
      '#include <normal_fragment_maps>',
      `
    float tilt=(1.-step(.85,vColor.r))*(.17*sin(tile.x*6.283)+.38*(1.-joint));
    normal=normalize(normal+mat3(viewMatrix)*vec3(tilt+.17*(mottling.r-.27),.22*(mottling.g-.23),0.));`,
    );
  distanceTextures(shader);
};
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
function cyl(g, c, x, y, z, r, h, axis = 'y', mat, n = r > 0.12 ? 40 : 16) {
  const m = part(g, new T.CylinderGeometry(r, r, h, n), c, x, y, z, mat);
  if (axis === 'z') m.rotation.x = pi / 2;
  if (axis === 'x') m.rotation.z = pi / 2;
  return m;
}
// The inset grid is projected onto a rounded box in metres. Transform its
// normals back to unit-box space before applying the part's own scale.
const insetGrid = new T.BoxGeometry(1, 1, 1, 3, 3, 3).toNonIndexed();
function castPanel(scale) {
  const geo = insetGrid.clone(),
    { position, normal } = geo.attributes;
  const radius = min(0.032, 0.24 * min(scale.x, scale.y, scale.z));
  const core = scale.clone().multiplyScalar(0.5).addScalar(-radius);
  const q = new V(),
    n = new V();
  for (let i = 0; i < position.count; i++) {
    q.fromBufferAttribute(position, i);
    for (const axis of ['x', 'y', 'z']) {
      n[axis] = abs(q[axis]) > 0.4 ? Math.sign(q[axis]) : 0;
      q[axis] = Math.sign(q[axis]) * core[axis];
    }
    q.addScaledVector(n.normalize(), radius).divide(scale);
    n.multiply(scale).normalize();
    position.setXYZ(i, q.x, q.y, q.z);
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return geo;
}
// Bake fixed subassemblies into one draw per surface, with world-scale UVs.
function bake(g, vehicle = false) {
  const batches = new Map();
  g.children.slice().forEach((m) => {
    if (!m.isMesh || !m.userData.tint) return;
    m.updateMatrix();
    const rounded =
      vehicle &&
      m.geometry === cube &&
      min(m.scale.x, m.scale.y, m.scale.z) > 0.046 &&
      max(m.scale.x, m.scale.y, m.scale.z) > 0.38 &&
      !g.userData.phase;
    const geo = rounded
      ? castPanel(m.scale)
      : m.geometry.index
        ? m.geometry.toNonIndexed()
        : m.geometry.clone();
    geo.applyMatrix4(m.matrix);
    const { position: p, normal: n } = geo.attributes;
    if (!batches.has(m.material))
      batches.set(m.material, { position: [], normal: [], color: [], uv: [] });
    const b = batches.get(m.material);
    if (vehicle) {
      // Distances to the four borders of each plate, for chipped paint at the edges.
      b.border ??= [];
      const local = new V(),
        half = m.scale.clone().multiplyScalar(0.5);
      const inverse = m.matrix.clone().invert();
      for (let i = 0; i < p.count; i++) {
        if (m.geometry !== cube) {
          b.border.push(1, 1, 1, 1);
          continue;
        }
        local.fromBufferAttribute(p, i).applyMatrix4(inverse).multiply(m.scale);
        const side = Math.floor(i / (p.count / 3));
        const a = side === 0 ? 'z' : 'x',
          c = side === 1 ? 'z' : 'y';
        b.border.push(half[a] - local[a], half[a] + local[a], half[c] - local[c], half[c] + local[c]);
      }
    }
    for (let i = 0; i < p.count; i++) {
      if (g.userData.spin) (b.axle ??= []).push(...(m.userData.axle ?? [0, 0]));
      b.position.push(p.getX(i), p.getY(i), p.getZ(i));
      b.normal.push(n.getX(i), n.getY(i), n.getZ(i));
      b.color.push(...m.userData.tint.toArray());
      const f = m.material === stone ? 0.44 : m.material === plaster ? 0.19 : 1;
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
      geo.setAttribute(
        key,
        new T.Float32BufferAttribute(
          b[key],
          key === 'uv' || key === 'axle' ? 2 : key === 'border' ? 4 : 3,
        ),
      );
    const mesh = new T.Mesh(geo, mat);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
  }
}
function chalet(detail, roof) {
  const g = new T.Group();
  if (!detail) {
    box(g, 0xdbccae, 0, 2.7, 0, 10, 5.4, 7);
    for (const side of [-1, 1]) {
      box(g, roof, 0, 6.35, side * 2, 11.6, 0.32, 4.85).rotation.x = side * 0.54;
      for (const x of [-3, 0, 3]) box(g, 0x3d3933, x, 3, side * 3.55, 1.15, 2.7, 0.1);
    }
    bake(g);
    return g;
  }
  const wall = 0xe0cfae,
    wood = 0x513828;
  box(g, 0xfffafa, 0, 2.7, 0, 10, 5.4, 7, plaster);

  // Continuous stone footing, shutter hinges and diagonal bracing on the barn doors.
  box(g, 0x928577, 0, 0.39, 0, 10.22, 1.62, 7.18, stone);
  for (let s of [-1, 1]) {
    for (const k of [-1, 1]) {
      box(g, wood, s * 4.97, 2.92, k * 3.47, 0.21, 4.18, 0.24);
      box(g, 0x76604a, s * 5.14, 2.27, k * 0.63, 0.076, 2.52, 0.15).rotation.x = k * 0.51;
      for (const y of [1.41, 3.22]) box(g, 0x353735, s * 5.19, y, k * 1.035, 0.045, 0.092, 0.48);
      box(g, 0xa59a85, s * 5.12, 2.16, k * 2.5, 0.33, 0.13, 1.34, stone);
      box(g, wood, s * 5.07, 5.86, k * 1.62, 0.19, 0.19, 4.18).rotation.x = k * 0.54;
    }
    box(g, wood, s * 5.14, 4.28, 0, 0.54, 0.17, 3.14);
    box(g, wood, s * 5.09, 5.92, 0, 0.18, 2.64, 0.14);
    box(g, roof, 0, 6.35, s * 2, 11.6, 0.32, 4.85, plaster).rotation.x = s * 0.54;
    // Overlapping tile lips, fascia blocks and segmented gutter brackets.
    for (let j = 0; j < 17; j++) {
      const u = j * 0.282 - 2.24;
      box(
        g,
        roof,
        0,
        6.35 - u * sin(0.54) + 0.142,
        s * (2 + u * cos(0.54) + 0.085),
        11.61,
        0.039,
        0.086,
        plaster,
      ).rotation.x = s * 0.54;
    }
    for (let j = -5; j <= 5; j++)
      part(g, new T.TorusGeometry(0.113, 0.016, 6, 14), 0x433c32, j, 5.15, s * 4.22).rotation.y = pi / 2;
    box(g, wood, 0, 5.08, s * 4.11, 11.84, 0.18, 0.18);
    cyl(g, 0x58473b, 0, 5.15, s * 4.22, 0.104, 11.72, 'x', metal, 8);
    cyl(g, 0x58473b, 4.8 * s, 2.53, s * 3.72, 0.08, 5.17, 'y', metal, 8);
    for (let j = -5; j <= 5; j++) box(g, wood, j, 4.94, s * 3.86, 0.18, 0.18, 0.85).rotation.x = s * 0.54;
    box(g, wood, 0, 3.03, s * 3.51, 10.05, 0.14, 0.13);
    box(g, 0x786f5f, 0, 0.68, s * 3.5, 10.1, 1.1, 0.16, stone);
    box(g, wood, 0, 4.85, s * 3.56, 10.35, 0.38, 0.23);
    for (let i = -4; i <= 4; i += 2) {
      for (let y of [2, 3.98]) {
        for (let side of [-1, 1]) box(g, 0x695344, i + side * 0.67, y, s * 3.55, 0.28, 1.36, 0.07);
        for (const k of [-1, 1])
          for (const h of [-0.44, 0.44])
            box(g, 0x302820, i + k * 0.67, y + h, s * 3.607, 0.26, 0.065, 0.06);
        for (const k of [-1, 1]) {
          for (let j = -3; j <= 3; j++)
            box(
              g,
              0x6e5138,
              i + 0.67 * k,
              y + 0.17 * j,
              s * 3.592,
              0.26,
              0.097,
              0.043,
              timber,
            ).rotation.x = s * 0.26;
          box(g, wall, i + 0.428 * k, y, s * 3.67, 0.049, 1.21, 0.053);
          box(g, wall, i, y + 0.57 * k, s * 3.67, 0.86, 0.045, 0.05);
        }
        box(g, wood, i, y - 0.68, s * 3.63, 1.32, 0.105, 0.28);
        box(g, wood, i, y, s * 3.55, 1.05, 1.35, 0.13);
        box(g, 0x283139, i, y, s * 3.63, 0.84, 1.14, 0.06, pane);
        box(g, wall, i, y, s * 3.69, 0.05, 1.14, 0.05);
        box(g, wall, i, y, s * 3.69, 0.84, 0.05, 0.05);
      }
    }
    for (let i = 0; i < 11; i++) box(g, wood, s * 4.99, 5.42 + i * 0.2, 0, 0.1, 0.21, 7 - i * 0.62);
    box(g, wood, s * 5, 2.25, 0, 0.15, 3.6, 2.6);
    for (let k = -4; k <= 4; k++) box(g, 0x352a20, s * 5.09, 2.25, k * 0.275, 0.025, 3.6, 0.026);
    for (let k of [1.15, 3.43]) box(g, 0x78543b, s * 5.115, k, 0, 0.08, 0.18, 2.61);
    for (let k of [-1, 1]) {
      box(g, wood, s * 5.05, 3, k * 2.5, 0.13, 1.6, 1.07);
      box(g, 0x243843, s * 5.125, 3, k * 2.5, 0.06, 1.33, 0.84, pane);
      box(g, wall, s * 5.17, 3, k * 2.5, 0.05, 0.05, 0.84);
    }
  }
  for (let i = -14; i <= 14; i++) cyl(g, roof, i * 0.405, 7.72, 0, 0.184, 0.389, 'x', plaster, 18);
  for (const m of g.children) if (m.userData.tint.getHex() === wood) m.material = timber;
  box(g, 0x8a7462, 3, 7, 0.7, 0.9, 3, 0.86, stone);
  box(g, wood, 3, 8.55, 0.7, 1.07, 0.18, 1.05);
  for (const k of [-1, 1]) {
    cyl(g, 0x9b5639, 3 + k * 0.21, 8.82, 0.7, 0.18, 0.47);
    cyl(g, 0x43352d, 3 + k * 0.21, 9.048, 0.7, 0.14, 0.04);
  }
  bake(g);
  return g;
}
const dummy = new T.Object3D();
function place(list, x, y, z, w, h, angle, color) {
  dummy.position.set(x, y, z);
  dummy.scale.set(w, h, 1);
  dummy.rotation.set(0, angle, 0);
  dummy.updateMatrix();
  list.push([dummy.matrix.clone(), color]);
}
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
// Tank surfaces use local coordinates so scratches and dried mud stay attached
// as each part rotates. The same shader preserves the damage tint on each zone.
function vehicleFinish(mesh, id, variant = 0) {
  const m = (mesh.material = new T.MeshStandardMaterial({
    vertexColors: true,
    map: mesh.material.map,
    roughness: 0.68,
    metalness: 0.32,
    envMapIntensity: 0.72,
  }));
  const belt = mesh.parent.userData.phase;
  const spin = mesh.parent.userData.spin;
  const dents = (mesh.userData.dents = Array.from({ length: 3 }, () => new T.Vector4(0, 0, 0, 0)));
  m.customProgramCacheKey = () => (belt ? 'worn-belt' : spin ? 'worn-wheels' : 'worn-vehicle');

  m.onBeforeCompile = (shader) => {
    shader.uniforms.livery = {
      value: [
        new V(1, 1, 1),
        new V(3.7, 1.9, 0.99),
        new V(0.84, 1.38, 3.2),
        new V(3.2, 0.33, 0.26),
        new V(0.42, 0.52, 0.64),
        new V(2.35, 2.55, 2.2),
      ][variant],
    };
    shader.uniforms.dents = { value: dents };
    shader.uniforms.hammer = { value: grit };
    shader.uniforms.dustMap = { value: soil };
    shader.uniforms.baseHeight = { value: id === 'turret' ? 1.72 : id === 'gun' ? 2.2 : 0 };
    const vary = 'varying vec4 vBorder; varying vec3 vSurface, vLocal;\n';
    shader.vertexShader =
      vary +
      'attribute vec4 border;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      vLocal=position;
      vBorder=border;
      vSurface=vec3(uv,position.y);
    `,
      );
    if (spin) {
      // Only road wheels have nonzero axle heights. Keep the skirts fixed
      // while rotating the wheel faces and bolts in the same draw call.
      shader.uniforms.spin = spin;
      shader.vertexShader =
        'uniform float spin; attribute vec2 axle;\n' +
        shader.vertexShader
          .replace(
            '#include <beginnormal_vertex>',
            `
            #include <beginnormal_vertex>
            mat2 roll = mat2(cos(spin), sin(spin), -sin(spin), cos(spin));
            if (axle.x > 0.0) objectNormal.yz = roll * objectNormal.yz;
          `,
          )
          .replace(
            '#include <begin_vertex>',
            `
            #include <begin_vertex>
            if (axle.x > 0.0) transformed.yz = axle + roll * (position.yz - axle);
          `,
          );
    }
    if (belt) {
      shader.uniforms.phase = belt;
      shader.vertexShader =
        'uniform float phase;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
        #include <begin_vertex>
        float endSign=sign(position.z);
        float t=-phase;
        vec2 axle=vec2(.74,endSign*2.7);
        transformed.yz=axle+mat2(cos(t),sin(t),-sin(t),cos(t))*(position.yz-axle);
      `,
        );
    }
    shader.fragmentShader =
      vary +
      'uniform vec3 livery; uniform sampler2D dustMap, hammer; uniform float baseHeight; uniform vec4 dents[3];\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
        #include <color_fragment>
        float height=vSurface.z+baseHeight;
        vec3 grit=texture2D(dustMap,vSurface.xy*.58).rgb;
        float streak=texture2D(dustMap,vSurface.xy*vec2(.85,.14)).g;
        float mud=1.-smoothstep(.03,1.48,height+.28-streak*1.35);
        vec2 borders=min(vBorder.xz,vBorder.yw);
        float chip=1.-smoothstep(.001,.019,min(borders.x,borders.y));
        vec2 pits=texture2D(hammer,vSurface.xy*1.21).rg-.5;
        float rub=texture2D(hammer,vSurface.xy*vec2(.18,3.4)).g;
        float wear=chip*smoothstep(.04,.48,grit.r+pits.g);
        wear=max(wear,.6*smoothstep(.68,.79,rub+pits.x*.32));
        float rust=smoothstep(.36,.6,streak+pits.y)*smoothstep(.15,.51,grit.r);
        float alloy=smoothstep(.115,.23,vColor.r)*(1.-step(.84,vColor.r));
        vec3 finish=diffuseColor.rgb*(.69+grit.g*.85+streak*.45);
        #ifdef USE_MAP
         finish=mix(finish,vec3(.105,.124,.079)*diffuse,.24)*livery;
        #endif
        float lamp=step(.90,vColor.r)*step(.68,vColor.g)*(1.-step(.72,vColor.b));
        float tail=step(.68,vColor.r)*(1.-step(.04,vColor.g));
        diffuseColor.rgb=mix(finish,vec3(.32,.29,.23)*diffuse,wear*.81);
        diffuseColor.rgb=mix(diffuseColor.rgb,grit*vec3(.51,.43,.37)*diffuse,mud*.36);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.14,.061,.022),rust*.45);
        diffuseColor.rgb*=.93+.32*rub;
        for(int i=0;i<3;i++){
          if(dents[i].w>0.){
            vec3 delta=vLocal-dents[i].xyz;
            float d=length(delta*vec3(.87,1.38,.87))/dents[i].w+.49*(grit.r-.28);
            float scrape=smoothstep(.36,.65,d)*(1.-smoothstep(.70,1.13,d));
            float bare=smoothstep(.2,.43,streak+.43*grit.g);
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.36,.33,.27),scrape*bare*.83);
            diffuseColor.rgb=mix(vec3(.019,.015,.013),diffuseColor.rgb,smoothstep(.19,.57,d));
          }
        }
      `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `float roughnessFactor=clamp(.73-.23*alloy-.4*wear+.18*mud+.34*pits.x,.24,.98);`,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `float metalnessFactor=clamp(.21+.28*alloy+.54*wear-.24*mud-.21*rust,.03,.92);`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
          vec3 grainDir=mat3(viewMatrix)*vec3(pits.x,pits.y,.5-rub);
          normal=normalize(normal+grainDir*(.17+.25*mud+.18*wear));`,
        )
        .replace(
          '#include <opaque_fragment>',
          `
        float rim=pow(1.-max(0.,dot(normal,normalize(vViewPosition))),3.);
        float occlusion=smoothstep(.02,.94,height);
        float seam=exp(-abs(height-1.69)*9.)*.24+exp(-abs(height-1.34)*17.)*.13;
        outgoingLight*=1.-seam;
        outgoingLight*=.56+.44*occlusion;
        outgoingLight+=vec3(.64,.81,1.)*(.038*rim+.007)*occlusion;
        outgoingLight+=vec3(.95,.86,.67)*wear*.046+vec3(2.4,.035,.004)*tail+vec3(4.6,3.8,2.2)*lamp;
        #include <opaque_fragment>
      `,
        );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      T.ShaderChunk.map_fragment,
    );
    distanceTextures(shader);
  };
}
// Decorative details are rendered separately so they do not change the six hit zones.
function vehicleTrim(body, turret, enemy) {
  const frame = group(body),
    top = group(turret);
  const steel = 0x837e6e,
    black = 0x252825,
    khaki = enemy ? 0x795742 : 0x666a4c;
  function rail(parent, color, points, r = 0.025) {
    const path = new T.CatmullRomCurve3(points.map((p) => new V(...p)));
    part(parent, new T.TubeGeometry(path, points.length * 3, r, 6), color, 0, 0, 0);
  }
  for (const s of [-1, 1]) {
    // Recessed lamps, guards, brackets and the seams between the side skirts.
    box(frame, black, 1.5 * s, 1.54, -3.32, 0.55, 0.26, 0.23);
    cyl(frame, steel, 1.5 * s, 1.54, -3.46, 0.135, 0.08, 'z');
    cyl(frame, 0xffefb8, 1.5 * s, 1.54, -3.51, 0.096, 0.035, 'z');
    for (let k of [-1, 1]) {
      box(frame, black, 1.56 * s, 1.48 + k * 0.081, 3.5, 0.43, 0.034, 0.05);
      box(frame, khaki, 1.56 * s + k * 0.23, 1.48, 3.5, 0.04, 0.19, 0.06);
      box(frame, steel, 1.59 * s + k * 0.24, 1.68, 2.98, 0.1, 0.14, 0.074);
    }
    for (let i = -4; i <= 4; i++) {
      const z = i * 0.69;
      box(frame, steel, s * 2.04, 1.45, z, 0.04, 0.05, 0.28);
      for (const k of [-1, 1])
        cyl(frame, steel, s * 2.033, 1.06, z + k * 0.22, 0.036, 0.025, 'x', metal, 6);
    }
    for (let i = -3; i <= 3; i++) {
      const y = abs(i) === 3 ? 0.82 : 0.62;
      cyl(frame, khaki, s * 2.074, y, i * 0.9, 0.134, 0.08, 'x', metal, 10);
      // Concentric lips catch the light around the recessed hub.
      for (const [r, tube, x, tint] of [
        [0.412, 0.022, 1.965, black],
        [0.347, 0.025, 2.011, khaki],
        [0.206, 0.014, 2.05, steel],
        [0.117, 0.012, 2.111, steel],
      ]) {
        part(frame, new T.TorusGeometry(r, tube, 6, 40), tint, s * x, y, i * 0.9).rotation.y = pi / 2;
      }
      cyl(frame, black, s * 2.116, y, i * 0.9, 0.076, 0.026, 'x', metal, 12);
      for (let j = 0; j < 7; j++) {
        const a = (2 * pi * j) / 7;
        cyl(
          frame,
          steel,
          s * 2.021,
          y + 0.264 * sin(a),
          i * 0.9 + 0.264 * cos(a),
          0.032,
          0.028,
          'x',
          metal,
          6,
        );
      }
    }
    for (let end of [-1, 1]) {
      const z = end * 3.38;
      box(frame, black, s * 0.73, 1.09, z, 0.24, 0.23, 0.15);
      part(frame, new T.TorusGeometry(0.108, 0.037, 6, 14), steel, s * 0.73, 1.01, z + end * 0.116);
    }
    // Rear stowage catches, rubber mud flaps and cable anchors.
    box(frame, black, s * 1.56, 0.84, 3.396, 0.85, 0.42, 0.075);
    for (let k = -2; k <= 2; k++) {
      box(frame, 0x414038, s * 1.56 + k * 0.135, 0.83, 3.445, 0.045, 0.33, 0.028);
      cyl(frame, steel, s * 1.56 + k * 0.135, 1.08, 3.469, 0.031, 0.034, 'z', metal, 6);
    }
    for (const k of [1.39, 1.74]) {
      box(frame, khaki, s * k, 1.69, 2.99, 0.165, 0.19, 0.097);
      box(frame, black, s * k, 1.68, 3.048, 0.076, 0.083, 0.034);
    }
    for (const k of [-1, 1]) {
      cyl(top, steel, s * 0.64 + k * 0.52, 0.77, 2.027, 0.028, 0.036, 'z', metal, 6);
      box(top, black, s * 0.63 + k * 0.37, 0.894, 1.985, 0.19, 0.084, 0.088);
      cyl(top, steel, s * 0.63 + k * 0.37, 0.91, 2.044, 0.041, 0.146, 'x', metal, 8);
    }
    // Rubber gaskets, red lens ribs and the folds in the tied canvas.
    for (let j = -3; j <= 3; j++)
      box(frame, 0x8b241b, 1.57 * s + j * 0.041, 1.48, 3.504, 0.009, 0.104, 0.014);
    part(frame, new T.TorusGeometry(0.107, 0.013, 8, 32), black, 1.5 * s, 1.54, -3.525);
    for (let j = -2; j <= 2; j++)
      box(frame, steel, 1.5 * s + j * 0.048, 1.54, -3.535, 0.009, 0.196, 0.011);
    for (let j = 0; j < 4; j++)
      part(
        top,
        new T.TorusGeometry(0.043 + j * 0.034, 0.009, 6, 32),
        0x51442d,
        s * 1.214,
        1.042,
        1.69,
      ).rotation.y = pi / 2;
    for (let j = 0; j < 7; j++) {
      const ring = part(
        top,
        new T.TorusGeometry(0.163, 0.009, 6, 28),
        0x796949,
        s * (0.17 + j * 0.151),
        1.042,
        1.69,
      );
      ring.rotation.set(0, pi / 2 + 0.085 * sin(j * 3.8), 0.04);
    }
    for (let j = 0; j < 12; j++) {
      const theta = (j * pi) / 6;
      cyl(
        top,
        steel,
        s * 0.61 + 0.367 * cos(theta),
        1.169,
        0.07 + 0.367 * sin(theta),
        0.024,
        0.022,
        'y',
        metal,
        6,
      );
    }
    for (let j = -1; j <= 1; j++) {
      for (const dy of [0.36, 0.715]) {
        box(top, black, s * 1.691, dy, j * 0.65, 0.04, 0.044, 0.48);
        for (const k of [-1, 1])
          cyl(top, steel, s * 1.721, dy, j * 0.65 + k * 0.2, 0.024, 0.03, 'x', metal, 6);
      }
    }
    // Engine deck slats and protective bars.
    for (const k of [0.1, 0.55, 1.0]) box(frame, khaki, k * s, 1.72, 2.16, 0.037, 0.048, 1.31);
    for (let j = 0; j < 8; j++) box(frame, black, s * 0.64, 1.565, -3.08 + j * 0.115, 0.69, 0.043, 0.052);
    rail(
      top,
      steel,
      [
        [s * 0.95, 0.39, 2.06],
        [s * 0.94, 0.39, 2.16],
        [s * 0.28, 0.39, 2.16],
        [s * 0.27, 0.39, 2.06],
      ],
      0.018,
    );
    rail(top, khaki, [
      [s * 1.29, 0.92, 0.72],
      [s * 1.6, 1.04, 0.66],
      [s * 1.6, 1.04, -0.77],
      [s * 1.29, 0.92, -0.85],
    ]);
    cyl(top, black, s * 1.02, 1.17, 1, 0.061, 0.32);
    for (let i = 0; i < 5; i++) {
      box(top, black, s * 0.62, 1.04 + i * 0.046, -0.62, 0.45, 0.019, 0.24);
    }
    for (const x of [0.22, 0.99]) {
      box(top, black, x * s, 0.83, 2.06, 0.104, 0.106, 0.072);
      box(top, steel, x * s, 0.8, 2.105, 0.07, 0.035, 0.025);
    }
    // Rolled canvas, held by fabric straps.
    cyl(top, 0x736444, s * 0.63, 1.042, 1.69, 0.166, 1.16, 'x', metal, 36);
    for (const k of [0.25, 0.99]) {
      cyl(top, black, s * k, 1.042, 1.69, 0.179, 0.083, 'x');
      box(top, steel, s * k, 1.165, 1.814, 0.086, 0.059, 0.057);
    }
    for (let k = 0; k < 5; k++) box(top, steel, s * 1.704, 0.59, -0.86 + k * 0.43, 0.028, 0.061, 0.063);
  }
  rail(
    frame,
    0x403e34,
    [
      [-0.74, 1, 3.53],
      [-0.33, 0.68, 3.57],
      [0.22, 0.63, 3.58],
      [0.75, 1.03, 3.53],
    ],
    0.042,
  );
  rail(
    frame,
    steel,
    [
      [-0.73, 1.06, -3.49],
      [-0.24, 0.81, -3.4],
      [0.73, 1.04, -3.49],
    ],
    0.034,
  );
  if (!enemy) {
    for (let i = -6; i <= 6; i++) {
      const x = 0.105 * i;
      part(
        frame,
        new T.TorusGeometry(0.069, 0.018, 5, 9),
        0x898471,
        x,
        1.2 - 0.16 * cos(x * 2.4),
        3.481,
      ).rotation.x = i % 2 ? 0.3 : 1.38;
    }
  }
  box(frame, khaki, 0, 1.42, -3.26, 1.15, 0.26, 0.12);
  for (let i = -3; i <= 3; i++) box(frame, black, i * 0.137, 1.42, -3.34, 0.078, 0.21, 0.07);
  for (const g of [frame, top]) {
    bake(g, true);
    for (const m of g.children) {
      vehicleFinish(m, g === top ? 'turret' : 'hull');
      m.layers.set(1);
      m.castShadow = false;
    }
  }
  return [frame, top];
}
// Enemy vehicles share immutable buffers, but every hit zone has its own
// material, dents and belt phase. Never reuse a live vehicle's damage state.
function copyEnemy(source) {
  const body = source.body.clone(),
    copies = new Map();
  function pair(a, b) {
    copies.set(a, b);
    a.children.forEach((child, i) => pair(child, b.children[i]));
  }
  pair(source.body, body);
  const modules = {};
  for (const [key, node] of Object.entries(source.modules)) {
    const copy = (modules[key] = copies.get(node));
    if (node.belt) {
      copy.belt = copies.get(node.belt);
      copy.broken = copies.get(node.broken);
    }
  }
  const surfaces = source.surfaces.map((m) => {
    const mesh = copies.get(m);
    vehicleFinish(mesh, mesh.userData.module, source.variant);
    return mesh;
  });
  scene.add(body);
  return {
    body,
    turret: modules.turret,
    gun: modules.gun,
    enemy: true,
    variant: source.variant,
    modules,
    surfaces,
    label: copies.get(source.label),
    contactShadow: copies.get(source.contactShadow),
    trim: source.trim.map((g) => copies.get(g)),
  };
}
function tank(enemy, variant = 0) {
  const body = group(scene),
    hull = group(body),
    turret = group(body, 0, 1.72, -0.32),
    gun = group(turret, 0, 0.48, -1.26);
  const base = enemy && !variant ? 0xf6b09c : 0xffffff,
    edge = enemy ? 0x735247 : [0x555940, 0x90734a, 0x495e72][variant],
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
  const contactShadow = group(body);
  contactShadow.add(shadow);
  for (const side of [-1, 1]) {
    const contact = shadow.clone();
    contact.scale.set(0.29, 0.92, 1);
    contact.position.set(side * 1.56, 0.092, 0);
    contactShadow.add(contact);
  }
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
    track.userData.spin = { value: 0 };
    belt.userData.phase = { value: 0 };
    box(track, rubber, x, 0.73, 0, 0.76, 1.32, 5.72);
    for (let i = -3; i <= 3; i++) {
      const y = abs(i) === 3 ? 0.82 : 0.62;
      const z = i * 0.9;
      const axle = [y, z];
      cyl(track, rubber, x, y, z, 0.51, 0.79, 'x').userData.axle = axle;
      cyl(track, edge, x + s * 0.4, y, z, 0.39, 0.08, 'x').userData.axle = axle;
      cyl(track, dark, x + s * 0.44, y, z, 0.21, 0.1, 'x').userData.axle = axle;
      for (let j = 0; j < 6; j++) {
        const a = (j * pi) / 3;
        cyl(
          track,
          0xada996,
          x + s * 0.45,
          y + 0.29 * cos(a),
          z + 0.29 * sin(a),
          0.044,
          0.04,
          'x',
          metal,
          6,
        ).userData.axle = axle;
      }
    }
    for (let i = -15; i <= 15; i++) {
      let a = (i * pi) / 30;
      for (let side of [-1, 1]) {
        box(
          belt,
          0x35332e,
          x,
          0.74 + 0.67 * sin(a),
          side * (2.7 + 0.67 * cos(a)),
          0.84,
          0.101,
          0.125,
        ).rotation.x = -side * a;
        if (i % 2 === 0) {
          for (const k of [-1, 1]) {
            box(
              belt,
              0x252521,
              x + k * 0.17,
              0.74 + 0.732 * sin(a),
              side * (2.7 + 0.732 * cos(a)),
              0.29,
              0.058,
              0.051,
            ).rotation.x = -side * a;
            if (!enemy)
              box(
                belt,
                0x828070,
                x + k * 0.36,
                0.74 + 0.736 * sin(a),
                side * (2.7 + 0.736 * cos(a)),
                0.083,
                0.128,
                0.049,
              ).rotation.x = -side * a;
          }
        }
      }
    }
    bake(belt, true);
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
    if (variant === 1) {
      for (let i = -3; i <= 3; i++) {
        box(track, base, s * 2.05, 1.07, i * 0.87, 0.21, 0.88, 0.83, paint);
        box(track, edge, s * 2.16, 1.36, i * 0.87, 0.045, 0.09, 0.7);
      }
      box(hull, base, s * 1.45, 1.65, -2.16, 0.94, 0.34, 1.97, paint);
    } else if (variant === 2) {
      box(track, base, s * 2.02, 1.27, 0, 0.22, 0.68, 6.32, paint).rotation.z = s * 0.28;
      for (const i of [-1, 1]) {
        box(track, 0xe0e2db, s * 2.145, 1.27, i * 2.32, 0.026, 0.66, 0.24).rotation.z = s * 0.28;
        box(hull, 0xe0e2db, s * 1.47, 1.564, -2.32 + 0.26 * i, 0.91, 0.02, 0.22);
      }
    }
    if (variant === 3) {
      for (const z of [-2.6, -2.2, -1.8])
        box(track, 0xffd38d, 2.04 * s, 1.23, z, 0.06, 0.6, 0.16).rotation.x = 0.4;
      box(hull, base, s * 1.53, 1.66, -2.26, 0.68, 0.22, 1.9, paint).rotation.x = -0.14;
    } else if (variant === 4) {
      for (const z of [-2.35, -0.78, 0.78, 2.35]) {
        box(track, base, 2.04 * s, 1.04, z, 0.28, 1.04, 1.48, paint);
        for (let k = -2; k <= 2; k++)
          box(track, 0x4b4846, 2.19 * s, 1.07, z + k * 0.25, 0.06, 0.72, 0.065);
        box(track, 0xff7b21, 2.19 * s, 1.41, z, 0.05, 0.12, 1.47);
      }
      box(hull, base, s * 1.45, 1.7, -1.5, 1.04, 0.4, 3.3, paint);
    } else if (variant === 5) {
      box(track, base, s * 2.04, 1.36, 0, 0.12, 0.42, 6.4, paint);
      for (const z of [-2, 2]) {
        cyl(hull, 0x465047, 1.54 * s, 1.81, z, 0.25, 1.55, 'z');
        for (const k of [-0.54, 0.54]) cyl(hull, 0xb6422a, 1.54 * s, 1.81, z + k, 0.265, 0.16, 'z');
      }
    }
    bake(track, true);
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
  bake(engine, true);
  bake(hull, true);
  plate(
    turret,
    base,
    variant === 3
      ? [
          [0, 1.16, 1.4, 0.52],
          [0.23, 1.51, 1.79, 0.66],
          [1, 1.08, 1.12, 0.39],
        ]
      : variant === 4
        ? [
            [0, 1.6, 1.55, 0.22],
            [0.15, 1.78, 1.7, 0.18],
            [1.05, 1.74, 1.54, 0.18],
          ]
        : variant === 5
          ? [
              [0, 1.2, 1.4, 0.61],
              [0.28, 1.62, 1.7, 0.95],
              [0.71, 1.56, 1.62, 0.91],
              [1, 1.24, 1.37, 0.72],
            ]
          : variant === 1
            ? [
                [0, 1.46, 1.49, 0.24],
                [0.28, 1.72, 1.74, 0.3],
                [1.04, 1.55, 1.48, 0.23],
              ]
            : variant === 2
              ? [
                  [0, 1.22, 1.48, 0.63],
                  [0.32, 1.78, 1.97, 0.86],
                  [1, 1.15, 1.32, 0.47],
                ]
              : [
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
    if (variant === 3) {
      box(turret, base, s * 1.36, 0.55, 0.12, 0.26, 0.87, 1.97, paint).rotation.z = s * 0.54;
      box(turret, 0xffc266, s * 1.51, 0.61, 0.12, 0.06, 0.85, 0.23).rotation.z = s * 0.54;
      box(turret, dark, s * 1.31, 0.97, 1.32, 0.18, 0.12, 1.45).rotation.x = -0.33;
    } else if (variant === 4) {
      for (let i = -1; i <= 1; i++) {
        box(turret, base, s * 1.81, 0.7, i * 0.92, 0.32, 1.05, 0.85, paint);
        box(turret, 0xef7029, s * 1.98, 0.83, i * 0.92, 0.03, 0.22, 0.83);
        box(turret, dark, s * 1.98, 0.48, i * 0.92, 0.04, 0.12, 0.71);
      }
      box(turret, base, s * 1.12, 1.18, 1.07, 0.94, 0.41, 0.76, paint);
      box(turret, 0xed7327, s * 1.2, 0.64, -1.69, 0.54, 0.25, 0.14);
    } else if (variant === 5) {
      cyl(turret, base, s * 1.51, 0.65, 0.3, 0.33, 1.5, 'z', paint);
      for (const z of [-0.23, 0.71]) cyl(turret, 0xac2f1f, s * 1.51, 0.65, z, 0.345, 0.15, 'z');
      cyl(turret, edge, s * 0.61, 1.24, 0.07, 0.39, 0.26);
      cyl(turret, base, s * 0.61, 1.38, 0.07, 0.42, 0.08, 'y', paint);
    } else if (variant === 1) {
      for (let i = -2; i <= 2; i++) {
        box(turret, base, s * 1.69, 0.6, i * 0.57, 0.32, 0.8, 0.54, paint);
        box(turret, edge, s * 1.85, 0.76, i * 0.57, 0.04, 0.12, 0.49);
      }
      box(turret, base, s * 0.91, 0.65, -1.66, 0.84, 0.73, 0.48, paint).rotation.x = 0.25;
      box(turret, base, s * 0.72, 1.1, 1.26, 1.38, 0.26, 0.68, paint);
      cyl(turret, edge, s * 1.41, 0.52, 1.68, 0.25, 0.79);
    } else if (variant === 2) {
      box(turret, base, s * 1.55, 0.64, 0.16, 0.3, 0.86, 2.31, paint).rotation.z = s * 0.68;
      for (const z of [0.35, 0.81])
        box(turret, 0xe0e2db, s * 1.68, 0.73, z, 0.04, 0.82, 0.22).rotation.z = s * 0.68;
      box(turret, base, s * 0.88, 0.54, -1.55, 1.11, 0.67, 0.92, paint).rotation.set(0.36, s * 0.53, 0);
      box(turret, edge, s * 1.29, 0.64, 1.69, 0.13, 0.72, 0.75);
      box(turret, 0xadc2d0, s * 0.63, 0.91, 1.8, 1.2, 0.05, 0.4);
    } else {
      for (let i = -1; i <= 1; i++) box(turret, base, s * 1.56, 0.54, i * 0.65, 0.24, 0.51, 0.61, paint);
      box(turret, 0xd8b34e, s * 1.691, 0.54, 0, 0.022, 0.48, 0.18);
    }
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
  bake(gun, true);
  bake(turret, true);
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#efeada';
  ctx.font = 'bold 58px monospace';
  ctx.fillText(enemy ? (variant ? String(variant * 10 + 1) : '18') : '0' + (variant + 1), 29, 53);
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
      vehicleFinish(mesh, id, variant);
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
  const trim = vehicleTrim(body, turret, enemy);
  return { body, turret, gun, enemy, modules, surfaces, label, trim, variant, contactShadow };
}

// Each vehicle owns its material tints. Damage must not recolor other tanks.
function showDamage(u, id, stage) {
  for (const mesh of u.surfaces) {
    if (mesh.userData.module !== id) continue;
    if (!stage) for (const dent of mesh.userData.dents) dent.w = 0;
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

// A fixed ring of instances keeps the memory and draw cost of track marks bounded.
function treadStamp() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  const fade = ctx.createLinearGradient(0, 0, 128, 0);
  for (const [u, a] of [
    [0, 0],
    [0.1, 0.65],
    [0.5, 1],
    [0.9, 0.65],
    [1, 0],
  ])
    fade.addColorStop(u, 'rgba(255,255,255,' + a + ')');
  ctx.fillStyle = fade;
  ctx.globalAlpha = 0.23;
  ctx.fillRect(0, 0, 128, 192);
  for (let j = 0; j < 8; j++) {
    ctx.globalAlpha = 0.6;
    ctx.fillRect(6, j * 24, 116, 9);
    ctx.globalAlpha = 0.32;
    for (const x of [8, 46, 84]) ctx.fillRect(x, j * 24 + 9, 32, 11);
  }
  return new T.CanvasTexture(canvas);
}
const prints = new T.InstancedMesh(
  new T.PlaneGeometry(1.04, 1.24).rotateX(-pi / 2),
  new T.MeshBasicMaterial({
    color: 0x281c12,
    map: treadStamp(),
    transparent: true,
    opacity: 0.63,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  }),
  256,
);
prints.instanceMatrix.setUsage(T.DynamicDrawUsage);
prints.frustumCulled = false;
scene.add(prints);
let stampIndex = 0;
function clearPrints() {
  stampIndex = 0;
  prints.count = 0;
}
function updateTreads(u, slipTravel = 0) {
  const dx = u.x - u.previousX,
    dz = u.z - u.previousZ;
  const distance = dx * sin(u.angle) - dz * cos(u.angle);
  const turn = u.angle - u.previousAngle;
  for (const s of [-1, 1]) {
    const track = u.modules[s === -1 ? 'left' : 'right'];
    const travel = distance - s * 1.57 * turn + slipTravel;
    const spin = track.userData.spin;
    spin.value = (spin.value - travel / 0.51) % (2 * pi);
    const phase = track.belt.userData.phase;
    // Pad pairs repeat every two links, including when reversing.
    phase.value = (phase.value + travel / 0.69) % (pi / 15);
    if (u.airborne) track.lastPrint = null;
    if (u.enemy || track.broken.visible || u.airborne || slipTravel) continue;
    const x = u.x + s * 1.57 * cos(u.angle),
      z = u.z + s * 1.57 * sin(u.angle);
    const last = track.lastPrint;
    if (!last) {
      track.lastPrint = { x, z };
      continue;
    }
    const gap = hypot(x - last.x, z - last.z);
    if (gap < 1.14) continue;
    const count = Math.ceil(gap / 1.23);
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const px = last.x + (x - last.x) * t,
        pz = last.z + (z - last.z) * t;
      if (waterDepth(px, pz) > 0 || (impactTiles.size && abs(craterAt(px, pz)) > 0.018)) continue;
      dummy.position.set(px, ground(px, pz) + 0.036, pz);
      dummy.rotation.set(
        -Math.atan(ground(px, pz + 0.5) - ground(px, pz - 0.5)),
        0,
        Math.atan(ground(px + 0.5, pz) - ground(px - 0.5, pz)),
      );
      dummy.rotateY(atan2(x - last.x, z - last.z));
      dummy.scale.set(1, 1, gap / count / 1.23);
      dummy.updateMatrix();
      prints.setMatrixAt(stampIndex, dummy.matrix);
      stampIndex = (stampIndex + 1) % prints.instanceMatrix.count;
      prints.count = min(prints.count + 1, prints.instanceMatrix.count);
    }
    prints.instanceMatrix.needsUpdate = true;
    last.x = x;
    last.z = z;
  }
  u.previousX = u.x;
  u.previousZ = u.z;
  u.previousAngle = u.angle;
}
