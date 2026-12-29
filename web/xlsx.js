/* 最小化的 .xlsx 讀寫：不需要任何外部函式庫。 */
(function (root) {
  'use strict';
  const enc = new TextEncoder(), dec = new TextDecoder();
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };

  function zip(files) {
    const parts = [], central = []; let offset = 0;
    for (const [name, text] of files) {
      const n = enc.encode(name), d = enc.encode(text), crc = crc32(d);
      const head = (sig, extra) => {
        const b = new Uint8Array(sig === 0x04034b50 ? 30 : 46), v = new DataView(b.buffer);
        v.setUint32(0, sig, true); const o = sig === 0x04034b50 ? 4 : 6;
        if (o === 6) v.setUint16(4, 20, true);
        v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 4, 0, true);
        v.setUint16(o + 6, 0, true); v.setUint16(o + 8, 0x21, true);
        v.setUint32(o + 10, crc, true); v.setUint32(o + 14, d.length, true); v.setUint32(o + 18, d.length, true); v.setUint16(o + 22, n.length, true);
        if (extra !== undefined) v.setUint32(42, extra, true);
        return b;
      };
      parts.push(head(0x04034b50), n, d); central.push(head(0x02014b50, offset), n);
      offset += 30 + n.length + d.length;
    }
    const size = central.reduce((s, b) => s + b.length, 0), end = new Uint8Array(22), v = new DataView(end.buffer);
    v.setUint32(0, 0x06054b50, true); v.setUint16(8, files.length, true); v.setUint16(10, files.length, true);
    v.setUint32(12, size, true); v.setUint32(16, offset, true);
    const all = [...parts, ...central, end], out = new Uint8Array(all.reduce((s, b) => s + b.length, 0));
    let p = 0; for (const b of all) { out.set(b, p); p += b.length; } return out;
  }

  async function unzip(buffer) {
    const b = new Uint8Array(buffer), v = new DataView(b.buffer, b.byteOffset, b.byteLength), files = new Map();
    let e = b.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('這不是有效的 .xlsx 檔（可能是舊版 .xls 或有設定密碼）。');
    let p = v.getUint32(e + 16, true); const count = v.getUint16(e + 10, true);
    for (let i = 0; i < count; i++) {
      const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true);
      const name = dec.decode(b.subarray(p + 46, p + 46 + nl));
      p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
      if (!/\.(xml|rels)$/.test(name)) continue;
      const s = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = b.subarray(s, s + size);
      let data = raw;
      if (method === 8) data = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      else if (method !== 0) throw new Error('Excel 檔使用了不支援的壓縮方式。');
      files.set(name, dec.decode(data));
    }
    return files;
  }

  const xe = s => String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const xd = s => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, k) => k[0] === '#' ? String.fromCodePoint(/^#x/i.test(k) ? parseInt(k.slice(2), 16) : +k.slice(1)) : { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[k.toLowerCase()]);
  const attrs = s => { const o = {}; for (const m of s.matchAll(/([\w:]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) o[m[1]] = xd(m[2] ?? m[3]); return o; };
  const clean = s => s.replace(/<(\/?)x:/g, '<$1');
  const texts = s => [...s.replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => xd(m[1])).join('');
  const col = n => { let s = ''; for (n++; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
  const colNo = r => { let n = 0; for (const c of r.match(/^[A-Z]+/)[0]) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };

  /** 回傳 [{name, rows: [[值…]…]}] */
  async function read(buffer) {
    const z = await unzip(buffer), wb = clean(z.get('xl/workbook.xml') || ''), rel = clean(z.get('xl/_rels/workbook.xml.rels') || '');
    if (!wb) throw new Error('這不是有效的 Excel 活頁簿。');
    const targets = {}; for (const m of rel.matchAll(/<Relationship\s([^>]*)>/g)) { const a = attrs(m[1]); targets[a.Id] = a.Target; }
    const shared = [...clean(z.get('xl/sharedStrings.xml') || '').matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map(m => texts(m[1] || ''));
    const out = [];
    for (const m of wb.matchAll(/<sheet\s([^>]*)>/g)) {
      const a = attrs(m[1]), t = targets[a['r:id']]; if (!t) continue;
      const xml = clean(z.get(t[0] === '/' ? t.slice(1) : 'xl/' + t) || ''), rows = [];
      let rowNo = -1;
      for (const r of xml.matchAll(/<row(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
        const no = attrs(r[1] || '').r; rowNo = no ? +no - 1 : rowNo + 1;
        const cells = []; let c = -1;
        for (const q of (r[2] || '').matchAll(/<c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/c>)/g)) {
          const ca = attrs(q[1] || ''); c = ca.r ? colNo(ca.r) : c + 1; const body = q[2] || '';
          const raw = (body.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/) || [])[1];
          let val = '';
          if (ca.t === 'inlineStr') val = texts(body);
          else if (raw === undefined) val = '';
          else if (ca.t === 's') val = shared[+raw] ?? '';
          else if (ca.t === 'b') val = raw === '1' ? '是' : '否';
          else if (ca.t === 'str' || ca.t === 'e') val = xd(raw);
          else val = Number(raw);
          cells[c] = val;
        }
        rows[rowNo] = Array.from(cells, x => x ?? '');
      }
      out.push({ name: a.name, rows: Array.from(rows, r => r || []) });
    }
    return out;
  }

  const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', OD = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PK = 'http://schemas.openxmlformats.org/package/2006/', X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  function write(sheets) {
    const files = [
      ['[Content_Types].xml', `${X}<Types xmlns="${PK}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
      ['_rels/.rels', `${X}<Relationships xmlns="${PK}relationships"><Relationship Id="rId1" Type="${OD}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `${X}<workbook xmlns="${MAIN}" xmlns:r="${OD}"><sheets>${sheets.map((s, i) => `<sheet name="${xe(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', `${X}<Relationships xmlns="${PK}relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${OD}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${OD}/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', `${X}<styleSheet xmlns="${MAIN}"><fonts count="2"><font><sz val="12"/><name val="Microsoft JhengHei"/></font><font><b/><sz val="12"/><color rgb="FFFFFFFF"/><name val="Microsoft JhengHei"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F5C48"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs></styleSheet>`]
    ];
    sheets.forEach((s, i) => {
      const width = []; s.rows.forEach(r => r.forEach((v, c) => { const w = [...String(v ?? '')].reduce((n, ch) => n + (ch.charCodeAt(0) > 255 ? 2.2 : 1.1), 3); width[c] = Math.min(48, Math.max(width[c] || 9, w)); }));
      const body = s.rows.map((r, y) => `<row r="${y + 1}">${r.map((v, c) => {
        if (v === '' || v === null || v === undefined) return '';
        const ref = col(c) + (y + 1);
        return typeof v === 'number' && Number.isFinite(v) ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr" s="${y || s.plain ? 1 : 2}"><is><t xml:space="preserve">${xe(v)}</t></is></c>`;
      }).join('')}</row>`).join('');
      files.push([`xl/worksheets/sheet${i + 1}.xml`, `${X}<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0">${s.plain ? '' : '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>'}</sheetView></sheetViews>${width.length ? `<cols>${Array.from(width, (w, c) => `<col min="${c + 1}" max="${c + 1}" width="${(w || 9).toFixed(1)}" customWidth="1"/>`).join('')}</cols>` : ''}<sheetData>${body}</sheetData></worksheet>`]);
    });
    return zip(files);
  }
  root.XLSXLite = { read, write };
})(globalThis);
