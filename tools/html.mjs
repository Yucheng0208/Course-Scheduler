// 把 web/ 合成一個可以直接用瀏覽器開啟的 HTML。
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web'), read = f => fs.readFileSync(path.join(dir, f), 'utf8'), png = f => 'data:image/png;base64,' + fs.readFileSync(path.join(dir, f)).toString('base64');
fs.writeFileSync(process.argv[2], read('index.html').replace(/<link rel="stylesheet" href="([^"]+)">/, (_, f) => `<style>\n${read(f)}</style>`).replace(/(src|href)="([^"]+\.png)"/g, (_, a, f) => `${a}="${png(f)}"`).replace(/<script src="([^"]+)"><\/script>/g, (_, f) => { const s = read(f); if (/<\/script/i.test(s)) throw new Error(f); return `<script>\n${s}</script>\n`; }));
