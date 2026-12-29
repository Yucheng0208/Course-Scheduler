(function () {
  'use strict';
  const $ = (s, e = document) => e.querySelector(s), app = $('#app'), dlg = $('#dlg');
  const h = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const { DAYS, KIND, LISTS, MODES } = TT;
  const NAV = [['home', '總覽'], ['table', '課表'], ['courses', '配課'], ['teachers', '老師'], ['classes', '班級'], ['subjects', '科目'], ['rooms', '教室'], ['hours', '鐘點'], ['check', '檢查'], ['settings', '設定'], ['help', '功能說明']];
  const S = { d: null, handle: null, fileName: '', stamp: 0, page: 'home', kind: 'class', code: { class: '', teacher: '', room: '' }, day: {}, sel: null, swap: false, q: '', undo: [], dirty: false, status: '', bad: false, warnings: [], issues: [] };
  let toastTimer, saveTimer, saving = null, form = null;
  const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => e.classList.remove('on'), 4500); };
  const name = (k, c) => TT.nameOf(S.d, k, c), names = (k, a) => a.map(c => name(k, c)).join('、');
  const NAVICON = {
    home: '<rect x="4" y="4" width="7" height="9" rx="1.500"/><rect x="13" y="4" width="7" height="5" rx="1.500"/><rect x="13" y="11" width="7" height="9" rx="1.500"/><rect x="4" y="15" width="7" height="5" rx="1.500"/>',
    table: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4M10 10v10"/>', courses: '<path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2zM12 6v14"/>',
    teachers: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1-4 4-6 8-6s7 2 8 6"/>', classes: '<circle cx="9" cy="9" r="3"/><circle cx="17" cy="10" r="2.5"/><path d="M3 19c.6-3 3-5 6-5s5.400 2 6 5M16 15c2.500 0 4.400 1.500 5 4"/>',
    subjects: '<path d="M4 7h16M4 12h16M4 17h10"/>', rooms: '<path d="M6 21V4h12v17M3 21h18M14 12v1"/>', hours: '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>', check: '<circle cx="12" cy="12" r="8"/><path d="m8.500 12 2.500 2.500 4.500-5"/>',
    help: '<circle cx="12" cy="12" r="8"/><path d="M9.700 9.700a2.400 2.400 0 1 1 3.400 2.200c-.8.4-1.100.8-1.100 1.600M12 16.200v.1"/>',
    settings: '<path d="M4 7h9M19 7h1M4 17h2M12 17h8"/><circle cx="16" cy="7" r="2.500"/><circle cx="9" cy="17" r="2.500"/>'
  };
  const VIEWS = KIND, listOf = k => k === 'teacher' ? TT.faculty(S.d).flatMap(g => g.list.map(x => x.t)) : S.d[LISTS[k]];
  const nth = v => v.trim().replace(/^第\s*(.*?)\s*節$/, '$1');
  const title = c => `${TT.audience(S.d, c)} ${name('subject', c.subject)}`;
  const hue = s => { let n = 0; for (const c of s) n = (n * 31 + c.charCodeAt(0)) % 9973; return n * 47 % 360; };

  /* ---------- 檔案 ---------- */
  /* 課表的存放處依版本而定：desktop 由本機程式存檔，server 存在伺服器，html 存在瀏覽器。S.handle 有值代表已經有存放位置。 */
  const MODE = document.documentElement.dataset.mode || 'html';
  const idb = fn => new Promise((ok, no) => { const r = indexedDB.open('paike', 1); r.onupgradeneeded = () => r.result.createObjectStore('files'); r.onerror = () => no(r.error); r.onsuccess = () => { const t = r.result.transaction('files', 'readwrite'); let out; const end = e => { r.result.close(); e ? no(e) : ok(out); }; t.oncomplete = () => end(); t.onabort = () => end(out instanceof Error ? out : t.error); try { fn(t.objectStore('files'), v => { out = v; }, (m, s) => { out = Object.assign(new Error(m), { status: s }); t.abort(); }); } catch (e) { out = e; t.abort(); } }; });
  /** HTML 版：用瀏覽器的 IndexedDB 做到和本機程式相同的動作，每次讀寫都在同一個交易內完成。 */
  async function browserApi(path, { method = 'GET', body } = {}) {
    const [cmd, qs] = path.split('?'), v = new URLSearchParams(qs), name = v.get('name'), reply = (x, s) => new Response(x, { headers: s ? { 'X-Stamp': s } : {} }), dup = '已經有同名的課表，請換一個名稱。', none = '找不到這份課表，可能已改名或刪除。';
    if (cmd === 'list') return reply(JSON.stringify((await idb((s, ok) => { s.getAll().onsuccess = e => ok(e.target.result); })).map(({ name, time }) => ({ name, time })).sort((a, b) => b.time - a.time)));
    if (cmd === 'rename') { const from = v.get('from'), to = v.get('to'); await idb((s, ok, no) => { s.get(from).onsuccess = e => { const f = e.target.result; if (!f) return no(none, 404); s.add({ ...f, name: to }, to).onerror = ev => { ev.preventDefault(); no(dup, 400); }; s.delete(from); }; }); return reply(''); }
    if (cmd !== 'file') return reply('[]');
    if (method === 'DELETE') { await idb(s => s.delete(name)); return reply(''); }
    if (method === 'GET') { const f = await idb((s, ok) => { s.get(name).onsuccess = e => ok(e.target.result); }); if (!f) throw Object.assign(new Error(none), { status: 404 }); return reply(f.body, f.stamp); }
    const stamp = crypto.randomUUID?.() || String(Math.random()); await idb((s, ok, no) => { s.get(name).onsuccess = e => { const f = e.target.result; if (v.get('create') && f) return no(dup, 400); if (f && v.get('stamp') && f.stamp !== v.get('stamp')) return no('另一個視窗已修改這份課表。', 409); s.put({ name, body, stamp, time: Date.now() }, name); }; }); return reply('', stamp);
  }
  async function api(path, opt) { if (MODE === 'html') return browserApi(path, opt); const r = await fetch('/api/' + path, opt); if (r.status === 403 && MODE === 'server') location.reload(); if (!r.ok) throw Object.assign(new Error((await r.text()).trim() || '程式沒有回應，請重新開啟排課系統。'), { status: r.status }); return r; }
  const q = o => '?' + new URLSearchParams(o);
  const bytes = () => XLSXLite.write(TT.toSheets(S.d));
  /** 舊版本或匯入的內容補齊欄位、檢查代碼對應。 */
  const normal = async d => { const e = TT.empty(); return TT.fromSheets(await XLSXLite.read(XLSXLite.write(TT.toSheets({ ...e, ...d, settings: { ...e.settings, ...d.settings } })).buffer)); };
  function adopt(result, name, stamp) {
    clearTimeout(saveTimer);
    Object.assign(S, { d: result.data, warnings: result.warnings, handle: { name }, fileName: name, stamp, undo: [], dirty: false, sel: null, swap: false, bad: false, status: '已儲存' });
    render(); if (result.warnings.length) showWarnings();
  }
  async function openName(name) { const r = await api('file' + q({ name })); adopt(await normal(await r.json()), name, r.headers.get('X-Stamp')); await autoPast(); }
  async function createName(name, data) { const r = await api('file' + q({ name, create: 1 }), { method: 'PUT', body: JSON.stringify(data) }); return r.headers.get('X-Stamp'); }
  const pickInput = (accept = '.xlsx') => new Promise(ok => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = () => ok(i.files[0]); i.click(); });
  async function save(force = false) {
    clearTimeout(saveTimer); if (saving) { await saving; if (!S.dirty) return; }
    if (!S.handle) return;
    saving = (async () => {
      const d = S.d, before = JSON.stringify(d); S.status = '存檔中…'; S.bad = false; status();
      try {
        const r = await api('file' + q({ name: S.fileName, stamp: force === true ? '' : S.stamp }), { method: 'PUT', body: before }); S.stamp = r.headers.get('X-Stamp');
        if (S.d === d && JSON.stringify(S.d) === before) { S.dirty = false; dropDraft(); } else saveTimer = setTimeout(save, 300);
        S.status = '已儲存 ' + new Date().toLocaleTimeString(I18N.lang, { hour: '2-digit', minute: '2-digit', hour12: false });
      } catch (e) { S.bad = true; if (e.status === 409) { S.status = '未存檔：另一個視窗已修改這份課表'; conflict(); } else S.status = '未存檔：請再按一次「存檔」，或先匯出 Excel'; console.error(e); }
      status();
    })();
    await saving; saving = null;
  }
  function download() { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })); a.download = S.fileName + '.xlsx'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
  function status() { const e = $('#state'); if (e) { e.textContent = S.status; e.className = 'state' + (S.bad ? ' bad' : ''); } }
  /** 所有修改都經過這裡：可復原、重新對齊課表、排入自動存檔。 */
  function change(fn) {
    const old = JSON.stringify(S.d); fn(S.d); const lost = TT.reconcile(S.d); TT.yieldOffice(S.d); if (JSON.stringify(S.d) === old) return;
    S.undo.push(old); if (S.undo.length > 40) S.undo.shift(); touched(); render(); if (lost) toast(`配課的連堂分配有變，${lost} 段課已移回未排清單。`);
  }
  function touched() { S.dirty = true; S.bad = false; S.status = '準備存檔…'; clearTimeout(saveTimer); saveTimer = setTimeout(save, 250); }
  /* 離開畫面時的自動儲存：先把未存內容同步留一份（關閉瞬間也寫得完），再寫入課表檔；存妥後就清掉。 */
  const DRAFT = '排課系統-未存內容';
  const draft = () => { try { return JSON.parse(localStorage.getItem(DRAFT)); } catch { return null; } };
  const dropDraft = () => { if (draft()?.fileName === S.fileName) localStorage.removeItem(DRAFT); };
  function leaving() {
    if (!S.d) return; const e = document.activeElement; if (e?.matches?.('input[data-c]:not([type=checkbox]):not([type=radio])') && e.dataset.c !== 'q' && e.value !== e.defaultValue) CH[e.dataset.c](e); // 還在輸入、尚未離開的欄位先生效
    if (!S.dirty) return;
    try { localStorage.setItem(DRAFT, JSON.stringify({ d: S.d, fileName: S.fileName, stamp: S.stamp, time: Date.now() })); } catch (x) { console.error(x); }
    if (S.handle) save();
  }
  async function restoreDraft() {
    const t = draft(); if (!t) return render(); const { data } = await normal(t.d), there = (await (await api('list')).json()).some(x => x.name === t.fileName);
    if (there) { await openName(t.fileName); const old = JSON.stringify(S.d); if (old === JSON.stringify(data)) { dropDraft(); return toast('這些修改先前已經存好了。'); } S.undo.push(old); S.stamp = t.stamp; }
    else adopt({ data, warnings: [] }, t.fileName, await createName(t.fileName, data));
    S.d = data; touched(); render(); toast('已恢復上次未存的修改。');
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') leaving(); });
  addEventListener('pagehide', leaving);
  addEventListener('beforeunload', e => { leaving(); if (S.d && S.dirty || dlg.open && $('#dlg #err')) e.preventDefault(); });

  /* ---------- 配色與校徽 ---------- */
  const COLORS = [['活力橘', '#c2510c'], ['松綠', '#1f5c48'], ['深藍', '#1f4e79'], ['靛紫', '#4b3f8f'], ['酒紅', '#8a2b3a'], ['咖啡', '#6b4a2b'], ['石墨', '#37424a'], ['湖水藍', '#8fd0dc'], ['鵝黃', '#f2cf63']];
  const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), hex = a => '#' + a.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  const mix = (c, to, r) => hex(rgb(c).map((v, i) => v + (rgb(to)[i] - v) * r));
  const light = c => rgb(c).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
  const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  /** 套用主色。白底上的文字會自動加深，主色上的文字自動選白或黑，淺色也看得清楚。 */
  function theme(c) {
    c = c || COLORS[0][1]; const dark = isDark(), base = dark ? '#1c1f26' : '#ffffff', on = contrast(c, '#ffffff') >= 4.5 ? '#ffffff' : '#26211d', tint = mix(c, base, dark ? .8 : .88); let text = c; while (contrast(text, tint) < 4.5) text = mix(text, dark ? '#ffffff' : '#000000', .08);
    const st = document.documentElement.style; for (const [k, v] of [['brand', c], ['on', on], ['green', text], ['hover', mix(c, '#000000', .2)], ['tint', tint], ['bg', dark ? mix(c, '#121419', .96) : mix(c, '#ffffff', .955)], ['soft-bg', dark ? mix(c, '#23262e', .96) : mix(c, '#ffffff', .97)], ['line', mix(mix(c, '#8a8a8a', .55), base, .72)], ['edge', mix(c, base, .55)], ['focus', mix(c, base, .35)]]) st.setProperty('--' + k, v);
    $('meta[name=theme-color]').content = c; document.documentElement.classList.toggle('lightbrand', on !== '#ffffff'); document.documentElement.classList.toggle('dark', dark);
  }
  const ICONPNG = $('link[rel=icon]').href, LOGO = $('#logo').src, LOOK = '排課系統-外觀', DEFAULT_SCHOOL = '';
  /** 開始畫面還沒有資料檔，沿用上次看到的校名與校徽。 */
  const look = () => { if (S.d) return { school: S.d.settings.school, logo: TT.logoOf(S.d) }; try { return JSON.parse(localStorage.getItem(LOOK)) || { school: DEFAULT_SCHOOL, logo: '' }; } catch { return { school: DEFAULT_SCHOOL, logo: '' }; } };
  const logo = () => `<img class="logo" src="${h(look().logo || LOGO)}" alt="校徽">`;
  const brand = () => `${look().school ? `<span>${h(look().school)}</span> ` : ''}<span>排課系統</span>`;
  /** 把使用者選的圖片縮小成適合標題列與列印的大小。 */
  async function readLogo(file) {
    if (!/^image\//.test(file.type)) throw new Error('請選擇圖片檔，例如 PNG、JPG 或 SVG。');
    const url = URL.createObjectURL(file), img = new Image();
    try { await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('這張圖片無法讀取，請換一張 PNG 或 JPG。')); img.src = url; }); } finally { URL.revokeObjectURL(url); }
    const w = img.naturalWidth || 300, t = img.naturalHeight || 300, c = document.createElement('canvas');
    for (const max of [280, 200, 140]) { const r = Math.min(max / t, max * 2.5 / w, file.type.includes('svg') ? Infinity : 1); c.width = Math.max(1, Math.round(w * r)); c.height = Math.max(1, Math.round(t * r)); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); const out = c.toDataURL('image/png'); if (out.length < 240000 || max === 140) return out; }
  }

  /* ---------- 版面 ---------- */
  const VERSION = '1.0.0', REPO = 'Yucheng0208/Course-Scheduler';
  const FOOT = '<footer class="foot">© 2026 <a href="https://github.com/Yucheng0208" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0C3.580 0 0 3.580 0 8c0 3.540 2.290 6.530 5.470 7.590.4.070.550-.170.550-.380 0-.190-.010-.820-.010-1.490-2.010.370-2.530-.490-2.690-.940-.090-.230-.480-.940-.820-1.130-.280-.150-.680-.520-.010-.530.630-.010 1.080.580 1.230.820.720 1.210 1.870.870 2.330.660.070-.520.280-.870.510-1.070-1.780-.200-3.640-.890-3.640-3.950 0-.870.310-1.590.820-2.150-.080-.200-.360-1.020.080-2.120 0 0 .670-.210 2.200.820.640-.180 1.320-.270 2-.270s1.360.090 2 .270c1.530-1.040 2.200-.820 2.200-.820.440 1.100.160 1.920.080 2.120.510.560.820 1.270.820 2.150 0 3.070-1.870 3.750-3.650 3.950.290.250.540.730.540 1.480 0 1.070-.010 1.930-.010 2.200 0 .210.150.460.550.380A8.013 8.013 0 0 0 16 8c0-4.420-3.580-8-8-8z"/></svg>Yu-Cheng Chang</a> · v' + VERSION + ' · <button class="link" data-a="update">檢查更新</button></footer>';
  function render() {
    theme(S.d?.settings.color); document.title = look().school + (look().school && I18N.gap()) + I18N.t('排課系統'); $('link[rel=icon]').href = look().logo || ICONPNG; window.webkit?.messageHandlers?.host?.postMessage('icon:' + look().logo); if (!S.d) return renderStart();
    try { localStorage.setItem(LOOK, JSON.stringify(look())); } catch { /* 只影響開始畫面的外觀 */ }
    S.issues = TT.check(S.d); const bad = S.issues.filter(i => i.level === 'error').length, y = scrollY, active = document.activeElement?.id;
    app.innerHTML = `<div class="shell${slim() ? ' slim' : ''}"><aside class="side"><div class="logobox">${logo()}</div><div class="brand">${brand()}</div><div class="school">${h(S.d.settings.dept)}<br>${h(TT.termText(S.d))}</div><nav aria-label="主選單">${NAV.map(([k, t]) => `<button data-a="page" data-v="${k}" title="${I18N.nav(t)}" ${S.page === k ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${NAVICON[k]}</svg><span>${I18N.nav(t)}</span>${k === 'check' && bad ? `<span class="badge">${bad}</span>` : ''}</button>`).join('')}</nav></aside>
      <div><div class="bar"><button class="icon sidebtn" data-a="side" aria-label="收合或展開側邊欄" title="收合或展開側邊欄" aria-expanded="${!slim()}"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="14" rx="2"/><path d="M9.500 5v14"/></svg></button><div class="file"><b>${h(S.fileName)}</b>　<span id="state" class="state${S.bad ? ' bad' : ''}">${h(S.status)}</span></div><button data-a="undo" ${S.undo.length ? '' : 'disabled'}>復原</button>${S.handle ? '<button data-a="cmd" title="Ctrl／⌘＋K">搜尋</button><button data-a="download">匯出 Excel</button><button data-a="save">存檔</button>' : ''}<button data-a="close">換課表</button><button data-a="dark" aria-label="切換深色模式" title="切換深色模式">◐</button>${langBox()}</div><main>${PAGES[S.page]()}</main>${FOOT}</div></div>`;
    scrollTo(0, y); if (active) document.getElementById(active)?.focus();
  }
  async function renderStart() {
    app.innerHTML = `<div class="start">${logo()}<h1>${brand()}</h1><p>${{ desktop: '資料只存在這台電腦，不會上傳到網路，修改後自動儲存。', server: '資料存在您自己的伺服器，修改後自動儲存。', html: '資料存在這個瀏覽器，不會上傳到網路，修改後自動儲存。清除瀏覽資料會一併刪除課表，請定期按「匯出 Excel」備份。' }[MODE]}</p><div id="files"></div><div class="row"><button class="main" data-a="new">建立新的課表</button><button data-a="importfile">匯入課表檔</button><button data-a="helpbox">功能說明</button></div><div class="tools">${langBox()}<button data-a="dark">切換深色模式</button>${MODE === 'desktop' ? '<button data-a="folder" data-v="data">開啟資料夾</button>' : ''}</div></div>${FOOT}`;
    const t = draft(); if (t) $('#files').insertAdjacentHTML('beforebegin', `<div class="note"><p>「${h(t.fileName)}」有上次還沒存好的修改。</p><p><button class="main" data-a="restore">恢復這些修改</button> <button class="del" data-a="discard">捨棄</button></p></div>`);
    let list = []; try { list = await (await api('list')).json(); } catch (e) { toast(e.message); } if (S.d || !$('#files')) return; files = list;
    $('#files').innerHTML = list.map((x, i) => `<div class="fileitem"><button data-a="openfile" data-i="${i}"><b>${h(x.name)}</b><small>${new Date(x.time).toLocaleString(I18N.lang, { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}</small></button><button data-a="copyfile" data-i="${i}">複製</button><button data-a="renamefile" data-i="${i}">改名</button><button class="del" data-a="delfile" data-i="${i}">刪除</button></div>`).join('');
  }
  let files = [], naming = null;
  /** 詢問課表名稱；沿用同一個視窗處理新增、複製與改名。 */
  function askName(title, value, ok) { box(title, `<div class="f"><label for="nf-name">課表名稱</label><input id="nf-name" maxlength="60" style="width:100%" value="${h(value)}"></div><p class="note bad" id="nf-err" hidden></p>`, '<button data-a="cancel">取消</button><button class="main" data-a="nameok">確定</button>'); naming = ok; $('#nf-name').select(); }
  const freeName = n => { let k = n, i = 2; while (files.some(f => f.name === k)) k = `${n} (${i++})`; return k; };

  /* ---------- 語言與深色模式 ---------- */
  const langBox = () => `<select class="lang" data-c="lang" aria-label="語言">${I18N.LANGS.map(([k, t]) => `<option value="${k}" ${k === I18N.lang ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  const SLIM = '排課系統-側邊欄', slim = () => localStorage.getItem(SLIM) === '1';
  const DARK = '排課系統-深色', isDark = () => { const v = localStorage.getItem(DARK); return v ? v === '1' : matchMedia('(prefers-color-scheme: dark)').matches; };

  /* ---------- 總覽 ---------- */
  function pageHome() {
    const d = S.d, B = new TT.Board(d), all = B.blocks, done = all.filter(b => b.pos), err = S.issues.filter(i => i.level === 'error'), warn = S.issues.filter(i => i.level === 'warn'), pct = all.length ? Math.round(done.length / all.length * 100) : 0;
    if (!d.courses.length) return head('總覽') + `<div class="card"><h2>照著做就能排出第一張課表</h2><ol class="steps">${HELP.steps.map(([k, t, x]) => `<li><b>${t}</b><span>${x}</span><button class="link" data-a="page" data-v="${k}">前往</button></li>`).join('')}</ol></div>`;
    const groups = TT.dayGroups(d), heat = {}; for (const b of done) for (let i = 0; i < b.len; i++) { const k = b.pos.day + '/' + (b.pos.start + i); heat[k] = (heat[k] || 0) + 1; }
    const g = groups[0], top = Math.max(1, ...Object.values(heat)), slots = g.days.length * g.periods.filter(p => !TT.isLunch(p)).length, use = d.rooms.map(r => [r, done.filter(b => b.pos.room === r.code && g.days.includes(b.pos.day)).reduce((s, b) => s + b.len, 0)]).sort((a, b) => b[1] - a[1]), avg = use.length ? Math.round(use.reduce((s, x) => s + x[1], 0) / use.length / slots * 100) : 0;
    const kpi = (t, v, sub, page, cls = '') => `<button class="card kpi ${cls}" data-a="page" data-v="${page}"><span>${t}</span><b>${v}</b><small>${sub}</small></button>`;
    return head('總覽', `<button data-a="page" data-v="table">看課表</button><button class="main" data-a="auto">自動排課</button>`) +
      `<div class="kpis">${kpi('排課進度', pct + '%', `已排 ${done.length} 段，共 ${all.length} 段`, 'table')}${kpi('必須處理', err.length, err.length ? '衝堂或違反規定' : '沒有問題', 'check', err.length ? 'bad' : '')}${kpi('提醒', warn.length, '可視情況處理', 'check')}${kpi('教室平均使用率', avg + '%', `共 ${d.rooms.length} 間教室`, 'rooms')}</div>` +
      `<div class="duo"><div class="card"><h2>各時段上課數量</h2><table class="heat"><thead><tr><th></th>${g.days.map(x => `<th>${DAYS[x]}</th>`).join('')}</tr></thead><tbody>${g.periods.map(p => `<tr><th>${h(TT.pname(d, p.no, g.days[0]))}</th>${g.days.map(x => { const n = heat[x + '/' + p.no] || 0; return `<td style="--v:${Math.round(n / top * 100)}%" class="${n / top > .55 ? 'hi' : ''}">${n || ''}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>` +
      `<div><div class="card"><h2>優先處理</h2>${err.length ? err.slice(0, 5).map(i => `<p><span class="tag error">${h(i.group)}</span> <span>${h(i.text)}</span></p>`).join('') + '<p><button class="link" data-a="page" data-v="check">看全部</button></p>' : '<p class="muted">目前沒有必須處理的問題。</p>'}</div>` +
      `<div class="card"><h2>教室使用率</h2>${use.length ? use.slice(0, 8).map(([r, n]) => `<div class="meter"><span>${h(r.name)}</span><i style="--v:${Math.min(100, Math.round(n / slots * 100))}%"></i><b>${Math.round(n / slots * 100)}%</b></div>`).join('') : '<p class="muted">還沒有教室。</p>'}</div></div></div>`;
  }

  /* ---------- 快速搜尋 ---------- */
  let cmdList = [], cmdAt = 0;
  function cmdItems(v) {
    const k = v.trim().toLowerCase(), hit = (...a) => !k || a.some(x => x && (String(x).toLowerCase().includes(k) || I18N.t(String(x)).toLowerCase().includes(k))), out = [];
    for (const [t, a] of [['自動排課', 'auto'], ['匯出 Excel', 'download'], ['切換深色模式', 'dark'], ['復原', 'undo']]) if (hit(t)) out.push(['功能', t, () => ACT[a]({})]);
    for (const [p, t] of NAV) if (hit(t)) out.push(['頁面', t, () => ACT.page({ v: p })]);
    if (k) { for (const [kind, key] of Object.entries(LISTS)) if (VIEWS[kind]) for (const x of S.d[key]) if (hit(x.name, x.code)) out.push([VIEWS[kind], x.name || x.code, () => ACT.goto({ v: kind, i: x.code })]);
      S.d.courses.forEach((c, i) => { if (hit(name('subject', c.subject), c.code)) out.push(['配課', title(c), () => { ACT.page({ v: 'courses' }); ACT.edit({ v: 'courses', i }); }]); }); }
    return out.slice(0, 12);
  }
  function drawCmd() { cmdList = cmdItems($('#cmd-q').value); cmdAt = Math.min(cmdAt, Math.max(0, cmdList.length - 1)); $('#cmd-l').innerHTML = cmdList.map(([g, t], i) => `<button role="option" data-n="${i}" aria-selected="${i === cmdAt}"><small>${h(g)}</small><span>${h(t)}</span></button>`).join('') || '<p class="muted">找不到符合的項目。</p>'; }
  const runCmd = i => { const x = cmdList[i]; $('#cmd').close(); if (x) Promise.resolve(x[2]()).catch(e => toast(e.message)); };
  /** 說明內容；開檔前只能看，開檔後可以直接前往對應頁面。 */
  const helpHtml = (s, live) => { const go = (k, t) => live && k ? `<button class="link" data-a="page" data-v="${k}">前往${h(NAV.find(n => n[0] === k)[1])}</button>` : '';
    return `<div class="card"><h2>建議順序</h2><ol class="steps">${HELP.steps.map(([k, t, x]) => `<li><b>${t}</b><span>${x}</span>${go(k)}</li>`).join('')}</ol></div><div class="helps">${HELP.parts.map(([t, k, x], i) => `<details class="card" ${i ? '' : 'open'}><summary>${t}</summary>${typeof x === 'function' ? x(s) : x}${go(k)}</details>`).join('')}</div>`; };
  const head = (t, btn = '') => `<div class="head"><h1>${I18N.nav(t)}</h1>${btn}</div>`;
  const listTable = (cols, rows, none) => `<div class="card scroll">${rows.length ? `<table class="list cards"><thead><tr>${cols.map(c => `<th${c[0] === '#' ? ' class="n"' : ''}>${h(c.replace('#', ''))}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((v, i) => `<td data-l="${h(cols[i].replace('#', ''))}"${cols[i][0] === '#' ? ' class="n"' : ''}>${v}</td>`).join('')}</tr>`).join('')}</tbody></table>` : `<p class="muted">${none}</p>`}</div>`;
  const ICON = { edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13 7 4 4"/>', askremove: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>' };
  const iconBtn = (a, k, i, label) => `<button class="icon${a === 'edit' ? '' : ' del'}" data-a="${a}" data-v="${k}" data-i="${i}" aria-label="${h(label)}" title="${h(label)}"><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[a]}</svg></button>`;
  const acts = (k, i, t) => `<span class="acts">${iconBtn('edit', k, i, `編輯${t}`)}${iconBtn('askremove', k, i, `刪除${t}`)}</span>`;
  const edit = (k, i, t) => `<button class="link" data-a="edit" data-v="${k}" data-i="${i}">${h(t)}</button>`;
  const offCount = (k, c) => new Set(S.d.blocked.filter(b => b.kind === k && b.code === c).map(b => b.day + '/' + b.period)).size;
  const offText = (k, c) => { const n = offCount(k, c); return n ? `<span class="tag warn">${n} 節</span>` : '－'; };

  /* ---------- 課表 ---------- */
  function lessonCard(b, kind, bad, cont) {
    const c = b.course, room = b.lesson?.room, parts = [kind !== 'class' ? TT.audience(S.d, c) + (c.classes.length > 1 && !TT.group(c) ? '（合班）' : '') : TT.group(c) ? `共同選修 選${TT.group(c)}` : c.classes.length > 1 && '合班', kind !== 'teacher' && names('teacher', c.teachers), kind === 'teacher' && c.teachers.length > 1 && '共授', kind !== 'room' && room && name('room', room)].filter(Boolean);
    return `<button class="les${S.sel === b.key ? ' sel' : ''}${bad?.has(b.key) ? ' bad' : ''}" style="--h:${hue(c.subject)}" data-a="pick" data-v="${h(b.key)}" draggable="${!b.lesson?.locked}">${bad?.has(b.key) ? '<i class="warn">⚠ 衝堂</i>' : ''}<b>${h(name('subject', c.subject))}${b.lesson?.locked ? '（鎖）' : ''}${cont ? '（續）' : ''}${!b.lesson && b.len > 1 ? ` ${b.len} 連堂` : ''}</b>${parts.map(p => `<span>${h(p)}</span>`).join(' ')}</button>`;
  }
  /** 班級只顯示自己上課的那一組；老師與教室依序顯示平日和假日。 */
  function groupsFor(kind, code) { const all = TT.dayGroups(S.d); if (all.length < 2 || kind !== 'class') return all; const w = !!TT.find(S.d, 'class', code)?.weekend; return all.filter(g => (g.label === '假日') === w); }
  const timetable = (kind, code, B, opt = {}) => groupsFor(kind, code).map(g => (g.label && kind !== 'class' ? `<h2 class="gt">${g.label}</h2>` : '') + oneTable(kind, code, B, opt, g)).join('');
  function oneTable(kind, code, B, opt, g) {
    const r = B[kind].get(code), sel = opt.sel, cur = sel?.lesson?.room || '';
    const times = p => { const t = g.periods.find(x => x.no === p); return t?.start ? `<small>${h(t.start)}${t.end ? '–' + h(t.end) : ''}</small>` : ''; };
    // 手機一次顯示一天：.cur 是目前選的那天，其餘由樣式隱藏。
    const base = g.days[0], show = g.days.includes(S.day[base]) ? S.day[base] : base, open = new Set(), skip = new Set();
    const at = (d, p) => r ? [...new Set(r.occ[B.slot(d, p)])] : [];
    // 同一門課連在一起就合併成一整條；午休或較長的休息會切斷。選取課程調課時各段分開，才能點選每個時段。
    const sig = (d, p) => at(d, p).map(b => sel ? b.key : [b.course.code, b.pos.room, !!b.lesson?.locked].join('|')).sort().join('／');
    const lone = (d, p) => sel && (sel.lesson && sel.lesson.day === d && p >= sel.lesson.start && p < sel.lesson.start + sel.len || B.probe(sel, d, p, cur).ok);
    const spanOf = (d, p) => { const s = sig(d, p); let n = 1; if (s && !lone(d, p)) while (p + n <= g.periods.length && !TT.breakAfter(S.d, d, p + n - 1) && sig(d, p + n) === s && !lone(d, p + n)) n++; return n; };
    let out = `<table class="tt"><thead><tr><th scope="col">節次</th>${g.days.map(d => `<th scope="col"${d === show ? ' class="cur"' : ''}>${DAYS[d]}</th>`).join('')}</tr></thead><tbody>`;
    for (const { no: p } of g.periods) {
      out += `<tr${p < g.periods.length && TT.breakAfter(S.d, g.days[0], p) ? ' class="noon"' : ''}><th scope="row">${h(TT.pname(S.d, p, g.days[0]))}${times(p)}</th>`;
      for (const d of g.days) {
        if (skip.has(d + '/' + p)) continue; const span = spanOf(d, p); for (let k = 1; k < span; k++) skip.add(d + '/' + (p + k));
        const i = B.slot(d, p), here = at(d, p), off = r?.off.has(i), duty = r?.office.get(i); let cls = duty ? 'office' : off ? 'off' : '', go = '';
        if (sel) { const q = B.probe(sel, d, p, cur); if (q.ok) open.add(d); cls = q.ok ? q.swapped && q.room !== cur ? 'swap' : 'ok' : off ? 'off' : 'no'; if (!here.length || q.ok) go = `<button class="go" data-a="place" data-d="${d}" data-p="${p}" title="${h(q.ok ? '' : q.why.join('；'))}">${q.ok ? q.swapped ? '改用' + h(name('room', q.room)) : '可排' : '不可'}</button>`; }
        out += `<td${span > 1 ? ` rowspan="${span}"` : ''} class="${cls}${d === show ? ' cur' : ''}${span > 1 && here.length ? ' long' : ''}"${here.length > 1 ? ` style="--c:${here.length}"` : ''} data-d="${d}" data-p="${p}">${here.map(b => lessonCard(b, kind, opt.bad, b.pos.start !== p)).join('')}${go || (duty && !here.length ? `<small>${h(duty)}</small>` : off && !here.length ? `<small>${h(r.off.get(i) || '不可排')}</small>` : '')}</td>`;
      }
      out += '</tr>';
    }
    return `<div class="daytabs" role="group" aria-label="選擇星期">${g.days.map(d => `<button data-a="day" data-v="${d}" data-i="${base}" aria-pressed="${d === show}">${DAYS[d].slice(2)}${open.has(d) ? '<i>可排</i>' : ''}</button>`).join('')}</div>` + out + '</tbody></table>';
  }
  function pageTable() {
    const d = S.d, list = listOf(S.kind); if (!list.some(x => x.code === S.code[S.kind])) S.code[S.kind] = list[0]?.code || '';
    const code = S.code[S.kind], B = new TT.Board(d), bad = new Set(), sel = B.byKey.get(S.sel);
    for (const b of B.blocks) if (b.pos) { const p = b.pos; B.take(b); if (B.fixed(b, p.day, p.start, p.room).length || B.clashes(b, p.day, p.start, p.room).text.length) bad.add(b.key); B.put(b, p.day, p.start, p.room); }
    const wait = B.blocks.filter(b => !b.lesson), mine = wait.filter(b => S.kind === 'class' ? b.course.classes.includes(code) : S.kind === 'teacher' ? b.course.teachers.includes(code) : b.course.room === code);
    let bar = '';
    if (sel) {
      const l = sel.lesson; B.take(sel);
      bar = `<div class="selbar"><b>${h(title(sel.course))}</b><span>${S.swap ? '請點選要對調的另一堂課' : l?.locked ? '已鎖定，解除後才能移動' : '點選綠色格子即可排入'}</span>${l ? `<label>教室 <select id="selroom" data-c="room"><option value="">原班教室</option>${d.rooms.map(r => `<option value="${h(r.code)}" ${r.code === l.room ? 'selected' : ''}>${h(r.name)}</option>`).join('')}</select></label><button data-a="lock">${l.locked ? '解除鎖定' : '鎖定'}</button>${l.locked ? '' : `<button data-a="swap">${S.swap ? '取消對調' : '對調'}</button><button data-a="unplace">移回未排</button>`}` : ''}<button data-a="unsel">取消選取</button></div>`;
    }
    const grid = code ? timetable(S.kind, code, B, { bad, sel: sel && !sel.lesson?.locked && !S.swap ? sel : null }) : '';
    if (sel?.lesson) { /* 選取中的課仍要顯示在原位 */ }
    const shown = sel?.lesson ? insertSelected(grid, sel, code) : grid;
    return head('課表', `<button data-a="print">列印全部${VIEWS[S.kind]}課表</button><button data-a="office" ${d.teachers.length ? '' : 'disabled'}>安排輔導時間</button><button class="main" data-a="auto" ${d.courses.length ? '' : 'disabled'}>自動排課</button>`) +
      (bad.size ? `<div class="note bad clash" role="alert"><b>⚠ 有 ${bad.size} 堂課衝堂或違反排課限制：</b>${[...bad].slice(0, 6).map(k => { const b = B.byKey.get(k); return b.pos ? h(`${title(b.course)}（${DAYS[b.pos.day]} ${TT.pname(d, b.pos.start, b.pos.day)}${b.pos.room ? '，' + name('room', b.pos.room) : ''}）`) : h(title(b.course)); }).join('、')}${bad.size > 6 ? '…' : ''}<button class="link" data-a="page" data-v="check">看原因</button></div>` : '') +
      `<div class="head"><div class="seg">${Object.entries(VIEWS).map(([k, t]) => `<label><input type="radio" name="kind" id="kind-${k}" data-c="kind" value="${k}" ${S.kind === k ? 'checked' : ''}> ${t}</label>`).join('')}</div><label>選擇${KIND[S.kind]} <select id="who" data-c="who">${(S.kind === 'teacher' ? TT.faculty(d).map(g => [g.label, g.list.map(x => x.t)]) : [['', list]]).map(([g, l]) => { const o = l.map(x => `<option value="${h(x.code)}" ${x.code === code ? 'selected' : ''}>${h(x.name || x.code)}</option>`).join(''); return g ? `<optgroup label="${g}">${o}</optgroup>` : o; }).join('')}</select></label><button data-a="step" data-v="-1">上一個</button><button data-a="step" data-v="1">下一個</button></div>${bar}` +
      (!code ? `<div class="card"><p>還沒有${KIND[S.kind]}資料。請先建立老師、班級、科目和教室，再到「配課」指定每班的課。</p></div>` : `<div class="work"><div class="scroll">${shown}</div><aside class="card tray" id="tray"><h2>未排課程（${mine.length}）</h2>${mine.map(b => lessonCard(b, '', null)).join('') || '<p class="muted">這裡的課都排好了。</p>'}${wait.length > mine.length ? `<p class="muted">全校還有 ${wait.length} 段未排。</p>` : ''}</aside></div>`) + `<div class="printall" id="printall"></div>`;
  }
  function insertSelected(html, b, code) {
    const has = S.kind === 'class' ? b.course.classes.includes(code) : S.kind === 'teacher' ? b.course.teachers.includes(code) : b.lesson.room === code; if (!has) return html;
    const t = document.createElement('template'); t.innerHTML = html;
    for (let i = 0; i < b.len; i++) { const td = t.content.querySelector(`td[data-d="${b.lesson.day}"][data-p="${b.lesson.start + i}"]`); if (td) { td.querySelector('.go')?.remove(); td.insertAdjacentHTML('afterbegin', lessonCard(b, S.kind, null, i > 0)); } }
    return t.innerHTML;
  }
  function place(key, day, p) {
    const B = new TT.Board(S.d), b = B.byKey.get(key); if (!b) return; if (b.lesson?.locked) return toast('這堂課已鎖定，請先解除鎖定。');
    B.take(b); const q = B.probe(b, day, p, b.lesson?.room || ''); if (!q.ok) return toast('不能排在這裡：' + q.why.slice(0, 3).join('；'));
    S.sel = null; change(d => { const l = d.lessons.find(l => TT.keyOf(l.course, l.seg) === key), v = { day, start: p, room: q.room }; if (l) Object.assign(l, v); else d.lessons.push({ course: b.course.code, seg: b.seg, len: b.len, locked: false, ...v }); });
    if (q.swapped) toast(`原定教室已滿，改用「${name('room', q.room) || '原班教室'}」。`);
  }
  function swapWith(key) {
    const B = new TT.Board(S.d), a = B.byKey.get(S.sel), b = B.byKey.get(key); if (!a || a === b) return;
    if (!a.pos || !b.pos) return toast('兩堂課都要已排入才能對調。'); if (a.lesson.locked || b.lesson.locked) return toast('鎖定的課不能對調。');
    const pa = a.pos, pb = b.pos; B.take(a); B.take(b); const x = B.probe(a, pb.day, pb.start, a.lesson.room); if (!x.ok) return toast('無法對調：' + x.why.slice(0, 3).join('；'));
    B.put(a, pb.day, pb.start, x.room); const y = B.probe(b, pa.day, pa.start, b.lesson.room); if (!y.ok) return toast('無法對調：' + y.why.slice(0, 3).join('；'));
    S.sel = null; S.swap = false; change(d => { for (const [k, p, r] of [[a.key, pb, x.room], [b.key, pa, y.room]]) Object.assign(d.lessons.find(l => TT.keyOf(l.course, l.seg) === k), { day: p.day, start: p.start, room: r }); }); toast('已對調。');
  }
  const selLesson = d => d.lessons.find(l => TT.keyOf(l.course, l.seg) === S.sel);

  const PROGRAMS = ['日間部', '進修部', '碩士班', '在職專班', '國際專班', '不分學制'];

  /* ---------- 資料頁 ---------- */
  /** 師資分成「專任／專案」與「兼任」兩區，各區依職級排列。 */
  const grouped = table => S.d.teachers.length ? TT.faculty(S.d).map(g => `<h2 class="gt">${g.label}（${g.list.length} 位）</h2>${table(g)}`).join('') : table({ list: [] });
  const courseLinks = code => `<span class="mine">${S.d.courses.map((c, i) => c.teachers.includes(code) ? edit('courses', i, `${TT.audience(S.d, c)} ${name('subject', c.subject)}・${c.hours} 節`) : '').join('')}<button class="link" data-a="addcourse" data-v="${h(code)}">＋配課</button></span>`;
  const PAGES = {
    table: pageTable,
    courses() {
      const d = S.d, q = S.q.trim(), rows = d.courses.map((c, i) => [c, i]).filter(([c]) => !q || `${c.code} ${title(c)} ${names('teacher', c.teachers)} ${name('room', c.room)}`.includes(q)), done = new Map(); for (const l of d.lessons) done.set(l.course, (done.get(l.course) || 0) + l.len);
      const ready = d.subjects.length && d.teachers.length;
      return head('配課', `<input id="q" type="search" data-c="q" placeholder="搜尋班級、科目、老師" aria-label="搜尋配課" value="${h(S.q)}"><button class="main" data-a="edit" data-v="courses" data-i="-1" ${ready ? '' : 'disabled'}>新增配課</button>`) + (ready ? '' : '<p class="note">請先建立老師和科目，才能新增配課。</p>') +
        listTable(['代碼', '班級', '科目', '老師', '#每週節數', '連堂分配', '教室', '#已排'], rows.map(([c, i]) => [edit('courses', i, c.code), h(TT.audience(d, c)) + (TT.group(c) ? ' <span class="tag">共同選修</span>' : c.classes.length > 1 ? ' <span class="tag">合班</span>' : ''), h(name('subject', c.subject)), h(names('teacher', c.teachers)) + (c.teachers.length > 1 ? ` <span class="tag">共授・${h(c.mode)}</span>` : ''), c.hours, h(c.split.join('+')), h(c.room ? name('room', c.room) : '原班教室'), `${done.get(c.code) || 0}/${c.hours}`]), q ? '沒有符合的配課。' : '還沒有配課，請按「新增配課」。');
    },
    teachers() {
      const H = new Map(TT.hours(S.d).map(x => [x.code, x])), O = new Map(TT.office(S.d).map(x => [x.code, x])), low = (a, b) => `<span class="tag ${a < b ? 'warn' : ''}">${a}/${b}</span>`;
      return head('老師', `<button data-a="past" ${S.d.teachers.length ? '' : 'disabled'}>讀取過去授課</button><button data-a="import" data-v="history" ${S.d.teachers.length ? '' : 'disabled'}>匯入歷年課程</button><button data-a="import" data-v="teachers">匯入老師</button><button class="main" data-a="edit" data-v="teachers" data-i="-1">新增老師</button>`) + '<p class="muted">鉛筆修改老師資料；點課程名稱修改配課，按「＋配課」替這位老師新增課程。</p>' + grouped(g => listTable(['代碼', '姓名', '操作', '聘任別', '職級', '評鑑', '專長與想上的課', '配課', '不可排課', '#輔導', '#到校天數', '#應授', '#實授', '#每週上限'], g.list.map(({ t, i }) => { const x = H.get(t.code), o = O.get(t.code); return [edit('teachers', i, t.code), h(t.name) + (t.homeroom.length ? `<br><span class="tag">${h(names('class', t.homeroom))} 導師</span>` : '') + (t.room ? `<br><span class="tag">${t.fixed ? '固定' : '指定'} ${h(name('room', t.room))}</span>` : ''), acts('teachers', i, t.name), h(t.type) || '未填', h(t.rank) || '未填', h(t.review) || '未填', `<div class="skills">${h(t.skills.join('、')) || '<span class="muted">未填專長</span>'}${t.wish.length ? `<br><b>想上：</b>${h(t.wish.join('、'))}` : ''}</div>`, courseLinks(t.code), offText('teacher', t.code), o.need ? low(o.have, o.need) : '－', o.minDays ? low(o.days, o.minDays) : '－', x.base === null ? '未設定' : x.due, x.actual + (TT.HOURS_BAD.includes(x.status) ? ' <span class="tag error">超過</span>' : ''), x.cap ?? '－']; }), '還沒有老師。').replace('list cards', 'list cards keep'));
    },
    classes: () => head('班級', '<button data-a="import" data-v="classes">匯入</button><button class="main" data-a="edit" data-v="classes" data-i="-1">新增班級</button>') + `<div class="card"><h2>快速新增</h2><div class="row" style="align-items:end"><label>學制<br><select id="qc-kind">${PROGRAMS.map(p => `<option ${p === S.program ? 'selected' : ''}>${p}</option>`).join('')}</select></label><label>年級或班別（自行輸入）<br><input id="qc-name" maxlength="30" placeholder="例如 一A"></label><button data-a="quickclass">加入</button></div></div>` + listTable(['代碼', '名稱', '不可排課', '#每週節數'], S.d.classes.map((c, i) => [edit('classes', i, c.code), h(c.name) + (c.weekend ? ' <span class="tag">假日班</span>' : ''), offText('class', c.code), S.d.courses.filter(x => x.classes.includes(c.code)).reduce((s, x) => s + x.hours, 0)]), '還沒有班級。'),
    subjects: () => head('科目', '<button data-a="import" data-v="subjects">匯入</button><button class="main" data-a="edit" data-v="subjects" data-i="-1">新增科目</button>') + listTable(['代碼', '名稱', '#配課筆數'], S.d.subjects.map((c, i) => [edit('subjects', i, c.code), h(c.name), S.d.courses.filter(x => x.subject === c.code).length]), '還沒有科目。'),
    rooms: () => head('教室', '<button data-a="import" data-v="rooms">匯入</button><button class="main" data-a="edit" data-v="rooms" data-i="-1">新增教室</button>') + '<p class="muted">可隨時新增、修改或刪除教室。在原班上課的科目不用指定教室。</p>' + listTable(['代碼', '名稱', '操作', '類型', '#座位數', '限用班級', '#同時容納班數', '不可用時段', '已滿時改用'], S.d.rooms.map((r, i) => [edit('rooms', i, r.code), h(r.name), acts('rooms', i, r.name), h(r.type) || '－', r.seats ?? '未填', h(names('class', r.only)) || '不限', r.cap, offText('room', r.code), h(names('room', r.backups)) || '－']), '還沒有教室。') +
      `<div class="head"><h2 style="margin-right:auto">允許共用的例外</h2><button data-a="edit" data-v="exceptions" data-i="-1" ${S.d.rooms.length ? '' : 'disabled'}>新增例外</button></div>` + listTable(['教室', '班級', '科目', '#最多班數', '說明'], S.d.exceptions.map((e, i) => [edit('exceptions', i, e.room ? name('room', e.room) : '所有教室'), h(names('class', e.classes) || '所有班級'), h(names('subject', e.subjects) || '所有科目'), e.max ?? '不限', h(e.note)]), '沒有例外。超過容納班數時一律視為衝堂。'),
    hours() {
      const d = S.d, H = TT.hours(d), sum = k => H.reduce((s, x) => s + x[k], 0);
      return head('鐘點') + `<p class="muted">應授＝基本鐘點－減授－校外兼課；超鐘點＝實授－應授。兼任沒有基本鐘點，只計實授，不超過每週上限即可。專案不得超鐘點；專任評鑑通過或免評才能超鐘點，未通過或未填者的上限就是應授。專任助理教授以上，平日最多超 ${d.settings.overDay} 節、假日最多超 ${d.settings.overEnd} 節；應授先由平日的課補足。實授依「配課」計算，共同授課按各筆的鐘點算法計入。</p>` +
        grouped(g => listTable(['老師', '聘任別', '職級', '評鑑', '#基本', '#減授', '#校外', '#應授', '#實授', '#平日超鐘點', '#假日超鐘點', '#不足', '#上限', '狀態'], g.list.map(({ i }) => [H[i], i]).map(([x, i]) => [edit('teachers', i, x.name || x.code), h(x.type) || '未填', h(x.rank) || '未填', h(x.review) || '未填', x.base ?? '－', x.cut || '－', x.outside || '－', x.part ? '－' : x.due, x.actual, x.overDay || '－', x.overEnd || '－', x.short || '－', x.cap ?? '－', `<span class="tag ${TT.HOURS_BAD.includes(x.status) ? 'error' : ['不足', '未設定'].includes(x.status) ? 'warn' : ''}">${x.status}</span>`]), '還沒有老師。')) + (H.length ? `<p>合計：每週超鐘點 ${Math.round(sum('over') * 100) / 100} 節。</p>` : '');
    },
    check() {
      const G = [['error', '必須處理'], ['warn', '提醒'], ['info', '已自動處理']];
      return head('檢查') + (S.warnings.length ? `<div class="card"><h2>讀取課表時的提醒</h2>${S.warnings.map(w => `<p>${h(w)}</p>`).join('')}</div>` : '') + (S.issues.length ? G.map(([l, t]) => { const a = S.issues.filter(i => i.level === l); return a.length ? `<h2>${t}（${a.length}）</h2>` + listTable(['類別', '說明', ''], a.map(i => [`<span class="tag ${l}">${h(i.group)}</span>`, h(i.text), i.link ? `<button class="link" data-a="goto" data-v="${i.link[0]}" data-i="${h(i.link[1])}">看課表</button>` : '']), '') : ''; }).join('') : '<div class="card"><p>沒有發現問題。</p></div>');
    },
    help: () => head('功能說明', '<button data-a="helpall">全部展開</button>') + helpHtml(S.d.settings, true),
    home: pageHome,
    settings: () => head('設定') + `<div class="card"><div class="f"><div class="lab">學期類型</div><div class="seg">${[['', '一般學期'], ['寒修', '寒修'], ['暑修', '暑修']].map(([v, t]) => `<label><input type="radio" name="mode" id="s-mode${v}" data-c="set" data-v="mode" value="${v}" ${S.d.settings.mode === v ? 'checked' : ''}>${t}</label>`).join('')}</div>${S.d.settings.mode ? `<p class="muted">寒暑修的配課和課表請另外建立一份課表，才不會和一般學期混在一起。</p><label for="s-batch">第幾梯次</label><input id="s-batch" type="number" min="1" max="20" data-c="set" data-v="batch" value="${h(S.d.settings.batch)}">` : ''}</div>${TT.SETTINGS.filter(s => !['weeks', 'periods', 'color', 'mode', 'batch', ...(S.d.settings.mode ? ['term'] : [])].includes(s[0])).map(([k, t, type]) => type === 'b' ? `<div class="f"><label><input type="checkbox" id="s-${k}" data-c="set" data-v="${k}" ${S.d.settings[k] ? 'checked' : ''}> ${t}</label></div>` : `<div class="f"><label for="s-${k}">${t}${k === 'year' ? '（例如 115，會顯示在列印標題）' : k === 'term' ? '（填 1 或 2）' : k.startsWith('over') ? '（節；評鑑須通過或免評）' : k.startsWith('office') ? '（節；兼任沒有輔導）' : k.startsWith('days') && k !== 'days' ? '（授課加輔導合計；講師不限）' : k === 'lunchAfter' ? '（0 代表沒有午休）' : k === 'maxRun' ? '（0 代表不限制；午休視為中斷）' : k === 'maxDay' ? '（0 代表不限制；個別老師可另外設定）' : ''}</label><input id="s-${k}" data-c="set" data-v="${k}" ${type === 'n' ? `type="number" min="${['lunchAfter', 'maxRun', 'maxDay', 'overDay', 'overEnd', 'officeHome', 'officeOther', 'daysFull', 'daysProject'].includes(k) ? 0 : 1}" max="${k === 'days' ? 7 : k.startsWith('days') ? 5 : 20}"` : ''} value="${h(S.d.settings[k])}"></div>`).join('')}</div><div class="card"><h2>校徽</h2><div class="logoset">${logo()}<div><p><button data-a="logo">更換校徽</button>${S.d.logo.length ? ' <button data-a="logoreset">移除校徽</button>' : ''}</p><p class="muted">可用 PNG、JPG 或 SVG，會自動縮小。標題列和列印的課表會一起更換。</p></div></div></div><div class="card"><h2>配色</h2><div class="swatches">${COLORS.map(([n, c]) => `<button data-a="color" data-v="${c}" aria-pressed="${c === (S.d.settings.color || COLORS[0][1])}"><i style="background:${c}"></i>${n}</button>`).join('')}<label>自訂主色 <input type="color" id="s-color" data-c="set" data-v="color" value="${S.d.settings.color || COLORS[0][1]}"></label></div><p class="muted">配色會存在這份課表。</p></div><div class="card"><h2>各職級每週基本鐘點</h2><p class="muted">兼任沒有基本鐘點，兼任這一列是每週授課上限；留白代表不限。</p><table class="list"><thead><tr><th>聘任別</th>${TT.RANKS.map(r => `<th>${r}</th>`).join('')}</tr></thead><tbody>${TT.TYPES.map(t => `<tr><td>${t}${t === '專案' ? '（體制外）' : ''}</td>${TT.RANKS.map(r => !TT.exists(t, r) ? '<td class="muted">不適用</td>' : `<td><input type="number" min="0" step="any" id="std-${t}${r}" aria-label="${t} ${r} ${t === '兼任' ? '每週上限' : '基本鐘點'}" data-c="std" data-v="${t}" data-i="${r}" placeholder="未設定" value="${h(S.d.standards.find(x => x.type === t && x.rank === r).hours)}"></td>`).join('')}</tr>`).join('')}</tbody></table></div><div class="card"><h2>節次與時間</h2><p><button data-a="preset">套用範本節次（每天 8 節，08:10 開始）</button></p><div class="row"><div class="f"><label for="s-periods">平日每天節數（最多 20）</label><input id="s-periods" type="number" min="1" max="20" data-c="set" data-v="periods" value="${S.d.settings.periods}"></div><div class="f"><label for="s-wcount">假日每天節數（0 代表和平日相同，不分假日班）</label><input id="s-wcount" type="number" min="0" max="20" data-c="wcount" value="${S.d.wperiods.length}"></div></div><div class="f"><div class="lab">快速產生平日時間</div><div class="row" style="align-items:end"><label>第一節開始<br><input type="time" id="g-start" value="08:10"></label><label>每節幾分鐘<br><input type="number" id="g-len" min="1" value="50"></label><label>下課幾分鐘<br><input type="number" id="g-gap" min="0" value="10"></label><label>午休後開始（選填）<br><input type="time" id="g-noon"></label><button data-a="gentime">產生時間</button></div><p class="muted">會覆蓋下方平日的所有時間，之後仍可逐節修改。</p></div>
      ${[['periods', TT.isSplit(S.d) ? '平日（週一至週五）' : '', TT.periodsOf(S.d, 1)], ['wperiods', '假日（週六、日）', S.d.wperiods]].filter(g => g[2].length).map(([g, label, list]) => `${label ? `<h2 class="gt">${label}</h2>` : ''}<div class="scroll"><table class="list"><thead><tr><th>順序</th><th>第幾節（只填中間的字）</th><th>午休</th><th>開始</th><th>結束</th></tr></thead><tbody>${list.map(p => `<tr><td>${p.no}</td><td>${TT.isLunch(p) ? '<b>午休</b>' : `<label class="nth">第 <input id="${g}${p.no}name" aria-label="${label}順序 ${p.no} 是第幾節" data-c="nth" data-g="${g}" data-i="${p.no}" maxlength="8" placeholder="${p.no}" value="${h(nth(p.name))}"> 節</label>`}</td><td><input type="checkbox" id="${g}${p.no}noon" aria-label="${label}順序 ${p.no} 設為午休" data-c="noon" data-g="${g}" data-i="${p.no}" ${TT.isLunch(p) ? 'checked' : ''}></td>${[['start', '開始', 'time'], ['end', '結束', 'time']].map(([k, t, type]) => `<td><input type="${type}" id="${g}${p.no}${k}" aria-label="${label}順序 ${p.no} ${t}" data-c="time" data-g="${g}" data-i="${p.no}" data-v="${k}" value="${h(p[k])}"></td>`).join('')}</tr>`).join('')}</tbody></table></div>`).join('')}</div>`
  };

  /* ---------- 編輯視窗 ---------- */
  const TITLES = { teachers: '老師', classes: '班級', subjects: '科目', rooms: '教室', courses: '配課', exceptions: '共用例外', history: '歷年課程' }, KIND_OF = { teachers: 'teacher', classes: 'class', rooms: 'room', subjects: 'subject' };
  const NEW = { teachers: { room: '', fixed: false, skills: [], wish: [], homeroom: [], type: '', rank: '', review: '', outside: null, name: '', base: null, cap: null, daily: null, rate: null }, classes: { name: '', weekend: false }, subjects: { name: '' }, rooms: { name: '', cap: 1, backups: [], type: '', seats: null, only: [] }, courses: { classes: [], subject: '', teachers: [], hours: 1, split: [1], room: '', mode: MODES[0], shares: {}, elective: '' }, exceptions: { room: '', classes: [], subjects: [], max: null, note: '' } };
  function openForm(key, i) {
    const d = S.d, x = structuredClone(i >= 0 ? d[key][i] : { ...NEW[key], ...(key === 'exceptions' ? {} : { code: TT.nextCode(d, key) }) }), kind = KIND_OF[key];
    form = { key, i, x, old: x.code, off: new Map(), cuts: key === 'teachers' ? structuredClone(d.reductions.filter(r => r.teacher === x.code)) : [], office: new Map(key === 'teachers' ? d.office.filter(o => o.teacher === x.code).map(o => [o.day + '/' + o.period, { type: o.type, auto: !!o.auto }]) : []), hist: key === 'teachers' ? structuredClone(d.history.filter(r => r.teacher === x.code)) : [], brush: '', splitText: key === 'courses' ? x.split.join('+') : '', reason: '' };
    if (i >= 0 && kind) for (const b of d.blocked) if (b.kind === kind && b.code === x.code) form.off.set(b.day + '/' + b.period, b.reason);
    drawForm(); if (!dlg.open) dlg.showModal();
  }
  const field = (k, t, type = 'text', extra = '') => `<div class="f"><label for="f-${k}">${t}</label><input id="f-${k}" data-f="${k}" type="${type}" ${type === 'number' ? 'min="0" step="any"' : ''} ${extra} value="${h(form.x[k])}"></div>`;
  const pickOne = (k, t, list, off) => `<div class="f"><label for="f-${k}">${t}</label><select id="f-${k}" data-f="${k}" data-redraw ${off ? 'disabled' : ''}><option value="">未填</option>${list.map(o => `<option ${o === form.x[k] ? 'selected' : ''}>${o}</option>`).join('')}</select></div>`;
  const chips = (k, t, kind, skip) => `<div class="f"><div class="lab">${t}</div><div class="chips" data-keep="${k}">${listOf(kind).filter(o => o.code !== skip).map(o => `<label><input type="checkbox" data-m="${k}" value="${h(o.code)}" ${form.x[k].includes(o.code) ? 'checked' : ''}>${h(o.name || o.code)}</label>`).join('') || '<span class="muted">尚無資料</span>'}</div></div>`;
  const listField = (k, t, ph) => `<div class="f"><label for="f-${k}">${t}</label><input id="f-${k}" data-list="${k}" placeholder="${ph}" value="${h((form.x[k] || []).join('、'))}"></div>`;
  /** 格子目前的內容：不可排、導師時間、輔導時間或空白。 */
  const cell = k => form.office.has(k) ? form.office.get(k).type : form.off.has(k) ? '' : null;
  const cellText = k => { const v = cell(k); return v === null ? form.key === 'teachers' ? '可排' : '' : v ? v.slice(0, 2) : form.off.get(k) || '不可排'; };
  const cellClass = k => { const v = cell(k); return v === null ? form.key === 'teachers' ? 'can' : '' : v ? 'office' : 'off'; };
  /** 目前塗選的種類；CAN 代表塗成可以排課，也就是清除該格。 */
  const CAN = '可以排課', dutyBrush = () => TT.OFFICE.includes(form.brush), isBrush = k => form.brush === CAN ? cell(k) === null : cell(k) === form.brush;
  function setCell(k, on) { if (dutyBrush() && +k.split('/')[0] > 5) return; form.off.delete(k); form.office.delete(k); if (on && form.brush !== CAN) form.brush ? form.office.set(k, { type: form.brush, auto: false }) : form.off.set(k, form.reason); }
  const officeNote = () => { const o = TT.office({ ...S.d, teachers: [form.x], office: [...form.office].map(([k]) => ({ teacher: form.x.code, day: +k.split('/')[0] })) })[0]; return `已安排 ${o.have} 節${o.need ? `／應安排 ${o.need} 節（${o.home ? '班導師' : '非導師'}）` : ''}${o.minDays ? `；連同已排的課到校 ${o.days} 天／至少 ${o.minDays} 天` : ''}`; };
  function offGrid() {
    const groups = form.key === 'classes' && TT.isSplit(S.d) ? TT.dayGroups(S.d).filter(g => (g.label === '假日') === !!form.x.weekend) : TT.dayGroups(S.d);
    const duty = form.key === 'teachers' && form.x.type !== '兼任'; if (!duty && dutyBrush()) form.brush = '';
    return `<div class="f"><div class="lab">${duty ? '可以排課、不能排課與輔導時間' : `不可排${form.key === 'rooms' ? '用' : '課'}時段`}</div>${form.key === 'teachers' ? `<div class="seg brush">${[[CAN, CAN], ['', '不能排課'], ...(duty ? TT.OFFICE : []).map(t => [t, t])].map(([v, t]) => `<label><input type="radio" name="brush" data-brush value="${v}" ${form.brush === v ? 'checked' : ''}>${t}</label>`).join('')}</div><p class="muted">先選要塗的種類，再點選或拖曳格子。${duty ? `導師與輔導時間只能排在星期一到五；導師時間會同時保留導師班級的時段。<br><b id="of-n">${officeNote()}</b>` : ''}</p><p><button type="button" data-a="allcan">全部可以排課</button> <button type="button" data-a="alloff">全部不能排課</button></p>` : ''}<p class="muted">點選格子，或用滑鼠拖曳塗滿；點星期或節次可整排切換。</p>${form.brush ? '' : `<div class="f"><label for="f-reason">塗選時記錄的原因（選填）</label><input id="f-reason" data-reason value="${h(form.reason)}" placeholder="例如：進修、領域時間"></div>`}${groups.map(g => `${g.label ? `<div class="lab gt">${g.label}</div>` : ''}<table class="grid"><thead><tr><th></th>${g.days.map(d => `<th><button type="button" data-a="offday" data-v="${d}">${DAYS[d].slice(2)}</button></th>`).join('')}</tr></thead><tbody>${g.periods.map(({ no: p }) => `<tr><th><button type="button" data-a="offper" data-v="${p}" data-i="${g.days.join(',')}">${h(TT.pname(S.d, p, g.days[0]))}</button></th>${g.days.map(d => { const k = `${d}/${p}`; return `<td class="${cellClass(k)}"><button type="button" data-off="${k}" ${dutyBrush() && d > 5 ? 'disabled' : ''} aria-pressed="${cell(k) !== null}" aria-label="${DAYS[d]}${h(TT.pname(S.d, p, d))}${h(cellText(k))}">${h(cellText(k))}</button></td>`; }).join('')}</tr>`).join('')}</tbody></table>`).join('')}</div>`;
  }
  /** 依想上的課、歷年課程、專長列出建議老師；只是建議，由使用者決定。 */
  function suggestions() {
    if (!form.x.subject) return ''; const H = new Map(TT.hours(S.d).map(t => [t.code, t])), list = TT.suggest(S.d, form.x.subject).slice(0, 8);
    return `<div class="f"><div class="lab">建議老師（點一下選取）</div>${list.length ? `<div class="sugg">${list.map(s => { const t = H.get(s.code); return `<button type="button" data-a="sugg" data-v="${h(s.code)}" aria-pressed="${form.x.teachers.includes(s.code)}"><b>${h(s.name)}</b><span>${h(s.why.join('；'))}</span><small>${t.part ? `已排 ${t.actual} 節${t.cap === null ? '' : `／上限 ${t.cap} 節`}` : t.base === null ? '未設定鐘點' : t.short ? `還差 ${t.short} 節` : t.over ? `已超 ${t.over} 節` : '鐘點已滿'}</small></button>`; }).join('')}</div>` : '<p class="muted">沒有老師想上、教過或專長符合這門課。</p>'}</div>`;
  }
  /** 選了老師就帶入指定教室；固定使用時一律改成那間。 */
  function applyRoom() { const w = TT.wantRoom(S.d, form.x); if (w.fixed || w.teacher && (!form.x.room || form.x.room === form.given)) { form.x.room = w.room; form.given = w.room; } }
  function courseHints() {
    const x = form.x, d = structuredClone(S.d), split = TT.parseSplit(form.splitText); x.split = split.length ? split : Array(Math.max(0, Math.min(60, x.hours || 0))).fill(1); x.hours = x.split.reduce((a, b) => a + b, 0);
    if (form.i >= 0) d.courses[form.i] = x; else d.courses.push(x);
    const H = new Map(TT.hours(d).map(t => [t.code, t]));
    form.hours = H; const w = TT.wantRoom(S.d, x), said = w.teacher ? `<p><span class="tag">${w.fixed ? '固定教室' : '指定教室'}</span> ${h(w.teacher.name)}${w.fixed ? '固定使用' : '優先使用'}「${h(name('room', w.room))}」。</p>` : '';
    return said + (TT.group(x) ? `<p><span class="tag">共同選修</span> ${h(TT.audience(S.d, x))}：排課時會避開 ${h(names('class', x.classes) || '所選班級')} 的必修課；不同組別的選修可以同時段，由學生擇一。老師鐘點只計一次。${x.room ? '' : '<b>請在上方指定教室。</b>'}</p>` : x.classes.length > 1 ? `<p><span class="tag">合班</span> ${h(names('class', x.classes))} 會在同一時間、同一間教室上課，老師鐘點只計一次。${x.room ? '' : '<b>請在上方指定教室。</b>'}</p>` : '') + `<p>每週共 ${x.hours} 節，分成 ${x.split.length} 段。</p>` + x.teachers.map(t => H.get(t)).filter(Boolean).map(t => `<p class="${TT.HOURS_BAD.includes(t.status) ? 'note bad' : 'muted'}">${h(t.name)}：本筆計 ${Math.round(TT.share(x, t.code) * 100) / 100} 節，實授合計 ${t.actual} 節${t.cap !== null ? `／上限 ${t.cap} 節` : ''}${t.status === '超過上限' ? '，已超過鐘點上限' : t.status === '不可超鐘點' ? `，${t.noOver}` : t.status === '超鐘點過多' ? `，平日超 ${t.overDay} 節（上限 ${S.d.settings.overDay}）、假日超 ${t.overEnd} 節（上限 ${S.d.settings.overEnd}）` : ''}</p>`).join('');
  }
  function drawForm() {
    const { key, i, x } = form, y = dlg.scrollTop, keep = {}, active = document.activeElement?.id; dlg.querySelectorAll('[data-keep]').forEach(e => keep[e.dataset.keep] = e.scrollTop);
    const code = key === 'exceptions' ? '' : `<div class="row">${i < 0 ? field('code', '代碼', 'text', 'required') : `<div class="f"><div class="lab">代碼</div>${h(x.code)}</div>`}${key === 'courses' ? '' : field('name', key === 'teachers' ? '姓名' : '名稱', 'text', 'required')}</div>`;
    const sel = (k, t, list, none) => `<div class="f"><label for="f-${k}">${t}</label><select id="f-${k}" data-f="${k}"><option value="">${none}</option>${list.map(o => `<option value="${h(o.code)}" ${o.code === x[k] ? 'selected' : ''}>${h(o.name || o.code)}</option>`).join('')}</select></div>`;
    const body = {
      teachers: () => `<div class="row">${pickOne('type', '聘任別', TT.TYPES.filter(t => t === x.type || !x.rank || TT.exists(t, x.rank)), x.rank === '講師')}${pickOne('rank', '職級', TT.RANKS.filter(r => r === x.rank || r === '講師' || !x.type || TT.exists(x.type, r)))}${pickOne('review', '評鑑（專任通過或免評才能超鐘點）', TT.REVIEWS)}</div><div class="row">${x.type === '兼任' ? '' : field('base', `每週基本鐘點（留白依職級：${TT.baseOf(S.d, { ...x, base: null }) ?? '尚無標準'}）`, 'number')}${field('cap', x.type === '兼任' ? `每週授課上限（留白依職級：${TT.baseOf(S.d, { ...x, base: null }) ?? '不限'}）` : '每週鐘點上限（留白不限）', 'number')}</div><div class="row">${field('daily', `每日節數上限（留白依全校設定：${S.d.settings.maxDay || '不限'}）`, 'number')}${x.type === '兼任' ? '' : field('outside', '校外兼課節數（含在基本鐘點內，會從應授扣除）', 'number')}</div><div class="row">${sel('room', '指定教室（配課與自動排課最優先使用）', S.d.rooms, '不指定')}<div class="f"><div class="lab">固定使用</div><label><input type="checkbox" id="f-fixed" data-flag="fixed" ${x.fixed ? 'checked' : ''} ${x.room ? '' : 'disabled'}> 只排在這間，不改用其他教室</label></div></div>${listField('skills', '專長（用頓號分開）', '例如 影像處理、機器學習')}${listField('wish', '想上的課（用頓號分開，可先填還沒建立的科目）', '例如 程式設計、資料結構')}${x.type === '兼任' ? '' : chips('homeroom', '擔任哪一班的導師（沒有就不勾選）', 'class')}<div class="f"><div class="lab">歷年課程（${form.hist.length} 筆）</div><div class="hist" data-keep="hist">${form.hist.map((r, n) => `<div class="row"><input style="flex:3;width:auto" aria-label="科目" placeholder="科目" data-hist="subject" data-n="${n}" value="${h(r.subject)}"><input style="flex:1;width:auto" aria-label="學年度" placeholder="學年度" data-hist="year" data-n="${n}" value="${h(r.year)}"><input style="flex:1;width:auto" aria-label="學期" placeholder="學期" data-hist="term" data-n="${n}" value="${h(r.term)}"><button type="button" data-a="histdel" data-v="${n}">移除</button></div>`).join('')}</div><button type="button" data-a="histadd">新增歷年課程</button></div><div class="f"><div class="lab">減鐘</div>${form.cuts.map((r, n) => `<div class="row" style="margin-bottom:.4rem"><input style="flex:2;width:auto" aria-label="減鐘原因" placeholder="原因，例如導師、兼行政" data-cut="reason" data-n="${n}" value="${h(r.reason)}"><input style="flex:1;width:auto" type="number" min="0" step="any" aria-label="減授節數" placeholder="節數" data-cut="hours" data-n="${n}" value="${h(r.hours)}"><button type="button" data-a="cutdel" data-v="${n}">移除</button></div>`).join('')}<button type="button" data-a="cutadd">新增減鐘</button></div>${offGrid()}`,
      classes: () => `<div class="f"><label><input type="checkbox" id="f-weekend" data-flag="weekend" ${x.weekend ? 'checked' : ''}> 假日班（只在週六、日上課）</label></div>${offGrid()}`, subjects: () => '',
      rooms: () => `<div class="row">${field('type', '類型（例如電腦教室，選填）')}${field('seats', '座位數（人）', 'number', 'step="1"')}${field('cap', '同時容納班數', 'number', 'step="1" required')}</div>${chips('only', '限用班級（不勾選代表不限制）', 'class')}${chips('backups', '已滿時依序改用的教室', 'room', x.code)}${x.backups.length > 1 ? `<p class="muted">改用順序：${h(names('room', x.backups))}（依勾選先後）</p>` : ''}${offGrid()}`,
      exceptions: () => `<p class="muted">同一節的每一堂課都符合下列條件時，可超過容納班數而不算衝堂。</p>${sel('room', '教室', S.d.rooms, '所有教室')}${chips('classes', '班級（不勾選代表全部）', 'class')}${chips('subjects', '科目（不勾選代表全部）', 'subject')}<div class="row">${field('max', '最多班數（留白不限）', 'number')}${field('note', '說明')}</div>`,
      courses: () => `${chips('classes', '班級（複選就會開合班）', 'class')}<div class="f"><label for="f-elective">課程類別</label><select id="f-elective" data-elective><option value="">一般課程</option>${[...new Set([...'ABCDEFGH', TT.group(x)])].filter(Boolean).map(g => `<option value="${h(g)}" ${g === TT.group(x) ? 'selected' : ''}>年級共同選修（選${h(g)}）</option>`).join('')}</select></div>${sel('subject', '科目', S.d.subjects, '請選擇')}${suggestions()}${chips('teachers', '老師（勾選多位代表共同授課）', 'teacher')}${x.teachers.length > 1 ? `<div class="f"><label for="f-mode">共同授課的鐘點算法</label><select id="f-mode" data-f="mode">${MODES.map(m => `<option ${m === x.mode ? 'selected' : ''}>${m}</option>`).join('')}</select></div>${x.mode === '自訂' ? `<div class="row">${x.teachers.map(t => `<div class="f"><label for="sh-${h(t)}">${h(name('teacher', t))} 計幾節</label><input id="sh-${h(t)}" type="number" min="0" step="any" data-share="${h(t)}" value="${h(x.shares[t] ?? x.hours)}"></div>`).join('')}</div>` : ''}` : ''}<div class="row">${field('hours', '每週節數', 'number', 'step="1"')}<div class="f"><label for="f-split">連堂分配（留白為全部單堂）</label><input id="f-split" data-split value="${h(form.splitText)}" placeholder="例如 2+1+1"></div></div>${sel('room', '教室', S.d.rooms.map(r => ({ code: r.code, name: `${r.name}${r.type || r.seats ? `（${[r.type, r.seats && r.seats + ' 人'].filter(Boolean).join('，')}）` : ''}` })), '原班教室（不指定）')}<div id="hints">${courseHints()}</div>`
    }[key]();
    dlg.innerHTML = `<form><div class="dh"><h2 style="margin:0">${i < 0 ? '新增' : '編輯'}${TITLES[key]}</h2></div><div class="db">${code}${body}<div id="err" role="alert"></div></div><div class="df">${i >= 0 ? '<button type="button" class="del" data-a="remove">刪除</button>' : ''}<button type="button" data-a="cancel">取消</button><button class="main">儲存</button></div></form>`;
    dlg.scrollTop = y; dlg.querySelectorAll('[data-keep]').forEach(e => e.scrollTop = keep[e.dataset.keep] || 0); if (active) document.getElementById(active)?.focus();
  }
  function saveForm() {
    const { key, i, x, off, cuts } = form, d = S.d, kind = KIND_OF[key], err = t => { $('#err').innerHTML = `<p class="note bad">${h(t)}</p>`; $('#err').scrollIntoView({ block: 'nearest' }); };
    if (key !== 'exceptions') { x.code = x.code.trim(); if (!x.code || /[、,，;；=＝:：\n]/.test(x.code)) return err('代碼不可空白，也不可包含頓號、逗號、分號、冒號或等號。'); if (i < 0 && d[key].some(o => o.code === x.code)) return err('這個代碼已經有人用了。'); }
    if (kind && !x.name.trim()) return err('請填寫名稱。');
    if (key === 'rooms') { x.cap = Math.round(x.cap ?? 0); if (x.cap < 1) return err('同時容納班數至少要 1 班。'); x.type = x.type.trim(); if (x.seats !== null) x.seats = Math.max(0, Math.round(x.seats)); }
    if (key === 'courses') { courseHints(); if (!x.classes.length) return err('請至少選一個班級。'); if (!x.subject) return err('請選擇科目。'); { const w = TT.wantRoom(d, x); if (w.fixed && x.room !== w.room) return err(`${w.teacher.name} 固定使用「${name('room', w.room)}」，不能改用其他教室。`); } { const r = TT.find(d, 'room', x.room); if (r && !TT.roomAllows(r, x)) return err(`教室「${r.name}」限${names('class', r.only)}使用，請改選其他教室。`); } if (!x.hours) return err('每週節數至少要 1 節。'); { const was = new Map(TT.hours(d).map(t => [t.code, t.actual])), no = x.teachers.map(t => form.hours.get(t)).find(t => ['不可超鐘點', '超鐘點過多'].includes(t?.status) && t.actual > was.get(t.code)); if (no?.status === '超鐘點過多') return err(`${no.name} 超鐘點過多：平日超 ${no.overDay} 節（上限 ${d.settings.overDay}）、假日超 ${no.overEnd} 節（上限 ${d.settings.overEnd}）。`); if (no) return err(`${no.name}：${no.noOver}。${no.part ? `每週上限 ${no.cap}` : `應授 ${no.due}`} 節，加上這筆會變成 ${no.actual} 節。`); } if (Math.max(...x.split) > d.settings.periods) return err('連堂節數超過每天節數。'); { const m = d.settings.maxRun; if (m && x.teachers.length && !d.settings.crossLunch && Math.max(...x.split) > m) return err(`連堂最多 ${m} 節（老師連續上限），請拆成較短的段落，例如 ${m}+${Math.max(...x.split) - m}。`); } x.shares = x.mode === '自訂' && x.teachers.length > 1 ? Object.fromEntries(x.teachers.map(t => [t, x.shares[t] ?? x.hours])) : {}; }
    if (key === 'exceptions' && !x.classes.length && !x.subjects.length) return err('請至少指定班級或科目。若教室本來就能容納更多班，請直接調高「同時容納班數」。');
    if (key === 'classes' && x.weekend && !TT.isSplit(d)) return err('請先到「設定」建立假日節次，才能設定假日班。');
    if (key === 'classes' && TT.isSplit(d)) for (const k of [...off.keys()]) if ((+k.split('/')[0] > 5) !== !!x.weekend) off.delete(k);
    if (key === 'teachers' && !x.room) x.fixed = false;
    if (key === 'teachers' && x.type === '兼任') { x.homeroom = []; x.base = x.outside = null; form.office.clear(); } const duty = form.office, hist = form.hist;
    dlg.close(); S.sel = null;
    change(d => {
      if (i >= 0) d[key][i] = x; else d[key].push(x);
      if (['teachers', 'classes', 'rooms'].includes(key)) d.blocked = [...d.blocked.filter(b => b.kind !== kind || b.code !== x.code), ...[...off].map(([k, reason]) => ({ kind, code: x.code, day: +k.split('/')[0], period: +k.split('/')[1], reason })).sort((a, b) => a.day - b.day || a.period - b.period)];
      if (key === 'teachers') { d.office = [...d.office.filter(o => o.teacher !== x.code), ...[...duty].map(([k, o]) => ({ teacher: x.code, day: +k.split('/')[0], period: +k.split('/')[1], ...o })).sort((a, b) => a.day - b.day || a.period - b.period)]; d.history = [...d.history.filter(r => r.teacher !== x.code), ...hist.filter(r => r.subject).map(r => ({ ...r, teacher: x.code }))]; }
      if (key === 'teachers') d.reductions = [...d.reductions.filter(r => r.teacher !== x.code), ...cuts.filter(r => r.hours || r.reason).map(r => ({ teacher: x.code, reason: r.reason, hours: r.hours }))];
    });
  }
  /** 疊在目前畫面上的確認視窗；取消後，原本填到一半的表單仍保留。預設按鈕是「取消」。 */
  function ask(title, text, ok = '刪除') {
    const box = $('#ask'); box.returnValue = '';
    box.innerHTML = `<form method="dialog"><div class="dh"><h2 style="margin:0">${h(title)}</h2></div><div class="db"><p>${h(text)}</p></div><div class="df"><button value="">${ok ? '取消' : '關閉'}</button>${ok ? `<button class="danger" value="ok">${h(ok)}</button>` : ''}</div></form>`;
    return new Promise(done => { box.addEventListener('close', () => done(box.returnValue === 'ok'), { once: true }); box.showModal(); });
  }
  /** 還在使用中的資料不能刪除，回傳原因；可以刪除時回傳空字串。 */
  function inUse(key, x) {
    const d = S.d, kind = KIND_OF[key];
    const used = d.courses.filter(c => kind === 'subject' ? c.subject === x.code : kind === 'room' ? c.room === x.code : kind && c[key].includes(x.code)).map(c => c.code);
    const other = kind === 'room' && (d.rooms.some(r => r.backups.includes(x.code)) || d.teachers.some(t => t.room === x.code) || d.lessons.some(l => l.room === x.code)) || kind === 'class' && d.rooms.some(r => r.only.includes(x.code)) || d.exceptions.some(e => kind === 'room' ? e.room === x.code : kind && e[key]?.includes?.(x.code));
    return used.length ? `還有 ${used.length} 筆配課在使用（${used.slice(0, 6).join('、')}），請先修改那些配課。` : other ? '還有課表、老師指定教室、備用教室、教室限用班級或共用例外在使用，請先修改。' : '';
  }
  /** 所有資料的刪除都走這裡：先檢查，再確認，最後才刪。 */
  async function askRemove(key, i) {
    const x = S.d[key][i], kind = KIND_OF[key], why = inUse(key, x), label = key === 'exceptions' ? '這筆共用例外' : `「${key === 'courses' ? `${x.code} ${title(x)}` : x.name || x.code}」`;
    if (why) return void await ask(`無法刪除${TITLES[key]}`, `${label}${why}`, '');
    const also = { teachers: '不可排課時段、減授、輔導時間和歷年課程會一起刪除。', classes: '不可排課時段會一起刪除。', rooms: '不可用時段會一起刪除。', courses: '已排進課表的課會一起移除。' }[key] || '';
    if (!await ask(`刪除${TITLES[key]}`, `確定要刪除${label}嗎？${also}`)) return;
    if (dlg.open) dlg.close(); S.sel = null;
    change(d => { d[key].splice(i, 1); if (kind) d.blocked = d.blocked.filter(b => b.kind !== kind || b.code !== x.code); if (kind === 'teacher') for (const k of ['reductions', 'office', 'history']) d[k] = d[k].filter(r => r.teacher !== x.code); if (kind === 'class') for (const t of d.teachers) t.homeroom = t.homeroom.filter(c => c !== x.code); if (key === 'courses') d.lessons = d.lessons.filter(l => l.course !== x.code); }); toast('已刪除，可按「復原」還原。');
  }
  /** 縮小星期或節次範圍時，若會移除已排的課或不可排時段，先問過使用者。 */
  async function changeRange(fn) {
    const t = structuredClone(S.d); fn(t); const n = t.blocked.length + t.office.length, out = TT.trim(t), off = n - t.blocked.length - t.office.length;
    if ((out || off) && !await ask('縮小課表範圍', `會有${[out && ` ${out} 段已排的課移回未排`, off && ` ${off} 個不可排或輔導時段被刪除`].filter(Boolean).join('，')}。要繼續嗎？`, '繼續')) return render();
    change(d => { fn(d); TT.trim(d); }); render();
  }
  const box = (t, body, foot) => { form = null; dlg.innerHTML = `<div class="dh"><h2 style="margin:0">${t}</h2></div><div class="db">${body}</div><div class="df">${foot}</div>`; if (!dlg.open) dlg.showModal(); };
  const showWarnings = () => box('課表內容有需要留意的地方', S.warnings.slice(0, 12).map(w => `<p>${h(w)}</p>`).join('') + (S.warnings.length > 12 ? `<p>另有 ${S.warnings.length - 12} 項，請看「檢查」頁。</p>` : ''), '<button class="main" data-a="cancel">知道了</button>');
  const conflict = () => box('這份課表在另一個視窗被修改過', '<p>請選擇要保留哪一份。</p>', '<button data-a="download">先匯出目前畫面的版本</button><button data-a="reloadforce">改用已儲存的內容</button><button class="main" data-a="overwrite">用目前畫面覆蓋</button>');

  /* ---------- 名單匯入 ---------- */
  let imp = null;
  function parseText(text) {
    const sep = text.includes('\t') ? '\t' : ',', rows = [[]]; let cell = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) { if (c === '"' && text[i + 1] === '"') { cell += c; i++; } else if (c === '"') quoted = false; else cell += c; }
      else if (c === '"' && cell === '') quoted = true;
      else if (c === sep) { rows.at(-1).push(cell); cell = ''; }
      else if (c === '\n') { rows.at(-1).push(cell); rows.push([]); cell = ''; }
      else if (c !== '\r') cell += c;
    }
    rows.at(-1).push(cell); return rows;
  }
  /** 猜測標題列與欄位；使用者可在預覽中改正。 */
  function setRows(rows) {
    rows = rows.map((r, i) => r.map(v => I18N.back(v, !i)));
    imp.rows = rows.map(r => Array.from(r, v => String(v ?? '').trim())).filter(r => r.some(Boolean)); imp.width = Math.max(0, ...imp.rows.map(r => r.length));
    if (imp.key === 'history') {
      const first = imp.rows[0] || [], at = re => first.findIndex(v => re.test(v)); imp.teacher = at(/老師|教師|姓名|授課者/); imp.name = at(/科目|課程|課名/); imp.header = imp.teacher >= 0 || imp.name >= 0;
      if (imp.header) { imp.year = at(/學年/); imp.term = first.findIndex((v, i) => i !== imp.year && /學期/.test(v)); if (imp.year < 0) { imp.year = imp.term; imp.term = -1; } imp.teacher = Math.max(0, imp.teacher); if (imp.name < 0) imp.name = imp.teacher ? 0 : 1; } else { imp.teacher = 0; imp.name = 1; imp.year = imp.width > 2 ? 2 : -1; imp.term = imp.width > 3 ? 3 : -1; }
      return;
    }
    const first = imp.rows[0] || [], label = TITLES[imp.key], code = first.findIndex(v => /代碼|代號|編號|^code$|^id$/i.test(v)), nm = first.findIndex((v, i) => i !== code && (/名稱|姓名|班名|^name$/i.test(v) || [label, label + '別', '教師'].includes(v)));
    imp.header = code >= 0 || nm >= 0; const col = re => imp.header && imp.key === 'teachers' ? first.findIndex((v, i) => i !== code && i !== nm && re.test(v)) : -1;
    imp.rank = col(/職級|職稱|職等/); imp.type = col(/聘任|聘別|專兼任|編制|身分/); if (imp.type < 0) imp.type = imp.rank; imp.review = col(/評鑑/); imp.outside = col(/校外/); const used = Array.from({ length: imp.width }, (_, i) => i).filter(i => imp.rows.some(r => r[i]));
    imp.code = imp.header ? code : used.length > 1 ? used[0] : -1; imp.name = nm >= 0 ? nm : used.find(i => i !== imp.code) ?? imp.code;
  }
  /** 歷年課程：一列可有多位老師；「113-1」「1131」這種合併寫法會拆成學年度和學期。 */
  function planHistory() {
    const d = S.d, seen = new Set(d.history.map(r => [r.teacher, r.subject, r.year, r.term].join('|'))), out = { add: [], update: [], skip: 0, bad: [], missing: new Set() };
    const who = v => { const m = d.teachers.filter(t => t.code === v || t.name === v); return m.length === 1 ? m[0].code : ''; };
    for (const r of imp.rows.slice(imp.header ? 1 : 0)) {
      const subject = r[imp.name] || '', ts = TT.list((r[imp.teacher] || '').replace(/[/／]/g, '、')); if (!subject || !ts.length) { out.skip++; continue; }
      let year = imp.year >= 0 ? r[imp.year] || '' : '', term = imp.term >= 0 ? r[imp.term] || '' : ''; const two = !term && (/^(\d{2,3})\s*(?:學年度?)?\s*[-－/.第]?\s*([12一二上下])\s*(?:學期)?$/.exec(/^\d{2,3}$/.test(year) ? '' : year)); if (two) [, year, term] = two;
      year = year.replace(/\D/g, ''); term = /[1一上]/.test(term) ? '1' : /[2二下]/.test(term) ? '2' : term;
      for (const t of ts) { const code = who(t) || who(t.replace(/(老師|助理教授|副教授|教授|講師)$/, '')); if (!code) { out.missing.add(t); continue; } const k = [code, subject, year, term].join('|'); if (seen.has(k)) { out.skip++; continue; } seen.add(k); out.add.push({ teacher: code, subject, year, term }); }
    }
    return out;
  }
  function plan() {
    if (imp.key === 'history') return planHistory();
    const list = S.d[imp.key], byCode = new Map(list.map(x => [x.code, x])), known = new Set(list.map(x => x.name)), seen = new Set(), out = { add: [], update: [], skip: 0, bad: [] };
    for (const r of imp.rows.slice(imp.header ? 1 : 0)) {
      const code = imp.code >= 0 ? r[imp.code] || '' : '', name = r[imp.name] || code; if (!name) { out.skip++; continue; }
      if (/[、,，;；=＝:：\n]/.test(code)) { out.bad.push(code); continue; }
      const extra = {}; for (const [k, f] of [['type', TT.parseType], ['rank', TT.parseRank], ['review', TT.parseReview], ['outside', v => v !== '' && Number.isFinite(+v) ? Math.max(0, +v) : '']]) { const v = imp[k] >= 0 ? f(r[imp[k]] || '') : ''; if (v !== '') extra[k] = v; } if (extra.rank === '講師') extra.type = '兼任';
      if (imp.key === 'classes' && r.some(v => v.includes('假日'))) extra.weekend = true;
      const same = x => Object.entries(extra).every(([k, v]) => x[k] === v), item = { code, name, extra };
      if (extra.weekend && !TT.isSplit(S.d)) delete extra.weekend;
      const id = code ? 'c' + code : 'n' + name; if (seen.has(id)) { out.skip++; continue; } seen.add(id);
      if (code && byCode.has(code)) byCode.get(code).name === name && same(byCode.get(code)) ? out.skip++ : out.update.push(item);
      else if (!code && known.has(name)) { const m = list.filter(x => x.name === name); m.length === 1 && !same(m[0]) ? out.update.push({ ...item, code: m[0].code }) : out.skip++; } else out.add.push(item);
    }
    return out;
  }
  function drawImport(keepText) {
    const label = TITLES[imp.key], pos = $('#imp-text')?.selectionStart;
    const cols = (k, t, none) => `<label>${t} <select data-imp="${k}">${none ? `<option value="-1">${none}</option>` : ''}${Array.from({ length: imp.width }, (_, i) => `<option value="${i}" ${imp[k] === i ? 'selected' : ''}>第 ${i + 1} 欄${imp.header && imp.rows[0][i] ? '：' + h(imp.rows[0][i]) : ''}</option>`).join('')}</select></label>`;
    let view = ''; if (imp.rows.length) { const p = plan(), all = [...p.add.map(x => ['新增', x]), ...p.update.map(x => ['更新', x])]; view = `<div class="row" style="align-items:center;margin-bottom:.6rem">${imp.sheets ? `<label>工作表 <select data-imp="sheet">${imp.sheets.map((s, i) => `<option value="${i}" ${i === imp.sheet ? 'selected' : ''}>${h(s.name)}</option>`).join('')}</select></label>` : ''}${imp.key === 'history' ? cols('teacher', '老師欄') + cols('name', '科目欄') + cols('year', '學年度欄', '不匯入') + cols('term', '學期欄', '不匯入') : cols('code', '代碼欄', '沒有，自動編號') + cols('name', '名稱欄')}${imp.key === 'teachers' ? cols('type', '聘任別欄', '不匯入') + cols('rank', '職級欄', '不匯入') + cols('review', '評鑑欄', '不匯入') + cols('outside', '校外兼課欄', '不匯入') : ''}<label><input type="checkbox" data-imp="header" ${imp.header ? 'checked' : ''}> 第一列是標題</label></div><p><b>新增 ${p.add.length} 筆，更新 ${p.update.length} 筆，略過 ${p.skip} 筆</b>（重複、空白或沒有變動）</p>${p.bad.length ? `<p class="note bad">代碼含有標點符號，不會匯入：${h(p.bad.slice(0, 5).join(' ／ '))}</p>` : ''}${p.missing?.size ? `<p class="note">名冊裡找不到這些老師，他們的課不會匯入：${h([...p.missing].slice(0, 10).join('、'))}${p.missing.size > 10 ? ` 等 ${p.missing.size} 位` : ''}</p>` : ''}${all.length ? `<div class="scroll" style="max-height:220px;overflow:auto"><table class="list"><thead><tr>${imp.key === 'history' ? '<th>老師</th><th>科目</th><th>學年度</th><th>學期</th></tr></thead><tbody>' + all.slice(0, 50).map(([, x]) => `<tr><td>${h(name('teacher', x.teacher))}</td><td>${h(x.subject)}</td><td>${h(x.year) || '－'}</td><td>${h(x.term) || '－'}</td></tr>`).join('') : `<th>動作</th><th>代碼</th><th>名稱</th>${imp.key === 'teachers' ? '<th>聘任與職級</th><th>評鑑</th><th>校外</th>' : ''}</tr></thead><tbody>${all.slice(0, 50).map(([a, x]) => `<tr><td>${a}</td><td>${h(x.code || '自動')}</td><td>${h(x.name)}${x.extra.weekend ? ' <span class="tag">假日班</span>' : ''}</td>${imp.key === 'teachers' ? `<td>${h((x.extra.type || '') + (x.extra.rank || '')) || '－'}</td><td>${h(x.extra.review) || '－'}</td><td>${h(x.extra.outside) || '－'}</td>` : ''}</tr>`).join('')}`}</tbody></table></div>${all.length > 50 ? `<p class="muted">僅預覽前 50 筆。</p>` : ''}` : ''}`; }
    const can = imp.rows.length && (p => p.add.length + p.update.length)(plan());
    if (keepText && $('#imp-view')) { $('#imp-view').innerHTML = view; $('#imp-ok').disabled = !can; return; }
    box(`匯入${label}`, `<p>選擇檔案，或從 Excel 複製後貼在下方。${imp.key === 'history' ? '需要老師姓名和科目兩欄；有學年度、學期更好。配課時會優先建議教過的老師。' : '只需要名稱一欄；有代碼可以一起匯入。'}${imp.key === 'teachers' ? '標題列有「聘任別」「職級」「評鑑」「校外兼課」時也會帶入。' : imp.key === 'classes' ? '同一列有「假日」字樣的會設為假日班。' : ''}</p><p><button data-a="impfile">選擇 Excel 或 CSV 檔</button> <span>${h(imp.file)}</span></p><div class="f"><label for="imp-text">或貼上名單（一行一筆）</label><textarea id="imp-text" data-imp="text" rows="5" style="width:100%;font:inherit" placeholder="${imp.key === 'classes' ? '一年甲班&#10;一年乙班' : ''}">${h(imp.text)}</textarea></div><div id="imp-view">${view}</div>`, `<button data-a="cancel">取消</button><button class="main" id="imp-ok" data-a="impok" ${can ? '' : 'disabled'}>匯入</button>`);
  }
  const pickSheet = i => { imp.sheet = i; setRows(imp.sheets[i].rows); };
  async function importFile(file) {
    const buf = await file.arrayBuffer(); imp.text = ''; imp.sheets = null;
    if (/\.xlsx$/i.test(file.name)) { const all = (await XLSXLite.read(buf)).filter(s => s.rows.some(r => r.length)); if (!all.length) throw new Error('這個 Excel 檔沒有內容。'); imp.sheets = all; pickSheet(Math.max(0, all.findIndex(s => s.name.includes(TITLES[imp.key])))); }
    else if (/\.(csv|txt)$/i.test(file.name)) { let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { t = new TextDecoder('big5').decode(buf); } setRows(parseText(t)); }
    else throw new Error('請選擇 .xlsx 或 .csv 檔。舊版 .xls 請先用 Excel 另存成 .xlsx。');
    imp.file = file.name; drawImport();
  }
  function applyImport() {
    const p = plan(), key = imp.key; dlg.close();
    if (key === 'history') { change(d => d.history.push(...p.add)); return toast(`已匯入 ${p.add.length} 筆歷年課程。`); }
    change(d => { for (const u of p.update) Object.assign(d[key].find(x => x.code === u.code), { name: u.name }, u.extra); const coded = p.add.filter(x => x.code), auto = p.add.filter(x => !x.code); for (const x of [...coded, ...auto]) d[key].push({ ...structuredClone(NEW[key]), code: x.code || TT.nextCode(d, key), name: x.name, ...x.extra }); });
    toast(`已匯入${TITLES[key]}：新增 ${p.add.length} 筆，更新 ${p.update.length} 筆。`);
  }
  dlg.addEventListener('input', ev => { const k = ev.target.dataset.imp; if (k !== 'text') return; imp.text = ev.target.value; imp.sheets = null; imp.file = ''; setRows(parseText(imp.text)); drawImport(true); });
  dlg.addEventListener('change', ev => { const t = ev.target, k = t.dataset.imp; if (!k || k === 'text') return; if (k === 'sheet') pickSheet(+t.value); else imp[k] = k === 'header' ? t.checked : +t.value; drawImport(true); });

  /* ---------- 過去授課資料夾 ---------- */
  const PAST = '過去授課', pastFile = n => /\.(pdf|xlsx|csv)$/i.test(n) && !/^[.~]/.test(n);
  async function* walk() { for (const f of await (await api('past')).json()) if (pastFile(f.name)) yield new File([await (await api('past' + q({ path: f.path }))).arrayBuffer()], f.name); }
  /** 一個檔案 → 「老師、科目、學年度、學期」的表格；看不懂時回傳 null。 */
  async function pastRows(file) {
    const buf = await file.arrayBuffer(), head = ['老師', '科目', '學年度', '學期'], tables = [];
    if (/\.pdf$/i.test(file.name)) { const r = await TTPdf.readTimetable(buf); return r && [[head, ...r.map(x => [x.teacher, x.subject, x.year, x.term])]]; }
    if (/\.csv$/i.test(file.name)) { let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { t = new TextDecoder('big5').decode(buf); } tables.push(parseText(t.replace(/^\ufeff/, ''))); }
    else {
      const sheets = await XLSXLite.read(buf);
      if (['老師', '配課', '科目'].every(n => sheets.some(s => s.name === n))) { // 以前學期的本系統資料檔
        const { data: d } = TT.fromSheets(sheets), rows = d.courses.flatMap(c => c.teachers.map(t => [TT.nameOf(d, 'teacher', t), TT.nameOf(d, 'subject', c.subject), d.settings.year, d.settings.mode || d.settings.term]));
        return [[head, ...rows, ...d.history.map(r => [TT.nameOf(d, 'teacher', r.teacher), r.subject, r.year, r.term])]];
      }
      tables.push(...sheets.map(s => s.rows));
    }
    const ok = tables.filter(t => t[0]?.some(v => /老師|教師|姓名/.test(v)) && t[0].some(v => /科目|課程|課名/.test(v))); return ok.length ? ok : null;
  }
  async function readPast(files) {
    const out = { files: 0, add: [], bad: [], missing: new Set() }, seen = new Set();
    for await (const f of files) {
      out.files++; let tables = null; try { tables = await pastRows(f); } catch (e) { console.warn(f.name, e); } if (!tables) { out.bad.push(f.name); continue; }
      for (const t of tables) { const keep = imp; imp = { key: 'history' }; try { setRows(t); const p = planHistory(); p.missing.forEach(x => out.missing.add(x)); for (const r of p.add) { const k = [r.teacher, r.subject, r.year, r.term].join('|'); if (!seen.has(k)) { seen.add(k); out.add.push(r); } } } finally { imp = keep; } }
    }
    if (out.add.length) change(d => d.history.push(...out.add)); return out;
  }
  /** 開檔時自動讀取；沒有檔案就直接略過，不打擾使用者。 */
  async function autoPast() { try { if (!S.d.teachers.length) return; const r = await readPast(walk()); if (r.add.length) toast(`已從「過去授課」讀入 ${r.add.length} 筆歷年課程。`); } catch (e) { console.warn(e); } }
  async function openPast() {
    const pick = MODE !== 'desktop' && await new Promise(ok => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = '.pdf,.xlsx,.csv'; i.onchange = () => ok([...i.files]); i.click(); }), r = await readPast(pick || walk()), some = (a, n) => h(a.slice(0, n).join('、')) + (a.length > n ? ` 等 ${a.length} 項` : '');
    box('過去授課', (r.files ? `<p>讀了 ${r.files} 個檔案，新增 <b>${r.add.length}</b> 筆歷年課程。</p><p class="muted">已讀過的內容不會重複加入。配課時會優先建議教過的老師。</p>` : '<p>「過去授課」資料夾裡還沒有檔案，不影響排課。</p><p class="muted">請按「開啟資料夾」，把以前的課表 PDF、Excel 或 CSV 放進去，再按「重新讀取」。</p>') + (r.missing.size ? `<p class="note">名冊裡找不到這些老師，已略過：${some([...r.missing], 10)}</p>` : '') + (r.bad.length ? `<p class="note">這些檔案看不出老師和科目，已略過：${some(r.bad, 8)}</p>` : ''), (MODE === 'desktop' ? '<button data-a="folder" data-v="past">開啟資料夾</button><button data-a="past">重新讀取</button>' : '<button data-a="past">再選檔案</button>') + '<button class="main" data-a="cancel">完成</button>');
  }

  /* ---------- 自動排課 ---------- */
  let stop = false, running = false;
  function autoDialog() {
    const errs = S.issues.filter(i => i.level === 'error' && ['資料', '容量'].includes(i.group));
    box('自動排課', `${errs.length ? `<div class="note bad"><b>有 ${errs.length} 項資料問題，可能排不完：</b>${errs.slice(0, 5).map(e => `<p>${h(e.text)}</p>`).join('')}</div>` : ''}<div class="f"><label><input type="radio" name="mode" value="all" checked> 重新排全部課程（保留已鎖定的課）</label></div><div class="f"><label><input type="radio" name="mode" value="fill"> 只補未排的課，現有課表不動</label></div><div class="f"><label for="secs">最長計算時間</label><select id="secs"><option value="15">15 秒</option><option value="40" selected>40 秒</option><option value="120">2 分鐘</option></select></div><div class="f"><label><input type="checkbox" id="withoffice" checked> 排完後自動補足輔導時間與到校天數</label></div><p class="muted">排完後可按「復原」回到原本的課表。</p>`, '<button data-a="cancel">取消</button><button class="main" data-a="run">開始排課</button>');
  }
  async function runAuto() {
    const mode = $('input[name=mode]:checked', dlg).value, seconds = +$('#secs').value, duty = $('#withoffice').checked; stop = false; running = true;
    box('正在排課', '<p id="pt">準備中…</p><progress id="pb" max="1" value="0"></progress>', '<button data-a="stop">停止，使用目前最佳結果</button>');
    try {
      const r = await TTSolve(S.d, { mode, seconds, stopped: () => stop, onProgress: p => { if ($('#pt')) { $('#pt').textContent = `${p.phase}：還有 ${p.left} 段未排（共 ${p.total} 段），已計算 ${Math.round(p.elapsed)} 秒`; $('#pb').value = p.total ? 1 - p.left / p.total : 1; } } });
      running = false; dlg.close(); S.sel = null; change(d => { d.lessons = r.lessons; if (duty) TT.fillOffice(d); }); toast(r.left ? `還有 ${r.left} 段排不進去，請看「檢查」頁的原因，或放寬限制後再排一次。` : '全部課程都排好了。');
    } catch (e) { running = false; console.error(e); box('排課沒有完成', `<p>${h(e.message)}</p><p>原本的課表沒有變動。</p>`, '<button class="main" data-a="cancel">關閉</button>'); }
  }

  /* ---------- 事件 ---------- */
  async function reload() { if (dlg.open) dlg.close(); const n = S.fileName; dropDraft(); await openName(n); toast('已讀入最新內容。'); }
  const ACT = {
    helpall: () => { const a = [...app.querySelectorAll('.helps details')], v = a.some(x => !x.open); a.forEach(x => x.open = v); app.querySelector('[data-a=helpall]').textContent = v ? '全部收合' : '全部展開'; },
    helpbox: () => box('功能說明', helpHtml(TT.empty().settings, false), '<button class="main" data-a="cancel">關閉</button>'),
    page: e => { S.page = e.v; S.sel = null; S.swap = false; S.q = ''; render(); scrollTo(0, 0); },
    restore: restoreDraft, async discard() { if (await ask('捨棄未存的修改', '確定要捨棄上次未存的修改嗎？捨棄後無法復原。', '捨棄')) { localStorage.removeItem(DRAFT); render(); } },
    new() { askName('建立新的課表', freeName('我的課表'), async n => { const data = TT.preset(TT.empty()), s = await createName(n, data); dlg.close(); S.page = 'settings'; adopt({ data, warnings: [] }, n, s); }); },
    save: () => save(), download, cmd() { if (!S.d || dlg.open) return; cmdAt = 0; const c = $('#cmd'); c.innerHTML = '<input id="cmd-q" placeholder="搜尋老師、班級、教室、課程或功能" aria-label="搜尋" autocomplete="off"><div id="cmd-l" role="listbox"></div>'; c.showModal(); drawCmd(); },
    /** 只有按下按鈕才連網，向 GitHub 查詢最新發布的版本。 */
    async update() {
      const now = `<p>目前版本：${VERSION}</p>`, note = '<p class="muted">檢查時只會連到 GitHub，不會傳出課表資料。</p>', show = (x, more = '') => { if ($('#upd')) box('檢查更新', `<div id="upd">${now}${x}${note}</div>`, `<button data-a="cancel">關閉</button>${more}`); };
      box('檢查更新', `<div id="upd">${now}<p>正在檢查…</p></div>`, '<button data-a="cancel">關閉</button>');
      try {
        const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) });
        if (r.status === 404) return show('<p>還沒有發布任何版本。</p>'); if (!r.ok) throw new Error(r.status);
        const x = await r.json(), v = String(x.tag_name).replace(/^v/i, ''), num = s => s.split(/[.-]/).map(n => parseInt(n, 10) || 0), [a, b] = [num(v), num(VERSION)], i = [0, 1, 2].find(i => (a[i] || 0) !== (b[i] || 0));
        if (i === undefined || (a[i] || 0) < (b[i] || 0)) return show('<p>已經是最新版本。</p>');
        show(`<p><b>有新版本：${h(v)}</b></p>${x.body ? `<p>更新內容</p><pre class="notes">${h(x.body.slice(0, 4000))}</pre>` : ''}`, `<a class="btn" href="https://github.com/${REPO}/releases/latest" target="_blank" rel="noopener noreferrer">前往下載</a>`);
      } catch (e) { console.warn(e); show('<p class="note">無法連上 GitHub，請確認網路後再試一次。</p>'); }
    },
    side() { localStorage.setItem(SLIM, slim() ? '0' : '1'); render(); $('.sidebtn').focus(); },
    dark() { localStorage.setItem(DARK, isDark() ? '0' : '1'); render(); }, folder: e => api('reveal' + q({ what: e.v }), { method: 'POST' }),
    async nameok() { const n = $('#nf-name').value.trim(); if (!n) throw new Error('請輸入課表名稱。'); await naming(n); }, openfile: e => openName(files[e.i].name),
    importfile: async () => { const f = await pickInput('.xlsx,.json'); if (!f) return; const r = /\.json$/i.test(f.name) ? await normal(JSON.parse(await f.text())) : TT.fromSheets(await XLSXLite.read(await f.arrayBuffer())); askName('匯入課表檔', freeName(f.name.replace(/\.[^.]+$/, '')), async n => { const s = await createName(n, r.data); dlg.close(); S.page = 'home'; adopt(r, n, s); }); },
    copyfile(e) { const from = files[e.i].name; askName('複製課表', freeName(from + ' 複本'), async n => { await createName(n, await (await api('file' + q({ name: from }))).json()); dlg.close(); render(); }); },
    renamefile(e) { const from = files[e.i].name; askName('更改課表名稱', from, async n => { if (n !== from) await api('rename' + q({ from, to: n }), { method: 'POST' }); const t = draft(); if (t?.fileName === from) localStorage.setItem(DRAFT, JSON.stringify({ ...t, fileName: n })); dlg.close(); render(); }); },
    async delfile(e) { const n = files[e.i].name; if (!await ask('刪除課表', `${MODE === 'html' ? `確定要刪除「${n}」嗎？刪除後無法復原。` : `確定要刪除「${n}」嗎？刪除後會移到資料夾的「備份／已刪除」。`}`)) return; await api('file' + q({ name: n }), { method: 'DELETE' }); if (draft()?.fileName === n) localStorage.removeItem(DRAFT); render(); },
    overwrite: async () => { dlg.close(); await save(true); }, reloadforce: reload,
    async close() { if (S.dirty && S.handle) await save(); if (S.dirty) return toast('還有修改沒有保存，請先按「存檔」。'); S.d = null; render(); },
    undo() { if (S.undo.length) { S.d = JSON.parse(S.undo.pop()); S.sel = null; touched(); render(); } },
    import(e) { imp = { key: e.v, text: '', file: '', sheets: null, rows: [], width: 0, code: -1, name: 0, type: -1, rank: -1, review: -1, outside: -1, header: false }; drawImport(); },
    async impfile() { const f = await pickInput('.xlsx,.csv,.txt'); if (f) await importFile(f); }, impok: applyImport,
    async logo() { const f = await pickInput('image/*'); if (f) { const u = await readLogo(f); change(d => { d.logo = TT.logoParts(u); }); toast('已更換校徽，可按「復原」還原。'); } },
    async logoreset() { if (await ask('移除校徽', '列印的課表將不再顯示校徽。要繼續嗎？', '移除')) change(d => { d.logo = []; }); },
    color(e) { change(d => { d.settings.color = e.v; }); },
    async preset() { if (await ask('套用範本節次', '目前的節次名稱與時間會被範本取代。要繼續嗎？', '套用')) await changeRange(TT.preset); },
    gentime() {
      const min = v => { const [a, b] = v.split(':').map(Number); return a * 60 + b; }, fmt = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'), len = Math.round(+$('#g-len').value), gap = Math.max(0, Math.round(+$('#g-gap').value)), noon = $('#g-noon').value; if (!$('#g-start').value || !(len > 0)) return toast('請填寫第一節開始時間和每節分鐘數。');
      const { periods, lunchAfter } = S.d.settings, out = []; let t = min($('#g-start').value);
      for (let n = 1; n <= periods; n++) { if (noon && lunchAfter && n === lunchAfter + 1) { if (min(noon) < t - gap) return toast('午休後的開始時間早於上午最後一節的結束時間。'); t = min(noon); } if (t + len >= 1440) return toast(`到順序 ${n} 就超過午夜了，請減少節數或縮短時間。`); out.push([fmt(t), fmt(t + len)]); t += len + gap; }
      change(d => d.periods.forEach(p => { if (out[p.no - 1]) [p.start, p.end] = out[p.no - 1]; })); toast('已產生每節時間。');
    },
    quickclass() {
      const program = $('#qc-kind').value, name = program + $('#qc-name').value.trim(); S.program = program;
      if (S.d.classes.some(c => c.name === name)) return toast(`已經有「${name}」了，請輸入不同的年級或班別。`);
      change(d => d.classes.push({ ...NEW.classes, code: TT.nextCode(d, 'classes'), name })); toast(`已新增「${name}」。`); $('#qc-name').focus();
    },
    sugg(e) { const a = form.x.teachers, n = a.indexOf(e.v); if (n < 0) a.push(e.v); else a.splice(n, 1); applyRoom(); drawForm(); },
    office() {
      let r; change(d => { r = TT.fillOffice(d); }); render(); if (!TT.office(S.d).some(o => o.need)) return toast('目前沒有需要輔導時間的專任或專案老師。');
      toast(`${r.added ? `已安排 ${r.added} 節輔導時間，可按「復原」還原。` : '輔導時間都已安排，沒有需要補的。'}${r.short.length ? `${r.short.slice(0, 5).join('、')}${r.short.length > 5 ? ` 等 ${r.short.length} 位` : ''}空堂不足，請看「檢查」頁。` : ''}`);
    },
    allcan() { form.off.clear(); drawForm(); }, alloff() { for (let d = 1; d <= S.d.settings.days; d++) for (const p of TT.periodsOf(S.d, d)) { const k = `${d}/${p.no}`; if (cell(k) === null) form.off.set(k, form.reason); } drawForm(); },
    past: openPast,
    histadd() { form.hist.push({ teacher: form.x.code, subject: '', year: '', term: '' }); drawForm(); }, async histdel(e) { const r = form.hist[+e.v]; if (r.subject && !await ask('刪除歷年課程', `確定要刪除「${r.subject}」這筆歷年課程嗎？儲存後才會生效。`)) return; form.hist.splice(+e.v, 1); drawForm(); },
    addcourse(e) { openForm('courses', -1); form.x.teachers = [e.v]; applyRoom(); drawForm(); },
    day(e) { S.day[+e.i] = +e.v; render(); },
    edit: e => openForm(e.v, +e.i), cancel: () => dlg.close(), remove: () => askRemove(form.key, form.i), askremove: e => askRemove(e.v, +e.i),
    cutadd() { form.cuts.push({ reason: '', hours: null }); drawForm(); }, async cutdel(e) { const r = form.cuts[+e.v]; if ((r.reason || r.hours) && !await ask('刪除減鐘', `確定要刪除減鐘「${r.reason || '未填原因'}」${r.hours ?? 0} 節嗎？儲存後才會生效。`)) return; form.cuts.splice(+e.v, 1); drawForm(); },
    offday(e) { line(TT.periodsOf(S.d, +e.v).map(p => `${e.v}/${p.no}`)); }, offper(e) { line(e.i.split(',').map(d => `${d}/${e.v}`)); },
    auto: autoDialog, run: runAuto, stop: () => { stop = true; },
    goto(e) { S.page = 'table'; S.kind = e.v; S.code[e.v] = e.i; render(); scrollTo(0, 0); },
    step(e) { const l = listOf(S.kind), n = l.findIndex(x => x.code === S.code[S.kind]); if (l.length) S.code[S.kind] = l[(n + +e.v + l.length) % l.length].code; render(); },
    pick(e) { if (S.swap && S.sel !== e.v) return swapWith(e.v); S.sel = S.sel === e.v ? null : e.v; S.swap = false; render(); }, unsel() { S.sel = null; S.swap = false; render(); }, swap() { S.swap = !S.swap; render(); },
    place: e => place(S.sel, +e.d, +e.p),
    lock() { change(d => { const l = selLesson(d); l.locked = !l.locked; }); }, unplace() { const k = S.sel; S.sel = null; change(d => { d.lessons = d.lessons.filter(l => TT.keyOf(l.course, l.seg) !== k); }); },
    async print() {
      const g = S.d.settings, miss = [['school', '學校名稱'], ['dept', '系所名稱'], ['year', '學年度'], ['term', '學期']].filter(([k]) => !g[k] && !(k === 'term' && g.mode)).map(x => x[1]);
      if (miss.length && !await ask('標題資料還沒填完', `「設定」頁還沒填${miss.join('、')}，列印標題不會顯示這些內容。要直接列印嗎？`, '直接列印')) return;
      const B = new TT.Board(S.d);
      $('#printall').innerHTML = listOf(S.kind).flatMap(x => { const gs = groupsFor(S.kind, x.code), used = gs.filter(g => gs.length < 2 || g.days.some(d => g.periods.some(p => B[S.kind].get(x.code).occ[B.slot(d, p.no)].length))); return (used.length ? used : gs.slice(0, 1)).map(g => `<section class="sheet" style="--n:${g.periods.length}">${S.d.logo.length ? logo() : ''}<h2>${(TT.sheetTitle(S.d, S.kind, x) + (g.label === '假日' ? '（假日）' : '')).split('　').map(s => `<span>${h(s)}</span>`).join(' ')}</h2>${oneTable(S.kind, x.code, B, {}, g)}</section>`); }).join(''); window.print();
    }
  };
  const line = keys => { const use = keys.filter(k => !dutyBrush() || +k.split('/')[0] < 6), on = !use.every(isBrush); for (const k of use) if (!on || !isBrush(k)) setCell(k, on); drawForm(); };
  const CH = {
    kind(t) { S.kind = t.value; S.sel = null; S.swap = false; render(); }, who(t) { S.code[S.kind] = t.value; render(); },
    set(t) {
      const k = t.dataset.v, fn = d => {
        if (t.type === 'checkbox') d.settings[k] = t.checked; else if (t.type === 'number') d.settings[k] = Math.min(+t.max, Math.max(+t.min, Math.round(+t.value || 0))); else d.settings[k] = t.value.trim();
        TT.fillPeriods(d);
      };
      if (k === 'days' || k === 'periods') return changeRange(fn); change(fn); render();
    },
    wcount(t) {
      const n = Math.min(20, Math.max(0, Math.round(+t.value || 0))); if (!n && S.d.classes.some(c => c.weekend)) { toast('還有假日班，請先取消它們的假日設定。'); return render(); }
      return changeRange(d => { d.wperiods = Array.from({ length: n }, (_, i) => d.wperiods[i] || { no: i + 1, name: '', start: '', end: '' }); if (n) d.settings.days = 7; });
    },
    lang(t) { I18N.set(t.value); render(); },
    std(t) { change(d => { d.standards.find(x => x.type === t.dataset.v && x.rank === t.dataset.i).hours = t.value === '' ? null : Math.max(0, +t.value); }); },
    time(t) { change(d => { d[t.dataset.g].find(p => p.no === +t.dataset.i)[t.dataset.v] = t.value.trim(); }); },
    nth(t) { const v = nth(t.value); change(d => { d[t.dataset.g].find(p => p.no === +t.dataset.i).name = v ? `第${v}節` : ''; }); render(); },
    noon(t) { change(d => { const l = d[t.dataset.g], p = l.find(p => p.no === +t.dataset.i); p.name = t.checked ? TT.LUNCH : l.some(x => /^第[一二三四五六七八九]節$/.test(x.name)) && p.no < 10 ? `第${'一二三四五六七八九'[p.no - 1]}節` : ''; }); render(); if (t.checked) toast('這一節已設為午休，不會排課。'); },
    room(t) { const B = new TT.Board(S.d), b = B.byKey.get(S.sel), p = b.pos; if (!p) return; B.take(b); const why = [...B.fixed(b, p.day, p.start, t.value), ...B.clashes(b, p.day, p.start, t.value).text]; if (why.length) { toast('不能換到這間教室：' + why.slice(0, 2).join('；')); return render(); } change(d => { selLesson(d).room = t.value; }); }
  };
  document.addEventListener('click', async ev => {
    const t = ev.target.closest('[data-a]'); if (!t || t.disabled) return; ev.preventDefault();
    try { await ACT[t.dataset.a]({ ...t.dataset }); } catch (e) { if (e.name === 'AbortError') return; console.error(e); if ($('#nf-err')) { $('#nf-err').hidden = false; $('#nf-err').textContent = e.message; } else toast(e.message); }
  });
  document.addEventListener('change', ev => { const t = ev.target; if (t.dataset.c && t.dataset.c !== 'q') CH[t.dataset.c](t); });
  app.addEventListener('input', ev => { if (ev.target.dataset.c === 'q') { if (ev.isComposing) return; const p = ev.target.selectionStart; S.q = ev.target.value; render(); $('#q').setSelectionRange(p, p); } });
  app.addEventListener('compositionend', ev => { if (ev.target.dataset.c === 'q') { S.q = ev.target.value; render(); } });
  app.addEventListener('keydown', ev => { if (ev.target.id === 'qc-name' && ev.key === 'Enter' && !ev.isComposing) ACT.quickclass(); });
  dlg.addEventListener('submit', ev => { ev.preventDefault(); if (form) saveForm(); });
  dlg.addEventListener('cancel', ev => { if (running) ev.preventDefault(); });
  dlg.addEventListener('input', ev => {
    if (!form) return; const t = ev.target, D = t.dataset, n = () => t.value === '' ? null : Math.max(0, +t.value);
    if (D.reason !== undefined) form.reason = t.value;
    else if (D.brush !== undefined) { form.brush = t.value; drawForm(); }
    else if (D.hist) form.hist[+D.n][D.hist] = t.value.trim();
    else if (D.list) form.x[D.list] = TT.list(t.value);
    else if (D.cut) form.cuts[+D.n][D.cut] = D.cut === 'hours' ? n() : t.value;
    else if (D.share !== undefined) form.x.shares[D.share] = n() ?? 0;
    else if (D.flag) { form.x[D.flag] = t.checked; drawForm(); }
    else if (D.split !== undefined) form.splitText = t.value;
    else if ('elective' in D) { form.x.elective = t.value; if (t.value) form.x.classes = TT.sameGrade(S.d, form.x.classes); drawForm(); }
    else if (D.m) { const a = form.x[D.m]; if (t.checked) a.push(t.value); else a.splice(a.indexOf(t.value), 1); const grade = form.key === 'courses' && D.m === 'classes' && t.checked && form.x.elective; if (grade) form.x.classes = TT.sameGrade(S.d, a); if (grade || D.m !== 'classes' && form.key !== 'exceptions') { if (D.m === 'teachers') applyRoom(); drawForm(); $(`[data-m="${D.m}"][value="${CSS.escape(t.value)}"]`, dlg)?.focus({ preventScroll: true }); } }
    else if (D.f) { form.x[D.f] = t.type === 'number' ? n() : t.value; if (D.f === 'hours') { form.x.hours = Math.round(form.x.hours || 0); form.splitText = ''; $('#f-split').value = ''; } if (D.f === 'rank' && t.value === '講師') form.x.type = '兼任'; if (D.f === 'mode' || D.f === 'subject' || D.f === 'room' || D.redraw !== undefined) drawForm(); }
    if (form.key === 'courses' && $('#hints')) { $('#hints').innerHTML = courseHints(); if (D.split !== undefined) $('#f-hours').value = form.x.hours; }
  });
  // 不可排時段：滑鼠拖曳塗選，鍵盤則以 Enter／空白鍵切換。
  let paint = null;
  let touch = false; const has = isBrush, mark = b => { const k = b.dataset.off; setCell(k, paint); b.parentNode.className = cellClass(k); b.setAttribute('aria-pressed', cell(k) !== null); b.textContent = cellText(k); if ($('#of-n')) $('#of-n').textContent = officeNote(); };
  dlg.addEventListener('pointerdown', ev => { const b = ev.target.closest('[data-off]'); touch = ev.pointerType === 'touch'; if (!b || touch) return; paint = !has(b.dataset.off); mark(b); });
  dlg.addEventListener('click', ev => { const b = ev.target.closest('[data-off]'); if (b && touch) { paint = !has(b.dataset.off); mark(b); paint = null; } });
  dlg.addEventListener('pointermove', ev => { if (paint === null) return; const b = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-off]'); if (b && !b.disabled && has(b.dataset.off) !== paint) mark(b); });
  addEventListener('pointerup', () => { paint = null; }); addEventListener('pointercancel', () => { paint = null; });
  dlg.addEventListener('keydown', ev => { const b = ev.target.closest('[data-off]'); if (b && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); paint = !has(b.dataset.off); mark(b); paint = null; } });
  let drag = null;
  app.addEventListener('dragstart', ev => { const b = ev.target.closest('.les'); if (b) { drag = b.dataset.v; ev.dataTransfer.setData('text/plain', ''); ev.dataTransfer.effectAllowed = 'move'; } });
  app.addEventListener('dragover', ev => { if (drag && ev.target.closest('.tt td,#tray')) ev.preventDefault(); });
  app.addEventListener('drop', ev => { if (!drag) return; ev.preventDefault(); const k = drag, td = ev.target.closest('.tt td'); drag = null; if (td) place(k, +td.dataset.d, +td.dataset.p); else if (ev.target.closest('#tray')) { S.sel = k; ACT.unplace(); } });
  app.addEventListener('dragend', () => { drag = null; });
  /** 開啟網站時的校徽動畫：淡入並浮現名稱，約兩秒；點一下或按任意鍵可略過。 */
  function splash() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const k = look(), src = h(k.logo || LOGO), name = I18N.t('排課系統'), e = document.createElement('div'); e.id = 'splash'; e.setAttribute('aria-hidden', 'true');
    e.innerHTML = `<div class="sp"><div class="mark own"><img src="${src}" alt=""></div><i></i><b>${h(k.school || name)}</b>${k.school ? `<span>${name}</span>` : ''}</div>`;
    const end = () => { e.remove(); removeEventListener('keydown', end); }; e.addEventListener('click', end); addEventListener('keydown', end); e.addEventListener('animationend', ev => { if (ev.target === e) end(); }); setTimeout(end, 3000); document.body.append(e);
  }
  I18N.start(() => S.d ? [S.d.settings.school, S.d.settings.dept, S.fileName, ...['teachers', 'classes', 'subjects', 'rooms'].flatMap(k => S.d[k].flatMap(x => [x.name, x.code])), ...S.d.rooms.map(x => x.type), ...S.d.history.map(x => x.subject), ...S.d.teachers.flatMap(t => [...t.skills, ...t.wish])] : files.map(f => f.name));
  splash();
  /* 快速鍵與本機程式的連線 */
  const cmd = $('#cmd'); cmd.addEventListener('input', () => { cmdAt = 0; drawCmd(); }); cmd.addEventListener('click', ev => { const b = ev.target.closest('[data-n]'); if (b) runCmd(+b.dataset.n); else if (ev.target === cmd) cmd.close(); });
  cmd.addEventListener('keydown', ev => { if (ev.isComposing) return; const n = cmdList.length; if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); if (n) { cmdAt = (cmdAt + (ev.key === 'ArrowDown' ? 1 : n - 1)) % n; drawCmd(); } } else if (ev.key === 'Enter') { ev.preventDefault(); runCmd(cmdAt); } });
  dlg.addEventListener('keydown', ev => { if (ev.target.id === 'nf-name' && ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); $('[data-a=nameok]', dlg).click(); } });
  addEventListener('keydown', ev => {
    if (!(ev.ctrlKey || ev.metaKey) || ev.altKey || !S.d) return; const k = ev.key.toLowerCase(), typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName);
    if (k === 'k') { ev.preventDefault(); ACT.cmd(); } else if (k === 's') { ev.preventDefault(); save(); } else if (k === 'p') { ev.preventDefault(); if (S.page !== 'table') ACT.page({ v: 'table' }); ACT.print(); } else if (k === 'z' && !ev.shiftKey && !typing && !dlg.open) { ev.preventDefault(); ACT.undo(); }
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (!localStorage.getItem(DARK)) theme(S.d?.settings.color); });
  if (MODE === 'desktop') new EventSource('/api/alive'); // 視窗關閉後，本機程式會跟著結束
  /** 關閉視窗前由本機程式呼叫；'form' 代表編輯視窗還沒按儲存。 */
  const flush = async () => { if (dlg.open && $('#dlg #err')) return 'form'; leaving(); if (S.dirty) await save(); return S.dirty ? 'dirty' : 'ok'; };
  if (MODE === 'html') navigator.storage?.persist?.().catch(() => {});
  window.排課 = { importFile, readLogo, readPast, S, openName, save, flush, ACT }; render();
})();
