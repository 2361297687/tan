'use strict';
const $ = (id) => document.getElementById(id);
const deployment = { count: 8, variant: 0, x: 0, z: 57 };
const maxEnemies = Number($('count').max),
  extent = 1000;
let mode = 'home',
  muted = false,
  audio;
const touchDevice =
  matchMedia('(pointer: coarse)').matches ||
  (navigator.maxTouchPoints > 0 && !matchMedia('(hover: hover)').matches);
document.documentElement.classList.toggle('touch', touchDevice);
// Also handle hybrids where a mouse is reported as the primary device.
addEventListener(
  'pointerdown',
  (e) => {
    if (e.pointerType === 'touch') document.documentElement.classList.add('touch');
  },
  true,
);
function toggleAudio() {
  muted = !muted;
  $('wave').setAttribute('d', muted ? 'M16 9l6 6m0-6-6 6' : 'M16 8q4 4 0 8M19 5q7 7 0 14');
  $('homeSound').setAttribute('aria-pressed', String(!muted));
  $('homeSound').title = muted ? '开启音效 (M)' : '关闭音效 (M)';
  if (!muted && mode === 'play') enableAudio();
  else audio?.suspend();
}
// Use the same footprint for the deployment pin and the actual spawn.
function locateSpawn(x, z, blocked) {
  const clampCoord = (n) => Math.max(4 - extent, Math.min(n, extent - 4));
  const ox = clampCoord(x),
    oz = clampCoord(z);
  for (let k = 0; k < 4096; k++) {
    const r = Math.sqrt(k);
    x = Math.round(ox + r * Math.cos(k * 2.4));
    z = Math.round(oz + r * Math.sin(k * 2.4));
    if (!blocked(x, z)) return { x, z };
  }
  throw new Error('附近没有可用的出生点');
}

(() => {
  const cards = [...document.querySelectorAll('.models button')];
  const map = $('spawnMap');
  const count = $('count');
  let selected = 1;
  const chapterText = [
    ...document.querySelectorAll(
      '.chapter-text small, .chapter-text h2, .chapter-text p, .orders strong, .orders p',
    ),
  ];
  const first = chapterText.map((el) => el.innerHTML);
  const second = [
    '第二关　 /　 霜脊冰原',
    '冲锋陷阵',
    '车队刚驶出赤峰，北方的冰峡便传来两声巨响。冰崖上的基地封锁了补给线。穿过冻湖，赶在下一支车队抵达前打通隘口。',
    '摧毁 <em>2</em> 座巨炮，再摧毁基地',
    '进入巨炮 250 米内就会遭到持续轰击。正面是绝壁，可绕到北侧缓坡登顶。守军在 120 米内或受击后追击，无需全歼。',
  ];
  const third = [
    '第三关　 /　 风鸣平原',
    '首脑风暴',
    '穿过冰峡后，护送车队的电台里只剩下有节奏的低鸣。前方的麦田里，两座信号塔同时转过了头。那是机甲「镇岳」背上的激光阵列。',
    '摧毁重型机甲 <em>镇岳</em>',
    '靠近至 150 米后机甲苏醒。击毁任一机械腿可阻止起飞，双腿尽毁后机甲无法追击。腿部伤害计入总耐久。',
  ];
  function chooseChapter(index) {
    selected = index;
    const ice = index === 2;
    $('chapter1').setAttribute('aria-pressed', String(index === 1));
    $('chapter2').setAttribute('aria-pressed', String(ice));
    $('chapter3').setAttribute('aria-pressed', String(index === 3));
    $('titanIntel').hidden = index !== 3;
    document.querySelector('.roster').hidden = index === 3;
    const image = $('chapterImage');
    image.src = [image.dataset.firstSrc, image.dataset.secondSrc, image.dataset.thirdSrc][index - 1];
    chapterText.forEach((el, i) => (el.innerHTML = [first, second, third][index - 1][i]));
    for (const label of document.querySelectorAll('.roster i')) label.textContent = ice ? '× 2' : '× 4';
  }
  $('chapter1').onclick = () => chooseChapter(1);
  $('chapter2').onclick = () => chooseChapter(2);
  $('chapter3').onclick = () => chooseChapter(3);
  $('nextChapter').onclick = () => {
    const next = chapter + 1;
    leaveBattle();
    screen('config');
    chooseChapter(next);
    selectMode(true);
  };
  function screen(next) {
    mode = next;
    for (const id of ['home', 'config', 'loading']) $(id).hidden = next !== id;
    $('lobby').hidden = next === 'play';
    $('hud').hidden = next !== 'play';
    $('menu').hidden = true;
  }
  $('start').onclick = () => {
    screen('config');
    selectMode(!$('story').hidden);
  };
  function selectMode(story) {
    if (story && !$('chapterImage').hasAttribute('src')) chooseChapter(selected);
    const panel = $(story ? 'story' : 'custom');
    for (const image of panel.querySelectorAll('img[data-src]')) {
      image.src = image.dataset.src;
      image.removeAttribute('data-src');
    }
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
    leaveBattle();
  };
  $('homeSound').onclick = toggleAudio;
  $('guideButton').onclick = () => $('guide').showModal();
  $('closeGuide').onclick = () => $('guide').close();
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyM' && !e.repeat) toggleAudio();
    if (mode === 'config' && e.key === 'Escape') screen('home');
  });

  function chooseModel(index) {
    deployment.variant = index;
    cards.forEach((card, i) => card.setAttribute('aria-pressed', String(index === i)));
  }
  cards.forEach((card, i) => (card.onclick = () => chooseModel(i)));
  chooseModel(deployment.variant);

  for (let i = 1; i <= maxEnemies; i++) {
    const tick = document.createElement('span');
    tick.textContent = i;
    document.querySelector('.ticks').append(tick);
  }
  function setCount(n) {
    count.value = n;
    deployment.count = count.valueAsNumber;
    $('amount').value = deployment.count + ' 辆';
    $('minus').disabled = deployment.count === 1;
    $('plus').disabled = deployment.count === maxEnemies;
    count.style.setProperty('--fill', (100 * (deployment.count - 1)) / (maxEnemies - 1) + '%');
  }
  count.oninput = () => setCount(count.valueAsNumber);
  $('minus').onclick = () => setCount(deployment.count - 1);
  $('plus').onclick = () => setCount(deployment.count + 1);
  setCount(deployment.count);

  // One bit per metre, exported from the same collision test used on entry.
  // Only the custom tab needs this preview. It never builds the 3D valley.
  const mask = $('spawnMask');
  let pixels;
  function blocked(x, z) {
    if (Math.abs(x) > extent || Math.abs(z) > extent) return true;
    if (!pixels) return false;
    const col = x + extent,
      row = z + extent;
    return pixels.data[4 * (row * pixels.width + (col >> 3))] & (128 >> (col & 7));
  }
  mask.onload = () => {
    // Browsers may disallow reading local images when opening the source HTML directly.
    if (location.protocol === 'file:' && !mask.src.startsWith('data:')) return;
    const buffer = document.createElement('canvas');
    buffer.width = mask.naturalWidth;
    buffer.height = mask.naturalHeight;
    const ctx = buffer.getContext('2d');
    ctx.drawImage(mask, 0, 0);
    pixels = ctx.getImageData(0, 0, buffer.width, buffer.height);
    place(deployment.x, deployment.z);
  };
  function place(x, z) {
    const point = locateSpawn(x, z, blocked);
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

  // Source builds fetch scripts on demand. The offline build stores their
  // contents in inert script tags. Execute each classic script once, in order.
  let bootError;
  async function loadEngine(level) {
    // The offline menu can be used while the rest of the document is arriving.
    if (document.readyState === 'loading')
      await new Promise((resolve) =>
        document.addEventListener('DOMContentLoaded', resolve, { once: true }),
      );
    const scripts = document.querySelectorAll('script[data-game-src]');
    for (const source of scripts) {
      if (source.dataset.gameSrc === 'glacier.js' && level !== 2) continue;
      if (source.dataset.gameSrc === 'titan.js' && level !== 3) continue;
      const script = document.createElement('script');
      // Classic script execution errors are reported on window, not by append().
      const failed = (event) => {
        if (document.currentScript === script) bootError = event.error || new Error(event.message);
      };
      window.addEventListener('error', failed);
      try {
        if (source.textContent) {
          script.textContent = source.textContent;
          document.body.append(script);
        } else {
          script.src = source.dataset.gameSrc;
          await new Promise((resolve, reject) => {
            script.onload = resolve;
            script.onerror = () => reject(new Error('无法加载 ' + script.src));
            document.body.append(script);
          });
        }
        if (bootError) throw bootError;
      } finally {
        window.removeEventListener('error', failed);
        script.remove();
      }
      source.remove();
      if (source.dataset.gameSrc === 'scene.js') await progress(9, '加载战场材质');
    }
    await resources;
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
    if (bootError) return location.reload();
    if (typeof pad !== 'undefined') leaveBattle();
    screen('config');
  };
  $('enter').onclick = () => launch(false);
  $('launchStory').onclick = () => launch(true);
  async function launch(story) {
    if (mode !== 'config') return;
    screen('loading');
    $('retry').hidden = true;
    const card = cards[story ? 0 : deployment.variant];
    const level = story ? selected : 0;
    const area = ['松岭山谷', '赤峰平原', '霜脊冰原', '风鸣平原'][level];
    $('loadingTitle').textContent = [
      'IRON FRONT　 /　 松岭山谷',
      '第一关　 /　 初露锋芒',
      '第二关　 /　 冲锋陷阵',
      '第三关　 /　 首脑风暴',
    ][level];
    const name = card.querySelector('b').textContent + '-' + card.querySelector('small').textContent;
    $('vehicleName').textContent = name;
    $('mission').textContent =
      name +
      (level === 3
        ? '　/　重型机甲 · 镇岳'
        : level === 2
          ? '　/　守军 6 辆 · 巨炮 2 座'
          : '　/　敌军 ' + (story ? 12 : deployment.count) + ' 辆');
    try {
      await progress(4, '准备战场资源');
      await frame();
      await loadEngine(level);
      await progress(15, '部署战车');
      reset('loading', level);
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
      battleFrame = requestAnimationFrame(loop);
    } catch (error) {
      console.error(error);
      $('phase').textContent = bootError
        ? '无法启动 3D 场景，请检查浏览器的 WebGL 支持与硬件加速。'
        : '战场加载失败，请返回配置重试。';
      $('retry').textContent = bootError ? '重新加载' : '返回配置';
      $('retry').hidden = false;
    }
  }
})();
