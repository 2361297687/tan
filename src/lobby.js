'use strict';
(() => {
  const cards = [...document.querySelectorAll('.models button')];
  const map = $('spawnMap');
  const count = $('count');
  function screen(next) {
    mode = next;
    for (const id of ['home', 'config', 'loading']) $(id).hidden = next !== id;
    $('lobby').hidden = next === 'play';
    $('hud').hidden = next !== 'play';
    $('menu').hidden = true;
  }
  $('start').onclick = () => {
    screen('config');
    $('config').scrollTop = 0;
  };
  function selectMode(story) {
    $('story').hidden = !story;
    $('custom').hidden = story;
    $('storyTab').setAttribute('aria-pressed', String(story));
    $('customTab').setAttribute('aria-pressed', String(!story));
    $('config').scrollTop = 0;
  }
  $('storyTab').onclick = () => selectMode(true);
  $('customTab').onclick = () => selectMode(false);
  $('back').onclick = () => screen('home');
  $('leave').onclick = () => {
    screen('home');
    clearBattle();
    switchMap(false);
  };
  $('homeSound').onclick = toggleAudio;
  $('guideButton').onclick = () => $('guide').showModal();
  $('closeGuide').onclick = () => $('guide').close();
  addEventListener('keydown', (e) => {
    if (mode === 'config' && e.key === 'Escape') screen('home');
  });

  function chooseModel(index) {
    deployment.variant = index;
    cards.forEach((card, i) => card.setAttribute('aria-pressed', String(index === i)));
  }
  cards.forEach((card, i) => (card.onclick = () => chooseModel(i)));
  chooseModel(deployment.variant);

  for (let i = 1; i <= reserve.length; i++) {
    const tick = document.createElement('span');
    tick.textContent = i;
    document.querySelector('.ticks').append(tick);
  }
  function setCount(n) {
    count.value = n;
    deployment.count = count.valueAsNumber;
    $('amount').value = deployment.count + ' 辆';
    $('minus').disabled = deployment.count === 1;
    $('plus').disabled = deployment.count === reserve.length;
    count.style.setProperty('--fill', (100 * (deployment.count - 1)) / (reserve.length - 1) + '%');
  }
  count.oninput = () => setCount(count.valueAsNumber);
  $('minus').onclick = () => setCount(deployment.count - 1);
  $('plus').onclick = () => setCount(deployment.count + 1);
  setCount(deployment.count);

  drawTerrainMap(map.getContext('2d'));
  function place(x, z) {
    const point = freeSpawn(player, x, z, 0);
    Object.assign(deployment, point);
    $('pin').style.left = 50 * (1 + point.x / extent) + '%';
    $('pin').style.top = 50 * (1 + point.z / extent) + '%';
    $('coords').value = 'X ' + point.x + '　Z ' + point.z + ' m';
    $('pinHint').classList.toggle('adjusted', point.x !== x || point.z !== z);
    $('pinHint').textContent =
      point.x === x && point.z === z
        ? document.documentElement.classList.contains('touch')
          ? '轻点地图选择出生点。'
          : '点击地图选择出生点，方向键可微调。'
        : '此处无法停放，已移至附近空地。';
  }
  map.onclick = (e) => {
    const rect = map.getBoundingClientRect();
    const coordinate = (n) => Math.round((2 * n - 1) * extent);
    place(
      coordinate((e.clientX - rect.left) / rect.width),
      coordinate((e.clientY - rect.top) / rect.height),
    );
  };
  map.onkeydown = (e) => {
    const shift = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    if (!shift) return;
    e.preventDefault();
    const step = e.shiftKey ? 50 : 5;
    place(deployment.x + step * shift[0], deployment.z + step * shift[1]);
  };
  $('defaultPin').onclick = () => place(0, 57);
  place(deployment.x, deployment.z);

  const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
  async function progress(value, label) {
    $('progress').value = value;
    $('percent').textContent = value + '%';
    $('phase').textContent = label;
    await frame();
  }

  // Wait for the first rendered frame without blocking the UI on a synchronous GPU readback.
  async function waitForScene() {
    const gl = renderer.getContext();
    if (!renderer.capabilities.isWebGL2) return frame();
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    try {
      while (gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED) await frame();
      if (gl.isContextLost()) throw new Error('WebGL context lost');
    } finally {
      gl.deleteSync(sync);
    }
  }

  $('retry').onclick = () => {
    clearBattle();
    switchMap(false);
    screen('config');
  };
  $('enter').onclick = () => launch(false);
  $('launchStory').onclick = () => launch(true);
  async function launch(story) {
    if (mode !== 'config') return;
    screen('loading');
    $('retry').hidden = true;
    const card = cards[story ? 0 : deployment.variant];
    const area = story ? '赤峰平原' : '松岭山谷';
    $('loadingTitle').textContent = story ? '第一关　 /　 初露锋芒' : 'IRON FRONT　 /　 松岭山谷';
    const name = card.querySelector('b').textContent + '-' + card.querySelector('small').textContent;
    $('vehicleName').textContent = name;
    $('mission').textContent =
      name + '　/　敌军 ' + (story ? chapterStarts.length - 1 : deployment.count) + ' 辆';
    try {
      await progress(4, '准备战场资源');
      await resources;
      await progress(15, '部署战车');
      reset('loading', story);
      await progress(28, '生成出生点附近的地形');
      steer(0);
      const pending = queue.length;
      while (queue.length) {
        await progress(42 + Math.round(32 * (1 - queue.length / pending)), '加载' + area);
        streamWorld(player, 0);
      }
      await progress(78, '准备光照与材质');
      drawBattle(0);
      await progress(94, '渲染战场');
      await waitForScene();
      await progress(100, '部署完成');
      await new Promise((resolve) => setTimeout(resolve, 320));
      last = performance.now();
      screen('play');
    } catch (error) {
      console.error(error);
      $('phase').textContent = '战场加载失败，请返回配置重试。';
      $('retry').hidden = false;
    }
  }
})();
