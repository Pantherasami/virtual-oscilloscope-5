// v4.0.0: báo cáo đo (GUM), họa âm/THD, lưu WAV, ổn định tần số (Allan), hai âm/phách, tốc độ âm bằng tiếng vang.
// Nạp sau script.js: dùng chung audioCtx, analyser, runKind, Remote, t, $, I18N, HP_CAP, readClocks, clockKey, hpFmt, hpRel, saveUrl.
// Phần tính toán nằm trong precision.js (kiểm thử được bằng Node); tệp này chỉ là phần ghép giao diện.
(() => {
  Object.assign(I18N, {
    hpNoRec: ['Chưa có bản ghi: hãy bấm \"Đo chính xác cao\" trước.', 'No recording yet: press \"High-precision measurement\" first.'],
    bThd: ['Họa âm / THD', 'Harmonics / THD'],
    bWav: ['Lưu bản ghi WAV', 'Save recording (WAV)'],
    bRepCsv: ['Xuất CSV', 'Export CSV'],
    bRepCopy: ['Sao chép', 'Copy'],
    bRepClr: ['Xoá báo cáo', 'Clear report'],
    repCopied: ['Đã sao chép', 'Copied'],
    repEmpty: ['Báo cáo trống: mỗi lần bấm \"Đo chính xác cao\" sẽ được thêm vào đây.', 'Report is empty: every \"High-precision measurement\" run is added here.'],
    repReset: ['(Báo cáo cũ đã bị xoá vì đổi thiết bị hoặc tần số lấy mẫu.)', '(The previous report was cleared because the device or sampling rate changed.)'],
    repHead: ['Báo cáo {n} lần đo, đồng hồ {c}', 'Report of {n} measurements, clock {c}'],
    repCal: ['đã hiệu chuẩn', 'calibrated'],
    repUncal: ['chưa hiệu chuẩn', 'not calibrated'],
    repMean: ['Trung bình: f = {v}', 'Mean: f = {v}'],
    repS: ['Loại A: s = {s} Hz, uA = s/√n = {a} Hz', 'Type A: s = {s} Hz, uA = s/√n = {a} Hz'],
    repBcal: ['Loại B: uB = {b} (nguồn chuẩn và hiệu chuẩn)', 'Type B: uB = {b} (standard source and calibration)'],
    repBass: ['Loại B: uB = {b} (giả định đồng hồ lấy mẫu; hãy hiệu chuẩn để thu nhỏ)', 'Type B: uB = {b} (assumed sampling clock; calibrate to reduce it)'],
    repU: ['Kết hợp: uc = {c} Hz   →   f = {v}  (k = 2, U = 2·uc)', 'Combined: uc = {c} Hz   →   f = {v}  (k = 2, U = 2·uc)'],
    repRun: ['#{i}  {f}  ·  SNR {s} dB  ·  {sec} s', '#{i}  {f}  ·  SNR {s} dB  ·  {sec} s'],
    thdFail: ['Tần số quá cao để tách họa âm (cần họa âm bậc 2 nằm dưới 0,45 lần tần số lấy mẫu).', 'Frequency too high to separate harmonics (the 2nd harmonic must lie below 0.45 of the sampling rate).'],
    thdLine: ['THD = {p} %  (họa âm 2–{h}, tương đối so với họa âm 1)', 'THD = {p} %  (harmonics 2–{h}, relative to the fundamental)'],
    thdH: ['họa âm {k}: {db} dB', 'harmonic {k}: {db} dB'],
    pSt: ['Ổn định tần số (độ lệch Allan)', 'Frequency stability (Allan deviation)'],
    hintSt: ['Ghi 30–120 giây từ nguồn đang chạy, khớp tần số từng đoạn 0,5 s rồi vẽ độ lệch theo thời gian và độ lệch Allan. Cho thấy nguồn âm và đồng hồ lấy mẫu trôi thế nào, tức là vì sao phải hiệu chuẩn lại.', 'Records 30–120 s from the running source, fits the frequency of every 0.5 s segment, then plots the deviation over time and the Allan deviation. It shows how the source and the sampling clock drift, which is why calibration must be repeated.'],
    fStDur: ['Thời gian ghi', 'Recording time'],
    bStRun: ['Đo ổn định tần số', 'Measure stability'],
    stT1: ['Độ lệch tần số (ppm) theo thời gian (s)', 'Frequency deviation (ppm) vs time (s)'],
    stT2: ['Độ lệch Allan σy theo τ (s)', 'Allan deviation σy vs τ (s)'],
    stMean: ['Trung bình: f = {v}  ({n} đoạn 0,5 s, u = s/√n)', 'Mean: f = {v}  ({n} segments of 0.5 s, u = s/√n)'],
    stDrift: ['Độ trôi (hồi quy tuyến tính): {d} ppm/phút', 'Drift (linear regression): {d} ppm/min'],
    stAdev: ['σy(τ = 0,5 s) = {a}', 'σy(τ = 0.5 s) = {a}'],
    stNote: ['Đây là độ ổn định của cả nguồn âm lẫn đồng hồ lấy mẫu cộng lại. Điểm Allan có ít hơn 4 nhóm bị bỏ vì quá nhiễu.', 'This is the combined stability of the source and the sampling clock. Allan points with fewer than 4 groups are omitted as too noisy.'],
    pTw: ['Hai âm / phách (đo theo tỉ số)', 'Two tones / beats (ratio measurement)'],
    hintTw: ['Phát đồng thời âm chuẩn và âm cần đo, ghi một lần. Nhập tần số THẬT của âm chuẩn vào ô \"Tần số chuẩn\" (tab này) và ppm của nó ở ô độ không đảm bảo. Sai số đồng hồ lấy mẫu triệt tiêu khi lấy tỉ số nên không cần hiệu chuẩn riêng. Hai âm phải cách nhau hơn khoảng 3/T (T là thời gian ghi).', 'Play the standard tone and the unknown tone together and record once. Enter the TRUE frequency of the standard tone in \"Reference frequency\" and its ppm in the uncertainty box. The sampling-clock error cancels in the ratio, so no separate calibration is needed. The tones must be more than about 3/T apart (T = recording time).'],
    fTwDur: ['Thời gian ghi', 'Recording time'],
    bTwRun: ['Đo hai âm', 'Measure two tones'],
    twNoRef: ['Hãy nhập \"Tần số chuẩn\" (tần số thật của âm chuẩn, Hz) trước.', 'Enter the \"Reference frequency\" (the true frequency of the standard tone, Hz) first.'],
    twFew: ['Chỉ thấy một đỉnh phổ. Cần cả hai âm cùng lúc và đủ lớn.', 'Only one spectral peak found. Both tones must sound together and be loud enough.'],
    twFar: ['Không có đỉnh nào cách tần số chuẩn trong 5 %. Kiểm tra tần số chuẩn đã nhập.', 'No peak lies within 5 % of the reference frequency. Check the reference you entered.'],
    twFail: ['Không khớp được hai âm. Có thể chúng quá gần nhau (cần cách hơn 3/T) hoặc quá nhỏ.', 'Could not fit the two tones. They may be too close together (need more than 3/T apart) or too weak.'],
    twL1: ['Âm chuẩn: đo được {f1} Hz trên đồng hồ máy, thật là {fr} Hz', 'Standard tone: {f1} Hz on the device clock, true value {fr} Hz'],
    twL2: ['Âm cần đo (theo tỉ số): f = {v}  ({r})', 'Unknown tone (by ratio): f = {v}  ({r})'],
    twL3: ['Đo trực tiếp, chưa hiệu chuẩn: {d} Hz (chịu sai số đồng hồ lấy mẫu)', 'Direct, uncalibrated: {d} Hz (carries the sampling-clock error)'],
    twL4: ['Hiệu tần: {df} Hz   ·   chu kỳ phách {tb}', 'Difference: {df} Hz   ·   beat period {tb}'],
    pEc: ['Tốc độ âm (tiếng vang)', 'Speed of sound (echo)'],
    hintEc: ['Đứng trước một bức tường phẳng, nhập khoảng cách d, bấm nút rồi vỗ tay một lần. Ứng dụng tìm độ trễ Δt giữa tiếng vỗ và tiếng vang rồi tính v = 2d/Δt. Độ chính xác chủ yếu do việc đo d quyết định.', 'Stand in front of a flat wall, enter the distance d, press the button and clap once. The app finds the delay Δt between the clap and its echo and computes v = 2d/Δt. Accuracy is mostly set by how well you measure d.'],
    fEcD: ['Khoảng cách tới tường d (m)', 'Distance to the wall d (m)'],
    fEcUd: ['Sai số của d (cm)', 'Uncertainty of d (cm)'],
    fEcT: ['Nhiệt độ không khí (°C)', 'Air temperature (°C)'],
    bEcRun: ['Ghi 2 s rồi vỗ tay', 'Record 2 s, then clap'],
    ecNoD: ['Hãy nhập khoảng cách d lớn hơn 0.', 'Enter a distance d greater than 0.'],
    ecNone: ['Không thấy tiếng vỗ tay hoặc tiếng vang. Vỗ mạnh hơn, đứng xa tường hơn 5 m hoặc thử lại.', 'No clap or echo found. Clap harder, stand more than 5 m from the wall, or try again.'],
    ecRes: ['Δt = {dt} ms   →   v = 2d/Δt = {v} ± {u} m/s', 'Δt = {dt} ms   →   v = 2d/Δt = {v} ± {u} m/s'],
    ecTh: ['Lý thuyết ở {T} °C: {vt} m/s (chênh {dv} m/s)', 'Theory at {T} °C: {vt} m/s (difference {dv} m/s)'],
    ecLow: ['Độ tương quan thấp ({n}): tiếng vang có thể không phải của bức tường, hãy thử lại.', 'Low correlation ({n}): the echo may not be from the wall, try again.']
  });

  const TOOL_BOX = '#hpPanel .tbtn, #stPanel .tbtn, #twPanel .tbtn, #ecPanel .tbtn';
  let busy = false;
  const free = () => !busy && !$('hpRun').disabled;
  const errMsg = e => (e.message === 'weak' ? t('hpWeak') : e.message === 'stopped' ? t('hpStopped') : e.message === 'glitch' ? t('qGlitch') : t('hpErr', { m: e.message }));
  const running = () => Boolean(audioCtx && analyser);

  // Ghi liên tục `seconds` giây; mỗi gói mẫu gọi onChunk(Float32Array). Giữ kiểm tra gián đoạn của micro điện thoại
  async function hpTap(seconds, onChunk, onProgress) {
    const ctx = audioCtx, an = analyser;
    if (!ctx || !an) throw new Error('stopped');
    if (!ctx._hpCap) { await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([HP_CAP], { type: 'text/javascript' }))); ctx._hpCap = true; }
    const need = Math.round(seconds * ctx.sampleRate);
    let got = 0, iv = 0;
    const node = new AudioWorkletNode(ctx, 'cap2'), mute = ctx.createGain();
    mute.gain.value = 0;
    an.connect(node); node.connect(mute); mute.connect(ctx.destination);
    const g0 = runKind === 'phone' ? Remote.quality(0).glitches : 0;
    try {
      await new Promise((ok, no) => {
        iv = setInterval(() => { if (audioCtx !== ctx || ctx.state === 'closed') no(new Error('stopped')); }, 200);
        node.port.onmessage = e => {
          const c = e.data, n = Math.min(c.length, need - got);
          onChunk(n === c.length ? c : c.subarray(0, n));
          got += n;
          if (runKind === 'phone') { const q = Remote.quality(0); if (q.bad || q.glitches !== g0) { no(new Error('glitch')); return; } }
          onProgress(got / need);
          if (got >= need) ok();
        };
      });
    } finally {
      clearInterval(iv);
      try { an.disconnect(node); node.disconnect(); mute.disconnect(); } catch (e) { /* đã ngắt */ }
    }
  }
  async function record(seconds, onProgress) {
    const x = new Float32Array(Math.round(seconds * audioCtx.sampleRate));
    let at = 0;
    await hpTap(seconds, c => { x.set(c, at); at += c.length; }, onProgress);
    return x;
  }
  async function guarded(progId, outId, job) {
    if (!free()) return;
    const out = $(outId), prog = $(progId);
    if (!running()) { out.textContent = t('hpNoRun'); return; }
    busy = true;
    document.querySelectorAll(TOOL_BOX).forEach(b => { b.disabled = true; });
    prog.hidden = false; out.textContent = '';
    try { await job(out, prog); } catch (e) { out.textContent = errMsg(e); } finally {
      busy = false;
      document.querySelectorAll(TOOL_BOX).forEach(b => { b.disabled = false; });
      prog.hidden = true;
    }
  }
  const peak = x => { let m = 0; for (let i = 0; i < x.length; i++) { const v = Math.abs(x[i]); if (v > m) m = v; } return m; };
  const pct = prog => p => { prog.textContent = t('hpRec', { p: Math.round(p * 100) }); };

  // ===== Báo cáo nhiều lần đo (GUM) =====
  const runs = [];
  let resetNote = false;
  globalThis.hpAfterRun = m => {
    const key = clockKey();
    if (runs.length && (runs[0].sr !== m.sr || runs[0].key !== key)) { runs.length = 0; resetNote = true; }
    runs.push({ t: Date.now(), f: m.f, u: m.u, sr: m.sr, key, snr: m.snrDb, sec: m.N / m.sr });
    renderReport();
  };
  function summary() {
    if (!runs.length) return null;
    const cal = readClocks()[runs[0].key];
    return Precision.summarize(runs, cal && cal.sr === runs[0].sr ? cal : null);
  }
  function reportLines() {
    const S = summary();
    if (!S) return [t('repEmpty')];
    const L = [];
    if (resetNote) L.push(t('repReset'));
    L.push(t('repHead', { n: S.n, c: t(S.calibrated ? 'repCal' : 'repUncal') }));
    L.push(t('repMean', { v: hpFmt(S.mean, S.uc) }));
    L.push(t('repS', { s: S.s.toPrecision(2), a: S.uA.toPrecision(2) }));
    L.push(t(S.calibrated ? 'repBcal' : 'repBass', { b: hpRel(S.uBrel) }));
    L.push(t('repU', { c: S.uc.toPrecision(2), v: hpFmt(S.mean, S.U) }));
    runs.forEach((r, i) => L.push(t('repRun', { i: i + 1, f: hpFmt(r.f, r.u), s: r.snr.toFixed(1), sec: r.sec.toFixed(1) })));
    return L;
  }
  function renderReport() { $('repOut').textContent = reportLines().join('\n'); }
  $('repClr').addEventListener('click', () => { runs.length = 0; resetNote = false; renderReport(); });
  $('repCsv').addEventListener('click', () => {
    const S = summary();
    if (!S) { renderReport(); return; }
    const row = a => a.join(',');
    const lines = [row(['n', 'time', 'f_Hz_raw', 'u_Hz', 'sample_rate_Hz', 'snr_dB', 'seconds']),
      ...runs.map((r, i) => row([i + 1, new Date(r.t).toISOString(), r.f, r.u, r.sr, r.snr.toFixed(2), r.sec.toFixed(2)])), '',
      row(['quantity', 'value']), row(['n', S.n]), row(['mean_Hz', S.mean]), row(['s_Hz', S.s]), row(['uA_Hz', S.uA]),
      row(['uB_relative', S.uBrel]), row(['uc_Hz', S.uc]), row(['U_k2_Hz', S.U]), row(['calibrated', S.calibrated])];
    saveUrl(URL.createObjectURL(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' })), `oscilloscope-report-${stamp()}.csv`, true);
  });
  $('repCopy').addEventListener('click', async () => {
    const text = reportLines().join('\n'), b = $('repCopy');
    try { await navigator.clipboard.writeText(text); } catch (e) {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch (e2) { /* bỏ qua */ } ta.remove();
    }
    const old = b.textContent; b.textContent = t('repCopied'); setTimeout(() => { b.textContent = old; }, 1500);
  });
  const stamp = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');

  // ===== Họa âm / THD và lưu WAV (dùng bản ghi gần nhất hpLast = { x, sr, m }) =====
  $('hpThd').addEventListener('click', () => {
    const out = $('hpOut'), h = globalThis.hpLast;
    if (!h) { out.textContent = t('hpNoRec'); return; }
    const r = Precision.harmonics(h.x, h.sr, h.m.f, 8);   // f thô theo đồng hồ máy là đúng: khớp nằm trong miền mẫu
    if (!r) { out.textContent = t('thdFail'); return; }
    const L = [t('thdLine', { p: r.thdPct.toPrecision(3), h: r.hmax })];
    for (let k = 1; k < r.hmax; k++) L.push(t('thdH', { k: k + 1, db: r.db[k].toFixed(1) }));
    out.textContent = L.join('\n');
  });
  function toWav(x, sr) {   // float32 mono, có chunk fact (bắt buộc với định dạng không phải PCM)
    const n = x.length, buf = new ArrayBuffer(58 + n * 4), v = new DataView(buf);
    const tag = (o, s) => { for (let i = 0; i < 4; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    tag(0, 'RIFF'); v.setUint32(4, 50 + n * 4, true); tag(8, 'WAVE'); tag(12, 'fmt '); v.setUint32(16, 18, true);
    v.setUint16(20, 3, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 4, true);
    v.setUint16(32, 4, true); v.setUint16(34, 32, true); v.setUint16(36, 0, true);
    tag(38, 'fact'); v.setUint32(42, 4, true); v.setUint32(46, n, true); tag(50, 'data'); v.setUint32(54, n * 4, true);
    for (let i = 0; i < n; i++) v.setFloat32(58 + i * 4, x[i], true);
    return buf;
  }
  $('hpWav').addEventListener('click', () => {
    const h = globalThis.hpLast;
    if (!h) { $('hpOut').textContent = t('hpNoRec'); return; }
    saveUrl(URL.createObjectURL(new Blob([toWav(h.x, h.sr)], { type: 'audio/wav' })), `oscilloscope-${h.sr}Hz-${stamp()}.wav`, true);
  });

  // ===== Ổn định tần số =====
  let stRes = null;
  $('stRun').addEventListener('click', () => guarded('stProg', 'stOut', async (out, prog) => {
    const sr = audioCtx.sampleRate, seg = Math.round(sr / 2), buf = new Float32Array(seg), fs = [];
    let fill = 0, w = 0;
    const fitSeg = () => {
      if (!fs.length) {   // đoạn đầu: ước lượng thô rồi khớp đầy đủ
        const r0 = estimateFundamental(buf.subarray(seg - 8192), sr);
        if (!r0 || !r0.f) throw new Error('weak');
        const m = Precision.analyze(buf, sr, r0.f);
        if (!m || m.amp < 0.005) throw new Error('weak');
        w = 2 * Math.PI * m.f / sr; fs.push(m.f);
      } else {
        const r = Precision.fit(buf, 0, seg, w, 12);
        if (!r || !(r.amp > 0.005)) throw new Error('weak');
        w = r.w; fs.push(r.w * sr / (2 * Math.PI));
      }
    };
    await hpTap(Number($('stDur').value) || 30, c => {
      let i = 0;
      while (i < c.length) {
        const n = Math.min(c.length - i, seg - fill);
        buf.set(c.subarray(i, i + n), fill); fill += n; i += n;
        if (fill === seg) { fitSeg(); fill = 0; }
      }
    }, pct(prog));
    if (fs.length < 8) throw new Error('weak');
    const S = Precision.stability(fs, 0.5), n = fs.length;
    const s = Math.sqrt(fs.reduce((a, v) => a + (v - S.mean) ** 2, 0) / (n - 1));
    stRes = { S, n };
    $('stCv').hidden = false; stDraw();
    const a1 = S.adev[0].adev;
    out.textContent = [t('stMean', { v: hpFmt(S.mean, s / Math.sqrt(n)), n }),
      t('stDrift', { d: (S.driftPerMin * 1e6).toPrecision(3) }), t('stAdev', { a: a1.toExponential(2) }), t('stNote')].join('\n');
  }));
  function niceTicks(lo, hi, want = 4) {
    const raw = (hi - lo) / want, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
    const step = (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p, out = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(+v.toPrecision(12));
    return out;
  }
  function plot(g, x0, y0, w, h, o, col) {
    const L = 56, R = 12, T = 26, B = 34, pw = w - L - R, ph = h - T - B;
    const tx = (v) => (o.logx ? Math.log10(v) : v), ty = (v) => (o.logy ? Math.log10(v) : v);
    const xs = o.pts.map(p => tx(p[0])), ys = o.pts.map(p => ty(p[1]));
    let xa = Math.min(...xs), xb = Math.max(...xs), ya = Math.min(...ys), yb = Math.max(...ys);
    if (o.logx) { xa = Math.floor(xa); xb = Math.ceil(xb); if (xa === xb) xb++; } else if (xa === xb) xb = xa + 1;
    if (o.logy) { ya = Math.floor(ya); yb = Math.ceil(yb); if (ya === yb) yb++; } else { const d = (yb - ya) || 1; ya -= 0.1 * d; yb += 0.1 * d; }
    const X = v => x0 + L + (tx(v) - xa) / (xb - xa) * pw, Y = v => y0 + T + ph - (ty(v) - ya) / (yb - ya) * ph;
    g.font = '12px system-ui, sans-serif'; g.lineWidth = 1;
    g.fillStyle = col('--cvlabel'); g.textAlign = 'left'; g.fillText(o.title, x0 + L, y0 + 16);
    const xt = o.logx ? Array.from({ length: xb - xa + 1 }, (_, i) => 10 ** (xa + i)) : niceTicks(xa, xb);
    const yt = o.logy ? Array.from({ length: yb - ya + 1 }, (_, i) => 10 ** (ya + i)) : niceTicks(ya, yb);
    const lab = (v, log) => (log ? v.toExponential(0).replace('e+0', 'e0') : String(+v.toPrecision(3)));
    g.strokeStyle = col('--cvgrid'); g.fillStyle = col('--cvlabel');
    g.textAlign = 'center'; xt.forEach(v => { const px = X(v); g.beginPath(); g.moveTo(px, y0 + T); g.lineTo(px, y0 + T + ph); g.stroke(); g.fillText(lab(v, o.logx), px, y0 + h - 14); });
    g.textAlign = 'right'; yt.forEach(v => { const py = Y(v); g.beginPath(); g.moveTo(x0 + L, py); g.lineTo(x0 + L + pw, py); g.stroke(); g.fillText(lab(v, o.logy), x0 + L - 5, py + 4); });
    g.strokeStyle = col('--cvaxis'); g.strokeRect(x0 + L, y0 + T, pw, ph);
    g.save(); g.beginPath(); g.rect(x0 + L, y0 + T, pw, ph); g.clip();
    if (o.fit) { g.setLineDash([5, 4]); g.strokeStyle = col('--cvtrig') || col('--cvlabel'); g.beginPath(); g.moveTo(X(o.fit[0][0]), Y(o.fit[0][1])); g.lineTo(X(o.fit[1][0]), Y(o.fit[1][1])); g.stroke(); g.setLineDash([]); }
    g.strokeStyle = col('--cvwave'); g.fillStyle = col('--cvwave'); g.lineWidth = 1.5; g.beginPath();
    o.pts.forEach((p, i) => (i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])))); g.stroke();
    if (o.pts.length < 80) o.pts.forEach(p => { g.beginPath(); g.arc(X(p[0]), Y(p[1]), 3, 0, 7); g.fill(); });
    g.restore();
  }
  function stDraw() {
    const cv = $('stCv');
    if (!stRes || cv.hidden) return;
    const css = getComputedStyle(document.documentElement), col = n => css.getPropertyValue(n).trim() || css.getPropertyValue('--text').trim() || '#888';
    const W = Math.max(260, (cv.parentElement && cv.parentElement.clientWidth) || 320), wide = W >= 560, H = wide ? 250 : 440, dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.height = H + 'px';
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = col('--cvbg'); g.fillRect(0, 0, W, H);
    const { S, n } = stRes, ppm = S.y.map(v => v * 1e6), tm = (n - 1) / 2;
    let sxy = 0, sxx = 0, my = 0; ppm.forEach(v => { my += v / n; });
    ppm.forEach((v, i) => { sxy += (i - tm) * (v - my); sxx += (i - tm) ** 2; });
    const sl = sxy / sxx, line = i => my + sl * (i - tm);
    const bw = wide ? W / 2 : W, bh = wide ? H : H / 2;
    plot(g, 0, 0, bw, bh, { title: t('stT1'), pts: ppm.map((v, i) => [0.25 + i * 0.5, v]), fit: [[0.25, line(0)], [0.25 + (n - 1) * 0.5, line(n - 1)]] }, col);
    const ad = S.adev.filter(a => a.groups >= 4 && a.adev > 0);
    if (ad.length) plot(g, wide ? bw : 0, wide ? 0 : bh, bw, bh, { title: t('stT2'), logx: true, logy: true, pts: ad.map(a => [a.tau, a.adev]) }, col);
  }
  window.addEventListener('resize', stDraw);
  new MutationObserver(stDraw).observe(document.documentElement, { attributes: true });
  if (document.body) new MutationObserver(stDraw).observe(document.body, { attributes: true });

  // ===== Hai âm / phách =====
  $('twRun').addEventListener('click', () => guarded('twProg', 'twOut', async (out, prog) => {
    const fRef = Number($('refHz').value), ppm = Number($('hpRefU').value) || 0;
    if (!(fRef > 0)) { out.textContent = t('twNoRef'); return; }
    const sr = audioCtx.sampleRate, x = await record(Number($('twDur').value) || 4, pct(prog));
    const pk = Precision.peaks(x, sr, 2);
    if (pk.length < 2) { out.textContent = t('twFew'); return; }
    const near = pk.reduce((a, b) => (Math.abs(b.f - fRef) < Math.abs(a.f - fRef) ? b : a));
    if (Math.abs(near.f / fRef - 1) > 0.05) { out.textContent = t('twFar'); return; }
    const other = pk.find(p => p !== near), a = Precision.analyze2(x, sr, near.f, other.f);
    if (!a) { out.textContent = t('twFail'); return; }
    const i1 = 0, i2 = 1;   // analyze2 giữ thứ tự khởi đầu: [âm chuẩn, âm cần đo]
    const f1 = a.f[i1], f2 = a.f[i2], u1 = a.u[i1], u2 = a.u[i2];
    const fx = fRef * f2 / f1, rel = Math.hypot(u1 / f1, u2 / f2, ppm * 1e-6), ux = fx * rel;
    const df = fx - fRef, udf = Math.hypot(u1, u2) * fRef / f1;
    const L = [t('twL1', { f1: f1.toFixed(4), fr: fRef }), t('twL2', { v: hpFmt(fx, ux) + '', r: hpRel(rel) }), t('twL3', { d: f2.toFixed(4) }),
      t('twL4', { df: hpFmt(df, Math.max(udf, 1e-12)), tb: Math.abs(df) > 0 ? (1 / Math.abs(df)).toPrecision(4) + ' s' : '∞' })];
    if (a.sepHz < 3 / (x.length / sr)) L.push(t('twFail'));
    if (a.sigma > 0 && peak(x) >= 0.99) L.push(t('qClip'));
    out.textContent = L.join('\n');
  }));

  // ===== Tốc độ âm bằng tiếng vang =====
  $('ecRun').addEventListener('click', () => guarded('ecProg', 'ecOut', async (out, prog) => {
    const d = Number($('ecD').value), ud = (Number($('ecUd').value) || 0) / 100, T = Number($('ecT').value);
    if (!(d > 0)) { out.textContent = t('ecNoD'); return; }
    const sr = audioCtx.sampleRate, x = await record(2, pct(prog)), r = Precision.echo(x, sr);
    if (!r) { out.textContent = t('ecNone'); return; }
    const v = 2 * d / r.dt, udt = 0.5 / sr, uv = v * Math.hypot(ud / d, udt / r.dt);
    const L = [t('ecRes', { dt: (r.dt * 1000).toFixed(3), v: v.toFixed(1), u: uv.toFixed(1) })];
    if (Number.isFinite(T)) { const vt = 331.3 * Math.sqrt(1 + T / 273.15); L.push(t('ecTh', { T, vt: vt.toFixed(1), dv: (v - vt).toFixed(1) })); }
    if (r.ncc < 0.3) L.push(t('ecLow', { n: r.ncc.toFixed(2) }));
    if (peak(x) >= 0.99) L.push(t('qClip'));
    out.textContent = L.join('\n');
  }));

  renderReport();
  applyLang();   // điền chuỗi VI/EN cho các phần tử mới
  globalThis.VO_TOOLS = { toWav, hpTap, stDraw };   // để kiểm thử
})();
