// 项目发起与策划：昼夜（zhouye5277@gmail.com）
import assert from 'node:assert/strict';
import {
  blueprint,
  newGame,
  pick,
  available,
  canUse,
  useTool,
  validSave,
  planShuffle,
} from '../docs/engine.mjs';
export function losingPath(index) {
  const { tiles } = blueprint(index);
  let seed = 369;
  for (let attempt = 0; attempt < 400; attempt++) {
    const s = newGame(index),
      path = [];
    while (s.status === 'playing') {
      const candidates = tiles.filter((t) => available(s, t));
      const unsafe = candidates.filter(
        (t) => s.tray.filter((id) => s.kinds[id] === s.kinds[t.id]).length < 2,
      );
      const pool = unsafe.length ? unsafe : candidates;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const id = pool[Math.floor((seed / 4294967296) * pool.length)].id;
      path.push(id);
      pick(s, tiles, id);
    }
    if (s.status === 'lost') return path;
  }
  throw Error('No losing route');
}
for (let index = 0; index < 3; index++) {
  const { tiles, solution } = blueprint(index),
    s = newGame(index);
  let rescued = 0,
    peak = 0;
  assert.equal(pick(s, tiles, tiles.find((t) => !available(s, t)).id), null);
  for (const id of solution) {
    assert.equal(validSave(s), true);
    const before = s.tray.length,
      out = pick(s, tiles, id);
    assert.ok(out);
    peak = Math.max(peak, s.tray.length);
    if (before === 6 && out.matched.length === 3) rescued++;
  }
  assert.equal(s.status, 'won');
  assert.equal(s.matched, tiles.length);
  if (index === 2) assert.ok(rescued > 0);
  const lose = newGame(index),
    route = losingPath(index);
  route.forEach((id) => assert.ok(pick(lose, tiles, id)));
  assert.equal(lose.status, 'lost');
  assert.equal(lose.tray.length, 7);
  assert.equal(pick(lose, tiles, route[0]), null);
  console.log({
    level: index + 1,
    tiles: tiles.length,
    peakTray: peak,
    seventhSlotMatches: rescued,
    lossAt: route.length,
  });
}
{
  const { tiles, solution } = blueprint(0),
    s = newGame(0);
  assert.equal(canUse(s, 'move'), false);
  assert.equal(canUse(s, 'undo'), false);
  let before,
    out,
    i = 0;
  do {
    before = structuredClone(s);
    out = pick(s, tiles, solution[i++]);
  } while (!out.matched.length);
  assert.ok(useTool(s, 'undo'));
  assert.deepEqual(s.zones, before.zones);
  assert.deepEqual(s.tray, before.tray);
  assert.equal(s.matched, before.matched);
  assert.ok(useTool(s, 'move'));
  assert.equal(s.previous, null);
  assert.equal(s.reserve.length, Math.min(3, before.tray.length));
  const saved = structuredClone(s);
  assert.ok(validSave(saved));
  assert.equal(useTool(s, 'move'), false);
  const rescue = planShuffle(s);
  assert.ok(useTool(s, 'shuffle'));
  const replay = structuredClone(s);
  for (const id of rescue.solution) assert.ok(pick(replay, tiles, id));
  assert.equal(replay.status, 'won');
  assert.deepEqual([...s.kinds].sort(), [...saved.kinds].sort());
  assert.deepEqual(
    s.reserve.map((i) => s.kinds[i]),
    saved.reserve.map((i) => saved.kinds[i]),
  );
  assert.ok(pick(s, tiles, s.reserve[0]));
  assert.ok(validSave(s));
  assert.equal(useTool(s, 'shuffle'), false);
  assert.equal(validSave({ ...s, tray: [-5] }), false);
  assert.equal(validSave({}), false);
}
console.log('All engine checks passed.');
