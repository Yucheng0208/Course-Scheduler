// 列出畫面用到的所有中文字串（{0} 代表會變動的內容）。用法：node --expose-internals tools/strings.cjs
const { internalBinding } = {}, fs = require('fs'), path = require('path'), acorn = require('internal/deps/acorn/acorn/dist/acorn');
const web = path.join(__dirname, '..', 'web'), out = new Map(), zh = /[\u4e00-\u9fff]/;
function add(s, f) {
  // \u0001 是變動內容。先取屬性，再依標籤切開文字。
  s.replace(/(?:placeholder|title|aria-label|alt|label)="([^"]*)"/g, (_, v) => seg(v, f)); for (const t of s.replace(/<[^>]*>/g, '\u0002').split('\u0002')) { const u = t.replace(/^[^<]*"\s*>/, ''); seg(/</.test(u) ? u.split('<')[0] : u, f); }
}
function seg(t, f) { t = t.replace(/&nbsp;/g, ' ').replace(/&#10;/g, '\n').replace(/\s+/g, ' ').trim(); let i = 0; t = t.replace(/\u0001/g, () => `{${i++}}`); if (zh.test(t.replace(/\{\d+\}/g, ''))) if (!out.has(t)) out.set(t, f); }
function walk(n, f) { if (!n || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach(x => walk(x, f)); if (n.type === 'Literal' && typeof n.value === 'string') add(n.value, f); else if (n.type === 'TemplateLiteral') add(n.quasis.map(q => q.value.cooked).join('\u0001'), f); for (const k in n) if (k !== 'type') walk(n[k], f); }
for (const f of ['core.js', 'solver.js', 'xlsx.js', 'pdf.js', 'help.js', 'app.js']) walk(acorn.parse(fs.readFileSync(path.join(web, f), 'utf8'), { ecmaVersion: 'latest' }), f);
for (const m of fs.readFileSync(path.join(web, '..', 'server.go'), 'utf8').matchAll(/httpErr\{\d+, (?:"([^"]*)"|`([^`]*)`)/g)) seg(m[1] || m[2], 'server.go');
module.exports = [...out]; if (require.main === module) for (const [k, f] of out) console.log(f.replace('.js', '') + '\t' + k.replace(/\n/g, '\\n'));
