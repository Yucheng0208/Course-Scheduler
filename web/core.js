/* 資料模型、Excel 對應、衝堂檢查與鐘點計算。 */
(function (root) {
  'use strict';
  const DAYS = ['', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六', '星期日'];
  const KIND = { teacher: '老師', class: '班級', room: '教室' };
  const LISTS = { teacher: 'teachers', class: 'classes', room: 'rooms', subject: 'subjects' };
  const MODES = ['各計全額', '平均分攤', '自訂'];
  const TYPES = ['專任', '兼任', '專案'], RANKS = ['教授', '副教授', '助理教授', '講師'], REVIEWS = ['通過', '免評', '未通過'];
  // 兼任比照專任；講師只有兼任一種，專案只有副教授和助理教授。
  const exists = (type, rank) => rank === '講師' ? type === '兼任' : !(type === '專案' && rank === '教授');
  const STANDARD = { 專任: [8, 9, 9, 10], 兼任: [8, 9, 9, 10], 專案: [null, 14, 16, null] };
  const parseType = v => /專案|體制外|約聘/.test(v) ? '專案' : /兼任/.test(v) ? '兼任' : /專任|編制內|體制內/.test(v) ? '專任' : '';
  const parseRank = v => /助理教授/.test(v) ? '助理教授' : /副教授/.test(v) ? '副教授' : /講師/.test(v) ? '講師' : /教授/.test(v) ? '教授' : '';
  const parseReview = v => /免/.test(v) ? '免評' : /未|不|否|沒|無/.test(v) ? '未通過' : /通過|合格|是/.test(v) ? '通過' : '';
  const SETTINGS = [['school', '學校名稱', 's', ''], ['dept', '系所名稱', 's', ''], ['year', '學年度', 's', ''], ['term', '學期', 's', ''], ['mode', '學期類型', 's', ''], ['batch', '寒暑修梯次', 'n', 1], ['color', '主色', 's', ''], ['days', '每週上課天數', 'n', 5], ['periods', '每天節數', 'n', 8], ['lunchAfter', '午休在第幾節之後', 'n', 4], ['maxRun', '老師最多連續幾節', 'n', 4], ['maxDay', '老師每天最多幾節', 'n', 6], ['overDay', '專任助理教授以上平日可超鐘點', 'n', 3], ['overEnd', '專任助理教授以上假日可超鐘點', 'n', 6], ['officeHome', '班導師每週輔導時間', 'n', 8], ['officeOther', '非導師每週輔導時間', 'n', 6], ['daysFull', '專任老師每週至少到校天數', 'n', 4], ['daysProject', '專案老師每週至少到校天數', 'n', 5], ['crossLunch', '連堂可跨午休', 'b', false], ['autoRoom', '衝堂時自動換備用教室', 'b', true], ['weeks', '鐘點計費週數', 'n', 20]];
  const SHEETS = [
    { name: '節次', key: 'periods', cols: [['節次', 'no', 'n'], ['名稱', 'name', 's', null, true], ['開始', 'start', 't'], ['結束', 'end', 't']] },
    { name: '校徽', key: 'logo', optional: true, cols: [['圖片資料（請勿修改，請從設定頁更換）', 'part', 's']] },
    { name: '假日節次', key: 'wperiods', optional: true, cols: [['節次', 'no', 'n'], ['名稱', 'name', 's'], ['開始', 'start', 't'], ['結束', 'end', 't']] },
    { name: '基本鐘點標準', key: 'standards', optional: true, cols: [['聘任別', 'type', 's'], ['職級', 'rank', 's'], ['基本鐘點', 'hours', 'n']] },
    { name: '老師', key: 'teachers', cols: [['代碼', 'code', 's'], ['姓名', 'name', 's'], ['基本鐘點', 'base', 'n'], ['每週鐘點上限', 'cap', 'n'], ['每日節數上限', 'daily', 'n'], ['超鐘點單價', 'rate', 'n', null, true], ['聘任別', 'type', 's', null, true], ['職級', 'rank', 's', null, true], ['評鑑', 'review', 's', null, true], ['校外兼課節數', 'outside', 'n', null, true], ['專長', 'skills', 'l', null, true], ['想上的課', 'wish', 'l', null, true], ['導師班級', 'homeroom', 'l', 'class', true], ['指定教室', 'room', 's', 'room', true], ['固定使用教室', 'fixed', 'b', null, true]] },
    { name: '輔導時間', key: 'office', optional: true, cols: [['老師', 'teacher', 's', 'teacher'], ['星期', 'day', 'd'], ['節次', 'period', 'n'], ['類型', 'type', 's'], ['自動安排', 'auto', 'b', null, true]], ref: [['老師姓名（參考）', (r, n) => n('teacher', r.teacher)]] },
    { name: '歷年課程', key: 'history', optional: true, cols: [['老師', 'teacher', 's', 'teacher'], ['科目', 'subject', 's'], ['學年度', 'year', 's', null, true], ['學期', 'term', 's', null, true]], ref: [['老師姓名（參考）', (r, n) => n('teacher', r.teacher)]] },
    { name: '減鐘', key: 'reductions', cols: [['老師', 'teacher', 's', 'teacher'], ['原因', 'reason', 's'], ['減授節數', 'hours', 'n']] },
    { name: '班級', key: 'classes', cols: [['代碼', 'code', 's'], ['名稱', 'name', 's'], ['假日班', 'weekend', 'b', null, true]] },
    { name: '科目', key: 'subjects', cols: [['代碼', 'code', 's'], ['名稱', 'name', 's']] },
    { name: '教室', key: 'rooms', cols: [['代碼', 'code', 's'], ['名稱', 'name', 's'], ['同時容納班數', 'cap', 'n'], ['備用教室', 'backups', 'l', 'room'], ['類型', 'type', 's', null, true], ['座位數', 'seats', 'n', null, true], ['限用班級', 'only', 'l', 'class', true]] },
    { name: '不可排時段', key: 'blocked', cols: [['類別', 'kind', 'k'], ['代碼', 'code', 's'], ['星期', 'day', 'd'], ['節次', 'period', 'n'], ['原因', 'reason', 's']], ref: [['名稱（參考）', (r, n) => n(r.kind, r.code)]] },
    { name: '教室共用例外', key: 'exceptions', cols: [['教室', 'room', 's', 'room'], ['班級', 'classes', 'l', 'class'], ['科目', 'subjects', 'l', 'subject'], ['最多班數', 'max', 'n'], ['說明', 'note', 's']] },
    { name: '配課', key: 'courses', cols: [['代碼', 'code', 's'], ['班級', 'classes', 'l', 'class'], ['科目', 'subject', 's', 'subject'], ['老師', 'teachers', 'l', 'teacher'], ['每週節數', 'hours', 'n'], ['連堂分配', 'split', 'p'], ['教室', 'room', 's', 'room'], ['共授鐘點算法', 'mode', 's'], ['各師鐘點', 'shares', 'h'], ['共同選修組別', 'elective', 's', null, true]],
      ref: [['班級名稱（參考）', (r, n) => r.classes.map(c => n('class', c)).join('、')], ['科目名稱（參考）', (r, n) => n('subject', r.subject)], ['老師姓名（參考）', (r, n) => r.teachers.map(c => n('teacher', c)).join('、')]] },
    { name: '課表', key: 'lessons', cols: [['配課代碼', 'course', 's'], ['第幾段', 'seg', 'n'], ['星期', 'day', 'd'], ['開始節次', 'start', 'n'], ['連續節數', 'len', 'n'], ['教室', 'room', 's', 'room'], ['鎖定', 'locked', 'b']],
      ref: [['班級（參考）', (r, n, d) => (d.courses.find(c => c.code === r.course)?.classes || []).map(c => n('class', c)).join('、')], ['科目（參考）', (r, n, d) => n('subject', d.courses.find(c => c.code === r.course)?.subject || '')], ['老師（參考）', (r, n, d) => (d.courses.find(c => c.code === r.course)?.teachers || []).map(c => n('teacher', c)).join('、')]] }
  ];
  const OUTPUT = ['鐘點統計'];

  const str = v => String(v ?? '').trim();
  const num = v => { if (str(v) === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
  const list = v => [...new Set(str(v).split(/[、,，;；\n]+/).map(s => s.trim()).filter(Boolean))];
  const hhmm = v => { if (typeof v !== 'number' || v >= 1) return str(v); const m = Math.round(v * 1440); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  const parseSplit = v => str(v).split(/[+＋、,，\s]+/).filter(Boolean).map(Number).filter(n => Number.isInteger(n) && n > 0);
  const dayNo = v => { const n = num(v); if (n !== null) return n; const i = '一二三四五六日'.indexOf(str(v).slice(-1)); return i < 0 ? null : i + 1; };
  const READ = { s: str, n: num, l: list, t: hhmm, b: v => /^(是|true|1|y|yes)$/i.test(str(v)), p: parseSplit, d: dayNo, k: v => Object.keys(KIND).find(k => KIND[k] === str(v).replace('教師', '老師')) || str(v),
    h: v => Object.fromEntries(list(v).map(x => x.split(/[=＝:：]/)).filter(x => x.length === 2 && num(x[1]) !== null).map(x => [x[0].trim(), num(x[1])])) };
  const WRITE = { s: v => v || '', n: v => v ?? '', l: v => (v || []).join('、'), t: v => v || '', b: v => v ? '是' : '否', p: v => v.join('+'), d: v => DAYS[v] || v || '', k: v => KIND[v] || v, h: v => Object.entries(v).map(([k, n]) => `${k}=${n}`).join('、') };

  function empty() {
    const d = { settings: Object.fromEntries(SETTINGS.map(s => [s[0], s[3]])), extra: [] };
    for (const s of SHEETS) d[s.key] = [];
    d.periods = Array.from({ length: 8 }, (_, i) => ({ no: i + 1, name: '', start: '', end: '' }));
    fillStandards(d); return d;
  }
  /** 教室有限用班級時，整筆配課的班級都要在名單內。 */
  const roomAllows = (r, c) => !r.only?.length || c.classes.length > 0 && c.classes.every(x => r.only.includes(x));
  /** 校徽圖片。Excel 一格最多 32767 字，因此分成多列存放；沒有自訂時為空字串。 */
  const logoOf = d => d.logo.map(x => x.part).join('');
  const logoParts = url => (url.match(/[^]{1,30000}/g) || []).map(part => ({ part }));
  /** 例如「115 學年度第 1 學期」；學期填 1、2、一、二以外的文字（例如暑期）時照原文顯示。 */
  function termText(d) {
    if (d.settings.mode) return `${d.settings.year ? d.settings.year.replace(/\s*學年度?$/, '') + ' 學年度' : ''}${d.settings.mode}第 ${d.settings.batch || 1} 梯次`;
    const y = d.settings.year.replace(/\s*學年度?$/, ''), t = d.settings.term.replace(/^第\s*(.+?)\s*學期$/, '$1'), n = { 1: 1, 2: 2, 一: 1, 二: 2, 上: 1, 下: 2 }[t];
    return (y && `${y} 學年度`) + (n ? `第 ${n} 學期` : t);
  }
  /** 列印標題：學校系所、學年學期，再加上班級、老師或教室。 */
  function sheetTitle(d, kind, x) {
    const who = kind === 'teacher' ? (/(老師|教授|講師)$/.test(x.name) ? x.name : x.name + '老師') : kind === 'room' ? (/教室|場|館|室|堂$/.test(x.name) ? x.name : x.name + ' 教室') : x.name;
    return [d.settings.school + d.settings.dept, termText(d), who + ' 課表'].filter(Boolean).join('　');
  }
  /** 師資分類：專任與專案一區、兼任一區；區內依職級，再依專任、專案和原本順序。i 是在 d.teachers 裡的位置。 */
  function faculty(d) {
    const at = (l, v) => l.includes(v) ? l.indexOf(v) : l.length, order = ['專任', '專案', '兼任'];
    const all = d.teachers.map((t, i) => ({ t, i })).sort((a, b) => at(RANKS, a.t.rank) - at(RANKS, b.t.rank) || at(order, a.t.type) - at(order, b.t.type) || a.i - b.i);
    return [['專任／專案', t => ['專任', '專案'].includes(t.type)], ['兼任', t => t.type === '兼任'], ['聘任別未填', t => !TYPES.includes(t.type)]].map(([label, ok]) => ({ label, list: all.filter(x => ok(x.t)) })).filter(g => g.list.length);
  }
  /** 補齊每一種聘任別與職級的組合，保留學校已改過的數字。 */
  function fillStandards(d) { const old = d.standards; d.standards = TYPES.flatMap(type => RANKS.filter(rank => exists(type, rank)).map(rank => { const i = RANKS.indexOf(rank), x = old.find(o => parseType(o.type) === type && parseRank(o.rank) === rank); return { type, rank, hours: x ? x.hours : STANDARD[type][i] }; })); }
  /** 節次的顯示名稱；未自訂時為「第 N 節」。課表內部一律以順序編號記錄。 */
  const isSplit = d => d.wperiods.length > 0;
  /** 依星期取得節次表；有設定假日節次時，週六、日使用另一套。 */
  const periodsOf = (d, day) => isSplit(d) && day > 5 ? d.wperiods : d.periods.filter(p => p.no <= d.settings.periods);
  const LUNCH = '午休', isLunch = p => p?.name === LUNCH;
  const pname = (d, p, day = 1) => periodsOf(d, day).find(x => x.no === p)?.name || `第 ${p} 節`;
  /** 顯示用分組：平日與假日節次不同時分成兩張表。 */
  function dayGroups(d) {
    const days = Array.from({ length: d.settings.days }, (_, i) => i + 1); if (!isSplit(d)) return [{ label: '', days, periods: periodsOf(d, 1) }];
    return [{ label: '平日', days: days.filter(x => x <= 5), periods: periodsOf(d, 1) }, { label: '假日', days: days.filter(x => x > 5), periods: d.wperiods }].filter(g => g.days.length);
  }
  const minutes = t => /^\d{1,2}:\d{2}/.test(t) ? +t.split(':')[0] * 60 + +t.split(':')[1] : null;
  /** 第 p 節之後是否為休息：設定的午休，或與下一節相隔 30 分鐘以上。 */
  function breakAfter(d, day, p) {
    if (!(isSplit(d) && day > 5) && d.settings.lunchAfter === p) return true;
    const list = periodsOf(d, day), a = minutes(list.find(x => x.no === p)?.end || ''), b = minutes(list.find(x => x.no === p + 1)?.start || ''); return a !== null && b !== null && b - a >= 30;
  }
  /** 移除超出星期或節數範圍的課與不可排時段，回傳移除的課段數。 */
  function trim(d) {
    const n = d.lessons.length, ok = (day, p) => day <= d.settings.days && p <= periodsOf(d, day).length;
    d.periods = d.periods.filter(p => p.no <= d.settings.periods); d.lessons = d.lessons.filter(l => ok(l.day, l.start + l.len - 1)); d.blocked = d.blocked.filter(b => ok(b.day, b.period)); d.office = d.office.filter(o => ok(o.day, o.period)); return n - d.lessons.length;
  }
  /** 範本節次：每天 8 節，午休後 13:10 開始。 */
  function preset(d) {
    const make = v => v.trim().split(/\s+/).map((x, i) => { const [start, end] = x.split('-'); return { no: i + 1, name: `第${'一二三四五六七八九ABCDEFG'[i]}節`, start, end }; });
    d.periods = make('08:10-09:00 09:10-10:00 10:10-11:00 11:10-12:00 13:10-14:00 14:10-15:00 15:10-16:00 16:10-17:00');
    d.wperiods = [];
    Object.assign(d.settings, { days: 5, periods: 8, lunchAfter: 4 }); return d;
  }
  function fillPeriods(d) { for (let n = 1; n <= d.settings.periods; n++) if (!d.periods.some(p => p.no === n)) d.periods.push({ no: n, name: '', start: '', end: '' }); d.periods.sort((a, b) => a.no - b.no); }
  /** 年級共同選修：「日間部三A、日間部三B」＋選A → 「日間部三年級共同選修（選A）」。 */
  const stem = s => s.replace(/([一二三四])[A-Z]$/, '$1');
  const group = c => (c.elective || '').trim().replace(/^選/, '').toUpperCase();
  const audience = (d, c) => {
    const ns = c.classes.map(x => nameOf(d, 'class', x)); if (!ns.length) return '未指定班級'; if (!group(c)) return ns.join('、');
    return [...new Set(ns.map(n => stem(n).replace(/([一二三四])$/, '$1年級')))].join('、') + `共同選修（選${group(c)}）`;
  };
  /** 不同組別的共同選修（選A、選B）可以同時段，由學生擇一；同組別或必修則不行。 */
  const parallel = (a, b) => !!group(a) && !!group(b) && group(a) !== group(b);
  /** 同年級的所有班級，例如 日間部三A → 日間部三A、日間部三B。 */
  const sameGrade = (d, codes) => { const s = new Set(codes.map(x => stem(nameOf(d, 'class', x)))); return d.classes.filter(c => codes.includes(c.code) || s.has(stem(c.name))).map(c => c.code); };
  const find = (d, kind, code) => d[LISTS[kind]]?.find(x => x.code === code);
  const nameOf = (d, kind, code) => find(d, kind, code)?.name || code;
  function nextCode(d, key) {
    const prefix = { teachers: 'T', classes: 'C', subjects: 'S', rooms: 'R', courses: 'K' }[key], used = new Set(d[key].map(x => x.code));
    let n = d[key].length + 1; while (used.has(prefix + String(n).padStart(3, '0'))) n++; return prefix + String(n).padStart(3, '0');
  }

  /** 這筆配課依老師的指定教室該用哪間：固定使用的優先，其次是指定，都沒有才用配課填的教室。 */
  function wantRoom(d, c) {
    const ts = c.teachers.map(x => find(d, 'teacher', x)).filter(t => t?.room && find(d, 'room', t.room)), t = ts.find(t => t.fixed) || ts[0];
    return t ? { room: t.room, fixed: !!t.fixed, teacher: t } : { room: c.room, fixed: false, teacher: null };
  }
  /** 每段課 → 一個 block；未排的 lesson 為 null。 */
  const keyOf = (course, seg) => course + '\u0001' + seg;
  function blocks(d) {
    const at = new Map(d.lessons.map(l => [keyOf(l.course, l.seg), l]));
    return d.courses.flatMap(c => c.split.map((len, i) => ({ key: keyOf(c.code, i + 1), course: c, seg: i + 1, len, lesson: at.get(keyOf(c.code, i + 1)) || null })));
  }

  /** 對齊課表與配課：移除已不存在的段落，並為手動新增的列補上段號。 */
  function reconcile(d) {
    const free = new Map(d.courses.map(c => [c.code, c.split.map(n => ({ n, used: false }))])), keep = [], later = []; let dropped = 0;
    const valid = l => Number.isInteger(l.day) && Number.isInteger(l.start);
    for (const l of d.lessons) {
      const s = free.get(l.course)?.[l.seg - 1];
      if (s && !s.used && valid(l) && (l.len === null || l.len === s.n)) { s.used = true; l.len = s.n; keep.push(l); } else later.push(l);
    }
    for (const l of later) {
      const segs = free.get(l.course) || [], i = segs.findIndex(s => !s.used && s.n === (l.len ?? 1));
      if (i < 0 || !valid(l)) { dropped++; continue; }
      segs[i].used = true; l.seg = i + 1; l.len = segs[i].n; keep.push(l);
    }
    d.lessons = keep; return dropped;
  }

  function fromSheets(sheets) {
    const d = empty(), warn = [], get = n => sheets.find(s => s.name.trim() === n);
    if (!get('老師') || !get('配課')) throw new Error('這個 Excel 沒有「老師」和「配課」工作表，不是排課系統匯出的課表。');
    for (const r of get('設定')?.rows.slice(1) || []) { const s = SETTINGS.find(x => x[1] === str(r[0])); if (s) { const v = READ[s[2]](r[1]); d.settings[s[0]] = v === null ? s[3] : v; } }
    const clamp = (k, a, b) => { const v = Math.round(d.settings[k]), n = Math.min(b, Math.max(a, v)); if (n !== d.settings[k]) warn.push(`設定「${SETTINGS.find(s => s[0] === k)[1]}」超出範圍，已改為 ${n}。`); d.settings[k] = n; };
    if (d.settings.color && !/^#[0-9a-f]{6}$/i.test(d.settings.color)) { warn.push('設定「主色」不是有效的色碼（例如 #1f5c48），已改用預設配色。'); d.settings.color = ''; }
    clamp('days', 1, 7); clamp('periods', 1, 20); clamp('lunchAfter', 0, 20); clamp('maxRun', 0, 20); clamp('maxDay', 0, 20); clamp('overDay', 0, 20); clamp('overEnd', 0, 20); d.settings.mode = /寒/.test(d.settings.mode) ? '寒修' : /暑/.test(d.settings.mode) ? '暑修' : ''; clamp('batch', 1, 20); clamp('officeHome', 0, 20); clamp('officeOther', 0, 20); clamp('daysFull', 0, 5); clamp('daysProject', 0, 5);
    for (const s of SHEETS) {
      const sh = get(s.name); if (!sh && s.optional) continue; if (!sh) { warn.push(`找不到「${s.name}」工作表，以空白處理。`); continue; }
      const head = (sh.rows[0] || []).map(str);
      for (const c of s.cols) if (!head.includes(c[0]) && !c[4]) warn.push(`「${s.name}」缺少「${c[0]}」欄位。`);
      d[s.key] = sh.rows.slice(1).filter(r => s.cols.some(c => str(r[head.indexOf(c[0])]) !== '')).map(r => Object.fromEntries(s.cols.map(c => [c[1], READ[c[2]](r[head.indexOf(c[0])])])));
    }
    for (const k of ['teachers', 'classes', 'subjects', 'rooms', 'courses']) for (const x of d[k]) if (!x.code) x.code = nextCode(d, k);
    // 代碼欄也可以直接填名稱；同名時不猜測，交由檢查頁提示。
    const resolve = (kind, v) => { if (!v || find(d, kind, v)) return v; const m = d[LISTS[kind]].filter(x => x.name === v); return m.length === 1 ? m[0].code : v; };
    for (const s of SHEETS) for (const c of s.cols) if (c[3]) for (const x of d[s.key]) x[c[1]] = Array.isArray(x[c[1]]) ? [...new Set(x[c[1]].map(v => resolve(c[3], v)))] : resolve(c[3], x[c[1]]);
    for (const b of d.blocked) b.code = resolve(b.kind, b.code);
    if (d.logo.length && !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(logoOf(d))) { warn.push('「校徽」工作表的圖片資料不完整，已改用預設校徽。'); d.logo = []; }
    {
      const n = d.office.length, seen = new Set(); d.office = d.office.filter(o => { o.type = /導師/.test(o.type) ? OFFICE[0] : OFFICE[1]; const k = `${o.teacher}/${o.day}/${o.period}`; if (seen.has(k) || !(o.day >= 1 && o.day <= 5 && o.period >= 1 && o.period <= d.settings.periods)) return false; seen.add(k); return true; });
      if (d.office.length < n) warn.push(`輔導時間有 ${n - d.office.length} 列重複、排在假日或超出節次範圍，已略過。輔導時間只能排在星期一到五。`);
    }
    fillStandards(d);
    for (const t of d.teachers) for (const [k, label, f] of [['type', '聘任別', parseType], ['rank', '職級', parseRank], ['review', '評鑑', parseReview]]) { const v = f(t[k]); if (t[k] && !v) warn.push(`老師 ${t.name} 的${label}「${t[k]}」無法辨識，以空白處理。`); t[k] = v; }
    for (const r of d.rooms) r.cap = Math.max(1, Math.round(r.cap ?? 1));
    for (const c of d.courses) {
      const h = Math.max(0, Math.round(c.hours ?? 0)), sum = c.split.reduce((a, b) => a + b, 0);
      if (!c.split.length) c.split = Array(Math.min(h, 99)).fill(1);
      else if (c.hours !== null && sum !== h) warn.push(`配課 ${c.code} 的每週節數是 ${h}，但連堂分配合計 ${sum}，以連堂分配為準。`);
      c.hours = c.split.reduce((a, b) => a + b, 0);
      if (!MODES.includes(c.mode)) c.mode = MODES[0];
      c.shares = Object.fromEntries(Object.entries(c.shares).map(([k, v]) => [resolve('teacher', k), v]));
    }
    const lost = reconcile(d); if (lost) warn.push(`課表中有 ${lost} 列對不到配課或欄位不完整，已略過。`);
    fillPeriods(d);
    d.wperiods = d.wperiods.slice(0, 20).map((p, i) => ({ ...p, no: i + 1 }));
    if (!isSplit(d) && (d.classes.some(c => c.weekend))) warn.push('有假日班，但沒有「假日節次」，假日班限制不會生效。');
    d.extra = sheets.filter(s => !['設定', ...SHEETS.map(x => x.name), ...OUTPUT].includes(s.name.trim()));
    return { data: d, warnings: warn };
  }

  function toSheets(d) {
    const n = (k, c) => nameOf(d, k, c);
    // 學校不使用授課費用；只有舊檔已填單價時才保留費用欄位，以免存檔時遺失資料。
    const fee = d.teachers.some(t => t.rate !== null), cols = s => s.cols.filter(c => c[1] !== 'rate' || fee);
    return [
      { name: '設定', rows: [['項目', '值'], ...SETTINGS.filter(s => s[0] !== 'weeks' || fee).map(s => [s[1], WRITE[s[2]](d.settings[s[0]])])] },
      ...SHEETS.map(s => ({ name: s.name, rows: [[...cols(s).map(c => c[0]), ...(s.ref || []).map(r => r[0])], ...(d[s.key] || []).map(x => [...cols(s).map(c => WRITE[c[2]](x[c[1]])), ...(s.ref || []).map(r => r[1](x, n, d))])] })),
      { name: '鐘點統計', rows: [['老師代碼', '姓名', '聘任別', '職級', '評鑑', '基本鐘點', '減授', '校外兼課', '應授', '實授', '超鐘點', '平日超鐘點', '假日超鐘點', '不足', '每週上限', '狀態'],
        ...hours(d).map(h => [h.code, h.name, h.type, h.rank, h.review, h.base ?? '', h.cut, h.outside, h.part ? '' : h.due, h.actual, h.over, h.overDay, h.overEnd, h.part ? '' : h.short, h.cap ?? '', h.status])] },
      ...d.extra.map(s => ({ ...s, plain: true }))
    ];
  }

  const round = n => Math.round(n * 100) / 100;
  function share(c, teacher) {
    if (c.teachers.length < 2 || c.mode === '各計全額') return c.hours;
    if (c.mode === '平均分攤') return c.hours / c.teachers.length;
    return c.shares[teacher] ?? c.hours;
  }
  /** 個別填寫的基本鐘點優先，否則依聘任別與職級查標準；查不到回傳 null。 */
  const baseOf = (d, t) => t.base ?? d.standards.find(x => x.rank === t.rank && (t.rank === '講師' || x.type === t.type))?.hours ?? null;
  /** 需要處理的鐘點狀態。 */
  const OFFICE = ['導師時間', '輔導時間'];
  /** 每位老師的輔導時數與到校天數要求。兼任與講師沒有規定；到校天數把上課和輔導合併計算。 */
  function office(d) {
    const by = new Map(d.courses.map(c => [c.code, c])), s = d.settings;
    return d.teachers.map(t => {
      const ruled = ['專任', '專案'].includes(t.type) && t.rank !== '講師', mine = (d.office || []).filter(o => o.teacher === t.code), days = new Set(mine.map(o => o.day));
      for (const l of d.lessons) if (by.get(l.course)?.teachers.includes(t.code)) days.add(l.day);
      return { code: t.code, name: t.name, ruled, home: !!t.homeroom?.length, have: mine.length, need: !ruled ? 0 : t.homeroom?.length ? s.officeHome : s.officeOther, days: days.size, minDays: !ruled ? 0 : t.type === '專案' ? s.daysProject : s.daysFull };
    });
  }
  /** 自動補足輔導時間：先湊滿到校天數，再平均分散；只用平日白天、午休以外的空堂。手動設定的不動。 */
  function fillOffice(d) {
    d.office = d.office.filter(o => !o.auto); const B = new Board(d), short = []; let added = 0;
    for (const o of office(d)) {
      if (!o.need && !o.minDays) continue;
      const r = B.teacher.get(o.code), mine = d.office.filter(x => x.teacher === o.code), day = Array.from({ length: 6 }, () => ({ busy: [], n: 0, free: [] }));
      for (const x of mine) { day[x.day].busy.push(x.period); day[x.day].n++; }
      for (let w = 1; w <= Math.min(5, d.settings.days); w++) for (const { no: p, start } of periodsOf(d, w)) {
        const i = B.slot(w, p), m = minutes(start); if (r.occ[i].length) { day[w].busy.push(p); continue; }
        if (!r.off.has(i) && !(m !== null && (m >= 1080 || m >= 720 && m < 780))) day[w].free.push(p);
      }
      let left = Math.max(0, o.need - o.have), here = o.days;
      while (left > 0) {
        const c = [1, 2, 3, 4, 5].filter(w => day[w].free.length); if (!c.length) break;
        const fresh = here < o.minDays ? c.filter(w => !day[w].busy.length) : [], used = c.filter(w => day[w].busy.length), pool = fresh.length ? fresh : used.length ? used : c;
        const w = pool.reduce((a, b) => day[b].n < day[a].n ? b : a), g = day[w]; if (!g.busy.length) here++;
        const p = g.free.reduce((a, b) => { const far = x => g.busy.length ? Math.min(...g.busy.map(y => Math.abs(x - y))) : x; return far(b) < far(a) ? b : a; });
        g.free.splice(g.free.indexOf(p), 1); g.busy.push(p); g.n++; d.office.push({ teacher: o.code, day: w, period: p, type: OFFICE[1], auto: true }); added++; left--;
      }
      if (left || here < o.minDays) short.push(o.name);
    }
    return { added, short };
  }
  /** 自動安排的輔導時間會讓位給課程。 */
  function yieldOffice(d) {
    if (!d.office?.some(o => o.auto)) return 0; const by = new Map(d.courses.map(c => [c.code, c])), busy = new Set(), n = d.office.length;
    for (const l of d.lessons) for (const t of by.get(l.course)?.teachers || []) for (let p = l.start; p < l.start + l.len; p++) busy.add(`${t}/${l.day}/${p}`);
    d.office = d.office.filter(o => !o.auto || !busy.has(`${o.teacher}/${o.day}/${o.period}`)); return n - d.office.length;
  }

  /* 建議老師：想上的課 → 歷年教過 → 專長相符。 */
  const plain = v => str(v).toLowerCase().replace(/[（(][一二三四五六\dⅠⅡivx]+[）)]/g, '').replace(/[\s　，,、。．.：:()（）\-－_/／]/g, '');
  const WEAK = /計算機|系統|智慧|設計|應用|技術|工程|分析|管理|概論|理論|實務|實作|資訊|資料(?!庫)|科技|專題|研究|方法|導論|計算|電腦|數位|開發|處理|原理|基礎|進階|高等|平台|結構|與|之|及|的|和/g;
  const alike = (a, b) => a.length > 1 && b.length > 1 && (a === b || Math.min(a.length, b.length) > 2 && (a.includes(b) || b.includes(a)));
  /** 專長關鍵字與課名共同的詞；只有「系統、設計」這類通用詞相同時不算。 */
  function related(skill, name) {
    const a = plain(skill), b = plain(name); if (alike(a, b)) return 2;
    for (const w of str(skill).toLowerCase().match(/[a-z][a-z0-9+#]+/g) || []) if ((str(name).toLowerCase().match(/[a-z][a-z0-9+#]+/g) || []).includes(w)) return 1;
    const core = v => v.replace(WEAK, '|').split(/[|a-z0-9+#]+/), to = core(b);
    for (const w of core(a)) for (let i = 0; i + 2 <= w.length; i++) if (to.some(x => x.includes(w.slice(i, i + 2)))) return 1;
    return 0;
  }
  function suggest(d, subject) {
    const name = nameOf(d, 'subject', subject), key = plain(name); if (!subject || !key) return [];
    return d.teachers.map(t => {
      const why = []; let score = 0;
      if ((t.wish || []).some(w => w === subject || alike(plain(w), key))) { score += 1000; why.push('想上'); }
      const past = (d.history || []).filter(r => r.teacher === t.code && !(!d.settings.mode && r.year && r.year === d.settings.year && r.term === d.settings.term) && alike(plain(r.subject), key));
      if (past.length) { const at = past.map(r => [Number(r.year) || 0, Number(r.term) || 0]).sort((a, b) => b[0] - a[0] || b[1] - a[1])[0]; score += 100 + Math.min(past.length, 20) * 4 + Math.min(at[0], 200) / 100; why.push(`教過 ${past.length} 次${at[0] ? `，最近 ${at[0]}${at[1] ? '-' + at[1] : ''}` : ''}`); }
      const fit = (t.skills || []).map(k => [k, related(k, name)]).filter(x => x[1]).sort((a, b) => b[1] - a[1]).map(x => x[0]); if (fit.length) { score += 10 * related(fit[0], name) + Math.min(fit.length, 5); why.push('專長：' + fit.slice(0, 2).join('、')); }
      return { code: t.code, name: t.name, score, why };
    }).filter(x => x.score).sort((a, b) => b.score - a.score);
  }

  const HOURS_BAD = ['超過上限', '不可超鐘點', '超鐘點過多'];
  /** 是否為假日的課：依班級；沒有假日節次時一律算平日。 */
  const onWeekend = (d, c) => isSplit(d) && c.classes.some(x => find(d, 'class', x)?.weekend);
  function hours(d) {
    return d.teachers.map(t => {
      // 兼任沒有基本鐘點，因此沒有應授與不足；職級標準只當成每週上限。
      const part = t.type === '兼任', std = baseOf(d, part ? { ...t, base: null } : t), base = part ? null : std, set = base !== null, cut = d.reductions.filter(r => r.teacher === t.code).reduce((s, r) => s + (r.hours ?? 0), 0), outside = Math.max(0, t.outside ?? 0), due = Math.max(0, (base ?? 0) - cut - outside);
      const mine = d.courses.filter(c => c.teachers.includes(t.code)), actual = round(mine.reduce((s, c) => s + share(c, t.code), 0)), barred = ['專案', '兼任'].includes(t.type), canOver = !barred && ['通過', '免評'].includes(t.review), noOver = canOver ? '' : barred ? `${t.type}老師不得超鐘點` : `評鑑${t.review || '結果未填'}，不能超鐘點`, end = round(mine.filter(c => onWeekend(d, c)).reduce((s, c) => s + share(c, t.code), 0));
      const over = set ? round(Math.max(0, actual - due)) : 0, short = set ? round(Math.max(0, due - actual)) : 0, rate = t.rate ?? 0, fee = canOver ? round(over * rate) : 0;
      // 先用平日的課補足應授，不夠再用假日的課；剩下的分別是平日與假日超鐘點。
      const overDay = set ? round(Math.max(0, actual - end - due)) : 0, overEnd = round(over - overDay), limited = t.type === '專任' && ['教授', '副教授', '助理教授'].includes(t.rank);
      const tooMany = limited && (overDay > d.settings.overDay || overEnd > d.settings.overEnd);
      // 專案、兼任，以及評鑑未通過（或未填）者，上限就是應授鐘點。
      const cap = part ? (t.cap === null && std === null ? null : Math.min(t.cap ?? Infinity, std ?? Infinity)) : canOver || !set ? t.cap : Math.min(t.cap ?? Infinity, round(due));
      const status = part ? cap !== null && actual > cap ? '不可超鐘點' : '正常' : !set ? '未設定' : over && !canOver ? '不可超鐘點' : t.cap !== null && actual > t.cap ? '超過上限' : tooMany ? '超鐘點過多' : short ? '不足' : over ? '超鐘點' : '剛好';
      return { part, code: t.code, name: t.name, type: t.type, rank: t.rank, review: t.review, canOver, noOver, base, cut: round(cut), outside: round(outside), due: round(due), actual, over, overDay, overEnd, limited, short, cap, rate, fee, total: round(fee * (d.settings.weeks ?? 0)), status, courses: mine.length };
    });
  }

  /** 排課盤面：所有衝堂規則都集中在這裡，手動調課、自動排課與檢查共用。 */
  class Board {
    constructor(d, place = true) {
      this.d = d; this.D = d.settings.days; this.split = isSplit(d); this.P = Math.max(d.settings.periods, this.split ? d.wperiods.length : 0); this.n = this.D * this.P;
      this.brk = Array.from({ length: this.D + 1 }, (_, day) => Array.from({ length: this.P + 1 }, (_, p) => day > 0 && p > 0 && breakAfter(d, day, p)));
      const res = arr => new Map(arr.map(x => [x.code, { x, occ: Array.from({ length: this.n }, () => []), off: new Map(), office: new Map(), day: Array(this.D).fill(0) }]));
      this.teacher = res(d.teachers); this.class = res(d.classes); this.room = res(d.rooms);
      for (const b of d.blocked) { const r = this[b.kind]?.get?.(b.code), i = this.slot(b.day, b.period); if (r && i >= 0) r.off.set(i, b.reason || ''); }
      // 手動設定的導師／輔導時間不排課；導師時間連同導師班級一起保留。
      for (const o of d.office || []) {
        const r = this.teacher.get(o.teacher), i = this.slot(o.day, o.period); if (!r || i < 0) continue; r.office.set(i, o.type); if (o.auto) continue; r.off.set(i, o.type);
        if (o.type === OFFICE[0]) for (const c of r.x.homeroom || []) { const k = this.class.get(c); if (k) { k.off.set(i, OFFICE[0]); k.office.set(i, OFFICE[0]); } }
      }
      // 標成午休的節次一律不排課。
      for (let day = 1; day <= this.D; day++) for (const p of periodsOf(d, day)) if (isLunch(p)) { const i = this.slot(day, p.no); if (i >= 0) for (const m of [this.teacher, this.class, this.room]) for (const r of m.values()) r.off.set(i, LUNCH); }
      this.blocks = blocks(d); this.byKey = new Map();
      this.blocks.forEach((b, i) => {
        b.i = i; b.pos = null; this.byKey.set(b.key, b); b.locked = !!b.lesson?.locked;
        b.want = wantRoom(d, b.course);
        b.T = b.course.teachers.map(c => this.teacher.get(c)).filter(Boolean); b.C = b.course.classes.map(c => this.class.get(c)).filter(Boolean);
      });
      if (place) for (const b of this.blocks) if (b.lesson && this.inside(b, b.lesson.day, b.lesson.start)) this.put(b, b.lesson.day, b.lesson.start, b.lesson.room);
    }
    /** 該日的節數。 */
    count(day) { return this.split && day > 5 ? this.d.wperiods.length : this.d.settings.periods; }
    pn(i) { return pname(this.d, i % this.P + 1, Math.floor(i / this.P) + 1); }
    slot(day, p) { return Number.isInteger(day) && Number.isInteger(p) && day >= 1 && day <= this.D && p >= 1 && p <= this.count(day) ? (day - 1) * this.P + p - 1 : -1; }
    inside(b, day, start) { return this.slot(day, start) >= 0 && this.slot(day, start + b.len - 1) >= 0; }
    put(b, day, start, room) {
      b.pos = { day, start, room: room || '' }; const s = this.slot(day, start), R = this.room.get(room);
      for (let i = s; i < s + b.len; i++) { for (const r of b.T) r.occ[i].push(b); for (const r of b.C) r.occ[i].push(b); if (R) R.occ[i].push(b); }
      for (const r of b.T) r.day[day - 1] += b.len;
    }
    take(b) {
      if (!b.pos) return; const { day, start, room } = b.pos, s = this.slot(day, start), R = this.room.get(room);
      const del = a => { const i = a.indexOf(b); if (i >= 0) a.splice(i, 1); };
      for (let i = s; i < s + b.len; i++) { for (const r of b.T) del(r.occ[i]); for (const r of b.C) del(r.occ[i]); if (R) del(R.occ[i]); }
      for (const r of b.T) r.day[day - 1] -= b.len; b.pos = null;
    }
    /** 同一教室同一節能否並存：只有一門課（合班也算一門）、未超過容納班數，或全部符合同一條共用例外。 */
    share(R, all) {
      if (all.length < 2) return true;
      const n = all.reduce((s, b) => s + (b.course.classes.length || 1), 0); if (n <= R.x.cap) return true;
      return this.d.exceptions.some(e => (!e.room || e.room === R.x.code) && (!e.max || n <= e.max) && all.every(b => (!e.subjects.length || e.subjects.includes(b.course.subject)) && (!e.classes.length || (b.course.classes.length > 0 && b.course.classes.every(c => e.classes.includes(c))))));
    }
    /** 老師個人的每日上限優先，未填則用全校設定；0 代表不限制。 */
    dailyMax(r) { return r.x.daily ?? this.d.settings.maxDay; }
    /** b 放在此處時，與它相連的最長一串時格（午休視為中斷）。busy 判斷其他時格是否有課。 */
    run(b, day, start, busy) {
      const base = (day - 1) * this.P; let cur = [], best = [], mine = false;
      const close = () => { if (mine && cur.length > best.length) best = cur; cur = []; mine = false; };
      for (let p = 1; p <= this.P; p++) {
        const own = p >= start && p < start + b.len; if (own || busy(base + p - 1)) { cur.push(base + p - 1); mine ||= own; } else close();
        if (this.brk[day][p]) close();
      }
      close(); return best;
    }
    /** 不受其他課影響的限制。 */
    fixed(b, day, start, room) {
      if (!this.inside(b, day, start)) return ['超出每天的節數範圍'];
      const out = [], s = this.slot(day, start), st = this.d.settings;
      if (!st.crossLunch) for (let p = start; p < start + b.len - 1; p++) if (this.brk[day][p]) { out.push(p === st.lunchAfter && !(this.split && day > 5) ? '連堂跨越午休' : '連堂跨越休息時間'); break; }
      if (this.split) {
        const wk = b.C.map(r => !!r.x.weekend);
        if (wk.includes(true) && wk.includes(false)) out.push('平日班和假日班上課日不同，不能合班');
        else if ((wk[0] ?? false) !== day > 5) out.push(day > 5 ? '這是平日的課，不能排在假日' : '這是假日的課，只能排在週六、日');
      }
      const off = (r, k) => { for (let i = s; i < s + b.len; i++) if (r.off.has(i)) { const why = r.off.get(i); out.push(`${KIND[k]}「${r.x.name || r.x.code}」${this.pn(i)}不可排${why ? `（${why}）` : ''}`); return; } };
      for (const r of b.T) { off(r, 'teacher'); const m = this.dailyMax(r); if (m && b.len > m) out.push(`老師「${r.x.name}」每日上限只有 ${m} 節`); }
      if (b.T.length && st.maxRun) { const n = this.run(b, day, start, () => false).length; if (n > st.maxRun) out.push(`這段課連續 ${n} 節，超過老師連續上限 ${st.maxRun} 節`); }
      for (const r of b.C) off(r, 'class');
      if (b.want.fixed && (room || '') !== b.want.room) out.push(`老師「${b.want.teacher.name}」固定使用教室「${nameOf(this.d, 'room', b.want.room)}」`);
      const R = this.room.get(room); if (R) { if (!roomAllows(R.x, b.course)) out.push(`教室「${R.x.name}」限${R.x.only.map(c => nameOf(this.d, 'class', c)).join('、')}使用`); off(R, 'room'); }
      return out;
    }
    /** b 放在此處時，需要讓開的課與原因。b 本身須先取下。 */
    clashes(b, day, start, room, withText = true) {
      const s = this.slot(day, start), hits = new Map(), text = [], R = this.room.get(room);
      const label = o => `${audience(this.d, o.course)} ${nameOf(this.d, 'subject', o.course.subject)}`;
      for (let i = s; i < s + b.len; i++) {
        for (const [k, rs] of [['teacher', b.T], ['class', b.C]]) for (const r of rs) for (const o of r.occ[i]) { if (k === 'class' && parallel(b.course, o.course)) continue; if (withText) text.push(`${KIND[k]}「${r.x.name}」${this.pn(i)}已有課（${label(o)}）`); hits.set(o, 1); }
        if (R) {
          const left = R.occ[i].filter(o => !hits.has(o));
          if (!this.share(R, [b, ...left])) {
            if (withText) text.push(`教室「${R.x.name}」${this.pn(i)}已滿（${left.map(label).join('；')}）`);
            left.sort((x, y) => x.locked - y.locked || Math.random() - .5);
            while (left.length && !this.share(R, [b, ...left])) hits.set(left.shift(), 1);
          }
        }
      }
      const alive = (r, i) => r.occ[i].filter(o => !hits.has(o)), order = (x, y) => x.locked - y.locked || Math.random() - .5;
      for (const r of b.T) {
        const max = this.dailyMax(r); if (!max) continue;
        let n = r.day[day - 1] + b.len; if (n <= max) continue;
        if (withText) text.push(`老師「${r.x.name}」當天會有 ${n} 節，超過每日上限 ${max} 節`);
        const same = [...new Set(r.occ.slice((day - 1) * this.P, day * this.P).flat())]; for (const o of same) if (hits.has(o)) n -= o.len;
        for (const o of same.filter(o => !hits.has(o)).sort(order)) { if (n <= max) break; hits.set(o, 1); n -= o.len; }
      }
      const most = this.d.settings.maxRun;
      if (most) for (const r of b.T) for (let said = false; ;) {
        const run = this.run(b, day, start, i => alive(r, i).length > 0); if (run.length <= most) break;
        const near = [...new Set(run.flatMap(i => alive(r, i)))].sort(order); if (!near.length) break;
        if (withText && !said) { text.push(`老師「${r.x.name}」會連續上 ${run.length} 節，超過上限 ${most} 節`); said = true; }
        hits.set(near[0], 1);
      }
      return { hits: [...hits.keys()], text: [...new Set(text)] };
    }
    rooms(b, current = '') {
      const w = b.want, main = b.course.room; if (w.fixed) return [w.room];
      const more = this.d.settings.autoRoom ? [w.room, main].flatMap(c => this.room.get(c)?.x.backups.filter(x => this.room.has(x)) || []) : [];
      return [...new Set([...(current ? [current] : []), w.room, ...(main || !w.teacher ? [main] : []), ...more])];
    }
    /** 找出可用教室；全部不行時回傳主要教室的原因。 */
    probe(b, day, start, current = '') {
      let first = null; for (const room of this.rooms(b, current)) {
        const why = this.fixed(b, day, start, room), text = why.length && !this.inside(b, day, start) ? why : [...why, ...this.clashes(b, day, start, room).text];
        if (!text.length) return { ok: true, room, swapped: room !== b.want.room }; first ??= text;
      }
      return { ok: false, why: first };
    }
    export() { return this.blocks.filter(b => b.pos).map(b => ({ course: b.course.code, seg: b.seg, day: b.pos.day, start: b.pos.start, len: b.len, room: b.pos.room, locked: !!b.lesson?.locked })); }
  }

  /** 完整檢查。level: error 必須處理、warn 提醒。 */
  function check(d) {
    const out = [], add = (level, group, text, link) => out.push({ level, group, text, link });
    for (const [kind, key, label] of [['teacher', 'teachers', '老師'], ['class', 'classes', '班級'], ['subject', 'subjects', '科目'], ['room', 'rooms', '教室'], ['course', 'courses', '配課']]) {
      const seen = new Set(); for (const x of d[key]) { if (seen.has(x.code)) add('error', '資料', `${label}代碼 ${x.code} 重複，請改成不同的代碼。`); seen.add(x.code); }
    }
    const miss = (kind, code, where) => { if (code && !find(d, kind, code)) add('error', '資料', `${where}：找不到${{ subject: '科目' }[kind] || KIND[kind]}「${code}」。`); };
    for (const c of d.courses) {
      const w = `配課 ${c.code}`; c.classes.forEach(x => miss('class', x, w)); c.teachers.forEach(x => miss('teacher', x, w)); miss('subject', c.subject, w); miss('room', c.room, w);
      if (!c.classes.length) add('warn', '資料', `${w} 沒有指定班級。`); if (!c.teachers.length) add('warn', '資料', `${w} 沒有指定老師。`); if (!c.subject) add('error', '資料', `${w} 沒有指定科目。`); if (!c.hours) add('error', '資料', `${w} 的每週節數是 0。`);
    }
    for (const r of d.rooms) r.only?.forEach(x => miss('class', x, `教室 ${r.name} 的限用班級`));
    for (const r of d.rooms) r.backups.forEach(x => miss('room', x, `教室 ${r.name} 的備用教室`));
    for (const r of d.reductions) miss('teacher', r.teacher, '減鐘');
    for (const b of d.blocked) { if (!KIND[b.kind]) add('error', '資料', `不可排時段的類別「${b.kind}」無效，請填老師、教室或班級。`); else miss(b.kind, b.code, '不可排時段'); if (!(b.day >= 1 && b.day <= 7 && b.period >= 1)) add('error', '資料', `不可排時段 ${b.code} 的星期或節次無效。`); }
    d.exceptions.forEach((e, i) => { const w = `教室共用例外第 ${i + 1} 筆`; miss('room', e.room, w); e.classes.forEach(x => miss('class', x, w)); e.subjects.forEach(x => miss('subject', x, w)); });
    for (const h of hours(d)) {
      if (h.base !== null && h.cut + h.outside > h.base) add('warn', '鐘點', `${h.name} 的減授加校外兼課共 ${round(h.cut + h.outside)} 節，超過基本鐘點 ${h.base} 節，應授以 0 計。`, ['teacher', h.code]);
      if (h.status === '未設定') add('warn', '鐘點', `${h.name} 尚未設定基本鐘點，請填聘任別與職級，或直接填基本鐘點。`, ['teacher', h.code]);
      else if (h.status === '不可超鐘點') add('error', '鐘點', `${h.name}：${h.noOver}。${h.part ? `每週上限 ${h.cap}` : `應授 ${h.due}`} 節，實授 ${h.actual} 節。`, ['teacher', h.code]);
      else if (h.status === '超鐘點過多') add('error', '鐘點', `${h.name} 平日超鐘點 ${h.overDay} 節（上限 ${d.settings.overDay}）、假日超鐘點 ${h.overEnd} 節（上限 ${d.settings.overEnd}），超過規定。`, ['teacher', h.code]);
      else if (h.status === '超過上限') add('error', '鐘點', `${h.name} 實授 ${h.actual} 節，超過每週上限 ${h.cap} 節。`, ['teacher', h.code]);
      else if (h.short) add('warn', '鐘點', `${h.name} 實授 ${h.actual} 節，比應授少 ${h.short} 節。`, ['teacher', h.code]);
    }
    for (const t of d.teachers) miss('room', t.room, `老師 ${t.name} 的指定教室`);
    for (const t of d.teachers) (t.homeroom || []).forEach(x => miss('class', x, `老師 ${t.name} 的導師班級`));
    for (const o of d.office || []) miss('teacher', o.teacher, '輔導時間'); for (const x of new Set((d.history || []).map(r => r.teacher))) miss('teacher', x, '歷年課程');
    {
      const all = office(d), none = all.filter(o => o.need && !o.have);
      if (none.length) add('warn', '輔導', `還有 ${none.length} 位老師尚未安排輔導時間：${none.slice(0, 8).map(o => o.name).join('、')}${none.length > 8 ? '…' : ''}。可在課表頁按「安排輔導時間」自動補足。`);
      for (const o of all) {
        if (o.have && o.have < o.need) add('warn', '輔導', `${o.name}（${o.home ? '班導師' : '非導師'}）輔導時間只有 ${o.have} 節，應安排 ${o.need} 節。`, ['teacher', o.code]);
        if (o.days && o.days < o.minDays) add('warn', '到校天數', `${o.name} 授課加輔導只到校 ${o.days} 天，至少要 ${o.minDays} 天。`, ['teacher', o.code]);
        if (!o.ruled && o.have && find(d, 'teacher', o.code).type === '兼任') add('warn', '輔導', `${o.name} 是兼任老師，不需要輔導時間。`, ['teacher', o.code]);
      }
    }
    const B = new Board(d), seen = new Set();
    for (const [k, map] of [['teacher', B.teacher], ['class', B.class]]) for (const r of map.values()) {
      const mine = B.blocks.filter(b => (k === 'teacher' ? b.T : b.C).includes(r)), sets = new Map(); let must = 0;
      for (const b of mine) { const g = k === 'class' && group(b.course); if (g) sets.set(g, (sets.get(g) || 0) + b.len); else must += b.len; } // 各組選修可同時段，取節數最多的一組
      const need = must + Math.max(0, ...sets.values()), top = k === 'teacher' && B.dailyMax(r) || Infinity, have = Array.from({ length: B.D }, (_, d) => Math.min(top, Array.from({ length: B.P }, (_, p) => p < B.count(d + 1) && !r.off.has(d * B.P + p) && (k !== 'class' || !B.split || (d + 1 > 5) === !!r.x.weekend)).filter(Boolean).length)).reduce((a, b) => a + b, 0);
      if (need > have) add('error', '容量', `${KIND[k]}「${r.x.name}」需要 ${need} 節，但依可排時段${top < Infinity ? '和每日上限' : ''}最多只能排 ${have} 節，不可能排完。`, [k, r.x.code]);
    }
    for (const b of B.blocks) {
      const l = b.lesson, label = `${audience(d, b.course)} ${nameOf(d, 'subject', b.course.subject)}`, link = b.course.classes[0] ? ['class', b.course.classes[0]] : null;
      if (!l) { add('warn', '未排', `${label} 第 ${b.seg} 段（${b.len} 節）尚未排入。`, link); continue; }
      const at = `${label} ${DAYS[l.day] || l.day} ${pname(d, l.start, l.day)}`; miss('room', l.room, at);
      if (!b.pos) { add('error', '衝堂', `${at}：超出每週天數或每天節數。`, link); continue; }
      const p = b.pos; B.take(b);
      for (const t of [...B.fixed(b, p.day, p.start, p.room), ...B.clashes(b, p.day, p.start, p.room).text]) { const id = b.key + t; if (!seen.has(id)) { seen.add(id); add('error', '衝堂', `${at}：${t}。`, link); } }
      B.put(b, p.day, p.start, p.room);
      if (!b.want.fixed && b.want.room && l.room !== b.want.room) add('info', '換教室', `${at}：使用「${nameOf(d, 'room', l.room) || '原班教室'}」，不是${b.want.teacher ? `老師${b.want.teacher.name}指定的` : '原定的'}「${nameOf(d, 'room', b.want.room)}」。`, link);
    }
    return out;
  }
  root.TT = { parallel, group, sameGrade, wantRoom, LUNCH, isLunch, list, OFFICE, office, fillOffice, yieldOffice, related, suggest, logoOf, logoParts, HOURS_BAD, termText, sheetTitle, faculty, roomAllows, exists, isSplit, periodsOf, dayGroups, breakAfter, trim, preset, TYPES, RANKS, REVIEWS, baseOf, parseType, parseRank, parseReview, audience, pname, fillPeriods, DAYS, KIND, LISTS, MODES, SETTINGS, empty, find, nameOf, nextCode, blocks, reconcile, fromSheets, toSheets, share, hours, Board, check, parseSplit, keyOf };
})(globalThis);
