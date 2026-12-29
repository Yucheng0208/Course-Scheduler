/* 多語言。原始文字是繁體中文，畫面更新時依 lang/*.js 的對照表替換；{0} 代表會變動的內容。使用者輸入的名稱不翻譯。 */
(function () {
  'use strict';
  const LANGS = [['zh-TW', '繁體中文'], ['zh-CN', '简体中文'], ['en', 'English'], ['vi', 'Tiếng Việt'], ['hi', 'हिन्दी']], KEY = '排課系統-語言', PACKS = window.LANGPACK = window.LANGPACK || {};
  const zh = /[\u3400-\u9fff]/, pre = n => /^zh-(TW|HK|MO|Hant)/i.test(n) ? 'zh-TW' : /^zh/i.test(n) ? 'zh-CN' : LANGS.map(l => l[0]).find(l => n.toLowerCase().startsWith(l));
  const pick = () => { try { const v = localStorage.getItem(KEY); if (LANGS.some(l => l[0] === v)) return v; } catch { /* 沒有儲存權限就用系統語言 */ } return navigator.languages.map(pre).find(Boolean) || 'en'; };
  let pack = {}, rules = [], tails = [], frags = [], heads = [], cache = new Map(), own = new Set(), names = () => [];
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), norm = s => s.replace(/\s+/g, ' ').trim();
  function load(l) {
    I.lang = l; pack = PACKS[l] || {}; cache = new Map(); document.documentElement.lang = l;
    rules = Object.keys(pack).filter(k => /\{\d\}/.test(k)).map(k => ({ out: pack[k], len: k.replace(/\{\d\}/g, '').length, re: new RegExp('^' + k.split(/\{\d\}/).map(esc).join('([\\s\\S]*?)') + '$') })).sort((a, b) => b.len - a.len);
    frags = Object.keys(pack).filter(k => /^([，；／（]|等 |還有 |還有課表|第 \{0\} [學梯]|[寒暑]修$)/.test(k)).map(k => ({ at: k[0], out: pack[k], re: new RegExp('^' + k.split(/\{\d\}/).map(esc).join('([\\s\\S]*?)') + '$') })); // 接在句子後面的片段
    heads = Object.keys(pack).filter(k => /[^{]：$/.test(k) && !k.includes('{') || k === '改用'); // 後面直接接名稱的開頭
    tails = Object.keys(pack).filter(k => /^（[^{]*）$/.test(k)).sort((a, b) => b.length - a.length); // 接在名稱後面的註記，例如（合班）
  }
  const HEAD = ['老師', '姓名', '名稱', '代碼', '科目', '科目名稱', '班級名稱', '學年度', '學期', '聘任別', '職級', '評鑑', '校外兼課', '班級', '教室'], VALUE = ['專任', '兼任', '專案', '教授', '副教授', '助理教授', '講師', '通過', '免評', '未通過', '假日班', '假日'];
  const ORD = '一二三四五六七八九';
  const tidy = s => s.replace(/、/g, ', ').replace(/（/g, ' (').replace(/）/g, ')').replace(/「/g, '“').replace(/」/g, '”');
  /** 變動內容不應含有另一句話，括號也要成對。 */
  const whole = c => !/[；。]/.test(c ?? '') && [['「', '」'], ['（', '）']].every(([a, b]) => { let n = 0; for (const x of c ?? '') { if (x === a) n++; else if (x === b && --n < 0) return false; } return !n; });
  /** 在括號外依標點切開，標點留在前一段；只有一段時回傳 null。 */
  function split(k, p) { const out = []; let n = 0, at = 0; for (let i = 0; i < k.length; i++) { if ('「（'.includes(k[i])) n++; else if ('」）'.includes(k[i])) n--; else if (k[i] === p && !n && i < k.length - 1) { out.push(k.slice(at, i + (p === '。' ? 1 : 0))); at = i + 1; } } if (!out.length) return null; out.push(k.slice(at)); return p === '；' ? out.map((x, i) => i < out.length - 1 ? x + '\u2063' : x) : out; }
  function tr(s, depth) {
    if (s.endsWith('\u2063')) return tr(s.slice(0, -1), depth) + (I.lang === 'zh-CN' ? '；' : ';');
    const k = norm(s); if (own.has(k)) return s; if (!k || !zh.test(k)) return depth && I.lang !== 'zh-CN' ? tidy(s) : s;
    if (pack[k] !== undefined) return pack[k];
    let m = /^第([一二三四五六七八九A-Z\d]+)節$/.exec(k); if (m && pack['第{0}節']) return pack['第{0}節'].replace('{0}', ORD.includes(m[1]) ? ORD.indexOf(m[1]) + 1 : m[1]);
    if (depth > 8) return s; const go = x => tr(x, depth + 1), join = I.lang === 'zh-CN' ? '' : ' ';
    if ((m = /^星期([一二三四五六日])(第.節)?(.*)$/.exec(k))) return [pack['星期' + m[1]], m[2] && go(m[2]), m[3] && go(m[3].trim())].filter(Boolean).join(' ');
    if (/^[一二三四五六日]$/.test(k)) return pack['星期' + k];
    // 先找整句相符、且變動內容沒有跨到別句的；接在一起的句子再拆開各自翻譯。
    const fill = (r, m) => r.out.replace(/\{(\d)\}/g, (_, i) => go(m[+i + 1] ?? ''));
    for (const r of rules) if (r.len > 1 && (m = r.re.exec(k)) && m.slice(1).every(whole)) return fill(r, m);
    if ((m = /^([^（]+)（(\d+)）$/.exec(k))) return go(m[1]) + ` (${m[2]})`;
    for (const f of frags) if (f.at === '；') for (let i = k.indexOf('；'); i > 0; i = k.indexOf('；', i + 1)) if ((m = f.re.exec(k.slice(i)))) return go(k.slice(0, i)) + fill(f, m);
    for (const p of ['。', '；']) { const a = split(k, p); if (!a) continue; const out = []; for (let i = 0; i < a.length;) { let j = a.length; while (j > i + 1 && pack[norm(a.slice(i, j).join('').replaceAll('\u2063', '；'))] === undefined) j--; out.push(go(j > i + 1 ? a.slice(i, j).join('').replaceAll('\u2063', '；') : a[i])); i = j; } return out.join(join); }
    for (const r of rules) if (r.len > 1 && (m = r.re.exec(k))) return fill(r, m);
    for (const t of tails) if (k.endsWith(t)) return tr(k.slice(0, -t.length), depth + 1) + ' ' + pack[t];
    for (const p of heads) if (k.startsWith(p) && k.length > p.length) return pack[p].trimEnd() + ' ' + tr(k.slice(p.length).trim(), depth + 1);
    for (let i = 1; i < k.length; i++) for (const f of frags) if (k[i] === f.at && (m = f.re.exec(k.slice(i)))) { const o = f.out.replace(/\{(\d)\}/g, (_, j) => tr(m[+j + 1] ?? '', depth + 1)); return tr(k.slice(0, i).trim(), depth + 1) + (/^[\s,;:.]/.test(o) || I.lang === 'zh-CN' ? '' : ' ') + o; }
    for (const [sep, to] of [['；', '; '], ['、', ', '], ['：', ': '], ['，', ', '], ['／', ' / '], [' ', ' ']]) if (k.includes(sep)) { const a = k.split(sep), b = a.map(x => tr(x, depth + 1)); if (b.some((x, i) => x !== a[i])) return b.join(I.lang === 'zh-CN' ? sep : to); }
    return s;
  }
  /** 翻譯一段文字，保留前後空白。 */
  function t(s) {
    if (I.lang === 'zh-TW' || !s || !zh.test(s)) return s; let v = cache.get(s);
    if (v === undefined) { const r = tr(s, 0); v = r === s ? s : (/^\s/.test(s) ? ' ' : '') + r + (/\s$/.test(s) ? ' ' : ''); if (cache.size > 20000) cache.clear(); cache.set(s, v); } return v;
  }
  const ATTR = ['placeholder', 'title', 'aria-label', 'alt', 'label', 'data-l'], done = new WeakMap();
  function text(n) { const s = n.data; if (done.get(n) === s || !zh.test(s) || /^(SCRIPT|STYLE|TEXTAREA)$/.test(n.parentNode?.nodeName)) return; const o = n.parentNode; if (o?.nodeName === 'OPTION' && !o.hasAttribute('value')) o.value = o.text; const v = t(s); done.set(n, v); if (v !== s) n.data = v; }
  function attrs(e) { for (const a of ATTR) { const s = e.getAttribute(a); if (s && zh.test(s)) { if (e.nodeName === 'OPTGROUP' || a !== 'label') { const v = t(s); if (v !== s) { if (a === 'data-l') e.dataset.k = s; e.setAttribute(a, v); } } } } }
  function walk(n) { if (n.nodeType === 3) return text(n); if (n.nodeType !== 1) return; attrs(n); for (const e of n.querySelectorAll(ATTR.map(a => `[${a}]`).join())) attrs(e); const w = document.createTreeWalker(n, 4); while (w.nextNode()) text(w.currentNode); }
  const I = window.I18N = {
    LANGS, lang: 'zh-TW', t,
    /** 選單與頁面標題；英文用複數。 */
    nav: x => (I.lang === 'en' && { 老師: 'Teachers', 班級: 'Classes', 科目: 'Subjects', 教室: 'Rooms' }[x]) || t(x),
    gap: () => /^zh/.test(I.lang) ? '' : ' ',
    set(l) { try { localStorage.setItem(KEY, l); } catch { /* 只是不記住 */ } load(l); },
    /** 匯入名單時，把各語言的標題與選項換回系統用的詞；header 代表標題列。 */
    back(v, header) { const k = norm(v).toLowerCase(), list = header ? HEAD : VALUE; for (const z of list) for (const l in PACKS) if ((PACKS[l][z] || '').trim().toLowerCase() === k) return z; return v; },
    /** user() 回傳使用者自己輸入的名稱，這些字不翻譯。 */
    start(user) {
      names = user; new MutationObserver(ms => {
        if (I.lang === 'zh-TW') return; const o = new Set(names().filter(Boolean).map(norm)); if (o.size !== own.size || [...o].some(x => !own.has(x))) { own = o; cache = new Map(); }
        for (const m of ms) if (m.type === 'childList') m.addedNodes.forEach(walk); else if (m.type === 'characterData') text(m.target); else attrs(m.target);
      }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTR });
    }
  };
  load(pick());
})();
