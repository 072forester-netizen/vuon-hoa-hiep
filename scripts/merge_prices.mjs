// Gộp data/prices.json của máy này và của GitHub Pages (GitHub Actions cập nhật giá tiêu 3 lần/ngày).
// Mỗi dòng giá lấy bản có ngày mới hơn; chuỗi giá tiêu gộp theo ngày. Ghi kết quả vào cả hai tệp.
// Chạy: node scripts/merge_prices.mjs <tệp máy> <tệp pages>
import fs from 'node:fs';
const [a, b] = process.argv.slice(2);
const rd = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const L = rd(a), S = rd(b);
if (!L && !S) { console.error('không đọc được prices.json'); process.exit(1); }
const M = structuredClone(L || S);
if (L && S) {
  const sm = new Map(S.rows.map(r => [r.id, r]));
  M.rows = L.rows.map(r => { const o = sm.get(r.id); return o && o.date > r.date ? o : r; });
  for (const r of S.rows) if (!M.rows.some(x => x.id === r.id)) {
    const i = M.rows.findIndex(x => x.id.startsWith('tieu'));
    M.rows.splice(i < 0 ? M.rows.length : i + 1, 0, r);
  }
  const pm = new Map((L.pepper || []).map(x => [x[0], x[1]]));
  for (const [d, v] of S.pepper || []) if (!pm.has(d) || d === (S.pepper.at(-1) || [])[0]) pm.set(d, v);
  M.pepper = [...pm].sort((x, y) => x[0].localeCompare(y[0])).slice(-90);
  for (const k of ['pepper_src', 'pepper_note']) if (!M[k] && S[k]) M[k] = S[k];
}
const out = JSON.stringify(M, null, 1);
for (const f of [a, b]) if (!fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== out) fs.writeFileSync(f, out);
console.log('merged ' + M.rows.map(r => r.date).sort().at(-1));
