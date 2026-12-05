// Đo chính xác cao: khớp đường sin 4 tham số (kiểu IEEE 1057) + ước lượng độ không đảm bảo + hiệu chuẩn đồng hồ.
// Không đụng DOM, kiểm thử được bằng Node.
const Precision = (() => {
  const TWO_PI = 2 * Math.PI;

  function solveN(M, b) {   // khử Gauss có chọn trụ
    const n = b.length, a = M.map((r, i) => [...r, b[i]]);
    for (let i = 0; i < n; i++) {
      let p = i;
      for (let r = i + 1; r < n; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r;
      if (Math.abs(a[p][i]) < 1e-300) return null;
      [a[i], a[p]] = [a[p], a[i]];
      for (let r = i + 1; r < n; r++) {
        const f = a[r][i] / a[i][i];
        for (let c = i; c <= n; c++) a[r][c] -= f * a[i][c];
      }
    }
    const x = new Array(n);
    for (let i = n - 1; i >= 0; i--) {
      let s = a[i][n];
      for (let c = i + 1; c < n; c++) s -= a[i][c] * x[c];
      x[i] = s / a[i][i];
    }
    return x;
  }

  // A, B, C của y ≈ A cos(wt) + B sin(wt) + C tại w cố định
  function lin3(x, a, n, w, mid) {
    let cc = 0, cs = 0, c1 = 0, ss = 0, s1 = 0, yc = 0, ys = 0, y1 = 0;
    for (let i = 0; i < n; i++) {
      const t = i - mid, c = Math.cos(w * t), s = Math.sin(w * t), y = x[a + i];
      cc += c * c; cs += c * s; c1 += c; ss += s * s; s1 += s; yc += y * c; ys += y * s; y1 += y;
    }
    return solveN([[cc, cs, c1], [cs, ss, s1], [c1, s1, n]], [yc, ys, y1]);
  }

  // Khớp x[a .. a+n) bắt đầu từ w0 (rad/mẫu). Trả { w, A, B, C, amp, sigma }
  function fit(x, a, n, w0, iters = 20) {
    const mid = (n - 1) / 2;
    let w = w0, p = lin3(x, a, n, w, mid);
    if (!p) return null;
    let A = p[0], B = p[1];
    for (let it = 0; it < iters; it++) {
      let cc = 0, cs = 0, c1 = 0, cd = 0, ss = 0, s1 = 0, sd = 0, d1 = 0, dd = 0, yc = 0, ys = 0, y1 = 0, yd = 0;
      for (let i = 0; i < n; i++) {
        const t = i - mid, wt = w * t, c = Math.cos(wt), s = Math.sin(wt), y = x[a + i];
        const d = (t / mid) * (-A * s + B * c);   // đạo hàm theo w (đã chia mid cho khỏi lệch cỡ)
        cc += c * c; cs += c * s; c1 += c; cd += c * d; ss += s * s; s1 += s; sd += s * d; d1 += d; dd += d * d;
        yc += y * c; ys += y * s; y1 += y; yd += y * d;
      }
      const sol = solveN([[cc, cs, c1, cd], [cs, ss, s1, sd], [c1, s1, n, d1], [cd, sd, d1, dd]], [yc, ys, y1, yd]);
      if (!sol) break;
      A = sol[0]; B = sol[1];
      const dw = sol[3] / mid;
      w += dw;
      if (Math.abs(dw) < 1e-13 * Math.abs(w)) break;
    }
    p = lin3(x, a, n, w, mid);   // A, B, C nhất quán với w cuối
    if (!p) return null;
    const [PA, PB, PC] = p;
    let rss = 0;
    for (let i = 0; i < n; i++) {
      const t = i - mid, r = x[a + i] - (PA * Math.cos(w * t) + PB * Math.sin(w * t) + PC);
      rss += r * r;
    }
    return { w, A: PA, B: PB, C: PC, amp: Math.hypot(PA, PB), sigma: Math.sqrt(rss / Math.max(1, n - 4)) };
  }

  // x: Float32Array/Float64Array liên tục; sr: tần số lấy mẫu danh định; f0: tần số ước lượng thô (Hz)
  function analyze(x, sr, f0, M = 4) {
    const N = x.length;
    if (N < 2048 || !(f0 > 0)) return null;
    let w = TWO_PI * f0 / sr;
    for (const n of [4096, 16384, 65536]) {   // thu hẹp dần: mỗi bước nằm trong "vùng hội tụ" của bước sau
      if (n < N / 2) { const r = fit(x, Math.floor((N - n) / 2), n, w, 12); if (r) w = r.w; }
    }
    const full = fit(x, 0, N, w, 25);
    if (!full || !(full.amp > 0)) return null;
    const f = full.w * sr / TWO_PI;
    // Cận Cramér–Rao cho nhiễu trắng: var(w) = 12 σ² / (A² N (N² − 1))
    const uCr = Math.sqrt(12 * full.sigma * full.sigma / (full.amp * full.amp * N * (N * N - 1))) * sr / TWO_PI;
    // Thực nghiệm: chia M đoạn, độ lệch chuẩn giữa các đoạn quy về cửa sổ đầy đủ (∝ N^-1.5)
    const L = Math.floor(N / M), segF = [];
    for (let k = 0; k < M; k++) {
      const r = fit(x, k * L, L, full.w, 12);
      if (r) segF.push(r.w * sr / TWO_PI);
    }
    const mean = segF.reduce((s, v) => s + v, 0) / segF.length;
    const sd = Math.sqrt(segF.reduce((s, v) => s + (v - mean) ** 2, 0) / Math.max(1, segF.length - 1));
    const uEmp = sd / Math.pow(M, 1.5);
    let pk = 0;
    for (let i = 0; i < N; i++) { const v = Math.abs(x[i]); if (v > pk) pk = v; }
    return {
      f, u: Math.max(uCr, uEmp), uCr, uEmp, N, sr, amp: full.amp, sigma: full.sigma,
      snrDb: 10 * Math.log10((full.amp * full.amp / 2) / (full.sigma * full.sigma)),
      segF, drift: uEmp > 3 * uCr && sd > 0, clipped: pk >= 0.99
    };
  }

  // Hiệu chuẩn đồng hồ lấy mẫu bằng một nguồn chuẩn: k = f_chuẩn / f_đo
  function calibrate(meas, fRef, refPpm) {
    return { k: fRef / meas.f, uRel: Math.hypot(meas.u / meas.f, (refPpm || 0) * 1e-6), fRef, sr: meas.sr };
  }
  function apply(meas, cal) {
    const f = meas.f * cal.k;
    const uRel = Math.hypot(meas.u / meas.f, cal.uRel);
    return { f, u: f * uRel, uRel };
  }

  // ---------- Công cụ v4.0.0 ----------
  function fftInPlace(re, im) {   // FFT cơ số 2, tại chỗ
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang), h = len >> 1;
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < h; k++) {
          const a = i + k, b = a + h;
          const vr = re[b] * cr - im[b] * ci, vi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - vr; im[b] = im[a] - vi; re[a] += vr; im[a] += vi;
          const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
        }
      }
    }
  }

  // Tìm `count` đỉnh phổ mạnh nhất (cửa sổ Hann, đệm 0, nội suy parabol trên log biên độ)
  function peaks(x, sr, count = 2) {
    const N = x.length;
    let M = 1; while (M < N) M <<= 1; M <<= 1;
    const re = new Float64Array(M), im = new Float64Array(M);
    for (let i = 0; i < N; i++) re[i] = x[i] * (0.5 - 0.5 * Math.cos(TWO_PI * i / (N - 1)));
    fftInPlace(re, im);
    const half = M >> 1, mag = new Float64Array(half);
    for (let k = 0; k < half; k++) mag[k] = Math.hypot(re[k], im[k]);
    const minSep = Math.ceil(3 * M / N);   // hai đỉnh cách nhau ít nhất ~3 ô phân giải gốc (1/T)
    const cand = [];
    for (let k = 2; k < half - 2; k++) if (mag[k] > mag[k - 1] && mag[k] >= mag[k + 1]) cand.push(k);
    cand.sort((a, b) => mag[b] - mag[a]);
    const out = [];
    for (const k of cand) {
      if (!out.every(o => Math.abs(o.k - k) >= minSep)) continue;
      const a = Math.log(mag[k - 1]), b = Math.log(mag[k]), c = Math.log(mag[k + 1]), d = a - 2 * b + c;
      out.push({ k, f: (k + (d !== 0 ? 0.5 * (a - c) / d : 0)) * sr / M, amp: mag[k] });
      if (out.length === count) break;
    }
    return out;
  }

  // Tổng bình phương cho K âm: cột cos, sin từng âm, hằng số (và đạo hàm theo tần số nếu có ab)
  function designSums(x, a, n, ws, ab) {
    const K = ws.length, P = 2 * K + 1 + (ab ? K : 0), mid = (n - 1) / 2;
    const M = new Float64Array(P * P), b = new Float64Array(P), col = new Float64Array(P);
    col[2 * K] = 1;
    for (let i = 0; i < n; i++) {
      const t = i - mid, y = x[a + i];
      for (let k = 0; k < K; k++) {
        const c = Math.cos(ws[k] * t), s = Math.sin(ws[k] * t);
        col[2 * k] = c; col[2 * k + 1] = s;
        if (ab) col[2 * K + 1 + k] = (t / mid) * (-ab[2 * k] * s + ab[2 * k + 1] * c);
      }
      for (let p = 0; p < P; p++) { const cp = col[p]; b[p] += y * cp; for (let q = p; q < P; q++) M[p * P + q] += cp * col[q]; }
    }
    for (let p = 0; p < P; p++) for (let q = 0; q < p; q++) M[p * P + q] = M[q * P + p];
    return { M, b, P, K, mid };
  }
  const rows = (M, P) => Array.from({ length: P }, (_, i) => Array.from(M.subarray(i * P, i * P + P)));
  function solveD(d) { return solveN(rows(d.M, d.P), Array.from(d.b)); }
  function invertD(d) {   // Gauss–Jordan
    const P = d.P, a = rows(d.M, P).map((r, i) => [...r, ...Array.from({ length: P }, (_, j) => (i === j ? 1 : 0))]);
    for (let i = 0; i < P; i++) {
      let p = i;
      for (let r = i + 1; r < P; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r;
      if (Math.abs(a[p][i]) < 1e-300) return null;
      [a[i], a[p]] = [a[p], a[i]];
      const piv = a[i][i];
      for (let c = 0; c < 2 * P; c++) a[i][c] /= piv;
      for (let r = 0; r < P; r++) if (r !== i) { const f = a[r][i]; if (f) for (let c = 0; c < 2 * P; c++) a[r][c] -= f * a[i][c]; }
    }
    return a.map(r => r.slice(P));
  }

  // Khớp đồng thời nhiều âm (Gauss–Newton). ws0: tần số khởi đầu (rad/mẫu). Trả tần số, biên độ, độ không đảm bảo (từ hiệp phương sai)
  function fitK(x, a, n, ws0, iters = 25) {
    const K = ws0.length, ws = ws0.slice();
    let s = solveD(designSums(x, a, n, ws, null));
    if (!s) return null;
    let ab = s.slice(0, 2 * K), last = null;
    for (let it = 0; it < iters; it++) {
      last = designSums(x, a, n, ws, ab);
      s = solveD(last);
      if (!s) return null;
      ab = s.slice(0, 2 * K);
      let mx = 0;
      for (let k = 0; k < K; k++) { const dw = s[2 * K + 1 + k] / last.mid; ws[k] += dw; mx = Math.max(mx, Math.abs(dw / ws[k])); }
      if (mx < 1e-13) break;
    }
    const lin = designSums(x, a, n, ws, null), sol = solveD(lin);
    if (!sol) return null;
    const mid = (n - 1) / 2;
    let rss = 0;
    for (let i = 0; i < n; i++) {
      const t = i - mid;
      let m = sol[2 * K];
      for (let k = 0; k < K; k++) m += sol[2 * k] * Math.cos(ws[k] * t) + sol[2 * k + 1] * Math.sin(ws[k] * t);
      const r = x[a + i] - m; rss += r * r;
    }
    const sigma = Math.sqrt(rss / Math.max(1, n - (3 * K + 1)));
    const fin = designSums(x, a, n, ws, sol.slice(0, 2 * K)), inv = invertD(fin);
    const uw = Array.from({ length: K }, (_, k) => (inv ? sigma * Math.sqrt(Math.abs(inv[2 * K + 1 + k][2 * K + 1 + k])) / fin.mid : NaN));
    return { ws, uw, sigma, amps: Array.from({ length: K }, (_, k) => Math.hypot(sol[2 * k], sol[2 * k + 1])) };
  }

  // Hai âm trong một lần ghi (âm chuẩn + âm cần đo): lỗi đồng hồ lấy mẫu triệt tiêu khi lấy tỉ số
  function analyze2(x, sr, f1, f2) {
    const r = fitK(x, 0, x.length, [TWO_PI * f1 / sr, TWO_PI * f2 / sr], 30);
    if (!r || r.ws.some(w => !(w > 0)) || r.uw.some(u => !isFinite(u))) return null;
    const f = r.ws.map(w => w * sr / TWO_PI), u = r.uw.map(v => v * sr / TWO_PI);
    return { f, u, amps: r.amps, sigma: r.sigma, N: x.length, sr, sepHz: Math.abs(f[0] - f[1]) };
  }

  // Họa âm và THD: khớp tuyến tính các họa âm k·f
  function harmonics(x, sr, f, H = 8) {
    const hmax = Math.min(H, Math.floor(0.45 * sr / f));
    if (hmax < 2) return null;
    const ws = Array.from({ length: hmax }, (_, k) => TWO_PI * f * (k + 1) / sr);
    const s = solveD(designSums(x, 0, x.length, ws, null));
    if (!s) return null;
    const amps = ws.map((_, k) => Math.hypot(s[2 * k], s[2 * k + 1]));
    let h2 = 0;
    for (let k = 1; k < hmax; k++) h2 += amps[k] * amps[k];
    return { amps, db: amps.map(v => 20 * Math.log10(v / amps[0])), thdPct: 100 * Math.sqrt(h2) / amps[0], hmax };
  }

  // Ổn định tần số: y = tần số tương đối theo từng đoạn tau0 giây. Trả độ lệch Allan và độ trôi
  function stability(fs, tau0) {
    const n = fs.length, mean = fs.reduce((s, v) => s + v, 0) / n, y = fs.map(v => v / mean - 1);
    const adev = [];
    for (let m = 1; Math.floor(n / m) >= 3; m *= 2) {
      const g = Math.floor(n / m), avg = [];
      for (let j = 0; j < g; j++) { let s = 0; for (let i = 0; i < m; i++) s += y[j * m + i]; avg.push(s / m); }
      let acc = 0;
      for (let j = 0; j + 1 < g; j++) acc += (avg[j + 1] - avg[j]) ** 2;
      adev.push({ tau: m * tau0, adev: Math.sqrt(acc / (2 * (g - 1))), groups: g });
    }
    const tm = (n - 1) / 2; let sxy = 0, sxx = 0;
    for (let i = 0; i < n; i++) { sxy += (i - tm) * y[i]; sxx += (i - tm) ** 2; }
    return { mean, y, adev, driftPerMin: (sxy / sxx) / tau0 * 60 };
  }

  // Tiếng vang: tương quan chéo chuẩn hoá giữa xung trực tiếp (tiếng vỗ tay) và phần còn lại
  function echo(x, sr, opt = {}) {
    const minMs = opt.minMs || 4, maxMs = opt.maxMs || 600, N = x.length;
    let mx = 0;
    for (let i = 0; i < N; i++) { const v = Math.abs(x[i]); if (v > mx) mx = v; }
    if (mx < 1e-3) return null;
    let i0 = 0;
    while (i0 < N && Math.abs(x[i0]) < 0.5 * mx) i0++;
    const start = Math.max(0, i0 - Math.round(0.0005 * sr)), L = Math.round(0.004 * sr);
    const lagMin = Math.round(minMs / 1000 * sr), lagMax = Math.min(Math.round(maxMs / 1000 * sr), N - start - L - 2);
    if (lagMax <= lagMin + 2) return null;
    let tm = 0; for (let j = 0; j < L; j++) tm += x[start + j]; tm /= L;
    const tpl = new Float64Array(L); let et = 0;
    for (let j = 0; j < L; j++) { tpl[j] = x[start + j] - tm; et += tpl[j] * tpl[j]; }
    if (et <= 0) return null;
    const ps = new Float64Array(N + 1), pq = new Float64Array(N + 1);
    for (let i = 0; i < N; i++) { ps[i + 1] = ps[i] + x[i]; pq[i + 1] = pq[i] + x[i] * x[i]; }
    const ncc = new Float64Array(lagMax + 2);
    let best = lagMin;
    for (let lag = lagMin; lag <= lagMax + 1; lag++) {
      const a = start + lag, sum = ps[a + L] - ps[a], es = pq[a + L] - pq[a] - sum * sum / L;
      let dot = 0;
      for (let j = 0; j < L; j++) dot += tpl[j] * x[a + j];   // tpl có trung bình 0 nên không cần trừ trung bình đoạn
      ncc[lag] = es > 1e-18 ? dot / Math.sqrt(et * es) : 0;
      if (lag <= lagMax && ncc[lag] > ncc[best]) best = lag;
    }
    const a = ncc[best - 1], b = ncc[best], c = ncc[best + 1], d = a - 2 * b + c;
    const lag = best + (d !== 0 ? 0.5 * (a - c) / d : 0);
    return { dt: lag / sr, lag, ncc: b, onset: i0, sr };
  }

  // Tổng hợp nhiều lần đo theo kiểu GUM: loại A (độ lặp lại) + loại B (hiệu chuẩn / giả định đồng hồ), mở rộng k = 2
  function summarize(runs, cal, assumedPpm = 30) {
    const n = runs.length, fs = runs.map(r => r.f), mean = fs.reduce((s, v) => s + v, 0) / n;
    const s = n > 1 ? Math.sqrt(fs.reduce((a, v) => a + (v - mean) ** 2, 0) / (n - 1)) : 0;
    const uStat = runs.reduce((a, r) => a + r.u, 0) / n;
    const uA = Math.max(s, uStat) / Math.sqrt(n);
    const k = cal ? cal.k : 1, fMean = mean * k;
    const uBrel = cal ? cal.uRel : assumedPpm * 1e-6;
    const uc = fMean * Math.hypot(uA / mean, uBrel);
    return { n, mean: fMean, rawMean: mean, s, uA: uA * k, uBrel, uc, U: 2 * uc, calibrated: Boolean(cal) };
  }

  return { analyze, calibrate, apply, fit, peaks, analyze2, harmonics, stability, echo, summarize };
})();
if (typeof module !== 'undefined') module.exports = Precision;
