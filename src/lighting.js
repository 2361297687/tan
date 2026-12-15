'use strict';
// Keep radiance linear through the mirror, scene and glow passes. Only the
// presentation shader converts to display space, leaving the DOM HUD untouched.
function createFilmPass() {
  if (!renderer.capabilities.isWebGL2) return () => renderer.render(scene, camera);
  const gl = renderer.getContext();
  const hdr = renderer.extensions.has('EXT_color_buffer_float');
  const type = hdr ? T.HalfFloatType : T.UnsignedByteType;
  const sampleCounts = gl.getInternalformatParameter(
    gl.RENDERBUFFER,
    hdr ? gl.RGBA16F : gl.RGBA8,
    gl.SAMPLES,
  );
  const beauty = new T.WebGLRenderTarget(1, 1, {
    type,
    samples: !touchDevice && sampleCounts.includes(4) ? 4 : 0,
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
  });
  const mirror = new T.WebGLRenderTarget(1, 1, { type });
  const blur = [0, 1].map(() => new T.WebGLRenderTarget(1, 1, { type, depthBuffer: false }));
  const size = new T.Vector2(),
    pixel = new T.Vector2(),
    light = new V();
  const screen = new T.Scene(),
    ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), null);
  quad.frustumCulled = false;
  screen.add(quad);
  function pass(uniforms, fragmentShader) {
    return new T.ShaderMaterial({
      uniforms,
      depthWrite: false,
      depthTest: false,
      vertexShader: 'varying vec2 st; void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: 'varying vec2 st;\n' + fragmentShader,
    });
  }
  const glow = pass(
    { source: { value: null }, stepUV: { value: new T.Vector2() }, extract: { value: false } },
    `
    uniform sampler2D source;
    uniform vec2 stepUV;
    uniform bool extract;
    void main(){
      vec3 sum=vec3(0.);
      for(int i=-8;i<=8;i++){
        float x=float(i);
        vec3 c=texture2D(source,st+x*stepUV).rgb;
        if(extract){
          float peak=max(c.r,max(c.g,c.b));
          c*=smoothstep(.62,1.55,peak);
        }
        sum+=min(c,vec3(10.))*exp(-x*x*.055);
      }
      gl_FragColor=vec4(sum*.133,1.);
    }`,
  );
  const film = pass(
    {
      image: { value: beauty.texture },
      depthMap: { value: beauty.depthTexture },
      haze: { value: blur[1].texture },
      pixel: { value: pixel },
      lensScale,
      crop: { value: new T.Vector2(1, 1) },
      light: { value: light },
      lens: { value: new T.Vector2() },
      clip: { value: new T.Vector2(camera.near, camera.far) },
    },
    `
    uniform sampler2D image,depthMap,haze;
    uniform vec2 pixel,lens,clip,crop;
    uniform float lensScale;
    uniform vec3 light;
    vec3 pointAt(vec2 uv){
      float depth=texture2D(depthMap,uv).r;
      float z=clip.x*clip.y/(clip.y-depth*(clip.y-clip.x));
      return vec3((uv*2.-1.)*lens,-1.)*z;
    }
    // Pick the shorter screen derivatives at silhouettes so the background
    // doesn't tilt the reconstructed normal at tank or tree edges.
    vec3 tangentAt(vec3 p,vec2 d){
      vec3 a=pointAt(st+d)-p,b=p-pointAt(st-d);
      return abs(a.z)<abs(b.z)?a:b;
    }
    float contact(float noise){
      vec3 p=pointAt(st);
      float depth=-p.z/lensScale;
      if(depth>95.)return 1.;
      vec3 n=normalize(cross(tangentAt(p,vec2(pixel.x,0.)),tangentAt(p,vec2(0.,pixel.y))));
      float a=noise*6.283185;
      vec2 ray=vec2(cos(a),sin(a));
      vec2 radius=min(vec2(.10),.48/(-p.z*lens));
      float sum=0.;
      int taps=depth<23.?20:(depth<48.?12:6);
      for(int i=0;i<20;i++){
        if(i>=taps)break;
        float r=(float(i)+.6)/float(taps);
        vec3 d=pointAt(st+ray*(pixel*1.8+radius*r*r))-p;
        float dist=length(d);
        sum+=max(0.,dot(n,d)/max(.0001,dist)-.13)*(1.-smoothstep(.08,.94,dist));
        ray=mat2(-.73737,.67549,-.67549,-.73737)*ray;
      }
      return 1.-min(.53,sum*1.872/float(taps))*(1.-smoothstep(38.,95.,depth));
    }
    void main(){
      if(any(greaterThan(abs(st-.5)*crop,vec2(.5)))){
        gl_FragColor=vec4(.02,.043,.067,1.);
        return;
      }
      float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.0058388))));
      vec3 c=texture2D(image,st).rgb;
      vec3 edge=.25*(texture2D(image,st+pixel).rgb+texture2D(image,st-pixel).rgb+
        texture2D(image,st+vec2(pixel.x,-pixel.y)).rgb+texture2D(image,st-vec2(pixel.x,-pixel.y)).rgb);
      c+=clamp((c-edge)*.18,-c*.13,c*.13);
      c*=contact(noise);
      c+=texture2D(haze,st).rgb*.145;
      vec2 toSun=light.xy-st;
      if(light.z>0. && length(toSun)<.75){
        float openSky=0.;
        for(int i=0;i<20;i++){
          vec2 uv=st+toSun*(float(i)+noise)*.042;
          openSky+=step(.99999,texture2D(depthMap,uv).r);
        }
        c+=vec3(1.,.79,.51)*openSky*.004*exp(-dot(toSun,toSun)*10.);
      }
      vec2 v=st-.5;
      c*=vec3(1.055,1.042,1.025)*(1.08-.52*dot(v,v));
      // Soft shoulder retains cloud and hot metal detail above diffuse white.
      vec3 excess=max(c-.54,vec3(0.));
      c=min(c,vec3(.54))+.46*(1.-exp(-excess/.46));
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
      gl_FragColor.rgb+=(noise-.5)/255.;
    }`,
  );
  const reflected = new T.PerspectiveCamera(),
    forward = new V();
  const clipBank = [new T.Plane(new V(0, 1, 0), -waterY)];
  // Test short sections of the winding river. The full water tiles extend
  // through the banks and their bounds would trigger a mirror almost everywhere.
  const riverSections = [];
  const riverView = new T.Frustum(),
    projection = new T.Matrix4();
  function reflectRiver(view) {
    if (chapter === 1) {
      riverMap.value = null;
      return;
    }
    if (!campaign && !riverSections.length) {
      for (let x = -extent; x < extent; x += 25) {
        const z = river(x + 12.5);
        riverSections.push(
          new T.Box3(new V(x, waterY - 0.1, z - 30), new V(x + 25, waterY + 0.1, z + 30)),
        );
      }
    }
    riverView.setFromProjectionMatrix(
      projection.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse),
    );
    if (
      camera.position.y <= waterY ||
      !(chapter === 2 ? lakeSections : riverSections).some(
        (box) => box.distanceToPoint(camera.position) < 245 && riverView.intersectsBox(box),
      )
    ) {
      riverMap.value = null;
      return;
    }
    reflected.copy(view, false);
    reflected.layers.set(0);
    reflected.position.y = 2 * waterY - camera.position.y;
    camera.getWorldDirection(forward);
    forward.y *= -1;
    reflected.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    reflected.up.y *= -1;
    reflected.lookAt(forward.add(reflected.position));
    reflected.updateMatrixWorld();
    riverMatrix.value.multiplyMatrices(reflected.projectionMatrix, reflected.matrixWorldInverse);
    riverMap.value = mirror.texture;
    const planes = renderer.clippingPlanes,
      shadows = sun.castShadow;
    try {
      water.visible = false;
      // Shadow casters are rendered once for the main camera, never twice.
      sun.castShadow = false;
      renderer.clippingPlanes = clipBank;
      renderer.setRenderTarget(mirror);
      renderer.render(scene, reflected);
    } finally {
      renderer.clippingPlanes = planes;
      sun.castShadow = shadows;
      water.visible = true;
    }
  }
  return function renderFrame() {
    renderer.getDrawingBufferSize(size);
    if (size.x !== beauty.width || size.y !== beauty.height) {
      beauty.setSize(size.x, size.y);
      mirror.setSize(Math.ceil(size.x / 2), Math.ceil(size.y / 2));
      for (const b of blur) b.setSize(Math.ceil(size.x / 3), Math.ceil(size.y / 3));
      pixel.set(1 / size.x, 1 / size.y);
    }
    camera.updateMatrixWorld();
    const view = renderLens();
    const side = min(size.x, size.y);
    if (scoped)
      beauty.viewport.set(Math.floor((size.x - side) / 2), Math.floor((size.y - side) / 2), side, side);
    else beauty.viewport.set(0, 0, size.x, size.y);
    film.uniforms.clip.value.set(camera.near, camera.far);
    film.uniforms.crop.value.set(size.x / beauty.viewport.z, size.y / beauty.viewport.w);
    reflectRiver(view);
    renderer.setRenderTarget(beauty);
    renderer.render(scene, view);
    quad.material = glow;
    for (let i = 0; i < 2; i++) {
      glow.uniforms.source.value = i ? blur[0].texture : beauty.texture;
      glow.uniforms.stepUV.value.set(i ? 0 : 1 / blur[i].width, i ? 1 / blur[i].height : 0);
      glow.uniforms.extract.value = !i;
      renderer.setRenderTarget(blur[i]);
      renderer.render(screen, ortho);
    }
    light.copy(sunForward).transformDirection(camera.matrixWorldInverse);
    const front = -light.z;
    light.applyMatrix4(camera.projectionMatrix).multiplyScalar(0.5).addScalar(0.5);
    light.z = front;
    film.uniforms.lens.value.set(
      1 / camera.projectionMatrix.elements[0],
      1 / camera.projectionMatrix.elements[5],
    );
    quad.material = film;
    renderer.setRenderTarget(null);
    renderer.render(screen, ortho);
  };
}
const renderFrame = createFilmPass();
