// Lấy giá tiêu xô từ giatieu.com/gia-tieu-hom-nay/ và ghi vào data/prices.json
// Chạy: node scripts/fetch_pepper.mjs   → in "changed" hoặc "unchanged"; lỗi thì exit 1, không ghi gì.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const URL_ = 'https://giatieu.com/gia-tieu-hom-nay/';
const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'prices.json');
const IDS = { 'Bà Rịa - Vũng Tàu': 'tieu', 'Gia Lai': 'tieu_gl', 'Đắk Lắk': 'tieu_dl', 'Bình Phước': 'tieu_bp', 'Đắk Nông': 'tieu_dn' };
const fmt = n => Math.abs(n).toLocaleString('vi-VN');
const chg = n => n > 0 ? '+' + fmt(n) : n < 0 ? '−' + fmt(n) : 'không đổi';

const res = await fetch(URL_, { headers: { 'User-Agent': 'Mozilla/5.0 (vuon-hoa-hiep data updater)' } });
if (!res.ok) { console.error('HTTP ' + res.status); process.exit(1); }
const html = await res.text();

const dm = html.match(/Giá tiêu hôm nay ngày\s*(\d{2})\/(\d{2})\/(\d{4})/);
if (!dm) { console.error('Không thấy ngày'); process.exit(1); }
const date = `${dm[3]}-${dm[2]}-${dm[1]}`;

const tb = html.match(/<table class="giatieu-table">[\s\S]*?<\/table>/);
if (!tb) { console.error('Không thấy bảng giá'); process.exit(1); }
const rows = [...tb[0].matchAll(/<tr><td>([^<]+)<\/td><td[^>]*>([\d.,]+)<\/td><td[^>]*data-price-change="(-?\d+)"/g)]
  .map(m => ({ where: m[1].trim(), price: +m[2].replace(/[.,]/g, ''), change: +m[3] }));
const br = rows.find(r => r.where === 'Bà Rịa - Vũng Tàu');
if (!br || rows.some(r => !(r.price >= 50000 && r.price <= 400000))) { console.error('Số liệu bất thường', JSON.stringify(rows)); process.exit(1); }

const P = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const before = JSON.stringify(P);

// bảng giá: 1 dòng mỗi vùng, dòng Bà Rịa–Vũng Tàu giữ id "tieu"
let at = P.rows.findIndex(r => r.id === 'tieu');
if (at < 0) at = 0;
for (const r of rows) {
  const id = IDS[r.where] || ('tieu_' + r.where.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '').slice(0, 6));
  const row = { id, group: 'Nông sản', item: 'Hồ tiêu xô', where: r.where.replace(' - ', '–'), low: r.price, high: r.price, unit: 'đ/kg', date, change: chg(r.change), source: 'giatieu.com', url: URL_ };
  const i = P.rows.findIndex(x => x.id === id);
  if (i >= 0) P.rows[i] = row; else P.rows.splice(++at, 0, row);
}

// chuỗi giá Bà Rịa–Vũng Tàu cho biểu đồ
const last = P.pepper.at(-1);
if (last && last[0] === date) last[1] = br.price;
else if (!last || last[0] < date) P.pepper.push([date, br.price]);
P.pepper = P.pepper.slice(-90);
P.pepper_src = { name: 'giatieu.com', url: URL_ };
if (!P.pepper_note) P.pepper_note = 'Đến 1/12/2026 theo Báo Văn Hóa; từ 7/12/2026 theo giatieu.com.';

if (JSON.stringify(P) === before) { console.log(`unchanged ${date} BR-VT ${br.price}`); process.exit(0); }
fs.writeFileSync(FILE, JSON.stringify(P, null, 1));
console.log(`changed ${date} BR-VT ${br.price} (${chg(br.change)}) · ${rows.map(r => r.where + ' ' + r.price).join(', ')}`);
