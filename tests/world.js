() => {
  const v = player;
  let count = 0;
  const check = (condition, name) => {
    if (!condition) throw new Error(name);
    count++;
  };
  const set = (x, z, angle) => Object.assign(v, { x, z, angle, speed: 13 });
  const close = (a, b) => abs(a - b) < 0.01;
  for (const e of foes) e.hp = 0;
  for (const x of bridgeXs) {
    set(x, 38, 0);
    moveVehicle(v, 76);
    check(close(v.z, -38), 'crossing ' + x);
    set(x, 0, pi / 2);
    moveVehicle(v, 25);
    check(close(v.x, x + 6.07 - hullLength) && v.speed === 0, 'lateral impact ' + x);
    moveVehicle(v, -2);
    check(close(v.x, x + 4.07 - hullLength), 'reverse ' + x);
    set(x + 3.93, 0, 0);
    turnVehicle(v, 1.8);
    check(v.angle < 0.02 && !vehicleContact(v, v.x, v.z), 'turn at railing ' + x);
    set(x, 18, 0.25);
    moveVehicle(v, 19);
    check(v.z < 1 && v.x < x + 3.3 && v.speed > 0 && !vehicleContact(v, v.x, v.z), 'glancing slide ' + x);
  }
  const t = treesIn(0, 0).find((t) => t.x === 15 && t.z > 0);
  set(t.x, t.z + 10, 0);
  v.speed = 2;
  moveVehicle(v, 20);
  check(close(v.z, t.z + t.r + hullLength), 'trunk contact');
  check(
    cameraLimit({ x: t.x, z: t.z - 9, body: { position: { y: 1.5 } } }, 0, 13, 5.45) < 0.7,
    'camera boom',
  );
  check(close(sceneRange(new V(t.x, 3, t.z + 5), new V(0, 0, -1), 10), 5 - t.r), 'trunk ray');
  check(sceneRange(new V(0, 3.65, 0), new V(1, 0, 0), 10) < 7, 'bridge beam');
  check(sceneRange(new V(0, 3.65, 1), new V(1, 0, 0), 10) === 10, 'bridge opening');
  const o = obstacles.find((o) => o.kind !== 'rock' && o.x < 0 && abs(o.x) < 40 && o.z > 55);
  set(o.x + 12 * sin(o.angle), o.z + 12 * cos(o.angle), -o.angle);
  moveVehicle(v, 22);
  check(close(distance(v, o), 3.62 + hullLength), 'oriented house wall');
  set(0, 14, 0);
  Object.assign(foes[0], { x: 0, z: 0, angle: pi / 2, hp: 100 });
  moveVehicle(v, 18);
  check(close(v.z, hullLength + hullWidth), 'perpendicular vehicles');
  set(0, 56, pi / 2);
  moveVehicle(v, 10);
  advanceFences(0.5);
  const panel = fences.get(0).panels.find((o) => o.down);
  check(v.x > 8 && panel?.fall === 1, 'collapsing panel');
  // Compare the actual trunk transforms after switching render detail or unloading.
  function renderedTrunks() {
    const positions = [];
    const matrix = new T.Matrix4();
    scene.traverseVisible((mesh) => {
      if (!mesh.isInstancedMesh || mesh.material !== pineMaterials[0]) return;
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        if (abs(matrix.elements[12]) < 50 && abs(matrix.elements[14]) < 50)
          positions.push(matrix.toArray().join(','));
      }
    });
    return positions.sort();
  }
  const trunks = renderedTrunks();
  check(trunks.length === treesIn(0, 0).length, 'complete tree population');
  for (const angle of [0, 0.78, 1.57, 3.14, 0]) {
    yaw = angle;
    chaseCamera(v, 0.05);
    camera.updateMatrixWorld();
    updateForest(camera.position);
    renderer.render(scene, camera);
    check(renderedTrunks().join() === trunks.join(), 'stable trunk transforms on rotation');
  }
  for (const x of [175, 260, 800, 0]) {
    do streamWorld({ x, z: 0 }, 0);
    while (queue.length);
    updateForest({ x, z: 0 });
    check(tiles.size === 49, 'tile count');
    check(
      x === 800 ? renderedTrunks().length === 0 : renderedTrunks().join() === trunks.join(),
      'trunk transforms by LOD',
    );
    check(treesIn(0, 0).includes(t) && vehicleContact(v, t.x, t.z)?.kind === 'tree', 'persistent tree');
    check(panel.down, 'persistent panel');
  }
  reset();
  check(
    fences.get(0).panels.every((o) => !o.down),
    'restored panels',
  );
  check(
    units.every((u) => !vehicleContact(u, u.x, u.z)),
    'clear spawn points',
  );
  return count;
};
