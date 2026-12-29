/* 自動排課：逐段放入，必要時請出衝突的課並重排（iterative forward search），再微調品質。 */
(function (root) {
  'use strict';
  /** mode: 'all' 重排所有未鎖定的課；'fill' 只補未排的課，不動現有課表。 */
  async function solve(data, { mode = 'all', seconds = 20, onProgress = () => {}, stopped = () => false } = {}) {
    const B = new TT.Board(data), blocks = B.blocks, now = () => performance.now(), t0 = now(), end = t0 + seconds * 1000;
    if (mode === 'fill') for (const b of blocks) if (b.pos) b.locked = true;
    if (mode === 'all') for (const b of blocks) if (!b.locked) B.take(b);
    const blocked = [];
    let queue = blocks.filter(b => !b.pos);
    for (const b of queue) b.locked = false;
    for (const b of queue) {
      b.dom = []; b.hist = new Map(); b.out = 0;
      B.rooms(b).forEach((room, rank) => { for (let d = 1; d <= B.D; d++) for (let s = 1; s + b.len - 1 <= B.count(d); s++) if (!B.fixed(b, d, s, room).length) b.dom.push({ d, s, room, rank, id: b.dom.length }); });
    }
    const movable = queue.slice();
    queue = queue.filter(b => b.dom.length || (blocked.push(b), false));
    const mates = new Map(); for (const b of blocks) (mates.get(b.course) || mates.set(b.course, []).get(b.course)).push(b);
    // 品質：同一門課分散在不同天、老師每日節數平均、老師指定教室最優先，其次用原教室、少排最後一節。
    const soft = (b, v) => {
      let c = v.rank * (b.want.teacher ? 30 : 3) + (v.s + b.len - 1 === B.count(v.d) ? .6 : 0);
      for (const o of mates.get(b.course)) if (o !== b && o.pos?.day === v.d) c += 8;
      for (const r of b.T) c += r.day[v.d - 1] * .35;
      return c;
    };
    const snap = () => blocks.map(b => b.pos && { ...b.pos }); let best = snap(), bestLeft = queue.length + blocked.length, steps = 0, slice = now();
    const breathe = async phase => { if (now() - slice > 40) { onProgress({ phase, left: bestLeft, total: movable.length, elapsed: (now() - t0) / 1000 }); await new Promise(r => setTimeout(r)); slice = now(); } };
    while (queue.length && now() < end && !stopped()) {
      steps++; await breathe('排入課程');
      let pick = 0, score = -Infinity;
      for (let i = 0; i < queue.length; i++) { const b = queue[i], s = b.out * 2 + b.len * 6 + (b.want.teacher ? 25 : 0) - b.dom.length * .3 + Math.random() * 4; if (s > score) { score = s; pick = i; } }
      const b = queue.splice(pick, 1)[0]; let choice = null, low = Infinity;
      for (const v of b.dom) {
        const { hits } = B.clashes(b, v.d, v.s, v.room, false); if (hits.some(o => o.locked)) continue;
        let c = soft(b, v) + (b.hist.get(v.id) || 0) * 6 + Math.random(); for (const o of hits) c += 25 + o.out * 2 + (o.want.teacher && o.pos.room === o.want.room ? 15 : 0);
        if (c < low) { low = c; choice = { v, hits }; }
      }
      if (!choice) { blocked.push(b); continue; }
      for (const o of choice.hits) {
        const at = o.dom.find(v => v.d === o.pos.day && v.s === o.pos.start && v.room === o.pos.room);
        if (at) o.hist.set(at.id, (o.hist.get(at.id) || 0) + 1); o.out++; B.take(o); queue.push(o);
      }
      B.put(b, choice.v.d, choice.v.s, choice.v.room);
      const left = queue.length + blocked.length; if (left < bestLeft) { bestLeft = left; best = snap(); }
    }
    for (const b of blocks) B.take(b);
    blocks.forEach((b, i) => { if (best[i]) B.put(b, best[i].day, best[i].start, best[i].room); });
    const polishEnd = Math.min(end, now() + 3000), pool = movable.filter(b => b.pos);
    while (pool.length && now() < polishEnd && !stopped()) {
      await breathe('調整品質'); const b = pool[Math.floor(Math.random() * pool.length)], old = b.pos; B.take(b);
      let choice = { d: old.day, s: old.start, room: old.room, rank: Math.max(0, B.rooms(b).indexOf(old.room)) }, low = soft(b, choice) - .01;
      for (const v of b.dom) { const c = soft(b, v); if (c < low && !B.clashes(b, v.d, v.s, v.room, false).hits.length) { low = c; choice = v; } }
      B.put(b, choice.d, choice.s, choice.room);
    }
    return { lessons: B.export(), left: blocks.filter(b => !b.pos).length, total: movable.length, steps, elapsed: (now() - t0) / 1000 };
  }
  root.TTSolve = solve;
})(globalThis);
