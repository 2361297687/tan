() => {
  let count = 0;
  function check(ok, label) {
    if (!ok) throw Error(label);
    count++;
  }
  reset();
  mode = 'paused';
  const [a, b] = foes;
  check(a.body !== b.body && a.surfaces[0].geometry === b.surfaces[0].geometry, 'shared enemy geometry');
  check(
    a.surfaces[0].material !== b.surfaces[0].material &&
      a.surfaces[0].userData.dents[0] !== b.surfaces[0].userData.dents[0] &&
      a.modules.left.belt.userData.phase !== b.modules.left.belt.userData.phase,
    'independent enemy state',
  );
  applyHit(b, 'left');
  check(!a.wear.left && b.wear.left === 1 && a.modules.left.belt.position.y === 0, 'damage isolation');
  camera.position.set(0, 6, 60);
  camera.lookAt(0, 4, -100);
  camera.updateMatrixWorld();
  streamWorld({ x: 800, z: 800 }, 0);
  streamWorld(player, 0);
  check(
    tiles.size < 49 && queue.length > 0 && tiles.has('0,1') && tiles.has('0,0'),
    'visible tiles first',
  );
  while (queue.length) streamWorld(player, 0);
  check(tiles.size === 49, 'background ring completes');
  const landscape = tiles.get('0,-1');
  const normalGrid = landscape.land.geometry;
  const house = [...tiles.values()]
    .flatMap((tile) => tile.houses)
    .find((h) => distance(h, player) > 105 && distance(h, player) < 230);
  check(!!house, 'distant village in loaded ring');
  const origin = camera.position.clone();
  camera.lookAt(house.x, house.h - 2, house.z);
  updateForest(camera.position);
  check(house.binding.level > 0, 'distant house simplified');
  const size = renderer.getDrawingBufferSize(new T.Vector2());
  toggleScope();
  updateForest(camera.position);
  check(
    abs(lensScale.value - 4) < 1e-5 && !house.binding.level,
    'scope restores detailed house without moving',
  );
  const lens = renderLens(),
    ratio = camera.aspect;
  check(
    abs(lens.projectionMatrix.elements[0] - camera.projectionMatrix.elements[0] * max(1, ratio)) < 0.0001,
    'scope crop maintains pixel density',
  );
  camera.rotateY(pi);
  updateForest(camera.position);
  check(camera.position.equals(origin) && house.binding.level > 0, 'turn in place culls decoration');
  camera.lookAt(0, 4, -100);
  updateForest(camera.position);
  const highGrid = landscape.land.geometry;
  check(
    highGrid.attributes.position.count > normalGrid.attributes.position.count,
    'scoped terrain refinement',
  );
  const blades = [...tiles.values()].filter((t) => t.blades?.count);
  check(
    blades.every(
      (t) => t.blades.layers.test(camera.layers) && t.blades.count <= t.blades.instanceMatrix.count,
    ),
    'bounded grass instances',
  );
  check(!tiles.get('0,3').blades?.count, 'rear grass hidden');
  renderFrame();
  check(renderer.getDrawingBufferSize(new T.Vector2()).equals(size), 'native resolution during zoom');
  check(renderer.getContext().getError() === 0, 'valid cropped framebuffer');
  toggleScope();
  updateForest(camera.position);
  check(
    landscape.land.geometry === normalGrid && abs(lensScale.value - 1) < 0.0001,
    'return to original lens',
  );
  toggleScope();
  updateForest(camera.position);
  check(landscape.land.geometry === highGrid, 'repeat zoom reuses terrain');
  toggleScope();
  reset();
  return count;
};
