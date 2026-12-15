'use strict';

// Each contact owns the control it started on, even when it moves over another button.
const pad = (() => {
  const state = { drive: 0, turn: 0, repair: false, cancel };
  const fingers = new Map();
  const stick = $('stick');
  const knob = $('knob');
  const world = $('world');
  const root = document.documentElement;

  function drive(e, origin) {
    const dx = e.clientX - origin.x,
      dy = e.clientY - origin.y;
    const distance = hypot(dx, dy);
    const scale = origin.radius / max(origin.radius, distance);
    knob.style.transform = 'translate(' + dx * scale + 'px,' + dy * scale + 'px)';
    // Ignore small resting movements and allow straight driving without steering drift.
    function axis(offset) {
      const value = (offset * scale) / origin.radius;
      return Math.sign(value) * max(0, (abs(value) - 0.14) / 0.86);
    }
    state.turn = axis(dx);
    state.drive = axis(-dy);
    if (state.drive || state.turn) {
      active = true;
      repairTime = 0;
    }
  }

  function press(e) {
    const control = e.currentTarget;
    if (control === world && e.pointerType === 'mouse') return;
    if (mode !== 'play' || !$('atlas').hidden) return;
    e.preventDefault();
    if (fingers.has(control)) return;
    const point = { id: e.pointerId, x: e.clientX, y: e.clientY };
    fingers.set(control, point);
    control.setPointerCapture(e.pointerId);
    control.classList.add('held');
    enableAudio();
    if (control === stick) {
      const rect = stick.getBoundingClientRect();
      point.x = rect.left + rect.width / 2;
      point.y = rect.top + rect.height / 2;
      point.radius = rect.width * 0.32;
      drive(e, point);
    } else if (control === $('scope')) {
      toggleScope();
    } else if (control === $('fire')) {
      startFiring();
    } else if (control === $('fix')) {
      state.repair = true;
      active = true;
    }
  }

  function move(e) {
    const control = e.currentTarget;
    const point = fingers.get(control);
    if (point?.id !== e.pointerId) return;
    if (control === stick) {
      drive(e, point);
      return;
    }
    // Dragging the fire button also aims when the second thumb is busy driving.
    if (control !== world && control !== $('fire')) return;
    const gain = clamp(750 / min(innerWidth, innerHeight), 1.3, 2.25);
    if (control === world || !fingers.has(world))
      lookAround((e.clientX - point.x) * gain, (e.clientY - point.y) * gain);
    point.x = e.clientX;
    point.y = e.clientY;
  }

  function release(control, id) {
    if (fingers.get(control)?.id !== id) return;
    fingers.delete(control);
    control.classList.remove('held');
    if (control.hasPointerCapture(id)) control.releasePointerCapture(id);
    if (control === stick) {
      state.drive = state.turn = 0;
      knob.style.transform = '';
    } else if (control === $('fire')) {
      trigger = false;
    } else if (control === $('fix')) {
      state.repair = false;
      repairTime = 0;
    }
  }
  function cancel() {
    for (const [control, point] of fingers) release(control, point.id);
  }

  for (const control of [world, stick, $('scope'), $('fire'), $('fix')]) {
    control.addEventListener('pointerdown', press);
    control.addEventListener('pointermove', move);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
      control.addEventListener(type, (e) => release(control, e.pointerId));
  }
  // Also handle hybrids where a mouse is reported as the primary device.
  addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'touch') root.classList.add('touch');
    },
    true,
  );
  $('touchControls').addEventListener('contextmenu', (e) => e.preventDefault());
  $('radar').onclick = () => {
    if (mode !== 'play' || !root.classList.contains('touch')) return;
    cancel();
    $('atlas').hidden = false;
    drawAtlas();
  };
  $('atlas').onclick = () => ($('atlas').hidden = true);
  // A second finger does not generate a compatibility click while the first holds the stick.
  for (const button of [$('pause'), $('sound'), $('radar')]) {
    button.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' && !e.isPrimary) {
        e.preventDefault();
        button.click();
      }
    });
  }
  addEventListener('resize', cancel);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && mode === 'play') stop('paused');
  });
  return state;
})();
