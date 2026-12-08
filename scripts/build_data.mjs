// build_data.mjs — lấy số liệu thật cho web Vườn Hòa Hiệp (bản Node rút gọn của agri_model.py)
// Chạy: node scripts/build_data.mjs  → ghi data/web.json
// Nguồn công khai, không cần khóa: MET Norway (theo giờ), Open-Meteo Ensemble (ECMWF IFS 51 thành viên),
// Open-Meteo Archive (ERA5 1991–hôm qua). Quy tắc giờ phun, mưa hiệu quả, Kc giữ đúng như agri_model.py.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const LAT = 10.712127, LON = 107.482263;
const UA = 'HoaHiep-agri-model/1.0 (claude.ai dashboard)';
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'web.json');

// ---- giờ Việt Nam
const vn = d => new Date(d.getTime() + 7 * 3600e3);           // dùng getUTC* để đọc giờ VN
const ymd = d => d.toISOString().slice(0, 10);
const NOW = new Date();
const NOWVN = vn(NOW);
const TODAY = ymd(NOWVN);
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return ymd(d); };
const YDAY = addDays(TODAY, -1);
const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const dlabel = s => { const d = new Date(s + 'T00:00:00Z'); return `${WD[d.getUTCDay()]} ${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };

// ---- tiện ích
const vals = xs => xs.filter(x => x != null);
const mean = xs => { const v = vals(xs); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
const pct = (xs, p) => { const v = vals(xs).sort((a, b) => a - b); if (!v.length) return null; const k = (v.length - 1) * p, f = Math.floor(k), c = Math.min(f + 1, v.length - 1); return v[f] + (v[c] - v[f]) * (k - f); };
const r1 = x => x == null ? null : Math.round(x * 10) / 10;
const r0 = x => x == null ? null : Math.round(x);
const peffDay = p => p == null ? 0 : Math.max(0, 0.8 * p - 2);
const peffMonth = p => p == null ? 0 : (p < 250 ? p * (125 - 0.2 * p) / 125 : 125 + 0.1 * p);

async function get(url, headers = {}) {
  let last;
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, ...headers }, signal: AbortSignal.timeout(150000) });
      const d = await r.json();
      if (d && d.error) throw new Error(d.reason);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return d;
    } catch (e) { last = e; await new Promise(s => setTimeout(s, 5000 * (i + 1))); }
  }
  throw new Error(url.split('?')[0] + ': ' + last);
}

const OM = `latitude=${LAT.toFixed(4)}&longitude=${LON.toFixed(4)}`;
console.log('Tải MET Norway, ECMWF ENS, ERA5…');
const [met, ens, era] = await Promise.all([
  get(`https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${LAT.toFixed(4)}&lon=${LON.toFixed(4)}`),
  get(`https://ensemble-api.open-meteo.com/v1/ensemble?${OM}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,et0_fao_evapotranspiration,wind_speed_10m_max,relative_humidity_2m_mean&models=ecmwf_ifs025&timezone=Asia%2FBangkok&forecast_days=15`),
  get(`https://archive-api.open-meteo.com/v1/archive?${OM}&start_date=1991-01-01&end_date=${YDAY}&daily=precipitation_sum,temperature_2m_max,temperature_2m_min,et0_fao_evapotranspiration&timezone=Asia%2FBangkok`),
]);

// ---- ERA5
const ed = era.daily, H = new Map();
ed.time.forEach((s, i) => H.set(s, [ed.precipitation_sum[i], ed.temperature_2m_max[i], ed.temperature_2m_min[i], ed.et0_fao_evapotranspiration[i]]));
const lastObs = [...H.keys()].filter(k => H.get(k)[0] != null).sort().pop();
const mon = new Map(); // "y-m" -> [P, ET0, n, txs]
for (const [s, [p, tx, , e]] of H) {
  const k = s.slice(0, 7); const m = mon.get(k) || [0, 0, 0, []];
  m[0] += p || 0; m[1] += e || 0; m[2]++; if (tx != null) m[3].push(tx); mon.set(k, m);
}
const mk = (y, m) => `${y}-${String(m).padStart(2, '0')}`;
const NORMY = Array.from({ length: 30 }, (_, i) => 1991 + i);
const NORM = {};
for (let m = 1; m <= 12; m++) {
  const days = new Date(Date.UTC(2021, m, 0)).getUTCDate();
  NORM[m] = { p: r1(mean(NORMY.map(y => mon.get(mk(y, m))[0]))), e: r1(mean(NORMY.map(y => mon.get(mk(y, m))[1]))), tx: r1(mean(NORMY.map(y => mean(mon.get(mk(y, m))[3])))), days };
}
const sumRange = (a, b, k) => { let s = 0; for (let d = a; d <= b; d = addDays(d, 1)) { const v = H.get(d); if (v && v[k] != null) s += v[k]; } return s; };
const shiftY = (s, y) => `${y}${s.slice(4)}`.replace(/-02-29$/, '-02-28');
const a30 = addDays(lastObs, -29);
const rain30 = sumRange(a30, lastObs, 0);
const rain30n = mean(NORMY.map(y => { const a = shiftY(a30, y); return sumRange(a, addDays(a, 29), 0); }));
const et030 = sumRange(a30, lastObs, 3);
const last10 = [...H.keys()].sort().reverse().find(k => (H.get(k)[0] || 0) >= 10) || null;
const doyMean = (s, k, half = 3) => { const xs = []; for (const y of NORMY) { const c = shiftY(s, y); for (let o = -half; o <= half; o++) { const v = H.get(addDays(c, o)); if (v && v[k] != null) xs.push(v[k]); } } return mean(xs); };

// ---- ECMWF ENS theo ngày
const xd = ens.daily;
const members = v => Object.keys(xd).filter(k => k === v || k.startsWith(v + '_member'));
const PM = members('precipitation_sum'), EM = members('et0_fao_evapotranspiration'), TXM = members('temperature_2m_max'), TNM = members('temperature_2m_min'), WM = members('wind_speed_10m_max'), RM = members('relative_humidity_2m_mean');
const daily = [];
xd.time.forEach((s, i) => {
  const pv = PM.map(k => xd[k][i]), tv = TXM.map(k => xd[k][i]);
  if (vals(pv).length < 0.8 * PM.length || vals(tv).length < 0.8 * TXM.length) return;
  const p = vals(pv), tx = mean(tv), txn = doyMean(s, 1);
  daily.push({ date: s, label: dlabel(s), tmax: r1(tx), tmax_p10: r1(pct(tv, .1)), tmax_p90: r1(pct(tv, .9)), tmin: r1(mean(TNM.map(k => xd[k][i]))),
    tmax_anom: r1(tx != null && txn != null ? tx - txn : null), rain: r1(mean(p)), rain_p90: r1(pct(p, .9)),
    prob1: r0(100 * p.filter(v => v >= 1).length / p.length), prob10: r0(100 * p.filter(v => v >= 10).length / p.length),
    // trung vị + bỏ giá trị vô lý (>15 mm/ngày): 08/12 có 1 thành viên trả ET0 lỗi làm trung bình lên 242 mm
    et0: r1(pct(EM.map(k => xd[k][i]).filter(v => v != null && v >= 0 && v <= 15), .5)), wind: r0(mean(WM.map(k => xd[k][i]))), rh: r0(mean(RM.map(k => xd[k][i]))) });
});

// ---- MET Norway theo giờ → giờ phun thuốc (quy tắc như agri_model.py)
const hourly = [];
for (const ts of met.properties.timeseries) {
  const n1 = ts.data.next_1_hours; if (!n1) continue;
  const t = new Date(ts.time); if (t < new Date(NOW.getTime() - 3600e3) || t > new Date(NOW.getTime() + 60 * 3600e3)) continue;
  const ins = ts.data.instant.details, tv = vn(t);
  hourly.push({ date: ymd(tv), hour: tv.getUTCHours(), temp: r1(ins.air_temperature), rh: r0(ins.relative_humidity), wind: r0((ins.wind_speed || 0) * 3.6),
    cloud: r0(ins.cloud_area_fraction), uv: r1(ins.ultraviolet_index_clear_sky), rain: r1(n1.details.precipitation_amount ?? 0) });
}
hourly.forEach((h, i) => {
  const nxt = hourly.slice(i, i + 4).reduce((s, x) => s + (x.rain || 0), 0), nxt2 = hourly.slice(i, i + 3).reduce((s, x) => s + (x.rain || 0), 0);
  const why = [];
  if (h.hour < 6 || h.hour > 17) { h.spray = 'dem'; h.why = 'ngoài giờ phun'; return; }
  const good = h.wind >= 3 && h.wind <= 10 && (h.temp || 0) <= 32 && h.rh >= 50 && h.rh <= 95 && nxt < 0.2;
  const fair = h.wind <= 15 && (h.temp || 0) <= 34 && nxt2 < 0.5;
  h.spray = good ? 'tot' : fair ? 'tam' : 'khong';
  if (h.wind > 10) why.push(`gió ${h.wind}`);
  if (h.wind < 3) why.push('lặng gió');
  if ((h.temp || 0) > 32) why.push(`${Math.round(h.temp)}°C`);
  if (h.rh < 50) why.push(`ẩm ${h.rh}%`);
  if (h.rh > 95) why.push('lá ướt sương');
  if (nxt >= 0.2) why.push('sắp mưa');
  h.why = why.join(', ') || 'gió nhẹ, mát';
});
// ngày hiển thị: hôm nay nếu còn giờ phun, không thì ngày mai
const nowH = NOWVN.getUTCHours();
const sprayDate = nowH < 17 ? TODAY : addDays(TODAY, 1);
const sprayHours = [];
for (let h = 6; h <= 17; h++) {
  const x = hourly.find(o => o.date === sprayDate && o.hour === h);
  sprayHours.push(x ? { hour: h, spray: x.spray, why: x.why, temp: x.temp, wind: x.wind, rh: x.rh } : { hour: h, spray: 'qua', why: 'đã qua' });
}
const blocks = cls => { const out = []; let cur = null; for (const h of sprayHours) { if (cls.includes(h.spray)) { if (cur && cur[1] === h.hour - 1) cur[1] = h.hour; else out.push(cur = [h.hour, h.hour]); } else cur = null; } return out.map(([a, b]) => `${a}–${b + 1}h`); };

// ---- mùa khô: mưa cộng dồn T11→T4 (bình thường, các năm El Niño, mùa này)
const SM = [11, 12, 1, 2, 3, 4];
const y0 = NOWVN.getUTCMonth() + 1 >= 9 ? NOWVN.getUTCFullYear() : NOWVN.getUTCFullYear() - 1;
const cum = arr => arr.reduce((o, v) => (o.push(r0((o.at(-1) || 0) + v)), o), []);
const season = {
  months: SM.map(m => 'T' + m),
  normal: cum(SM.map(m => NORM[m].p)),
  analogs: [1997, 2015, 2023].map(ay => ({ label: `${ay}–${String(ay + 1).slice(2)}`, cum: cum(SM.map(m => mon.get(mk(m >= 9 ? ay : ay + 1, m))[0])) })),
  current: [], current_to: lastObs,
};
{ let c = 0; for (const m of SM) { const y = m >= 9 ? y0 : y0 + 1, k = mk(y, m); if (!mon.has(k) || `${k}-01` > lastObs) break; c += mon.get(k)[0]; const full = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) <= lastObs; season.current.push({ m: 'T' + m, cum: r0(c), frac: full ? 1 : Number(lastObs.slice(8)) / NORM[m].days }); } }
const normTo = (() => { let c = 0; for (const s of season.current) { const m = Number(s.m.slice(1)); c += NORM[m].p * s.frac; } return r0(c); })();

// ---- lô sầu riêng của người dùng: lượng tưới theo giai đoạn (lịch thống nhất v0.7)
const STAGE = { xiet_nuoc: ['Xiết nước', 0.15], ra_hoa: ['Ra hoa – đậu trái', 0.7], nuoi_trai: ['Nuôi trái', 1.0], thu_hoach: ['Thu hoạch', 0.7], sau_thu: ['Phục hồi', 0.6] };
const DURIAN_STAGE = { 1: 'ra_hoa', 2: 'ra_hoa', 3: 'nuoi_trai', 4: 'thu_hoach', 5: 'thu_hoach', 6: 'thu_hoach', 7: 'thu_hoach', 8: 'sau_thu', 9: 'sau_thu', 10: 'sau_thu', 11: 'xiet_nuoc', 12: 'xiet_nuoc' };
const LOT = { crop: 'Sầu riêng Monthong', age: 5, area_m2: 5000, row: 8, col: 8, kc: 0.90, cover: 0.6, age_mature: 6, eff: 0.8, method: 'Phun gốc' };
LOT.trees = Math.floor(LOT.area_m2 / (LOT.row * LOT.col));
LOT.canopy = r1(100 * Math.max(0.05, LOT.cover * Math.min(1, (LOT.age / LOT.age_mature) ** 2))) / 100;
const perTreeDay = (et0, peff, f) => Math.max(0, et0 * LOT.kc * f - peff) * LOT.row * LOT.col * LOT.canopy / LOT.eff; // lít/cây/ngày
LOT.months = [12, 1, 2, 3, 4].map(m => { const st = DURIAN_STAGE[m], [name, f] = STAGE[st], n = NORM[m]; const l = perTreeDay(n.e / n.days, peffMonth(n.p) / n.days, f); return { m: 'T' + m, stage: name, factor: f, l_day: r0(l), m3_week: r1(l * 7 * LOT.trees / 1000) }; });
const fc7 = daily.slice(0, 7);
const et07 = fc7.reduce((s, x) => s + (x.et0 || 0), 0), peff7 = fc7.reduce((s, x) => s + peffDay(x.rain), 0);
const f0 = STAGE[DURIAN_STAGE[NOWVN.getUTCMonth() + 1]][1];
LOT.week = { et0: r1(et07), peff: r1(peff7), factor: f0, l_tree: r0(Math.max(0, et07 * LOT.kc * f0 - peff7) * LOT.row * LOT.col * LOT.canopy / LOT.eff), l_tree_full: r0(Math.max(0, et07 * LOT.kc - peff7) * LOT.row * LOT.col * LOT.canopy / LOT.eff) };
const WATER = { pond_m3: 1000, pond_area: 500, well_m3_day: 200 };

// ---- rủi ro mưa (ERA5 ngày, các mùa 1995/96–2023/24) — cùng cách tính với web v0.7
const SEASONS = Array.from({ length: 29 }, (_, i) => 1995 + i);
const dek = [];
for (const m of [11, 12, 1, 2, 3]) for (const [a, b] of [[1, 10], [11, 20], [21, 31]]) dek.push({ m, a, b });
const risk_durian = dek.map(({ m, a, b }) => {
  let hit20 = 0, hit3 = 0;
  for (const s of SEASONS) {
    const y = m >= 9 ? s : s + 1, last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    let any20 = false, run = 0, run3 = false;
    for (let d = a; d <= Math.min(b, last); d++) { const v = H.get(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`); const p = v ? v[0] || 0 : 0; if (p >= 20) any20 = true; run = p >= 1 ? run + 1 : 0; if (run >= 3) run3 = true; }
    if (any20) hit20++; if (run3) hit3++;
  }
  return { label: `${a}–${b === 31 ? 'cuối' : b}/${m}`, m, p20: r0(100 * hit20 / SEASONS.length), p3: r0(100 * hit3 / SEASONS.length) };
});
const risk_pepper = [5, 6, 7, 8, 9, 10, 11, 12].map(m => {
  let burst = 0, wet5 = 0; const yrs = Array.from({ length: 30 }, (_, i) => 1995 + i);
  for (const y of yrs) {
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate(), ps = [];
    for (let d = 1; d <= last; d++) { const v = H.get(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`); ps.push(v ? v[0] || 0 : 0); }
    let b = false, w = false, run = 0;
    ps.forEach((p, i) => { if (i >= 2 && ps[i] + ps[i - 1] + ps[i - 2] >= 80) b = true; run = p >= 1 ? run + 1 : 0; if (run >= 5) w = true; });
    if (b) burst++; if (w) wet5++;
  }
  return { m: 'T' + m, burst80: r0(100 * burst / yrs.length), wet5: r0(100 * wet5 / yrs.length) };
});

const now = hourly[0] || {};
const out = {
  generated_at: NOWVN.toISOString().slice(0, 16).replace('T', ' '), generated_iso: NOW.toISOString(), last_obs: lastObs,
  now: { temp: now.temp, rh: now.rh, wind: now.wind, cloud: now.cloud, uv: now.uv, rain: now.rain },
  spray: { date: sprayDate, label: dlabel(sprayDate), hours: sprayHours, good: blocks(['tot']), fair: blocks(['tot', 'tam']) },
  daily,
  stats: { rain30: r0(rain30), rain30_norm: r0(rain30n), rain30_anom: rain30n ? r0(100 * (rain30 - rain30n) / rain30n) : null, et030: r0(et030), last_rain10: last10,
    rain14: r0(daily.reduce((s, x) => s + (x.rain || 0), 0)), et014: r0(daily.reduce((s, x) => s + (x.et0 || 0), 0)),
    tmax_anom7: r1(mean(fc7.map(x => x.tmax_anom))), max_prob10: fc7.reduce((a, x) => (x.prob10 > (a?.prob10 ?? -1) ? x : a), null),
    season_to: season.current.at(-1)?.cum ?? null, season_norm_to: normTo },
  season, norm: NORM, lot: LOT, water: WATER, risk_durian, risk_pepper,
  sources: {
    hourly: 'MET Norway Locationforecast 2.0', daily: 'ECMWF IFS 0,25° ensemble 51 thành viên (Open-Meteo Ensemble API)',
    era5: 'ERA5 qua Open-Meteo Archive API, trung bình 1991–2020',
  },
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out));
console.log('Đã ghi', OUT, '·', (fs.statSync(OUT).size / 1024).toFixed(1), 'KB');
console.log(JSON.stringify({ now: out.now, spray: out.spray.good, stats: out.stats, lot: { trees: LOT.trees, canopy: LOT.canopy, week: LOT.week, months: LOT.months } }, null, 1));
