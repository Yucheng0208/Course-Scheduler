/* 讀取學校系統「教師課表」列印成的 PDF（Chrome 另存的格式）。老師課表與班級課表都可以，只取出老師、學年期與科目；其他 PDF 會回傳 null。 */
(function (root) {
  'use strict';
  const latin = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return s; };
  const inflate = async b => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const utf16 = hex => { let s = ''; for (let i = 0; i + 4 <= hex.length; i += 4) s += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16)); return s.replace(/^\uFEFF/, ''); };

  async function cells(buffer) {
    const bytes = new Uint8Array(buffer), raw = latin(bytes); if (!raw.startsWith('%PDF')) return null;
    const objs = new Map(); let end = 0;
    for (const m of raw.matchAll(/(?:^|[\r\n])(\d+) 0 obj\b/g)) {
      if (m.index < end) continue; // 串流內容裡碰巧相同的位元組
      const at = m.index + m[0].length, stop = raw.indexOf('endobj', at), st = raw.indexOf('stream', at), o = { dict: raw.slice(at, stop) };
      if (st >= 0 && st < stop) { o.dict = raw.slice(at, st); const a = st + 6 + (raw[st + 6] === '\r' ? 2 : 1), len = /\/Length (\d+)(?! \d+ R)/.exec(o.dict); o.a = a; o.b = len ? a + +len[1] : raw.indexOf('endstream', a); end = o.b; }
      objs.set(+m[1], o);
    }
    const stream = async n => { const o = objs.get(n); if (!o?.b) return ''; const b = bytes.subarray(o.a, o.b); return latin(/FlateDecode/.test(o.dict) ? await inflate(b) : b); };
    const pages = [], maps = new Map();
    // 字寬（以字級 1 為單位）：有些字沒有寫明座標，要靠前一個字的寬度往後推。
    const body = (d, k) => { const m = new RegExp(`/${k}\\s*(?:(\\d+) 0 R|(\\[[^]*))`).exec(d); return m ? m[1] ? objs.get(+m[1])?.dict || '' : m[2] : ''; };
    const array = t => { let d = 0; const a = t.indexOf('['); if (a < 0) return ''; for (let i = a; i < t.length; i++) { if (t[i] === '[') d++; else if (t[i] === ']' && !--d) return t.slice(a + 1, i); } return ''; };
    const widths = (f, wide) => {
      if (wide === 2) { const first = +(/\/FirstChar (\d+)/.exec(f)?.[1] || 0), w = (array(body(f, 'Widths')).match(/-?[\d.]+/g) || []).map(Number), k = /\/Type3/.test(f) ? Math.abs(+(/\/FontMatrix\s*\[\s*(-?[\d.eE-]+)/.exec(f)?.[1] || .001)) : .001; return c => (w[c - first] ?? 0) * k; }
      const q = /\/DescendantFonts\s*\[?\s*(\d+) 0 R/.exec(f); let g = q ? objs.get(+q[1])?.dict || '' : ''; const again = /^\s*\[\s*(\d+) 0 R/.exec(g); if (again) g = objs.get(+again[1])?.dict || '';
      const dw = +(/\/DW (-?[\d.]+)/.exec(g)?.[1] || 1000), t = array(body(g, 'W')).match(/\[|\]|-?[\d.]+/g) || [], map = new Map();
      for (let i = 0; i < t.length;) { const a = +t[i]; if (t[i + 1] === '[') { let c = a; for (i += 2; i < t.length && t[i] !== ']'; i++) map.set(c++, +t[i]); i++; } else { for (let c = a; c <= +t[i + 1] && c - a < 65536; c++) map.set(c, +t[i + 2]); i += 3; } }
      return c => (map.get(c) ?? dw) / 1000;
    };
    const cmap = async n => {
      if (maps.has(n)) return maps.get(n); const f = objs.get(n)?.dict || '', to = /\/ToUnicode (\d+) 0 R/.exec(f), map = new Map(), t = to ? await stream(+to[1]) : '';
      for (const s of t.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const x of s[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) map.set(parseInt(x[1], 16), utf16(x[2]));
      for (const s of t.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) for (const x of s[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(?:<([0-9A-Fa-f]+)>|\[([^\]]*)\])/g)) {
        const a = parseInt(x[1], 16), b = parseInt(x[2], 16), l = x[4] && [...x[4].matchAll(/<([0-9A-Fa-f]+)>/g)].map(y => utf16(y[1]));
        for (let c = a; c <= b && c - a < 65536; c++) map.set(c, l ? l[c - a] || '' : utf16(x[3].slice(0, -4)) + String.fromCharCode(parseInt(x[3].slice(-4), 16) + c - a));
      }
      const wide = /\/Subtype\s*\/Type0/.test(f) ? 4 : 2, r = { map, wide, width: widths(f, wide) }; maps.set(n, r); return r;
    };
    for (const o of objs.values()) {
      if (!/\/Type\s*\/Page\b(?!s)/.test(o.dict)) continue; const c = /\/Contents (\d+) 0 R/.exec(o.dict); if (!c) continue;
      const res = /\/Resources (\d+) 0 R/.exec(o.dict), area = res ? objs.get(+res[1])?.dict || '' : o.dict, fd = /\/Font\s*(?:<<([\s\S]*?)>>|(\d+) 0 R)/.exec(area), fonts = {};
      for (const f of ((fd?.[1] ?? objs.get(+fd?.[2])?.dict) || '').matchAll(/\/(\w+) (\d+) 0 R/g)) fonts[f[1]] = await cmap(+f[2]);
      const text = await stream(+c[1]), xs = [], ys = [], glyphs = []; let font = null, size = 0, x = 0, y = 0, dx = 0, span = null, depth = 0;
      const re = /\/Span\s*<<\s*\/ActualText\s*<([0-9A-Fa-f]*)>\s*>>\s*BDC|\/\w+\s*(?:<<[^>]*>>|\/\w+)\s*BDC|\bBMC\b|\bEMC\b|\/(\w+) ([\d.]+) Tf|([-\d.]+) ([-\d.]+) Td|(?:[-\d.]+ ){4}([-\d.]+) ([-\d.]+) Tm|<([0-9A-Fa-f]+)>\s*Tj|\[([^\]]*)\]\s*TJ|([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) re\b/g;
      const show = hex => {
        if (span && !span.done) { glyphs.push({ x: x + dx, y, s: span.text }); span.done = true; } if (!font) return;
        for (let i = 0; i < hex.length; i += font.wide) { const c = parseInt(hex.slice(i, i + font.wide), 16), t = font.map.get(c); if (t && !span) glyphs.push({ x: x + dx, y, s: t }); dx += font.width(c) * size; }
      };
      for (const m of text.matchAll(re)) {
        if (m[1] !== undefined) { depth++; span = { text: utf16(m[1]), at: depth, done: false }; } else if (m[0].endsWith('BDC') || m[0] === 'BMC') depth++;
        else if (m[0] === 'EMC') { if (span?.at === depth) span = null; depth--; }
        else if (m[2]) { font = fonts[m[2]]; size = +m[3]; } else if (m[4] !== undefined) { x += +m[4]; y -= +m[5]; dx = 0; } else if (m[6] !== undefined) { x = +m[6]; y = +m[7]; dx = 0; }
        else if (m[8]) show(m[8]); else if (m[9] !== undefined) { for (const v of m[9].matchAll(/<([0-9A-Fa-f]+)>|(-?[\d.]+)/g)) if (v[1]) show(v[1]); else dx -= +v[2] / 1000 * size; }
        else if (m[10] !== undefined) { const w = Math.abs(+m[12]), h = Math.abs(+m[13]); if (w <= 2 && h > 15) xs.push(+m[10]); if (h <= 2 && w > 30) ys.push(+m[11]); }
      }
      const uniq = v => v.sort((a, b) => a - b).filter((n, i) => !i || n - v[i - 1] > 3); pages.push({ glyphs, xs: uniq(xs), ys: uniq(ys) });
    }
    return pages;
  }

  /** 同一格的字依行、由左到右接起來；英文單字之間保留空白。 */
  function join(glyphs) {
    const lines = []; for (const g of [...glyphs].sort((a, b) => a.y - b.y || a.x - b.x)) { const l = lines.at(-1); if (l && Math.abs(l.y - g.y) < 6) l.g.push(g); else lines.push({ y: g.y, g: [g] }); }
    return lines.map(l => l.g.sort((a, b) => a.x - b.x).map(g => g.s).join('').replace(/\u00a0/g, ' ').trim()).filter(Boolean);
  }
  const HAN = '\\u3400-\\u9fff\\uf900-\\ufaff';
  /** 格子開頭是中文課名，後面接英文課名、教室和班級；取到教室之前的最後一個中文字。 */
  function subjectOf(lines) {
    const n = lines.findIndex(l => /^[A-Z]{1,2}\d{3,4}[A-Z]?$/.test(l)), s = (n > 0 ? lines.slice(0, n) : lines.slice(0, 1)).join(' ').replace(new RegExp(`([${HAN}）)（(])\\s+(?=[${HAN}（(])`, 'g'), '$1');
    const m = new RegExp(`^.*[${HAN}]\\s*[)）]?`).exec(s); return (m ? m[0] : s).replace(/\s*[(（]\s*([^()（）]*?)\s*[)）]/g, '（$1）').trim();
  }
  const TERM = { 一: '1', 二: '2' }, paren = s => s.replace(/\s*[(（]\s*([^()（）]*?)\s*[)）]/g, '（$1）').trim();
  /** 「物理(一) Physics (I)」→「物理（一）」：去掉接在中文課名後面的英文。 */
  function chinese(s) {
    const m = new RegExp(`^(.*?[${HAN}](?:\\s*[(（][^()（）]*[)）])?)\\s*[A-Za-z][^${HAN}()（）]*(?:[(（][^()（）]*[)）][^${HAN}()（）]*)*$`).exec(s); return paren(m ? m[1] : s);
  }
  const NOT_NAME = /(領域|課程|活動|設計|實習|實務|概論|管理|應用|程式|學程|選修|專題|班會|倫理|數學|英文|體育|代數|積分)$/;
  /** 班級課表：格子裡是「科目＋老師」，選修與合班則列在下方清單（科目名稱、班級名稱、授課教師…）。 */
  function readClass(p, box, year, term) {
    const seen = new Map(), add = (teacher, subject) => { if (teacher && subject) seen.set(teacher + '|' + subject, { teacher, subject, year, term }); };
    for (const [k, g] of box) {
      if (k.startsWith('0/')) continue; const l = join(g), t = (l.at(-1) || '').replace(/\s/g, ''); if (l.length < 2 || /\d{2}:\d{2}/.test(l.join(''))) continue;
      if (new RegExp(`^[${HAN}]{2,4}$`).test(t) && !NOT_NAME.test(t)) add(t, paren(l.slice(0, -1).join('')));
    }
    const low = p.glyphs.filter(g => g.y > p.ys.at(-1)), lines = []; for (const g of [...low].sort((a, b) => a.y - b.y || a.x - b.x)) { const l = lines.at(-1); if (l && Math.abs(l.y - g.y) < 4) l.g.push(g); else lines.push({ y: g.y, g: [g] }); }
    const text = l => l.g.sort((a, b) => a.x - b.x).map(g => g.s).join(''), hi = lines.findIndex(l => /科目名稱.*授課教師/.test(text(l).replace(/\s/g, ''))); if (hi < 0) return [...seen.values()];
    // 標題置中、內容靠左：由各欄標題的中心推算欄界。
    const hg = lines[hi].g.filter(g => g.s.trim()), str = hg.map(g => g.s).join(''), mid = w => { const i = str.indexOf(w), a = hg[i].x, b = hg[i + w.length - 1].x; return a + (b - a) * w.length / (w.length - 1) / 2; };
    const edge = [p.xs[0]]; for (const w of ['科目名稱', '班級名稱', '授課教師']) edge.push(2 * mid(w) - edge.at(-1));
    const stop = lines.findIndex((l, i) => i > hi && /^註/.test(text(l).trim())), body = lines.slice(hi + 1, stop < 0 ? undefined : stop).flatMap(l => l.g), col = i => body.filter(g => g.x >= edge[i] - 4 && g.x < edge[i + 1] - 4);
    const rows = []; for (const g of col(2).sort((a, b) => a.y - b.y || a.x - b.x)) { const r = rows.at(-1); if (r && g.y - r.y < 4) r.t.push(g); else rows.push({ y: g.y, t: [g], s: [] }); }
    for (const g of col(0)) { const r = rows.reduce((a, b) => !a || Math.abs(b.y - g.y) < Math.abs(a.y - g.y) ? b : a, null); r?.s.push(g); }
    for (const r of rows) { const s = chinese(join(r.s).join(' ')); for (const t of join(r.t).join('').split(/[;；,，、\/]/)) add(t.replace(/\s/g, ''), s); }
    return [...seen.values()];
  }
  async function readTimetable(buffer) {
    const pages = await cells(buffer), out = []; if (!pages) return null;
    for (const p of pages) {
      const { xs, ys } = p, box = new Map(), top = []; if (xs.length < 3 || ys.length < 3) continue;
      for (const g of p.glyphs) { const i = xs.filter(v => v <= g.x + 2).length - 1, j = ys.filter(v => v < g.y - 1).length - 1; if (j < 0) { top.push(g); continue; } if (i < 0 || i >= xs.length - 1 || j >= ys.length - 1) continue; const k = j + '/' + i; if (!box.has(k)) box.set(k, []); box.get(k).push(g); }
      const head = join(top).join(' '), c = /(\d{2,3})\s*學年度?\s*第?\s*([12一二])\s*學期[^]*班級課表/.exec(head); if (c) { out.push(...readClass(p, box, c[1], TERM[c[2]] || c[2])); continue; }
      const t = /^(.+?)\s*老師\s*(\d{2,3})\s*學年度?\s*第?\s*([12一二])\s*學期/.exec(join(top).join('')); if (!t) continue;
      const seen = new Set();
      for (const [k, g] of box) { const l = join(g), all = l.join(''); if (k.startsWith('0/') || /^第?\s*\d{2}:\d{2}/.test(l[0]) || /\d{2}:\d{2}/.test(all) || /學生時間|輔導|導師時間|聯課/.test(all)) continue; const s = subjectOf(l); if (s) seen.add(s); }
      for (const s of seen) out.push({ teacher: t[1], year: t[2], term: TERM[t[3]] || t[3], subject: s });
    }
    return out.length ? out : null;
  }
  root.TTPdf = { readTimetable };
})(typeof window === 'undefined' ? globalThis : window);
