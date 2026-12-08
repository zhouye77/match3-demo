// 项目发起与策划：昼夜（zhouye5277@gmail.com）
import {
  levels,
  names,
  blueprint,
  newGame,
  pick,
  available,
  canUse,
  useTool,
  validSave,
} from './engine.mjs';
import { Sound } from './sound.mjs';
const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)];
const icon = (id) => '<svg aria-hidden="true"><use href="#i-' + id + '"/></svg>';
const plate = (kind, alt = '') =>
  '<img src="assets/plate-' + kind + '.webp" alt="' + alt + '" draggable="false">';
const KEY = 'tide-archive-v1',
  toolNames = { undo: '撤回', move: '移出', shuffle: '洗牌' };
let disk = {};
try {
  disk = JSON.parse(localStorage.getItem(KEY)) || {};
} catch {}
const prefs = { music: disk.music !== false, fx: disk.fx !== false, haptic: disk.haptic !== false };
const completed = Array.isArray(disk.completed)
  ? [...new Set(disk.completed.filter((i) => Number.isInteger(i) && levels[i]))]
  : [];
let state = validSave(disk.run) ? disk.run : null,
  tiles = [],
  inGame = false,
  busy = false,
  modal = '',
  returnFocus;
let streak = 0,
  lastMatch = 0,
  callTimer,
  mode = '',
  layoutKey = '';
const sound = new Sound(prefs);
function setBusy(value) {
  busy = value;
  $('.play').setAttribute('aria-busy', String(value));
}
function save() {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({ ...prefs, completed, run: state?.status === 'playing' ? state : null }),
    );
  } catch {}
}
function home() {
  inGame = false;
  hideDialog();
  document.body.classList.remove('in-game');
  $('#game').hidden = true;
  $('#home').hidden = false;
  const next =
    state?.status === 'playing' ? state.level : levels.findIndex((_, i) => !completed.includes(i));
  $('#launch').innerHTML = (state?.status === 'playing' ? '继续潜航' : '开始潜航') + icon('arrow');
  $('#launch').dataset.level = Math.max(0, next);
  $('#chapters').innerHTML = levels
    .map(
      (l, i) =>
        '<button class="chapter" data-level="' +
        i +
        '"><span class="num">0' +
        (i + 1) +
        '</span><span class="thumb">' +
        plate([1, 6, 8][i]) +
        '</span><span><strong>' +
        l.name +
        '</strong><small>' +
        l.en +
        '</small></span><span class="depth">' +
        l.depth +
        ' m<small>' +
        (completed.includes(i) ? '已归档' : l.difficulty) +
        '</small></span>' +
        icon(completed.includes(i) ? 'check' : 'arrow') +
        '</button>',
    )
    .join('');
}
function enter(index, resume = false) {
  hideDialog();
  if (!resume || state?.status !== 'playing' || state.level !== index) state = newGame(index);
  tiles = blueprint(index).tiles;
  $('#board').replaceChildren();
  layoutKey = '';
  streak = 0;
  lastMatch = 0;
  inGame = true;
  setBusy(false);
  $('#home').hidden = true;
  $('#game').hidden = false;
  document.body.classList.add('in-game');
  const l = levels[index];
  $('#dive-no').textContent = 'DIVE 0' + (index + 1) + '   /   ' + l.en.toUpperCase();
  $('#level-name').textContent = l.name;
  $('#water-label').textContent = 'DEPTH  /  ' + l.depth + ' M';
  $('#callout').textContent = '';
  $('#tools').innerHTML = Object.entries(toolNames)
    .map(
      ([k, v]) =>
        '<button class="tool" data-tool="' +
        k +
        '" aria-label="' +
        v +
        '">' +
        icon(k) +
        '<span>' +
        v +
        '</span><sup></sup></button>',
    )
    .join('');
  paint();
  save();
  window.scrollTo(0, 0);
  if (!state.turn && index === 0) message('点亮色标本，集齐三枚同类', 2000);
}
function layout() {
  if (!inGame) return;
  const board = $('#board'),
    r = board.getBoundingClientRect(),
    cols = levels[state.level].layers[0][0].length,
    rows = levels[state.level].layers[0].length;
  const key = [state.level, r.width, r.height].join('/');
  if (key === layoutKey) return;
  layoutKey = key;
  const stride = Math.min(r.width / (cols + 0.08), r.height / (rows + 0.12), 81);
  board.style.setProperty('--tile', Math.max(1, stride * 0.97) + 'px');
  board.querySelectorAll('.tile').forEach((el) => {
    const t = tiles[+el.dataset.id];
    el.style.left = r.width / 2 + t.x * stride + 'px';
    el.style.top = r.height / 2 + t.y * stride + 'px';
  });
}
new ResizeObserver(layout).observe($('#board'));
function tileElement(t) {
  const active = available(state, t),
    el = document.createElement('button');
  el.className = 'tile' + (active ? '' : ' blocked');
  el.dataset.id = t.id;
  el.dataset.kind = state.kinds[t.id];
  el.disabled = !active;
  el.style.zIndex = t.z + 1;
  el.setAttribute('aria-label', names[state.kinds[t.id]] + (active ? '' : '，被遮挡'));
  el.innerHTML = plate(state.kinds[t.id]);
  return el;
}
function renderBoard() {
  const board = $('#board'),
    els = new Map([...board.children].map((el) => [+el.dataset.id, el]));
  for (const t of tiles) {
    let el = els.get(t.id);
    if (state.zones[t.id] !== 'board') {
      el?.remove();
      continue;
    }
    if (!el) {
      el = tileElement(t);
      board.append(el);
      layoutKey = '';
    } else if (+el.dataset.kind !== state.kinds[t.id]) {
      el.dataset.kind = state.kinds[t.id];
      el.innerHTML = plate(state.kinds[t.id]);
      el.setAttribute('aria-label', names[state.kinds[t.id]] + (el.disabled ? '，被遮挡' : ''));
    }
    const blocked = !available(state, t);
    if (el.disabled !== blocked) {
      el.disabled = blocked;
      el.classList.toggle('blocked', blocked);
      el.setAttribute('aria-label', names[state.kinds[t.id]] + (blocked ? '，被遮挡' : ''));
    }
  }
  for (const [id, el] of els) if (!tiles[id]) el.remove();
}
function renderTray(ids = state.tray) {
  $('#tray').innerHTML = Array.from(
    { length: 7 },
    (_, i) =>
      '<div class="slot">' +
      (i < ids.length
        ? '<div class="mini" data-stored="' + ids[i] + '">' + plate(state.kinds[ids[i]]) + '</div>'
        : '') +
      '</div>',
  ).join('');
}
function paint(trayIds = state.tray) {
  renderBoard();
  renderTray(trayIds);
  const reserve = $('#reserve');
  reserve.hidden = !state.reserve.length;
  reserve.innerHTML =
    '暂存区' +
    state.reserve
      .map(
        (id) =>
          '<button data-id="' +
          id +
          '" class="mini" aria-label="取回' +
          names[state.kinds[id]] +
          '">' +
          plate(state.kinds[id]) +
          '</button>',
      )
      .join('');
  $('.water').classList.toggle('has-reserve', !!state.reserve.length);
  layout();
  $('#count').textContent = state.matched + ' / ' + tiles.length;
  $('#meter-fill').style.width = (100 * state.matched) / tiles.length + '%';
  $('#capacity').textContent =
    (state.tray.length === 6 ? '仅余一格  ·  ' : '') + state.tray.length + ' / 7';
  $('.play').classList.toggle('danger', state.tray.length >= 6);
  $$('.tool').forEach((b) => {
    const k = b.dataset.tool;
    b.disabled = !canUse(state, k);
    b.querySelector('sup').textContent = '×' + state.tools[k];
  });
}
function message(txt, ms = 1250) {
  clearTimeout(callTimer);
  $('#callout').textContent = txt;
  callTimer = setTimeout(() => ($('#callout').textContent = ''), ms);
}
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
async function motion(el, frames, ms, easing = 'ease-out') {
  if (!el?.animate || reduced()) return;
  try {
    await el.animate(frames, { duration: ms, easing }).finished;
  } catch {}
}
async function fly(rect, dest, kind) {
  const el = document.createElement('div');
  el.className = 'mini flying';
  el.innerHTML = plate(kind);
  Object.assign(el.style, {
    left: rect.left + 'px',
    top: rect.top + 'px',
    width: rect.width + 'px',
    height: rect.height + 'px',
  });
  $('#fxlayer').append(el);
  const dx = dest.left - rect.left,
    dy = dest.top - rect.top,
    scale = dest.width / rect.width;
  await motion(
    el,
    [
      { transform: 'translate(0,0) scale(1)' },
      {
        offset: 0.39,
        transform:
          'translate(' + dx * 0.4 + 'px,' + (dy * 0.25 - 21) + 'px) scale(1.05) rotate(-6deg)',
      },
      { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + scale + ')' },
    ],
    245,
    'cubic-bezier(.25,.66,.33,1)',
  );
  el.remove();
}
function burst(rect, count = 14, full = false) {
  if (reduced()) return;
  const root = $('#fxlayer');
  for (let i = 0; i < count; i++) {
    const el = document.createElement('i');
    el.className = 'spark';
    const a = (i / count) * 2 * Math.PI + Math.random() * 0.25;
    const dist = (full ? 85 : 18) + Math.random() * (full ? 165 : 34);
    const x = Math.cos(a) * dist,
      y = Math.sin(a) * dist + (full ? 42 : 0);
    Object.assign(el.style, {
      left: rect.left + rect.width / 2 + 'px',
      top: rect.top + rect.height / 2 + 'px',
      background: ['#ffd397', '#efa386', '#91ded0', '#faf0d5'][i % 4],
    });
    root.append(el);
    motion(
      el,
      [
        { transform: 'scale(.4)', opacity: 1 },
        { offset: 0.2, opacity: 1 },
        { transform: 'translate(' + x + 'px,' + y + 'px) rotate(135deg) scale(.2)', opacity: 0 },
      ],
      full ? 900 : 425,
    ).finally(() => el.remove());
  }
}
async function choose(el) {
  if (busy || modal || !inGame || el.disabled) return;
  const id = +el.dataset.id,
    rect = el.getBoundingClientRect(),
    out = pick(state, tiles, id);
  if (!out) return;
  setBusy(true);
  clearTimeout(callTimer);
  $('#callout').textContent = '';
  if (state.status === 'won' && !completed.includes(state.level)) completed.push(state.level);
  save();
  try {
    sound.play('pick');
    sound.buzz(8);
    paint(out.beforeClear);
    const dest = $('[data-stored="' + id + '"]');
    dest.style.visibility = 'hidden';
    await fly(rect, dest.getBoundingClientRect(), state.kinds[id]);
    dest.style.visibility = '';
    sound.play('land');
    if (out.matched.length) {
      const now = performance.now();
      streak = now - lastMatch < 5200 ? streak + 1 : 1;
      lastMatch = now;
      sound.play('match', streak);
      sound.buzz([9, 28, 15]);
      message(streak > 1 ? '连续归档  × ' + streak : names[state.kinds[id]] + ' · 已归档', 950);
      await Promise.all(
        out.matched.map((x) => {
          const e = $('[data-stored="' + x + '"]');
          burst(e.getBoundingClientRect(), 8);
          return motion(
            e,
            [
              { transform: 'scale(1)' },
              { offset: 0.35, transform: 'scale(1.13)', filter: 'brightness(1.4)' },
              { transform: 'scale(.28)', opacity: 0 },
            ],
            205,
          );
        }),
      );
    } else if (state.tray.length === 6) {
      sound.play('danger');
      message('收纳匣仅余一格');
    }
  } finally {
    if (out.matched.length) renderTray();
    setBusy(false);
  }
  if (state.status !== 'playing') settle();
}
async function tool(k) {
  if (busy || modal || !canUse(state, k)) return;
  const oldTray = [...state.tray];
  const rects = new Map(
    $$('[data-stored]').map((e) => [+e.dataset.stored, e.getBoundingClientRect()]),
  );
  const before = $('#tray').getBoundingClientRect();
  setBusy(true);
  try {
    useTool(state, k);
    save();
    sound.play(k);
    sound.buzz([9, 30, 9]);
    paint();
    if (k === 'move') {
      message('已移至暂存区 · 点按可取回');
      await Promise.all(
        oldTray
          .slice(0, 3)
          .map((id) =>
            fly(
              rects.get(id),
              $('#reserve [data-id="' + id + '"]').getBoundingClientRect(),
              state.kinds[id],
            ),
          ),
      );
    } else if (k === 'shuffle') {
      message('潮流洗牌');
      await Promise.all(
        $$('.tile:not(.blocked)').map((e, i) =>
          motion(
            e,
            [
              { transform: 'translate(-50%,-50%)' },
              {
                offset: 0.45,
                transform: 'translate(-50%,-62%) rotate(' + (i % 2 ? 7 : -7) + 'deg) scale(.82)',
              },
              { transform: 'translate(-50%,-50%)' },
            ],
            365,
          ),
        ),
      );
    } else {
      message('已回到上一步');
      const changed = tiles.find(
        (t) =>
          (state.zones[t.id] === 'board' || state.zones[t.id] === 'reserve') && rects.has(t.id),
      );
      const target = changed && document.querySelector('[data-id="' + changed.id + '"]');
      if (target)
        await fly(rects.get(changed.id), target.getBoundingClientRect(), state.kinds[changed.id]);
      else
        await motion(
          $('#tray'),
          [
            { transform: 'translateX(0)' },
            { transform: 'translateX(-6px)' },
            { transform: 'translateX(0)' },
          ],
          220,
        );
      burst(before, 7);
    }
  } finally {
    setBusy(false);
  }
}
function showDialog(kind, title, body, kicker = 'FIELD NOTES', close = true) {
  const veil = $('#veil');
  if (!modal) returnFocus = document.activeElement;
  modal = kind;
  veil.hidden = false;
  $('.shell').inert = true;
  const d = $('#dialog');
  d.className = ['won', 'lost'].includes(kind) ? 'result' : '';
  d.innerHTML =
    (close
      ? '<button class="icon-close" data-act="close" aria-label="关闭">' +
        icon('close') +
        '</button>'
      : '') +
    '<div class="eyebrow">' +
    kicker +
    '</div><h2 id="dialog-title">' +
    title +
    '</h2>' +
    body;
  (d.querySelector('.primary') || d.querySelector('button'))?.focus({ preventScroll: true });
}
function hideDialog() {
  modal = '';
  $('#veil').hidden = true;
  $('.shell').inert = false;
  if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
  returnFocus = null;
}
const act = (id, label, primary = false) =>
  '<button data-act="' +
  id +
  '" class="' +
  (primary ? 'primary' : 'secondary') +
  '">' +
  label +
  (primary ? icon('arrow') : '') +
  '</button>';
function settings(origin) {
  mode = origin;
  showDialog(
    'settings',
    '声音与设置',
    '<p class="dialog-intro">调整本设备的潜航体验。</p>' +
      [
        ['music', '背景音乐'],
        ['fx', '采集音效'],
        ['haptic', '触感反馈'],
      ]
        .filter(([k]) => k !== 'haptic' || typeof navigator.vibrate === 'function')
        .map(
          ([k, v]) =>
            '<div class="setting-row"><span>' +
            v +
            '</span><button role="switch" aria-label="' +
            v +
            '" aria-checked="' +
            prefs[k] +
            '" data-setting="' +
            k +
            '"></button></div>',
        )
        .join('') +
      '<div class="actions">' +
      act('close', '完成', true) +
      '</div>',
    'PREFERENCES',
  );
}
function guide(origin) {
  mode = origin;
  showDialog(
    'guide',
    '采集指南',
    '<div class="plate-line">' +
      plate(1).repeat(3) +
      '</div><ol class="steps"><li>点选亮起的标本，上层移走后，下层才可采集。</li><li>收纳匣有七格。三枚同类自动归档，装满仍未配对即结束。</li><li>每关可撤回一步、将匣中前至多三枚移到暂存区、重排一次海床图案。点暂存标本即可取回。</li></ol><div class="actions">' +
      act('close', '明白了', true) +
      '</div>',
    'COLLECTOR’S GUIDE',
  );
}
function pause() {
  showDialog(
    'pause',
    '潜航暂停',
    '<p class="dialog-intro">采集位置已保存。</p><div class="actions">' +
      act('close', '继续采集', true) +
      act('guide', '采集指南') +
      act('settings', '声音与设置') +
      act('home', '返回手记') +
      '</div>',
    'DIVE ON HOLD',
  );
}
function closeModal() {
  if ((modal === 'settings' || modal === 'guide') && mode === 'pause') {
    pause();
    return;
  }
  if (modal === 'won' || modal === 'lost') {
    home();
    return;
  }
  hideDialog();
}
function selectLevel(i) {
  if (state?.status === 'playing' && state.level !== i) {
    showDialog(
      'replace',
      '开始新的潜航？',
      '<p class="dialog-intro">进入「' +
        levels[i].name +
        '」会替换「' +
        levels[state.level].name +
        '」的本次采集进度。</p><div class="actions">' +
        act('enter-' + i, '进入新海域', true) +
        act('close', '保留当前潜航') +
        '</div>',
      'EXPEDITION',
    );
    return;
  }
  enter(i, state?.status === 'playing');
}
function settle() {
  const won = state.status === 'won',
    l = levels[state.level];
  sound.play(won ? 'won' : 'lost');
  const next = state.level < 2;
  showDialog(
    state.status,
    won ? '标本已归档' : '收纳匣已满',
    '<p class="dialog-sub">' +
      l.en +
      '</p><img class="dialog-plate ' +
      (won ? '' : 'lost-art') +
      '" src="assets/plate-' +
      [1, 6, 8][state.level] +
      '.webp" alt=""><p class="dialog-intro">' +
      (won
        ? '已完成「' + l.name + '」的全部 ' + tiles.length + ' 枚标本采集。'
        : '本次已归档 ' +
          state.matched +
          ' / ' +
          tiles.length +
          ' 枚标本。留意下层花色，再潜一次。') +
      '</p><div class="actions">' +
      (won
        ? next
          ? act('enter-' + (state.level + 1), '前往下一海域', true)
          : act('home', '返回手记', true)
        : act('enter-' + state.level, '再次潜航', true)) +
      (won && !next ? act('enter-' + state.level, '重访深海') : act('home', '返回手记')) +
      '</div>',
    won ? 'EXPEDITION COMPLETE' : 'END OF DIVE',
    false,
  );
  if (won) burst($('.dialog-plate').getBoundingClientRect(), 44, true);
}
document.addEventListener('pointerdown', () => sound.unlock(), { capture: true, passive: true });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') sound.unlock();
  if (e.key === 'Escape' && !busy) {
    if (modal) closeModal();
    else if (inGame) pause();
  }
  if (e.key === 'Tab' && modal) {
    const buttons = $$('#dialog button'),
      first = buttons[0],
      end = buttons.at(-1);
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      end.focus();
    } else if (!e.shiftKey && document.activeElement === end) {
      e.preventDefault();
      first.focus();
    }
  }
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled || busy) return;
  if (b.dataset.id !== undefined) {
    choose(b);
    return;
  }
  if (b.dataset.tool) {
    tool(b.dataset.tool);
    return;
  }
  if (b.dataset.setting) {
    const k = b.dataset.setting;
    prefs[k] = !prefs[k];
    b.setAttribute('aria-checked', String(prefs[k]));
    sound.unlock();
    sound.sync();
    save();
    sound.play('ui');
    return;
  }
  sound.play('ui');
  if (b.dataset.act) {
    const a = b.dataset.act;
    if (a === 'close') closeModal();
    else if (a === 'home') home();
    else if (a === 'guide') guide('pause');
    else if (a === 'settings') settings('pause');
    else if (a.startsWith('enter-')) enter(+a.slice(6));
    return;
  }
  if (b.id === 'settings') settings(inGame ? 'pause' : 'home');
  else if (b.id === 'pause') pause();
  else if (b.id === 'guide') guide('home');
  else if (b.dataset.level !== undefined) selectLevel(+b.dataset.level);
});
document.addEventListener('visibilitychange', () => sound.visibility(document.hidden));
home();

// Show a loading seal only when the cover needs time to decode on a cold visit.
const boot = $('#boot');
let bootShown = false;
const bootTimer = setTimeout(() => {
  if (!inGame && !modal) {
    boot.hidden = false;
    bootShown = true;
  }
}, 160);
const artwork = $('.cover-art');
Promise.race([
  artwork.decode().catch(() => {}),
  new Promise((resolve) => setTimeout(resolve, 1800)),
]).then(async () => {
  clearTimeout(bootTimer);
  if (bootShown) await motion(boot, [{ opacity: 1 }, { opacity: 0 }], 180);
  boot.remove();
});
