() => {
  let count = 0;
  function check(ok, label) {
    if (!ok) throw Error(label);
    count++;
  }
  reset();
  mode = 'paused';
  check(
    player.surfaces.every((m) => m.material.isMeshStandardMaterial),
    'physical vehicle surfaces',
  );
  check(tuft.attributes.position.count > 100 && !meadow.map, 'geometric grass');
  const point = new V(0, 3, 45);
  puff(point, 0xffa739, 3, 0.42, 1, true);
  puff(point, 0x504842, 4, 1.6, 0.7);
  const [flame, smoke] = particles;
  const rotation = smoke.m.material.rotation;
  burstSparks(point, upAxis, 16, 6);
  riverSplash(new V(32, waterY, river(32)));
  const rings = particles.filter((e) => e.ring);
  advanceVisuals(0.1);
  check(flame.state.z > smoke.state.z && smoke.state.w > 0, 'different lifetimes and light scatter');
  check(smoke.m.material.rotation !== rotation, 'smoke turbulence');
  check(rings.length === 3 && rings[0].m.scale.x > rings[1].m.scale.x, 'expanding ripples');
  updateForest(camera.position);
  renderFrame();
  check(
    renderer.getRenderTarget() === null && water.visible && !renderer.clippingPlanes.length,
    'pass state restored',
  );
  if (renderer.capabilities.isWebGL2) {
    check(riverMap.value?.isRenderTargetTexture, 'river reflection');
    check(renderer.getContext().getError() === 0, 'render without WebGL errors');
  }
  for (let i = 0; i < 6; i++) advanceVisuals(0.1);
  check(!flame.m.parent && smoke.m.parent === scene, 'flames fade before smoke');
  for (let i = 0; i < 32; i++) advanceVisuals(0.1);
  check(!particles.length && rings.every((e) => !e.m.parent), 'ripple and smoke cleanup');
  reset();
  return count;
};
