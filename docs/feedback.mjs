// 项目发起与策划：昼夜（zhouye5277@gmail.com）
const root = document.querySelector('#fxlayer');
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const center = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

function overlay(className, left, top, width, height) {
  const el = document.createElement('div');
  el.className = className;
  Object.assign(el.style, {
    left: left + 'px',
    top: top + 'px',
    width: width + 'px',
    height: height + 'px',
  });
  root.append(el);
  return el;
}

export function clearFeedback() {
  root.replaceChildren();
}

function expire(el, duration) {
  setTimeout(() => el.remove(), duration);
}

function travelMap(a, b) {
  const left = Math.min(a.x, b.x) - 47,
    top = Math.min(a.y, b.y) - 52;
  const width = Math.abs(a.x - b.x) + 94,
    height = Math.abs(a.y - b.y) + 104;
  const local = (p) => [p.x - left, p.y - top].join(' ');
  const bend = { x: (a.x + b.x) / 2 + (b.x < a.x ? -34 : 34), y: a.y + (b.y - a.y) * 0.2 - 28 };
  const path = 'M ' + local(a) + ' Q ' + local(bend) + ' ' + local(b);
  const line = overlay('survey-route', left, top, width, height);
  line.innerHTML =
    '<svg viewBox="0 0 ' +
    width +
    ' ' +
    height +
    '" aria-hidden="true"><path class="route-shadow" d="' +
    path +
    '"/><path class="route-gold" d="' +
    path +
    '"/><path class="route-dashes" d="' +
    path +
    '"/></svg>';
  return { line, bend };
}

function mark(rect, source, label = '') {
  const pad = source ? 4 : 3;
  const el = overlay(
    source ? 'pickup-ring' : 'dock-mark',
    rect.left - pad,
    rect.top - pad,
    rect.width + pad * 2,
    rect.height + pad * 2,
  );
  if (label) {
    const text = document.createElement('b');
    text.textContent = label;
    el.append(text);
  }
  expire(el, source ? 560 : 710);
}

// Reduced motion uses two static prints. Ordinary flights advance on actual paint ticks.
export async function transfer(rect, dest, kind, { label = '入匣', intro = false } = {}) {
  mark(rect, true);
  const a = center(rect),
    b = center(dest);
  if (reduced()) {
    mark(dest, false, label);
    return;
  }
  const { line, bend } = travelMap(a, b);
  const card = overlay('mini flying', rect.left, rect.top, rect.width, rect.height);
  const img = new Image();
  img.src = 'assets/plate-' + kind + '.webp';
  img.alt = '';
  card.append(img);
  const end = dest.width / rect.width,
    duration = intro ? 520 : 380;
  function transform(t, scale, angle) {
    const u = 1 - t;
    const x = u * u * a.x + 2 * u * t * bend.x + t * t * b.x - a.x;
    const y = u * u * a.y + 2 * u * t * bend.y + t * t * b.y - a.y;
    return 'translate3d(' + x + 'px,' + y + 'px,0) rotate(' + angle + 'deg) scale(' + scale + ')';
  }
  const poses = [
    [0, 0, 1, 0],
    [0.1, 0, 0.92, 0],
    [0.24, 0.06, 1.15, -6],
    [0.42, 0.3, 1.07, -9],
    [0.61, 0.61, 0.98, -5],
    [0.81, 0.9, end * 1.1, 2],
    [0.91, 1, end * 0.94, 0],
    [1, 1, end, 0],
  ];
  // Start the clock at the first paint. Bound each advance so a busy WebKit
  // frame cannot skip the entire lift or erase the card before its first paint.
  await new Promise((resolve) => {
    let previous,
      elapsed = 0,
      token;
    function finish() {
      cancelAnimationFrame(token);
      document.removeEventListener('visibilitychange', visibility);
      resolve();
    }
    function visibility() {
      if (document.hidden) finish();
    }
    function frame(now) {
      elapsed += previous === undefined ? 0 : Math.min(42, now - previous);
      previous = now;
      const phase = Math.min(1, elapsed / duration);
      const next = Math.max(
        1,
        poses.findIndex((p) => p[0] >= phase),
      );
      const right = poses[next],
        left = poses[next - 1];
      const mix = (phase - left[0]) / (right[0] - left[0]);
      const blend = (i) => left[i] + (right[i] - left[i]) * mix;
      card.style.transform = transform(blend(1), blend(2), blend(3));
      if (phase < 1 && card.isConnected) token = requestAnimationFrame(frame);
      else finish();
    }
    document.addEventListener('visibilitychange', visibility);
    if (document.hidden) finish();
    else token = requestAnimationFrame(frame);
  });
  card.remove();
  line.classList.add('spent');
  expire(line, 240);
  mark(dest, false, label);
}

function rays(rect, large = false) {
  const p = center(rect);
  const size = large ? 210 : Math.min(168, innerWidth * 0.45);
  const el = overlay('tidal-burst', p.x - size / 2, p.y - size / 2, size, size);
  let marks = '';
  for (let i = 0; i < 16; i++) {
    const long = i % 2 === 0;
    marks +=
      '<g transform="rotate(' +
      i * 22.5 +
      ' 80 80)"><path d="M80 22v-' +
      (long ? 14 : 7) +
      '"/><circle cx="80" cy="' +
      (long ? 4 : 13) +
      '" r="' +
      (long ? 2.3 : 1.4) +
      '"/></g>';
  }
  el.innerHTML =
    '<svg viewBox="0 0 160 160"><g class="engraving">' +
    marks +
    '</g><circle class="tide-ring" cx="80" cy="80" r="47"/></svg>';
  expire(el, 850);
}

function stamp(host, title, caption, kind, combo) {
  root.querySelector('.archive-stamp')?.remove();
  const w = Math.min(host.width - 8, combo > 1 ? 230 : 214),
    h = 62;
  const x = Math.max(4, Math.min(innerWidth - w - 4, host.left + (host.width - w) / 2));
  const el = overlay(
    'archive-stamp' + (combo > 1 ? ' combo' : ''),
    x,
    Math.max(6, host.top - h - 28),
    w,
    h,
  );
  const specimen = document.createElement('img');
  specimen.src = 'assets/plate-' + kind + '.webp';
  specimen.alt = '';
  const label = document.createElement('div'),
    small = document.createElement('small'),
    text = document.createElement('strong');
  small.textContent = caption;
  text.textContent = title;
  label.append(small, text);
  el.append(specimen, label);
  expire(el, 1550);
}

export async function archive(cards, kind, name, streak) {
  const tray = document.querySelector('#tray').getBoundingClientRect();
  const receipt = streak > 1 ? '连续归档 ×' + streak : name + '归档';
  stamp(tray, receipt, streak > 1 ? 'CHAIN  /  ×' + streak : 'ARCHIVED  /  03', kind, streak);
  const bounds = cards.map((card) => card.getBoundingClientRect());
  const middle = bounds[1];
  cards.forEach((card) => card.classList.add('archive-card'));
  if (!reduced()) rays(middle);
  // Hold all three illuminated specimens together before the tray collapses.
  await wait(reduced() ? 260 : 350);
}

export function toolSeal(type) {
  const el = document.querySelector('[data-tool="' + type + '"]');
  if (el) {
    el.classList.remove('tool-used');
    void el.offsetWidth;
    el.classList.add('tool-used');
    setTimeout(() => el.classList.remove('tool-used'), 850);
  }
}

export function resultSeal(won) {
  clearFeedback();
  const el = document.querySelector('.dialog-plate');
  el.classList.add(won ? 'sealed-win' : 'sealed-loss');
  if (won && !reduced()) rays(el.getBoundingClientRect(), true);
}
