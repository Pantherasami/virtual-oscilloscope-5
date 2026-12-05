/*
Dao động ký ảo (Virtual Oscilloscope) v4.0.0
Copyright (C) 2026 Pantherasami

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU General Public License for more details.

You should have received a copy of the GNU General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.
*/

'use strict';

// dsp.js – NSDF + nội suy parabol + trigger theo mức và sườn (không đụng DOM)
const MIN_RMS = 0.008;            // Ngưỡng im lặng
const AC_WINDOW = 4096;           // Cửa sổ tự tương quan (mẫu)
const AC_MAXLAG = 2048;           // Độ trễ tối đa (mẫu); thực tế còn bị giới hạn bởi sampleRate / F_MIN
const F_MIN = 40;                 // Tần số đo tối thiểu (Hz)
const F_MAX = 2500;               // Tần số đo tối đa (Hz)
const CLARITY_MIN = 0.52;         // Ngưỡng độ rõ tuần hoàn tối thiểu
const PEAK_RATIO = 0.88;          // Ưu tiên đỉnh cơ bản đầu tiên >= 88% đỉnh cao nhất (tránh nhảy bậc quãng tám)

// ===== 1. Trigger: cắt mức `level` theo sườn lên hoặc sườn xuống =====
// slope = +1 (sườn lên) hoặc −1 (sườn xuống). level = 0 và sườn lên chính là trigger u = 0 ↑ của v2.0.0.
// Có trễ (hysteresis) chống nhiễu quanh mức trigger; nội suy tuyến tính dưới mẫu để sóng đứng yên tuyệt đối tại x = 0.
// first = true: trả về sườn ĐẦU TIÊN trong [from, to) (dùng cho Single); false: sườn CUỐI CÙNG.
function scanTrigger(x, from, to, level, slope, hyst, first) {
  const L = slope * level;
  let armed = false;
  let best = -1;
  for (let i = Math.max(1, Math.floor(from)); i < to; i++) {
    const v = slope * x[i];
    if (v < L - hyst) {
      armed = true;
    } else if (armed && slope * x[i - 1] < L && v >= L) {
      const prev = slope * x[i - 1];
      const denom = v - prev;
      best = denom !== 0 ? (i - 1 + (L - prev) / denom) : i;
      if (first) return best;
      armed = false;
    }
  }
  return best;
}

// Sườn cuối cùng còn đủ chỗ cho cả khung hình (chế độ Auto và khi Freeze)
function findTrigger(x, span, rms, level, slope) {
  const hyst = Math.max(0.004, 0.15 * rms);
  const maxStart = x.length - Math.ceil(span) - 2;
  if (maxStart < 2) return -1;
  return scanTrigger(x, 1, maxStart, level, slope, hyst, false);
}

function computeRms(x, start, len) {
  const a = Math.max(0, Math.floor(start));
  const b = Math.min(x.length, a + Math.ceil(len));
  let sum = 0;
  for (let i = a; i < b; i++) {
    sum += x[i] * x[i];
  }
  return Math.sqrt(sum / Math.max(1, b - a));
}

// ===== 2. Thuật toán Autocorrelation chuẩn hóa (NSDF) + Nội suy parabol =====
function estimateFundamental(x, sr) {
  const N = Math.min(AC_WINDOW, x.length);
  const off = x.length - N;
  const maxLag = Math.min(AC_MAXLAG, Math.floor(sr / F_MIN), N >> 1);
  const minLag = Math.max(2, Math.floor(sr / F_MAX));

  if (computeRms(x, off, N) < MIN_RMS) return { quiet: true };

  // Khử thành phần một chiều (DC offset) để tránh lệch NSDF
  let mean = 0;
  for (let i = 0; i < N; i++) mean += x[off + i];
  mean /= N;

  const sig = new Float64Array(N);
  const sq = new Float64Array(N + 1);
  for (let i = 0; i < N; i++) {
    const v = x[off + i] - mean;
    sig[i] = v;
    sq[i + 1] = sq[i] + v * v;
  }

  // Tính hàm tự tương quan chuẩn hóa McLeod (NSDF)
  const nsdf = new Float64Array(maxLag + 1);
  for (let tau = 0; tau <= maxLag; tau++) {
    let acf = 0;
    const limit = N - tau;
    for (let j = 0; j < limit; j++) {
      acf += sig[j] * sig[j + tau];
    }
    const norm = sq[limit] + (sq[N] - sq[tau]);
    nsdf[tau] = norm > 0 ? (2 * acf) / norm : 0;
  }

  // Tìm cực đại cục bộ trong từng vùng dương sau lần cắt 0 đầu tiên
  const peaks = [];
  let t = 1;
  while (t < maxLag && nsdf[t] > 0) t++; // Bỏ qua thùy chính tại tau = 0

  while (t < maxLag) {
    while (t < maxLag && nsdf[t] <= 0) t++;
    let bestTau = -1;
    while (t < maxLag && nsdf[t] > 0) {
      if (bestTau < 0 || nsdf[t] > nsdf[bestTau]) {
        bestTau = t;
      }
      t++;
    }
    if (bestTau >= minLag && bestTau > 0 && bestTau < maxLag) {
      peaks.push(bestTau);
    }
  }

  if (peaks.length === 0) return { weak: true, clarity: 0 };

  let maxPeakVal = 0;
  for (const p of peaks) {
    if (nsdf[p] > maxPeakVal) maxPeakVal = nsdf[p];
  }
  if (maxPeakVal < CLARITY_MIN) return { weak: true, clarity: maxPeakVal };

  // Chọn đỉnh đầu tiên đạt >= PEAK_RATIO * maxPeakVal để bắt đúng tần số cơ bản f0
  // thay vì bắt nhầm họa âm bậc cao (2f0, 3f0...) của tiếng đàn, sáo, giọng nói.
  const tau = peaks.find(p => nsdf[p] >= PEAK_RATIO * maxPeakVal);
  if (tau === undefined || tau <= 0 || tau >= maxLag) return null;

  // Nội suy parabol qua 3 điểm (tau - 1, tau, tau + 1) để đạt độ chính xác dưới mẫu
  const y1 = nsdf[tau - 1];
  const y2 = nsdf[tau];
  const y3 = nsdf[tau + 1];
  const denom = y1 - 2 * y2 + y3;
  let delta = denom !== 0 ? (0.5 * (y1 - y3)) / denom : 0;
  if (delta < -0.5) delta = -0.5;
  if (delta > 0.5) delta = 0.5;

  const refinedTau = tau + delta;
  const f = sr / refinedTau;
  if (f < F_MIN || f > F_MAX) return null;

  return { f, clarity: y2 };
}

// samples.js – âm mẫu tổng hợp (sóng cơ bản, nhạc cụ, giọng /a/) để thử lặp lại được
const SAMPLE_WAVES = {   // biên độ các họa âm 1, 2, 3, ... (âm sắc giữ ổn định để đo lặp lại được)
  flute:    [0, 1, 0.25, 0.1, 0.04],
  clarinet: [0, 1, 0, 0.55, 0, 0.3, 0, 0.15, 0, 0.08],
  trumpet:  [0, 1, 0.9, 0.75, 0.6, 0.45, 0.3, 0.2, 0.12, 0.08],
  guitar:   [0, 1, 0.7, 0.5, 0.35, 0.22, 0.12, 0.06],
  piano:    [0, 1, 0.6, 0.38, 0.25, 0.15, 0.09, 0.06, 0.04, 0.02],
  violin:   [0, 1, 0.5, 0.35, 0.3, 0.22, 0.18, 0.12, 0.1, 0.08],
  organ:    [0, 1, 0.8, 0.6, 0.3, 0.4, 0.15, 0.2]
};
const NATIVE_WAVES = { sine: 'sine', square: 'square', triangle: 'triangle', sawtooth: 'sawtooth' };

function makeSynth(ctx, kind, freq) {
  const osc = ctx.createOscillator();
  const out = ctx.createGain();
  out.gain.value = 0.5;
  if (kind === 'voice') {
    osc.type = 'sawtooth';
    out.gain.value = 2;
    [[700, 8], [1100, 10]].forEach(([fc, q]) => {   // hai formant của nguyên âm /a/
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = fc;
      bp.Q.value = q;
      osc.connect(bp);
      bp.connect(out);
    });
  } else {
    const amps = SAMPLE_WAVES[kind];
    if (amps) {
      osc.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(amps.length), Float32Array.from(amps)));
    } else {
      osc.type = NATIVE_WAVES[kind] || 'sine';
    }
    osc.connect(out);
  }
  osc.frequency.value = freq;
  osc.start();
  return {
    out,
    setFreq: f => { osc.frequency.value = f; },
    stop() { try { osc.stop(); } catch (e) { /* đã dừng */ } osc.disconnect(); }
  };
}

// Giải mã .wav/.mp3 theo tần số lấy mẫu của AudioContext (dạng callback để Safari cũ vẫn chạy)
const decode = (ctx, data) => new Promise((ok, fail) => ctx.decodeAudioData(data, ok, fail));

// Nguồn từ file âm thanh (.wav/.mp3): giải mã theo tần số lấy mẫu của AudioContext, phát lặp,
// có phát/tạm dừng và tua. Vị trí phát = offset + (thời gian đã chạy từ lúc bắt đầu) lấy dư theo độ dài file.
async function makeFileSource(ctx, data) {
  const audio = await decode(ctx, data);
  const out = ctx.createGain();
  const dur = audio.duration;
  let src = null, offset = 0, t0 = 0, playing = false;
  const pos = () => (playing ? (offset + ctx.currentTime - t0) % dur : offset);
  function halt() {
    if (src) {
      offset = pos();
      try { src.stop(); } catch (e) { /* đã dừng */ }
      src.disconnect();
      src = null;
    }
    playing = false;
  }
  function play() {
    if (playing) return;
    src = ctx.createBufferSource();   // AudioBufferSourceNode chỉ start được một lần nên mỗi lần phát/tua tạo nút mới
    src.buffer = audio;
    src.loop = true;
    src.connect(out);
    src.start(0, offset);
    t0 = ctx.currentTime;
    playing = true;
  }
  play();
  return {
    out,
    duration: dur,
    setFreq() {},
    getTime: pos,
    isPlaying: () => playing,
    play,
    pause: halt,
    seek(sec) {
      const was = playing;
      halt();
      offset = Math.max(0, Math.min(dur - 0.001, sec));
      if (was) play();
    },
    stop: halt
  };
}

// i18n.js – Tiếng Việt / English
let lang = 'vi';
const I18N = {
  subtitle: ['Dao động ký ảo · Vật lý 11', 'Virtual oscilloscope · Physics 11'],
  lblLang: ['Ngôn ngữ', 'Language'],
  lblTheme: ['Giao diện', 'Theme'],
  stReady: ['Sẵn sàng', 'Ready'],
  stRun: ['Đang thu (Run)', 'Running'],
  stFreeze: ['Dừng hình (Freeze)', 'Frozen'],
  bRec: ['Thu âm', 'Record'],
  bStop: ['Dừng', 'Stop'],
  bPause: ['Tạm dừng', 'Pause'],
  bResume: ['Tiếp tục', 'Resume'],
  kFreq: ['Tần số cơ bản (f)', 'Fundamental frequency (f)'],
  kPeriod: ['Chu kỳ (T = 1000 / f)', 'Period (T = 1000 / f)'],
  kNote: ['Nốt nhạc gần nhất', 'Nearest note'],
  kCells: ['1 chu kỳ trên lưới', 'One period on the grid'],
  kTrig: ['Trigger', 'Trigger'],
  lblN: ['Số chu kỳ n giữa A và B', 'Cycles n between A and B'],
  uCells: ['ô ngang', 'divisions'],
  subPar: ['Tính song song theo f', 'Computed from f'],
  cellsF: ['T / (ms/ô)', 'T / (ms/div)'],
  cellUnit: ['ô', 'div'],
  msDiv: ['ms/ô', 'ms/div'],
  clIdle: ['Độ rõ sóng: —', 'Clarity: —'],
  clRange: ['Chu kỳ yếu (ngoài vùng 40–2500 Hz)', 'Weak periodicity (outside 40–2500 Hz)'],
  clQuiet: ['Tín hiệu quá nhỏ – tăng âm lượng hoặc độ khuếch đại', 'Signal too quiet – raise the volume or gain'],
  clWeak: ['Chu kỳ yếu – độ rõ NSDF {p}%', 'Weak periodicity – NSDF clarity {p}%'],
  clOk: ['Đã khóa – độ rõ NSDF {p}%', 'Locked – NSDF clarity {p}%'],
  noteSub: ['{c} cent · chuẩn {f} Hz', '{c} cents · reference {f} Hz'],
  trLock: ['Đã khóa {s}', 'Locked {s}'],
  trFree: ['Tự do', 'Free'],
  hLock: ['TRIGGER: KHÓA {s} · u = {l}', 'TRIGGER: LOCKED {s} · u = {l}'],
  hFrozen: ['TRIGGER: KHÓA {s} (DỪNG HÌNH)', 'TRIGGER: LOCKED {s} (FROZEN)'],
  hWait: ['TRIGGER: CHỜ TÍN HIỆU', 'TRIGGER: WAITING'],
  hIdle: ['TRIGGER: —', 'TRIGGER: —'],
  hGridIdle: ['{ms} ms/ô · lưới 10×8', '{ms} ms/div · 10×8 grid'],
  hGrid: ['{ms} ms/ô · {spd} mẫu/ô · {g}×', '{ms} ms/div · {spd} samples/div · {g}×'],
  hSpec: ['Phổ FFT · Δf = {df} Hz', 'FFT spectrum · Δf = {df} Hz'],
  spdSub: ['{spd} mẫu/ô · {sr} Hz · Δt = {dt} ms', '{spd} samples/div · {sr} Hz · Δt = {dt} ms'],
  spdIdle: ['— mẫu/ô', '— samples/div'],
  iIdle: ['Chọn nguồn (micro, âm mẫu hoặc file) rồi bấm Thu âm.', 'Choose a source (microphone, test sound or file), then press Record.'],
  iRun: ['Nguồn: {src} · Tần số lấy mẫu thực tế: {sr} Hz · {ms} ms/ô ({spd} mẫu/ô)', 'Source: {src} · Actual sample rate: {sr} Hz · {ms} ms/div ({spd} samples/div)'],
  iCur: [' · Kéo các vạch con trỏ trên đồ thị (hoặc bấm vào đồ thị để đưa vạch gần nhất tới đó).', ' · Drag the cursor lines on the scope (or click the scope to move the nearest line there).'],
  eFile: ['Trình duyệt chặn micro khi mở trực tiếp file://. Hãy chạy qua localhost hoặc HTTPS (âm mẫu vẫn dùng được).', 'The browser blocks the microphone on file://. Use localhost or HTTPS (test sounds still work).'],
  eStart: ['Không thể khởi động nguồn âm: {m}', 'Cannot start the audio source: {m}'],
  eNoFile: ['Hãy chọn một file âm thanh (.wav/.mp3) trước.', 'Choose an audio file (.wav/.mp3) first.'],
  eDecode: ['Không đọc được file âm thanh này.', 'Cannot decode this audio file.'],
  eSnap: ['Không thể lưu ảnh (mở qua http://localhost hoặc HTTPS): {m}', 'Cannot save the image (open via http://localhost or HTTPS): {m}'],
  eEgg: ['Không phát được âm thanh (thiếu assets/fumo.wav?).', 'Cannot play the sound (missing assets/fumo.wav?).'],
  eEggGraph: ['Không nạp được assets/fumo.wav để hiện lên đồ thị (hãy mở qua localhost hoặc HTTPS). Đã phát âm thanh thường.', 'Cannot load assets/fumo.wav for the scope (open via localhost or HTTPS). Played as plain audio.'],
  eSecure: ['Trình duyệt chỉ cho dùng micro qua HTTPS hoặc localhost. Hãy mở trang bằng địa chỉ https://… (âm mẫu vẫn dùng được).', 'The browser only allows the microphone over HTTPS or localhost. Open the page via https://… (test sounds still work).'],
  eDenied: ['Quyền micro đang bị chặn. Bấm biểu tượng ổ khóa cạnh thanh địa chỉ để cho phép lại.', 'Microphone permission is blocked. Use the padlock icon next to the address bar to allow it.'],
  eNoMic: ['Không tìm thấy micro trên thiết bị này.', 'No microphone was found on this device.'],
  srcFumo: ['Fumo (bấm hình)', 'Fumo (click the figure)'],
  eggTip: ['Bấm để phát tiếng Fumo lên đồ thị', 'Click to play the Fumo sound on the scope'],
  langTip: ['Tiếng Việt · bấm để chuyển sang English', 'English · click to switch to Tiếng Việt'],
  fVol: ['Âm lượng loa', 'Speaker volume'],
  fSeek: ['Tua file âm thanh', 'Seek in audio file'],
  bPlay: ['▶ Phát', '▶ Play'],
  bPauseAud: ['⏸ Tạm dừng phát', '⏸ Pause playback'],
  fMeasure: ['Cách đo chu kỳ', 'Period measurement'],
  mAuto: ['Tự động (phần mềm)', 'Automatic (software)'],
  mManual: ['Đo tay (con trỏ A/B)', 'Manual (cursors A/B)'],
  clManual: ['Đo tay: kéo vạch A, B trên đồ thị (nên bấm Tạm dừng trước)', 'Manual: drag lines A, B on the scope (Pause first is easier)'],
  eNoF: ['Chưa có tần số hợp lệ để ghi.', 'No valid frequency to log yet.'],
  pTest: ['Test · Nguồn âm', 'Test · Sound source'],
  fSource: ['Nguồn', 'Source'],
  srcMic: ['Micro', 'Microphone'],
  srcPhone: ['Micro điện thoại (qua mạng)', 'Phone microphone (over network)'],
  ePhoneWait: ['Điện thoại chưa kết nối. Mở trang ghi âm trên điện thoại và nhập mã phòng.', 'Phone not connected yet. Open the recorder page on the phone and enter the room code.'],
  phWait: ['Quét mã QR bằng điện thoại (hoặc gửi liên kết) để ghép đôi. Mã chỉ dùng cho phiên này.', 'Scan the QR code with the phone (or send the link) to pair. The code works for this session only.'],
  phBye: ['Điện thoại đã ngắt. Quét lại mã QR hoặc mở lại liên kết để nối tiếp.', 'Phone disconnected. Scan the QR again or reopen the link to continue.'],
  phExp: ['Phiên đã hết hạn nên đã tạo mã mới. Hãy quét lại.', 'The session expired, so a new code was created. Please scan again.'],
  pCopy: ['Sao chép liên kết', 'Copy link'],
  pCopied: ['Đã sao chép', 'Copied'],
  pNew: ['Tạo mã mới', 'New code'],
  snTitle: ['Gửi âm thanh tới máy tính', 'Send audio to the computer'],
  snHint: ['Đặt điện thoại gần nguồn âm và giữ màn hình sáng. Âm thanh chỉ được truyền đi, không được lưu lại.', 'Keep the phone close to the sound source with the screen on. Audio is only streamed, never stored.'],
  snStart: ['Bắt đầu gửi', 'Start sending'],
  snStop: ['Dừng', 'Stop'],
  snExit: ['Thoát chế độ này', 'Leave this mode'],
  snConn: ['Đang kết nối…', 'Connecting…'],
  snRetry: ['Mất kết nối, đang nối lại…', 'Connection lost, reconnecting…'],
  snAuth: ['Liên kết đã hết hạn hoặc không hợp lệ. Hãy quét lại mã QR trên máy tính.', 'The link expired or is invalid. Scan the QR code on the computer again.'],
  snRep: ['Một điện thoại khác đã thay thế thiết bị này.', 'Another phone has replaced this device.'],
  snSending: ['Đang gửi · {sr} Hz · {n} gói', 'Sending · {sr} Hz · {n} packets'],
  snErr: ['Không bắt đầu được: {m}', 'Could not start: {m}'],
  qGlitch: ['Âm thanh từ điện thoại bị gián đoạn nên số đo tạm ẩn để tránh sai.', 'Audio from the phone was interrupted, so the reading is hidden for now to avoid errors.'],
  qClip: ['Tín hiệu bị cắt đỉnh (clipping): đưa micro ra xa nguồn âm hoặc giảm âm lượng.', 'The signal is clipping: move the microphone away from the source or lower the volume.'],
  qFx: ['Thiết bị vẫn bật khử ồn/tự chỉnh âm lượng nên biên độ và dạng sóng có thể sai.', 'This device still applies noise suppression / auto gain, so amplitude and waveform may be wrong.'],
  phOn: ['Điện thoại đã kết nối ({sr} Hz).', 'Phone connected ({sr} Hz).'],
  phErr: ['Không nối được máy chủ trung chuyển.', 'Cannot reach the relay server.'],
  phRate: ['Điện thoại đổi tần số lấy mẫu; hãy bấm Start lại.', 'The phone changed its sample rate; press Start again.'],
  srcFile: ['Mở file âm thanh (.wav/.mp3)', 'Open audio file (.wav/.mp3)'],
  gBasic: ['Sóng cơ bản', 'Basic waves'],
  sSine: ['Sine', 'Sine'],
  sSquare: ['Vuông', 'Square'],
  sTri: ['Tam giác', 'Triangle'],
  sSaw: ['Răng cưa', 'Sawtooth'],
  gInst: ['Nhạc cụ', 'Instruments'],
  iFlute: ['Sáo', 'Flute'],
  iClar: ['Clarinet', 'Clarinet'],
  iTrump: ['Trumpet', 'Trumpet'],
  iGuit: ['Guitar', 'Guitar'],
  iPiano: ['Piano', 'Piano'],
  iViolin: ['Violin', 'Violin'],
  iOrgan: ['Organ', 'Organ'],
  gVoice: ['Giọng', 'Voice'],
  sVoice: ['Giọng /a/', 'Voice /a/'],
  fPitch: ['Cao độ', 'Pitch'],
  gFixed: ['Tần số cố định', 'Fixed frequency'],
  gGuitar: ['Dây đàn guitar chuẩn', 'Standard guitar strings'],
  gString: ['Dây', 'String'],
  gNotes: ['Nốt nhạc (quãng 3–5, thêm Đô6)', 'Notes (octaves 3–5, plus C6)'],
  chkSpk: ['Phát ra loa', 'Play through speaker'],
  fFile: ['File âm thanh', 'Audio file'],
  pScale: ['Thang đo', 'Scale'],
  fView: ['Chế độ xem', 'View'],
  vTime: ['Đồ thị u(t)', 'Waveform u(t)'],
  vSpec: ['Phổ FFT', 'FFT spectrum'],
  fScale: ['Thang thời gian (ms/ô)', 'Time base (ms/div)'],
  chkAuto: ['Tự động chỉnh biên độ', 'Auto amplitude'],
  fGain: ['Độ khuếch đại (biên độ)', 'Gain (amplitude)'],
  autoTag: [' (tự động)', ' (auto)'],
  uHint: ['u: li độ, đơn vị tương đối (mẫu chuẩn hóa trong [−1; 1]).', 'u: displacement in relative units (samples normalized to [−1, 1]).'],
  bSnap: ['Lưu ảnh PNG', 'Save PNG'],
  pLog: ['Bảng đo kiểm định · δ = |f_đo − f_chuẩn| / f_chuẩn × 100%', 'Verification log · δ = |f_meas − f_ref| / f_ref × 100%'],
  fRef: ['Tần số chuẩn (Hz)', 'Reference frequency (Hz)'],
  bAdd: ['Ghi lần đo', 'Log measurement'],
  bClear: ['Xóa bảng', 'Clear'],
  bCsv: ['Tải CSV', 'Download CSV'],
  thNo: ['STT', '#'],
  thSrc: ['Nguồn', 'Source'],
  thRef: ['f chuẩn (Hz)', 'f ref (Hz)'],
  thSoft: ['f phần mềm (Hz)', 'f software (Hz)'],
  thDS: ['δ (%)', 'δ (%)'],
  thHand: ['f đo tay (Hz)', 'f manual (Hz)'],
  thDH: ['δ tay (%)', 'δ manual (%)'],
  lgEmpty: ['Chưa có lần đo nào. Bấm "Đo tự động" (hoặc "Ghi lần đo" ở chế độ thủ công).', 'No measurements yet. Press "Run automatic" (or "Log measurement" in manual mode).'],
  lgNoRef: ['Nhập tần số chuẩn để tính sai số δ.', 'Enter a reference frequency to compute the error δ.'],
  lgSum: ['f_tb ({n} lần, f chuẩn = {r} Hz) = {f}{sd} Hz · δ = {d}%', 'f_avg ({n} runs, f ref = {r} Hz) = {f}{sd} Hz · δ = {d}%'],
  lgOk: ['Đạt (≤ {th}%)', 'Pass (≤ {th}%)'],
  lgNo: ['Chưa đạt (> {th}%)', 'Not yet (> {th}%)'],
  snapTxt: ['f = {f} Hz · T = {T} ms · {c} ô/chu kỳ · {ms} ms/ô · {time}', 'f = {f} Hz · T = {T} ms · {c} div/period · {ms} ms/div · {time}'],
  // ===== v2.1.0 =====
  bMenu: ['Công cụ đo', 'Tools'],
  // v2.2.0: tab Kiểm định, chip, thẻ kết quả
  tabTools: ['Trigger & con trỏ', 'Trigger & cursors'],
  tabCheck: ['Kiểm định', 'Verify'],
  hintCheck: ['Nhập tần số chuẩn → bấm Đo tự động → đọc kết quả. Muốn ghi từng lần bằng tay, mở "Tùy chọn".', 'Enter the reference frequency → press Run automatic → read the verdict. To log by hand, open "Options".'],
  pOpts: ['Tùy chọn (cách ghi, số lần, ngưỡng)', 'Options (mode, runs, threshold)'],
  pTable: ['Bảng chi tiết ({n} dòng)', 'Detail table ({n} rows)'],
  pMore: ['Chi tiết đo', 'Measurement details'],
  chipRun: ['Kiểm định: đang đo {g}/{n}…', 'Verify: measuring {g}/{n}…'],
  chipRes: ['Kiểm định: {ok} · δ = {d}%', 'Verify: {ok} · δ = {d}%'],
  passShort: ['Đạt', 'Pass'],
  failShort: ['Chưa đạt', 'Not yet'],
  pDrawer: ['Công cụ đo', 'Measurement tools'],
  bClose: ['Đóng', 'Close'],
  // v2.3.0: hướng dẫn sử dụng, tab Trigger & con trỏ
  bHelp: ['Hướng dẫn', 'Guide'],
  // v3.0.0: chọn ms/ô tự động, toàn màn hình
  bAutoScale: ['Chọn ms/ô tự động', 'Auto-set ms/div'],
  eAutoNo: ['Chưa có tần số để chọn thang. Hãy thu tín hiệu đủ rõ rồi bấm lại.', 'No frequency yet to pick a scale from. Record a clear signal, then try again.'],
  tFs: ['Toàn màn hình', 'Fullscreen'],
  // v3.1.0: đo chính xác cao
  pHp: ['Đo chính xác cao (khớp đường sin)', 'High-precision measurement (sine fit)'],
  hintHp: ['Ghi liên tục 1–8 giây từ nguồn đang chạy rồi khớp đường sin để tìm tần số kèm độ không đảm bảo (1σ). Độ lặp lại có thể đạt cỡ 10⁻⁸ với âm sạch, nhưng sai số tuyệt đối còn phụ thuộc đồng hồ lấy mẫu của thiết bị (thường vài chục ppm). Nhập tần số của nguồn chuẩn vào ô "Tần số chuẩn" phía trên rồi bấm "Hiệu chuẩn đồng hồ" để bù; sau đó độ chính xác không thể tốt hơn chính nguồn chuẩn.', 'Records 1–8 s continuously from the running source and fits a sine to get the frequency with its uncertainty (1σ). Repeatability can reach about 10⁻⁸ for a clean tone, but absolute accuracy also depends on the device sampling clock (typically tens of ppm). Enter your standard source frequency in "Reference frequency" above and press "Calibrate clock" to correct it; afterwards the accuracy cannot be better than the standard itself.'],
  fHpDur: ['Thời gian ghi', 'Recording time'],
  fHpRefU: ['Độ không đảm bảo của nguồn chuẩn (ppm)', 'Reference uncertainty (ppm)'],
  bHpRun: ['Đo chính xác cao', 'Measure (high precision)'],
  bHpCal: ['Hiệu chuẩn đồng hồ', 'Calibrate clock'],
  bHpClr: ['Xoá hiệu chuẩn', 'Clear calibration'],
  hpRec: ['Đang ghi… {p}%', 'Recording… {p}%'],
  hpNoRun: ['Hãy bấm Thu để nguồn âm chạy trước khi đo.', 'Start the audio source first (Record), then measure.'],
  hpNoRef: ['Hãy nhập "Tần số chuẩn" (Hz) của nguồn chuẩn trước khi hiệu chuẩn.', 'Enter the reference frequency (Hz) of your standard source before calibrating.'],
  hpWeak: ['Tín hiệu quá nhỏ hoặc không có âm đơn rõ ràng. Hãy đưa nguồn lại gần hơn và dùng một âm sin thuần.', 'The signal is too weak or has no clear single tone. Move the source closer and use a pure sine tone.'],
  hpStopped: ['Nguồn âm đã dừng trong lúc ghi.', 'The source stopped during recording.'],
  hpErr: ['Không đo được: {m}', 'Could not measure: {m}'],
  hpRaw: ['Chưa hiệu chuẩn:  f = {v}  (±{r}, 1σ)', 'Uncalibrated:  f = {v}  (±{r}, 1σ)'],
  hpCalLine: ['Đã hiệu chuẩn:  f = {v}  (±{r})  [k = {k}, chuẩn {ref} Hz]', 'Calibrated:  f = {v}  (±{r})  [k = {k}, reference {ref} Hz]'],
  hpInfo: ['Biên độ {a} · SNR {s} dB · {n} mẫu ({sec} s)', 'Amplitude {a} · SNR {s} dB · {n} samples ({sec} s)'],
  hpCalSaved: ['Đã lưu hiệu chuẩn: k = {k} (độ không đảm bảo của phép hiệu chuẩn ±{r}). Chỉ đúng cho đúng thiết bị này ở tần số lấy mẫu {sr} Hz và trôi dần theo nhiệt độ, nên hãy làm lại trước mỗi buổi đo.', 'Calibration saved: k = {k} (calibration uncertainty ±{r}). Valid only for this device at {sr} Hz sampling and drifts with temperature, so redo it before each session.'],
  hpCalBad: ['Số đo {f} Hz lệch quá 0,1% so với chuẩn {r} Hz. Hãy kiểm tra tần số chuẩn đã nhập và nguồn đang đo.', 'The measured {f} Hz differs from the {r} Hz reference by more than 0.1%. Check the reference you entered and the source being measured.'],
  hpCleared: ['Đã xoá hiệu chuẩn.', 'Calibration cleared.'],
  wNoCal: ['Chưa hiệu chuẩn: sai số tuyệt đối chủ yếu do đồng hồ lấy mẫu của thiết bị (thường vài chục ppm). Dùng nguồn chuẩn và "Hiệu chuẩn đồng hồ" để bù.', 'Not calibrated: absolute error is mainly the device sampling clock (typically tens of ppm). Use a standard source and "Calibrate clock" to correct it.'],
  wDrift: ['Tần số của nguồn trôi trong lúc ghi (các đoạn lệch nhau nhiều hơn mức nhiễu); kết quả chỉ là giá trị trung bình.', 'The source frequency drifted during recording (segments differ more than noise explains); the result is only an average.'],
  wSnr: ['SNR thấp (dưới 20 dB): độ không đảm bảo lớn hơn. Dùng âm sạch hơn hoặc ghi lâu hơn.', 'Low SNR (below 20 dB): larger uncertainty. Use a cleaner tone or record longer.'],
  wCalSr: ['Hiệu chuẩn đã lưu ứng với tần số lấy mẫu {a} Hz, khác {b} Hz hiện tại nên không được áp dụng.', 'The saved calibration is for {a} Hz sampling, which differs from the current {b} Hz, so it is not applied.'],
  helpTitle: ['Hướng dẫn sử dụng', 'User guide'],
  helpBody: [`<h3>Bắt đầu nhanh</h3>
<ol>
<li>Ở khung <b>Test · Nguồn âm</b>, chọn nguồn: <b>Micro</b>, <b>File âm thanh</b> hoặc một âm mẫu. Micro cần trang chạy bằng HTTPS (hoặc localhost) và bạn phải cho phép trình duyệt dùng micro.</li>
<li>Bấm <b>Thu âm</b>. Sóng hiện đứng yên trên đồ thị; đọc <b>f</b> (tần số), <b>T</b> (chu kì) và nốt nhạc ngay dưới đồ thị.</li>
<li>Ở khung <b>Thang đo</b>, chỉnh <b>Thang thời gian</b> (ms/ô) cho vừa 2–3 chu kì; bật <b>Tự động chỉnh biên độ</b> để sóng luôn vừa khung.</li>
<li>Bấm <b>Tạm dừng</b> để giữ khung hình, <b>Tiếp tục</b> để chạy lại. <b>Lưu ảnh PNG</b> lưu đồ thị kèm số đo.</li>
</ol>
<h3>Đọc màn hình</h3>
<p>Lưới 10 × 8 ô. Trục dọc ở mép trái là gốc thời gian (điểm trigger); số dưới trục ngang là ms. Vạch đứt "1T" cho biết một chu kì chiếm bao nhiêu ô. "Đã khóa" nghĩa là sóng đứng yên theo trigger; "Tự do" nghĩa là chưa tìm được sườn trigger nên sóng có thể trôi.</p>
<h3>Đo bằng con trỏ</h3>
<p>Mở <b>☰ Công cụ đo → Trigger &amp; con trỏ</b> và bật con trỏ. Kéo <b>A, B</b> để đo Δt (và 1/Δt); kéo <b>C, D</b> để đo ΔU. Hoặc chọn <b>Đo tay</b> ở khung Thang đo rồi nhập số chu kì <b>n</b> giữa A và B: T = Δt/n, f = n/Δt.</p>
<h3>Bắt một sự kiện (Single)</h3>
<p>Ở mục <b>Trigger</b>, chọn <b>Một lần (Single)</b>, kéo vạch cam trên đồ thị (hoặc thanh trượt) tới mức cao hơn nhiễu nền, rồi bấm <b>Sẵn sàng</b>. Khi tín hiệu cắt mức, đồ thị tự dừng; bấm <b>Bắt lại</b> cho lần sau.</p>
<h3>Kiểm định độ chính xác</h3>
<p>Mở <b>☰ Công cụ đo → Kiểm định</b>, nhập tần số chuẩn (âm mẫu có sẵn thì tự điền) rồi bấm <b>Đo tự động</b>. Máy ghi 3–30 lần và cho kết luận <b>Đạt / Chưa đạt</b> theo ngưỡng sai số. Mở <i>Bảng chi tiết</i> để xem từng dòng và tải CSV.</p>
<h3>Phím tắt</h3>
<p><kbd>Space</kbd> Tạm dừng/Tiếp tục · <kbd>R</kbd> Thu/Dừng · <kbd>A</kbd> Sẵn sàng (Single). Trên đồ thị: phím <kbd>1</kbd>–<kbd>5</kbd> chọn A, B, C, D hoặc mức trigger, mũi tên để dịch (giữ <kbd>Shift</kbd> để dịch nhanh).</p>
<h3>Mẹo</h3>
<ul>
<li>Đo bằng micro: để nguồn âm gần micro, hạn chế ồn nền. Tiếng có nhiều họa âm (nhạc cụ, giọng nói) khó đo hơn âm sin.</li>
<li>Kết quả phụ thuộc tần số lấy mẫu của thiết bị (hiện ở dòng thông tin dưới đồ thị).</li>
<li>Single dừng hình chậm hơn sự kiện tối đa một bề rộng màn hình.</li>
</ul>
<h3>Micro điện thoại, toàn màn hình, dùng offline</h3>
<ul>
<li>Chọn nguồn <b>Micro điện thoại</b>: màn hình hiện mã QR. Quét bằng camera điện thoại, bấm <b>Bắt đầu gửi</b>, rồi bấm nút Thu trên máy tính (hoặc phím R). Mã chỉ dùng cho phiên này (tối đa 3 giờ); bấm <b>Tạo mã mới</b> nếu lỡ để lộ.</li>
<li>Đặt điện thoại gần nguồn âm và giữ màn hình sáng. Nếu hiện cảnh báo gián đoạn, cắt đỉnh hoặc "vẫn bật xử lý", hãy làm theo gợi ý rồi đo lại.</li>
<li><b>Chọn ms/ô tự động</b> đặt thang để thấy khoảng 2–3 chu kỳ. Nút ở góc đồ thị bật <b>toàn màn hình</b> (có thể không có trên iPhone).</li>
<li>Có thể <b>cài trang như ứng dụng</b> (menu trình duyệt → Cài đặt ứng dụng / Thêm vào màn hình chính). Khi mất mạng, phần đo bằng micro của máy và âm mẫu vẫn chạy; micro điện thoại thì cần mạng.</li>
</ul>
<h3>Đo chính xác cao</h3>
<ul>
<li>Trong tab Kiểm định, mục <b>Đo chính xác cao</b> ghi liên tục 1–8 giây rồi khớp đường sin, cho tần số kèm độ không đảm bảo (1σ). Dùng âm sin thuần, đủ lớn nhưng không bị cắt đỉnh.</li>
<li>Sai số tuyệt đối còn bị đồng hồ lấy mẫu của thiết bị chi phối (thường vài chục ppm). Để bù: nhập <b>Tần số chuẩn</b> của một nguồn chuẩn, bấm <b>Hiệu chuẩn đồng hồ</b>, rồi đo như thường. Độ chính xác sau đó không tốt hơn chính nguồn chuẩn; hãy hiệu chuẩn lại trước mỗi buổi đo.</li>
<li>Cùng mục này: mỗi lần đo được thêm vào <b>báo cáo</b> (trung bình, loại A + loại B, U với k = 2; xuất CSV hoặc sao chép), có nút <b>Họa âm / THD</b> và <b>Lưu bản ghi WAV</b>. Các mục <b>Ổn định tần số</b>, <b>Hai âm / phách</b> (đo theo tỉ số, triệt tiêu sai số đồng hồ lấy mẫu) và <b>Tốc độ âm</b> (tiếng vang) nằm ngay bên dưới.</li>
</ul>`, `<h3>Quick start</h3>
<ol>
<li>In the <b>Test · Sound source</b> box, pick a source: <b>Microphone</b>, <b>Audio file</b> or a test sound. The microphone needs the page to run over HTTPS (or localhost) and your permission in the browser.</li>
<li>Press <b>Record</b>. The wave holds still on the scope; read <b>f</b> (frequency), <b>T</b> (period) and the musical note right below it.</li>
<li>In the <b>Scale</b> box, set the <b>Time base</b> (ms/div) so 2–3 periods fit; keep <b>Auto amplitude</b> on so the wave always fits the screen.</li>
<li>Press <b>Pause</b> to hold the frame and <b>Resume</b> to run again. <b>Save PNG</b> saves the scope with the readings.</li>
</ol>
<h3>Reading the screen</h3>
<p>The grid is 10 × 8 divisions. The vertical axis at the left edge is time zero (the trigger point); numbers under the horizontal axis are ms. The dashed "1T" line shows how many divisions one period takes. "Locked" means the wave is held steady by the trigger; "Free" means no trigger edge was found, so the wave may drift.</p>
<h3>Measuring with cursors</h3>
<p>Open <b>☰ Tools → Trigger &amp; cursors</b> and switch the cursors on. Drag <b>A, B</b> to measure Δt (and 1/Δt); drag <b>C, D</b> to measure ΔU. Or choose <b>Manual</b> in the Scale box and enter the number of periods <b>n</b> between A and B: T = Δt/n, f = n/Δt.</p>
<h3>Catching one event (Single)</h3>
<p>Under <b>Trigger</b>, choose <b>Single</b>, drag the orange line on the scope (or the slider) to a level above the background noise, then press <b>Arm</b>. When the signal crosses the level the scope freezes by itself; press <b>Re-arm</b> for the next one.</p>
<h3>Checking accuracy</h3>
<p>Open <b>☰ Tools → Verify</b>, type the reference frequency (filled in for built-in test sounds) and press <b>Run automatic</b>. The app logs 3–30 measurements and gives a <b>Pass / Not yet</b> verdict against the error threshold. Open <i>Detail table</i> to see every row and download the CSV.</p>
<h3>Shortcuts</h3>
<p><kbd>Space</kbd> Pause/Resume · <kbd>R</kbd> Record/Stop · <kbd>A</kbd> Arm (Single). On the scope: keys <kbd>1</kbd>–<kbd>5</kbd> pick A, B, C, D or the trigger level, arrow keys move it (hold <kbd>Shift</kbd> for big steps).</p>
<h3>Tips</h3>
<ul>
<li>With the microphone, keep the sound source close and the room quiet. Sounds with many harmonics (instruments, voice) are harder to measure than a sine wave.</li>
<li>Results depend on your device sample rate (shown in the info line under the scope).</li>
<li>Single freezes up to one screen width after the event.</li>
</ul>
<h3>Phone microphone, fullscreen, offline use</h3>
<ul>
<li>Choose the <b>Phone microphone</b> source: a QR code appears. Scan it with the phone camera, tap <b>Start sending</b>, then press Record on the computer (or the R key). The code works for this session only (up to 3 hours); press <b>New code</b> if it may have been exposed.</li>
<li>Keep the phone close to the sound source with the screen on. If a warning about interruptions, clipping or "still applies processing" appears, follow its hint and measure again.</li>
<li><b>Auto-set ms/div</b> picks a scale that shows about 2–3 periods. The button in the corner of the graph switches to <b>fullscreen</b> (it may be missing on iPhone).</li>
<li>You can <b>install the page as an app</b> (browser menu → Install app / Add to Home screen). Offline, measuring with the device's own microphone and the test sounds still works; the phone microphone needs a connection.</li>
</ul>
<h3>High-precision measurement</h3>
<ul>
<li>In the Check tab, <b>High-precision measurement</b> records 1–8 s continuously and fits a sine, giving the frequency with its uncertainty (1σ). Use a pure sine tone that is loud enough but not clipped.</li>
<li>Absolute error is still dominated by the device sampling clock (typically tens of ppm). To correct it: enter the <b>Reference frequency</b> of a standard source, press <b>Calibrate clock</b>, then measure as usual. The accuracy afterwards cannot be better than the standard itself; recalibrate before each session.</li>
<li>Same section: every run is added to a <b>report</b> (mean, type A + type B, U with k = 2; export CSV or copy), with <b>Harmonics / THD</b> and <b>Save recording (WAV)</b> buttons. <b>Frequency stability</b>, <b>Two tones / beats</b> (ratio measurement cancels the sampling-clock error) and <b>Speed of sound</b> (echo) sit right below.</li>
</ul>`],
  pTrig: ['Trigger', 'Trigger'],
  fTrigMode: ['Chế độ trigger', 'Trigger mode'],
  tmAuto: ['Tự động (chạy liên tục)', 'Auto (continuous)'],
  tmSingle: ['Một lần (Single) – tự dừng', 'Single – stops by itself'],
  fSlope: ['Sườn', 'Slope'],
  slRise: ['Sườn lên ↑', 'Rising ↑'],
  slFall: ['Sườn xuống ↓', 'Falling ↓'],
  fLevel: ['Mức trigger', 'Trigger level'],
  hintTrig: ['Single: bấm Sẵn sàng, khi tín hiệu cắt mức trigger đồ thị tự dừng đúng khung đó. Kéo vạch cam trên đồ thị để chỉnh mức.', 'Single: press Arm; when the signal crosses the level the scope freezes on exactly that frame. Drag the orange line on the scope to set the level.'],
  bArm: ['Sẵn sàng', 'Arm'],
  bArmed: ['Đang chờ…', 'Waiting…'],
  bRearm: ['Bắt lại', 'Re-arm'],
  stArmed: ['Đang chờ trigger (Single)', 'Armed – waiting (Single)'],
  stCaught: ['Đã bắt trigger – dừng hình', 'Triggered – frozen'],
  hArmed: ['TRIGGER: SINGLE – ĐANG CHỜ {s}', 'TRIGGER: SINGLE – WAITING {s}'],
  hCaught: ['TRIGGER: SINGLE – ĐÃ BẮT, DỪNG HÌNH', 'TRIGGER: SINGLE – CAPTURED, FROZEN'],
  pCur: ['Con trỏ đo', 'Measurement cursors'],
  cT: ['Con trỏ thời gian A, B (vạch dọc)', 'Time cursors A, B (vertical)'],
  cU: ['Con trỏ biên độ C, D (vạch ngang)', 'Amplitude cursors C, D (horizontal)'],
  hintCur: ['Kéo vạch trên đồ thị, hoặc bấm vào chỗ trống để đưa vạch gần nhất tới đó. Bàn phím: chọn đồ thị, phím 1–5 chọn A, B, C, D, mức trigger; mũi tên để dịch (giữ Shift: bước lớn).', 'Drag a line on the scope, or click an empty spot to bring the nearest line there. Keyboard: focus the scope, keys 1–5 pick A, B, C, D, trigger level; arrows move it (hold Shift for big steps).'],
  kCur: ['Con trỏ đo', 'Cursors'],
  curSubF: ['1/Δt = {f} Hz', '1/Δt = {f} Hz'],
  curSubN: ['n = {n} → f = n/Δt = {f} Hz · T = {T} ms', 'n = {n} → f = n/Δt = {f} Hz · T = {T} ms'],
  curSubU: ['C = {c} · D = {d} · ΔU = {du}', 'C = {c} · D = {d} · ΔU = {du}'],
  curTxtT: ['Δt = {dt} ms · 1/Δt = {f} Hz', 'Δt = {dt} ms · 1/Δt = {f} Hz'],
  curTxtN: ['Δt = {dt} ms · n = {n} → f = {f} Hz', 'Δt = {dt} ms · n = {n} → f = {f} Hz'],
  canvasLbl: ['Đồ thị dao động ký. Phím 1–5 chọn con trỏ, mũi tên để dịch chuyển.', 'Oscilloscope screen. Keys 1–5 pick a cursor, arrow keys move it.'],
  fLogMode: ['Cách ghi bảng đo', 'How the table is filled'],
  lmAuto: ['Tự động (máy đo)', 'Automatic (the machine measures)'],
  lmManual: ['Thủ công (bấm Ghi lần đo)', 'Manual (press Log measurement)'],
  fRuns: ['Số lần đo tự động', 'Automatic runs'],
  fThresh: ['Ngưỡng đạt δ (%)', 'Pass threshold δ (%)'],
  bRun: ['Đo tự động', 'Run automatic'],
  bRunStop: ['Dừng đo', 'Stop run'],
  lpRun: ['Đang đo tự động: {g}/{n} lần…', 'Measuring automatically: {g}/{n}…'],
  lpWait: [' Chờ tín hiệu ổn định.', ' Waiting for a stable signal.'],
  lpFrozen: ['Đang tạm dừng ({g}/{n}) – bấm Tiếp tục để máy đo tiếp.', 'Paused ({g}/{n}) – press Resume to continue.'],
  lpDone: ['Xong: đã ghi {g} lần đo.', 'Done: {g} measurements logged.'],
  lpTimeout: ['Hết thời gian: tín hiệu chưa đủ ổn định (đã ghi {g}/{n} lần).', 'Timeout: the signal was not stable enough ({g}/{n} logged).'],
  lpStopped: ['Đã dừng ở {g}/{n} lần đo.', 'Stopped at {g}/{n}.'],
  thClar: ['Độ rõ (%)', 'Clarity (%)'],
  ftLic: [
    'Copyright (C) 2026 Pantherasami<br>Phần mềm tự do, phát hành theo <a href="https://www.gnu.org/licenses/gpl-3.0.html" target="_blank" rel="noopener">GNU GPL v3.0</a>, không kèm bảo đảm nào · <a href="https://github.com/Pantherasami/virtual-oscilloscope-5" target="_blank" rel="noopener">Mã nguồn</a> · v4.0.0',
    'Copyright (C) 2026 Pantherasami<br>Free software released under the <a href="https://www.gnu.org/licenses/gpl-3.0.html" target="_blank" rel="noopener">GNU GPL v3.0</a>, with no warranty · <a href="https://github.com/Pantherasami/virtual-oscilloscope-5" target="_blank" rel="noopener">Source code</a> · v4.0.0'
  ]
};

function t(key, vars) {
  const pair = I18N[key] || [key, key];
  const text = pair[lang === 'vi' ? 0 : 1];
  return vars ? text.replace(/\{(\w+)\}/g, (_, n) => (n in vars ? vars[n] : '')) : text;
}

// scope.js – vẽ lưới 10×8, sóng, mức trigger, con trỏ đo (chỉ canvas, không đụng DOM khác)
const COLS = 10;

// Chọn ms/ô sao cho thấy khoảng `cycles` chu kỳ trên COLS ô (chọn thang gần nhất theo tỉ lệ)
function pickScale(f, opts, cycles = 2.5, cols = COLS) {
  const target = (1000 / f) * cycles / cols;
  let best = opts[0];
  for (const o of opts) if (Math.abs(Math.log(o / target)) < Math.abs(Math.log(best / target))) best = o;
  return best;
}
const ROWS = 8;
const canvas = document.getElementById('scope');
const ctx2d = canvas.getContext('2d');
let COLOR_BG, COLOR_GRID, COLOR_SUBGRID, COLOR_AXIS, COLOR_WAVE, COLOR_TRIG, COLOR_PERIOD_GUIDE, COLOR_LABEL, COLOR_CUR;
let UNIT = 1;   // điểm ảnh canvas trên mỗi px CSS; mọi kích thước nét/chữ tính theo px CSS rồi nhân UNIT

// Màu canvas lấy từ biến CSS của giao diện đang chọn (Light / Dark / FUMO)
function readTheme() {
  const cs = getComputedStyle(document.documentElement);
  const v = n => cs.getPropertyValue(n).trim();
  COLOR_BG = v('--cvbg'); COLOR_GRID = v('--cvgrid'); COLOR_SUBGRID = v('--cvsub'); COLOR_AXIS = v('--cvaxis');
  COLOR_WAVE = v('--cvwave'); COLOR_TRIG = v('--cvtrig'); COLOR_PERIOD_GUIDE = v('--cvguide'); COLOR_LABEL = v('--cvlabel');
  COLOR_CUR = v('--cvcur');
}

// Canvas bám theo kích thước THẬT trên màn hình × devicePixelRatio (màn hình gập mở ra/gập vào, xoay, thu phóng
// đều vẽ lại sắc nét). Tỉ lệ khung do CSS quyết định (aspect-ratio), nên đổi kích thước canvas ở đây không gây lặp.
function fitCanvas() {
  const r = canvas.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  let w = Math.round(r.width * dpr);
  let h = Math.round(r.height * dpr);
  if (w > 2400) { h = Math.round((h * 2400) / w); w = 2400; }   // giới hạn để vẫn mượt trên màn hình rất lớn
  UNIT = w / r.width;
  if (canvas.width === w && canvas.height === h) return false;
  canvas.width = w;
  canvas.height = h;
  return true;
}

const px = n => n * UNIT;
const font = (n, weight = '') => `${weight}${n * UNIT}px system-ui, sans-serif`;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// Giá trị u có dấu, 3 chữ số có nghĩa (dùng chung cho đồ thị và thẻ đọc số)
const fmtU = v => (v < 0 ? '\u2212' : '+') + Math.abs(v).toPrecision(3);

function renderIdle(gain, msDiv) {
  drawGrid(canvas.width, canvas.height, gain, msDiv);
}

// ===== 3. Vẽ lưới dao động ký 10×8 & đồ thị sóng =====
function drawGrid(W, H, gain, msDiv) {
  ctx2d.fillStyle = COLOR_BG;
  ctx2d.fillRect(0, 0, W, H);

  // Lưới chính 10 cột × 8 hàng
  const lw = Math.max(1, Math.round(px(1)));
  const off = lw % 2 ? 0.5 : 0;
  ctx2d.lineWidth = lw;
  ctx2d.strokeStyle = COLOR_GRID;
  ctx2d.beginPath();
  for (let c = 0; c <= COLS; c++) {
    const x = Math.round((c * W) / COLS) + off;
    ctx2d.moveTo(x, 0);
    ctx2d.lineTo(x, H);
  }
  for (let r = 0; r <= ROWS; r++) {
    const y = Math.round((r * H) / ROWS) + off;
    ctx2d.moveTo(0, y);
    ctx2d.lineTo(W, y);
  }
  ctx2d.stroke();

  // Trục (kiểu dao động ký): trục tung ở mép trái = gốc Trigger, trục hoành ở u = 0
  const aw = Math.max(2, Math.round(px(2.5)));
  const midY = Math.round(H / 2);
  const axisX = aw / 2;
  ctx2d.strokeStyle = COLOR_AXIS;
  ctx2d.lineWidth = aw;
  ctx2d.beginPath();
  ctx2d.moveTo(0, midY);
  ctx2d.lineTo(W, midY);
  ctx2d.moveTo(axisX, 0);
  ctx2d.lineTo(axisX, H);
  ctx2d.stroke();

  // Vạch chia nhỏ (0.2 ô) dọc hai trục
  ctx2d.strokeStyle = COLOR_SUBGRID;
  ctx2d.lineWidth = lw;
  ctx2d.beginPath();
  for (let i = 1; i <= COLS * 5; i++) {
    const x = Math.round((i * W) / (COLS * 5)) + off;
    ctx2d.moveTo(x, midY - px(4));
    ctx2d.lineTo(x, midY + px(4));
  }
  for (let j = 0; j <= ROWS * 5; j++) {
    const y = Math.round((j * H) / (ROWS * 5)) + off;
    ctx2d.moveTo(axisX - px(4), y);
    ctx2d.lineTo(axisX + px(4), y);
  }
  ctx2d.stroke();

  // Nhãn số ô (ms) dưới trục hoành; nhãn biên độ u tại 1/4 và 3/4 chiều cao
  ctx2d.fillStyle = COLOR_LABEL;
  ctx2d.font = font(12.5);
  const labY = midY + px(6 + 12.5);
  for (let c = 1; c <= COLS; c++) {
    const x = (c * W) / COLS;
    ctx2d.textAlign = c === COLS ? 'right' : 'center';
    ctx2d.fillText(String(Number((c * msDiv).toFixed(1))), c === COLS ? x - px(6) : x, labY);
  }
  ctx2d.textAlign = 'left';
  ctx2d.fillText('0', px(8), labY);
  ctx2d.textAlign = 'right';
  ctx2d.fillText('t (ms)', W - px(6), midY - px(8));
  ctx2d.textAlign = 'left';
  const uq = (0.5 / gain).toPrecision(2);
  ctx2d.fillText('u = +' + uq, px(8), H / 4 - px(6));
  ctx2d.fillText('u = \u2212' + uq, px(8), (3 * H) / 4 + px(4 + 12.5));
}

let dcBuf = null;
// Bỏ thành phần một chiều (DC) của micro để trigger và đường vẽ không bị lệch khỏi trục
function removeDc(x) {
  if (!dcBuf || dcBuf.length !== x.length) dcBuf = new Float32Array(x.length);
  let m = 0;
  for (let i = 0; i < x.length; i++) m += x[i];
  m /= x.length;
  for (let i = 0; i < x.length; i++) dcBuf[i] = x[i] - m;
  return dcBuf;
}

// Vạch mức trigger (đứt nét, màu cam) + mũi tên chỉ sườn lên/xuống ở mép trái
function drawLevel(W, H, gain, trig) {
  const pad = px(10);
  const y = clamp(H / 2 - trig.level * gain * (H / 2), pad, H - pad);
  ctx2d.save();
  ctx2d.strokeStyle = ctx2d.fillStyle = COLOR_TRIG;
  ctx2d.lineWidth = Math.max(1.5, px(1.5));
  ctx2d.setLineDash([px(2), px(5)]);
  ctx2d.beginPath();
  ctx2d.moveTo(0, y);
  ctx2d.lineTo(W, y);
  ctx2d.stroke();
  ctx2d.setLineDash([]);
  const s = px(8), x0 = px(16), d = trig.slope > 0 ? -1 : 1;   // đỉnh tam giác hướng lên (sườn lên) hoặc xuống
  ctx2d.beginPath();
  ctx2d.moveTo(x0, y + d * s);
  ctx2d.lineTo(x0 - s * 0.8, y - d * s * 0.6);
  ctx2d.lineTo(x0 + s * 0.8, y - d * s * 0.6);
  ctx2d.closePath();
  ctx2d.fill();
  ctx2d.font = font(12.5, '600 ');
  ctx2d.textAlign = 'left';
  ctx2d.fillText('u = ' + fmtU(trig.level), px(30), y < px(30) ? y + px(18) : y - px(8));   // sát mũi tên bên trái, không đè nhãn "t (ms)" bên phải
  ctx2d.restore();
}

// Nhãn chữ có nền màu con trỏ để đọc được cả khi nằm đè lên đường sóng
function tag(txt, x, y, active) {
  ctx2d.font = font(13, '700 ');
  const w = ctx2d.measureText(txt).width + px(10);
  const h = px(20);
  const tx = clamp(x, px(2), canvas.width - w - px(2));
  const ty = clamp(y, px(2), canvas.height - h - px(2));
  ctx2d.fillStyle = COLOR_CUR;
  ctx2d.fillRect(tx, ty, w, h);
  if (active) {
    ctx2d.strokeStyle = COLOR_BG;
    ctx2d.lineWidth = Math.max(1, px(1.5));
    ctx2d.strokeRect(tx + px(1.5), ty + px(1.5), w - px(3), h - px(3));
  }
  ctx2d.fillStyle = COLOR_BG;
  ctx2d.textBaseline = 'middle';
  ctx2d.textAlign = 'left';
  ctx2d.fillText(txt, tx + px(5), ty + h / 2);
  ctx2d.textBaseline = 'alphabetic';
}

// Con trỏ thời gian A, B (vạch dọc) và con trỏ biên độ C, D (vạch ngang), kèm khung đọc số ở góc dưới trái
function drawCursors(W, H, gain, msDiv, cur, nCyc, manual) {
  const lw = Math.max(1.5, px(1.5));
  const line = (id, x1, y1, x2, y2) => {
    const on = cur.active === id;
    ctx2d.setLineDash(on ? [] : [px(6), px(4)]);
    ctx2d.lineWidth = on ? lw * 1.7 : lw;
    ctx2d.strokeStyle = COLOR_CUR;
    ctx2d.beginPath();
    ctx2d.moveTo(x1, y1);
    ctx2d.lineTo(x2, y2);
    ctx2d.stroke();
  };
  ctx2d.save();
  const lines = [];
  if (cur.tOn) {
    const xa = (cur.A / COLS) * W, xb = (cur.B / COLS) * W;
    ctx2d.globalAlpha = 0.09;                       // dải mờ giữa A và B cho dễ thấy khoảng Δt
    ctx2d.fillStyle = COLOR_CUR;
    ctx2d.fillRect(Math.min(xa, xb), px(40), Math.abs(xb - xa), H - px(48));
    ctx2d.globalAlpha = 1;
    [['A', xa], ['B', xb]].forEach(([id, x]) => {
      const xs = Math.round(x) + 0.5;
      line(id, xs, px(40), xs, H - px(8));
      tag(id, xs + px(4), px(46), cur.active === id);
    });
    const dt = Math.abs(cur.B - cur.A) * msDiv;
    if (dt > 0) {
      lines.push(manual
        ? t('curTxtN', { dt: dt.toFixed(2), n: nCyc, f: ((1000 * nCyc) / dt).toFixed(1) })
        : t('curTxtT', { dt: dt.toFixed(2), f: (1000 / dt).toFixed(1) }));
    }
  }
  if (cur.uOn) {
    [['C', cur.C], ['D', cur.D]].forEach(([id, v]) => {
      const ys = Math.round(H / 2 - v * (H / 2)) + 0.5;
      line(id, px(8), ys, W - px(8), ys);
      tag(id, W - px(34), ys - px(24), cur.active === id);
    });
    lines.push(t('curSubU', { c: fmtU(cur.C / gain), d: fmtU(cur.D / gain), du: (Math.abs(cur.C - cur.D) / gain).toPrecision(3) }));
  }
  ctx2d.setLineDash([]);
  ctx2d.font = font(13, '600 ');
  const lh = px(20);
  lines.forEach((txt, i) => {
    const y = H - px(10) - lh * (lines.length - i);
    ctx2d.globalAlpha = 0.85;
    ctx2d.fillStyle = COLOR_BG;
    ctx2d.fillRect(px(8), y, ctx2d.measureText(txt).width + px(12), lh);
    ctx2d.globalAlpha = 1;
    ctx2d.fillStyle = COLOR_CUR;
    ctx2d.textAlign = 'left';
    ctx2d.textBaseline = 'middle';
    ctx2d.fillText(txt, px(14), y + lh / 2);
  });
  ctx2d.restore();
}

function renderScope({ x, sr, res, msDiv, gain, trig, cur, nCyc, manual }) {
  x = removeDc(x);
  const W = canvas.width;
  const H = canvas.height;

  // Quy đổi trực tiếp từ sampleRate thực tế sang số mẫu trên mỗi ô ngang
  const samplesPerDiv = (sr * msDiv) / 1000;
  // Chặn biên: không bao giờ đọc vượt quá bộ đệm (vd. sampleRate quá cao + 20 ms/ô)
  const totalSamples = Math.min(samplesPerDiv * COLS, x.length - 3);

  drawGrid(W, H, gain, msDiv);

  const rmsNow = computeRms(x, x.length - totalSamples, totalSamples);
  // Single đã bắt: dùng đúng điểm trigger đã ghi lại; còn lại thì tìm sườn cuối cùng còn đủ chỗ cho cả khung
  const trigPos = trig.fixed >= 0 ? trig.fixed : findTrigger(x, totalSamples, rmsNow, trig.level, trig.slope);
  const startIdx = trigPos >= 0 ? trigPos : Math.max(0, x.length - totalSamples - 2);
  const locked = trigPos >= 0;

  if (trig.show) drawLevel(W, H, gain, trig);

  // Đánh dấu điểm bắt đầu Trigger tại cạnh trái (x = 0, u = mức trigger)
  if (locked) {
    ctx2d.fillStyle = COLOR_TRIG;
    ctx2d.beginPath();
    ctx2d.arc(px(5), clamp(H / 2 - trig.level * gain * (H / 2), px(10), H - px(10)), px(4.5), 0, Math.PI * 2);
    ctx2d.fill();
  }

  // Nếu có chu kỳ T hợp lệ, vẽ vạch gióng 1 chu kỳ T tính từ gốc Trigger để học sinh đối chiếu số ô
  if (locked && res && res.f > 0) {
    const T_ms = 1000 / res.f;
    const cells = T_ms / msDiv;
    const xT = (cells / COLS) * W;
    if (xT > px(8) && xT < W) {
      ctx2d.save();
      ctx2d.strokeStyle = COLOR_PERIOD_GUIDE;
      ctx2d.setLineDash([px(6), px(4)]);
      ctx2d.lineWidth = Math.max(1.5, px(1.5));
      ctx2d.beginPath();
      ctx2d.moveTo(xT, px(40));
      ctx2d.lineTo(xT, H - px(14));
      ctx2d.stroke();

      // Nhãn đặt sát đáy để không đè lên HUD ở góc trên
      const label = `1T = ${cells.toFixed(2)} ${t('cellUnit')}`;
      ctx2d.fillStyle = COLOR_TRIG;
      ctx2d.font = font(13);
      const tw = ctx2d.measureText(label).width;
      const tx = xT + px(8) + tw > W ? xT - px(8) - tw : xT + px(8);
      ctx2d.fillText(label, tx, H - px(20));
      ctx2d.restore();
    }
  }

  // Vẽ đường biểu diễn dao động âm thanh (nội suy tuyến tính mượt); dừng khi hết mẫu đã thu
  ctx2d.strokeStyle = COLOR_WAVE;
  ctx2d.lineWidth = Math.max(2, px(2.2));
  ctx2d.lineJoin = 'round';
  ctx2d.beginPath();
  const maxIdx = x.length - 2;
  let started = false;
  for (let p = 0; p < W; p++) {
    const pos = startIdx + (p / (W - 1)) * totalSamples;
    if (pos > maxIdx) break;
    const i = Math.max(0, Math.floor(pos));
    const frac = clamp(pos - i, 0, 1);
    const sampleVal = x[i] + (x[i + 1] - x[i]) * frac;
    const y = H / 2 - sampleVal * gain * (H / 2);
    if (!started) { ctx2d.moveTo(p, y); started = true; } else ctx2d.lineTo(p, y);
  }
  ctx2d.stroke();

  if (cur.tOn || cur.uOn) drawCursors(W, H, gain, msDiv, cur, nCyc, manual);
  return { samplesPerDiv, locked };
}

// Phổ FFT (mở rộng): biên độ chuẩn hóa theo tần số, đánh dấu f₀ và các họa âm
function renderSpectrum({ spec, sr, res }) {
  const W = canvas.width;
  const H = canvas.height;
  ctx2d.fillStyle = COLOR_BG;
  ctx2d.fillRect(0, 0, W, H);
  const nb = spec.length;
  const df = sr / 2 / nb;
  const f0 = res && res.f ? res.f : 0;
  const fMax = f0 ? Math.min(sr / 2, Math.max(1000, Math.ceil((f0 * 10) / 500) * 500)) : 2500;
  const kMax = Math.min(nb - 1, Math.floor(fMax / df));
  const mag = new Float32Array(kMax + 1);
  let mx = 1e-12;
  for (let k = 0; k <= kMax; k++) {
    mag[k] = Math.pow(10, spec[k] / 20);
    if (mag[k] > mx) mx = mag[k];
  }
  const top = px(44);
  const bot = H - px(40);
  const plotH = bot - top;
  const step = [50, 100, 200, 250, 500, 1000, 2000].find(s => fMax / s <= 10) || 2000;

  ctx2d.lineWidth = Math.max(1, Math.round(px(1)));
  ctx2d.strokeStyle = COLOR_GRID;
  ctx2d.beginPath();
  for (let f = 0; f <= fMax; f += step) {
    const x = (f / fMax) * W;
    ctx2d.moveTo(x, top);
    ctx2d.lineTo(x, bot);
  }
  for (let r = 0; r <= 4; r++) {
    const y = bot - (r / 4) * plotH;
    ctx2d.moveTo(0, y);
    ctx2d.lineTo(W, y);
  }
  ctx2d.stroke();

  const aw = Math.max(2, Math.round(px(2.5)));
  ctx2d.strokeStyle = COLOR_AXIS;
  ctx2d.lineWidth = aw;
  ctx2d.beginPath();
  ctx2d.moveTo(aw / 2, top - px(10));
  ctx2d.lineTo(aw / 2, bot);
  ctx2d.lineTo(W, bot);
  ctx2d.stroke();

  ctx2d.fillStyle = COLOR_LABEL;
  ctx2d.font = font(12);
  ctx2d.textAlign = 'center';
  for (let f = step; f < fMax; f += step) ctx2d.fillText(String(f), (f / fMax) * W, bot + px(16));
  ctx2d.textAlign = 'right';
  ctx2d.fillText('f (Hz)', W - px(6), bot + px(32));
  ctx2d.textAlign = 'left';
  ctx2d.fillText('A', px(8), top + px(14));

  ctx2d.beginPath();
  for (let k = 0; k <= kMax; k++) {
    const x = (k / kMax) * W;
    const y = bot - (mag[k] / mx) * plotH;
    if (k === 0) ctx2d.moveTo(x, y);
    else ctx2d.lineTo(x, y);
  }
  ctx2d.strokeStyle = COLOR_WAVE;
  ctx2d.lineWidth = Math.max(2, px(2));
  ctx2d.lineJoin = 'round';
  ctx2d.stroke();
  ctx2d.lineTo(W, bot);
  ctx2d.lineTo(0, bot);
  ctx2d.globalAlpha = 0.15;
  ctx2d.fillStyle = COLOR_WAVE;
  ctx2d.fill();
  ctx2d.globalAlpha = 1;

  if (f0) {
    ctx2d.save();
    ctx2d.setLineDash([px(6), px(4)]);
    ctx2d.strokeStyle = ctx2d.fillStyle = COLOR_TRIG;
    ctx2d.lineWidth = Math.max(1.5, px(1.5));
    ctx2d.font = font(12.5);
    ctx2d.textAlign = 'center';
    for (let h = 1; h * f0 <= fMax; h++) {
      const x = ((h * f0) / fMax) * W;
      ctx2d.beginPath();
      ctx2d.moveTo(x, top);
      ctx2d.lineTo(x, bot);
      ctx2d.stroke();
      ctx2d.fillText(h === 1 ? 'f₀' : h + 'f₀', x, top - px(4));
    }
    ctx2d.restore();
  }
  return { df };
}

// main.js – trạng thái, nguồn âm, vòng lặp, DOM. Mọi thay đổi đều đi qua refresh().
const FFT_SIZE = 32768;      // ~0.68 s ở 48 kHz, đủ cho 20 ms/ô × 10 ô
const FREQ_EVERY_MS = 90;
const MAX_LOG = 30;
const AUTO_GAP_MS = 400;         // khoảng cách giữa hai lần máy tự ghi (> 90 ms nên mỗi lần là một phép đo mới)
const AUTO_TIMEOUT_MS = 20000;   // quá thời gian này mà chưa đủ số lần thì dừng và báo
const SINGLE_GUARD = 256;        // bỏ qua ~5 ms đầu sau khi bấm Sẵn sàng để chắc chắn không bắt nhầm sườn trước đó
const $ = id => document.getElementById(id);

let audioCtx = null, analyser = null, spkGain = null, synth = null, stream = null;
let rafId = 0, buf = null, specBuf = null, frozen = null, lastRes, lastMan = null, lastFreqTime = 0, lastLoopT = 0;
let autoG = 4, starting = false, fileData = null, fileName = '', refTouched = false;
let runKind = '', eggSrc = null, eggTimer = 0, eggVol = null, seeking = false;   // runKind: nguồn đang chạy ('none' = chỉ có tiếng Fumo)
let trigLevel = 0, trigSlope = 'rise';          // mức trigger (đơn vị u, 0 = như v2.0.0) và sườn
let armed = false, armT = 0;                    // Single: đang chờ trigger; armT = audioCtx.currentTime lúc bấm Sẵn sàng
let lastGain = 4, curTUser = false, drag = null, wakeLock = null;
let autoRun = null, lastRun = null;             // đo tự động: đang chạy / kết quả lần chạy gần nhất
const cur = { A: 2, B: 6, C: 0.5, D: -0.5, active: 'A' };   // A, B: vị trí theo ô (0–10); C, D: tỉ lệ nửa chiều cao (−1…+1)
const logRows = [];
let lastVerdict = null;                         // kết luận gần nhất của bảng kiểm định
let curTab = 'tools';                           // tab đang mở trong ngăn kéo

const pitch = () => Number($('pitch').value);
const midiHz = m => 440 * Math.pow(2, (m - 69) / 12);
const NOTE_VI = ['Đô', 'Đô#', 'Rê', 'Rê#', 'Mi', 'Fa', 'Fa#', 'Son', 'Son#', 'La', 'La#', 'Si'];
const NOTE_EN = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

function noteName(m) {
  const o = Math.floor(m / 12) - 1;
  const i = ((m % 12) + 12) % 12;
  return lang === 'vi' ? `${NOTE_VI[i]}${o} (${NOTE_EN[i]}${o})` : `${NOTE_EN[i]}${o}`;
}

function noteInfo(f) {
  const n = 69 + 12 * Math.log2(f / 440);
  const m = Math.round(n);
  return { name: noteName(m), cents: (n - m) * 100, hz: midiHz(m) };
}

const srcLabel = () => runKind === 'none' ? t('srcFumo')
  : $('source').selectedOptions[0].text + ($('source').value === 'file' && fileName ? ` (${fileName})` : '');

// Danh sách cao độ: tần số cố định, dây guitar chuẩn, nốt nhạc theo bảng tần số chuẩn (La4 = 440 Hz)
function buildPitch() {
  const sel = $('pitch');
  const keep = sel.value || '440.00';
  sel.textContent = '';
  const group = (labelKey, items) => {
    const g = document.createElement('optgroup');
    g.dataset.i18nLabel = labelKey;
    g.label = t(labelKey);
    items.forEach(([text, value]) => g.appendChild(new Option(text, value)));
    sel.appendChild(g);
  };
  group('gFixed', [100, 200, 1000].map(f => [`${f} Hz`, String(f)]));
  group('gGuitar', [40, 45, 50, 55, 59, 64].map(m => [`${t('gString')} ${noteName(m)} – ${midiHz(m).toFixed(1)} Hz`, midiHz(m).toFixed(2)]));
  const notes = [];
  for (let m = 48; m <= 84; m++) notes.push([`${noteName(m)} – ${midiHz(m).toFixed(1)} Hz`, midiHz(m).toFixed(2)]);
  group('gNotes', notes);
  sel.value = keep;
  if (sel.value !== keep) sel.value = '440.00';
}

// Độ khuếch đại tự động: đỉnh sóng (đã bỏ DC) trong phần đang hiển thị chiếm ~80% nửa chiều cao.
// from >= 0: khung bắt đầu từ điểm trigger đã ghi (Single); ngược lại lấy phần mới nhất của bộ đệm.
function autoTarget(x, sr, md, from) {
  const n = Math.min(x.length, Math.round((sr * md * COLS) / 1000) + 2);
  const a = from >= 0 ? Math.min(Math.floor(from), x.length - n) : x.length - n;
  let mean = 0;
  for (let i = a; i < a + n; i++) mean += x[i];
  mean /= n;
  let pk = 0;
  for (let i = a; i < a + n; i++) pk = Math.max(pk, Math.abs(x[i] - mean));
  return pk < 0.002 ? null : Math.min(50, Math.max(0.5, 0.8 / pk));
}

// ===== Trạng thái giao diện suy ra từ các ô chọn =====
const isSingle = () => $('trigMode').value === 'single';
const isManual = () => $('measure').value === 'manual';
const timeCursorsOn = () => isManual() || $('curT').checked;   // Đo tay luôn dùng con trỏ A, B
const levelVisible = () => isSingle() || trigLevel !== 0;

function refresh() {
  const running = Boolean(audioCtx);
  const spec = $('view').value === 'spec';
  const md = Number($('scale').value);
  const x = frozen ? frozen.data : buf;
  const sr = running ? (frozen ? frozen.sr : audioCtx.sampleRate) : 0;
  const auto = $('autoGain').checked;
  const fixedPos = frozen && frozen.trigPos != null ? frozen.trigPos : -1;
  let g = Number($('gain').value);
  if (running && auto) {
    const tg = autoTarget(x, sr, md, fixedPos);
    if (tg !== null) autoG = frozen ? tg : autoG + (tg - autoG) * 0.25;   // Freeze: giá trị cố định, không trôi
    g = autoG;
  }
  lastGain = g;
  $('gain').disabled = auto;
  $('gainVal').textContent = g.toFixed(1) + '×' + (auto ? t('autoTag') : '');
  const nCyc = Math.max(1, Math.round(Number($('nCyc').value) || 1));
  const manual = isManual();
  const single = isSingle();
  const tOn = running && !spec && timeCursorsOn();
  const uOn = running && !spec && $('curU').checked;
  const slopeSym = trigSlope === 'fall' ? '↓' : '↑';
  $('trigLevelVal').textContent = 'u = ' + fmtU(trigLevel);
  canvas.style.touchAction = running && !spec && (tOn || uOn || levelVisible()) ? 'none' : '';   // kéo vạch bằng ngón tay không bị cuộn trang

  const trig = { level: trigLevel, slope: trigSlope === 'fall' ? -1 : 1, fixed: fixedPos, show: levelVisible() };
  let info = null;
  if (running && spec) info = renderSpectrum({ spec: frozen ? frozen.spec : specBuf, sr, res: lastRes });
  else if (running) info = renderScope({ x, sr, res: manual ? null : lastRes, msDiv: md, gain: g, trig, nCyc, manual, cur: { tOn, uOn, A: cur.A, B: cur.B, C: cur.C, D: cur.D, active: cur.active } });   // đo tay: ẩn vạch 1T để học sinh tự đo
  else renderIdle(g, md);

  // Trạng thái đồng bộ ở mọi nơi: pill, nút, HUD, thẻ đo
  const caught = Boolean(frozen && frozen.single);
  const mode = !running ? 'idle' : caught ? 'caught' : frozen ? 'freeze' : armed ? 'armed' : 'run';
  $('statusDot').className = 'dot ' + ({ idle: '', run: 'run', freeze: 'freeze', caught: 'freeze', armed: 'armed' }[mode]);
  $('statusText').textContent = t({ idle: 'stReady', run: 'stRun', freeze: 'stFreeze', caught: 'stCaught', armed: 'stArmed' }[mode]);
  $('btn').classList.toggle('on', running);
  $('btnLbl').textContent = t(running ? 'bStop' : 'bRec');
  $('freeze').disabled = !running;
  $('freeze').classList.toggle('freeze-on', Boolean(frozen));
  $('freezeLbl').textContent = t(frozen ? 'bResume' : 'bPause');
  $('arm').hidden = !single;
  $('arm').disabled = !running;
  $('arm').classList.toggle('armed', armed);
  $('armLbl').textContent = t(armed ? 'bArmed' : caught ? 'bRearm' : 'bArm');
  document.querySelector('.scope-wrap').classList.toggle('is-frozen', Boolean(frozen));

  // Con trỏ thời gian: Δt = |B − A| × ms/ô. Đo tay: chia cho số chu kỳ n → T, f = n/Δt
  lastMan = null;
  const dtc = tOn ? Math.abs(cur.B - cur.A) * md : 0;
  if (manual && tOn && dtc > 0) lastMan = { dt: dtc, T: dtc / nCyc, f: (1000 * nCyc) / dtc };
  const fAuto = lastRes && lastRes.f ? lastRes.f : 0;
  const f = manual ? (lastMan ? lastMan.f : 0) : fAuto;   // số hiển thị chính theo cách đo đã chọn
  const T = f ? 1000 / f : 0;
  const spd = running ? (sr * md) / 1000 : 0;
  if (spec && info) {
    $('hudScale').textContent = t('hSpec', { df: info.df.toFixed(2) });
    $('hudTrig').textContent = fAuto ? `f₀ = ${fAuto.toFixed(1)} Hz` : 'FFT';
  } else {
    $('hudScale').textContent = running ? t('hGrid', { ms: md, spd: spd.toFixed(1), g: g.toFixed(1) }) : t('hGridIdle', { ms: md });
    $('hudTrig').textContent = !info ? t('hIdle')
      : armed ? t('hArmed', { s: slopeSym })
      : caught ? t('hCaught')
      : info.locked ? t(frozen ? 'hFrozen' : 'hLock', { s: slopeSym, l: fmtU(trigLevel) })
      : t('hWait');
  }
  $('hudTrig').classList.toggle('frozen', Boolean(frozen));
  $('trig').textContent = info && !spec ? t(info.locked ? 'trLock' : 'trFree', { s: slopeSym }) : '—';
  $('samplesPerDiv').textContent = running ? t('spdSub', { spd: spd.toFixed(1), sr, dt: (1000 / sr).toFixed(4) }) : t('spdIdle');

  $('freq').textContent = f ? f.toFixed(1) : '—';
  $('period').textContent = f ? T.toFixed(2) : '—';
  $('cells').textContent = f ? (T / md).toFixed(2) : '—';
  $('cellsFormula').textContent = f ? `${T.toFixed(2)} ms / ${md} ${t('msDiv')}` : t('cellsF');
  const ni = f ? noteInfo(f) : null;
  $('noteName').textContent = ni ? ni.name : '—';
  $('noteSub').textContent = ni ? t('noteSub', { c: (Math.round(ni.cents) > 0 ? '+' : '') + (Math.round(ni.cents) || 0), f: ni.hz.toFixed(2) }) : '—';

  // Thẻ "Con trỏ đo": Δt, tần số suy ra và ΔU
  $('curCard').hidden = !(tOn || uOn);
  $('nRow').hidden = !manual;
  $('curDt').textContent = dtc > 0 ? dtc.toFixed(2) : '—';
  $('curSub1').textContent = !tOn || dtc <= 0 ? ''
    : manual ? t('curSubN', { n: nCyc, f: lastMan.f.toFixed(1), T: lastMan.T.toFixed(3) })
    : t('curSubF', { f: (1000 / dtc).toFixed(1) });
  $('curSub2').textContent = uOn ? t('curSubU', { c: fmtU(cur.C / g), d: fmtU(cur.D / g), du: (Math.abs(cur.C - cur.D) / g).toPrecision(3) }) : '';

  // Độ tin cậy của phép đo
  let st = ['idle', t('clIdle')];
  if (running && manual) st = ['idle', t('clManual')];
  else if (running && lastRes !== undefined) {
    const pct = lastRes && lastRes.clarity !== undefined ? Math.round(lastRes.clarity * 100) : 0;
    st = !lastRes ? ['weak', t('clRange')]
      : lastRes.quiet ? ['quiet', t('clQuiet')]
      : lastRes.weak ? ['weak', t('clWeak', { p: pct })]
      : ['ok', t('clOk', { p: pct })];
  }
  $('clarityInfo').textContent = st[1];
  $('clarityInfo').dataset.state = st[0];

  $('info').textContent = running
    ? t('iRun', { src: srcLabel(), sr, ms: md, spd: spd.toFixed(1) }) + (!spec && (tOn || uOn) ? t('iCur') : '')
    : t('iIdle');
  updateRunUI();
  updatePlayer();
}

// ===== Single: chờ sườn cắt mức trigger rồi tự dừng đúng khung đó =====
// Chỉ xét các sườn xảy ra SAU lúc bấm Sẵn sàng và còn đủ mẫu phía sau để vẽ trọn một khung (giống "post-trigger"),
// nên đồ thị dừng chậm hơn sự kiện tối đa một bề rộng màn hình (≤ 10 × ms/ô).
function checkSingle() {
  const sr = audioCtx.sampleRate;
  const md = Number($('scale').value);
  const x = removeDc(buf);
  const total = Math.min((sr * md * COLS) / 1000, x.length - 3);
  const elapsed = Math.min(x.length - 3, Math.floor((audioCtx.currentTime - armT) * sr) - SINGLE_GUARD);
  const from = x.length - elapsed;
  const to = x.length - Math.ceil(total) - 2;
  if (elapsed <= 0 || to - from < 2) return;
  const hyst = Math.max(0.004, 0.1 * Math.abs(trigLevel));
  const slope = trigSlope === 'fall' ? -1 : 1;
  const pos = scanTrigger(x, from, to, trigLevel, slope, hyst, true);
  if (pos >= 0) captureSingle(pos);
}

function captureSingle(pos) {
  const d = new Float32Array(buf);   // bản sao đúng khung đã quét nên vị trí pos còn nguyên giá trị
  const sp = new Float32Array(analyser.frequencyBinCount);
  analyser.getFloatFrequencyData(sp);
  frozen = { data: d, sr: audioCtx.sampleRate, spec: sp, trigPos: pos, single: true };
  armed = false;
  lastRes = estimateFundamental(d, frozen.sr);
  try { if (navigator.vibrate) navigator.vibrate(30); } catch (e) { /* không hỗ trợ */ }
}

function onArm() {
  if (!audioCtx) return;
  if (armed) {
    armed = false;
  } else {
    if (frozen) { frozen = null; lastFreqTime = 0; }
    armed = true;
    armT = audioCtx.currentTime;
  }
  refresh();
}

function setLevel(v) {
  trigLevel = Math.round(clamp(v, -1, 1) * 1000) / 1000;
  $('trigLevel').value = String(Math.round(trigLevel * 1000) / 10);
  if (frozen) frozen.trigPos = null;   // đổi mức/sườn thì tìm lại điểm trigger trên khung đã dừng để hình luôn khớp vạch
}

function loop(now) {
  rafId = requestAnimationFrame(loop);
  const dtf = lastLoopT ? now - lastLoopT : 0;
  lastLoopT = now;
  if (frozen) {   // đang Freeze đồ thị nhưng nhạc vẫn chạy: cập nhật thanh tua; đo tự động tạm dừng (không tính thời gian chờ)
    if (autoRun) { autoRun.t0 += dtf; autoRun.next += dtf; }
    updatePlayer();
    return;
  }
  analyser.getFloatTimeDomainData(buf);
  if ($('view').value === 'spec') analyser.getFloatFrequencyData(specBuf);
  if (now - lastFreqTime >= FREQ_EVERY_MS) {
    lastFreqTime = now;
    lastRes = estimateFundamental(buf, audioCtx.sampleRate);
  }
  if (runKind === 'phone') {   // không hiển thị số đo khi dữ liệu đang gián đoạn
    const q = Remote.quality(AC_WINDOW / audioCtx.sampleRate * 1000 + 80);
    if (q.bad) lastRes = { weak: true, clarity: 0 };
    showQ(q.bad ? 'qGlitch' : q.clip ? 'qClip' : Remote.fx ? 'qFx' : '');
  }
  if (armed) checkSingle();
  if (autoRun && !frozen) stepAuto(now);
  refresh();
}

// Giải phóng đầy đủ: rAF, nguồn âm, MediaStream, AudioContext
function stop() {
  cancelAnimationFrame(rafId);
  rafId = 0;
  lastLoopT = 0;
  if (autoRun) endAuto('lpStopped');
  if (synth) { synth.stop(); synth = null; }
  if (stream) { stream.getTracks().forEach(tr => tr.stop()); stream = null; }
  Remote.detach();
  showQ('');
  if (audioCtx) { audioCtx.close(); audioCtx = null; }
  analyser = spkGain = buf = specBuf = null;
  eggSrc = eggVol = null;
  seeking = false;
  clearTimeout(eggTimer);
  runKind = '';
  frozen = null;
  armed = false;
  lastRes = undefined;
  drag = null;
  setWake(false);
  refresh();
}

// Giữ màn hình sáng khi đang đo (màn hình điện thoại/máy gập không tự tắt giữa lúc thí nghiệm)
async function setWake(on) {
  try {
    if (on && 'wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) {
      const w = wakeLock;
      wakeLock = null;
      await w.release();
    }
  } catch (e) { wakeLock = null; }
}

// Thông báo lỗi micro dễ hiểu: HTTP thường, bị chặn quyền, không có micro...
function micError(err) {
  if (location.protocol === 'file:') return t('eFile');
  if (window.isSecureContext === false || !navigator.mediaDevices) return t('eSecure');
  const n = err && err.name;
  if (n === 'NotAllowedError' || n === 'SecurityError') return t('eDenied');
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return t('eNoMic');
  return t('eStart', { m: err && err.message });
}

// kindArg = 'none' để mở sẵn đồ thị mà chưa có nguồn nào (dùng cho tiếng Fumo)
async function start(kindArg) {
  if (starting) return;
  stop();
  $('msg').textContent = '';
  const kind = kindArg || $('source').value;
  if (kind === 'file' && !fileData) {
    $('msg').textContent = t('eNoFile');
    return;
  }
  if (kind === 'phone' && !Remote.ready) {
    $('msg').textContent = t('ePhoneWait');
    return;
  }
  starting = true;
  $('btn').disabled = $('source').disabled = true;   // tránh bấm Stop / đổi nguồn khi đang chờ quyền micro
  const ctx = new (window.AudioContext || window.webkitAudioContext)(kind === 'phone' ? { sampleRate: Remote.sr } : undefined);
  ctx.resume().catch(() => {});   // gọi ngay trong cú bấm để iOS/Safari không giữ ở trạng thái suspended
  let st = null, sy = null, an = null, spk = null;
  try {
    an = ctx.createAnalyser();
    an.fftSize = FFT_SIZE;
    an.smoothingTimeConstant = 0;
    spk = ctx.createGain();
    spk.connect(ctx.destination);
    if (kind === 'mic') {
      st = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      });
      const cfg = st.getAudioTracks()[0].getSettings();
      if (cfg.echoCancellation || cfg.noiseSuppression || cfg.autoGainControl) $('msg').textContent = t('qFx');   // trình duyệt/máy bỏ qua yêu cầu tắt xử lý
      ctx.createMediaStreamSource(st).connect(an);
    } else if (kind === 'phone') {
      await Remote.attach(ctx, an);
    } else if (kind !== 'none') {
      sy = kind === 'file' ? await makeFileSource(ctx, fileData.slice(0)) : makeSynth(ctx, kind, pitch());
      sy.out.connect(an);
      sy.out.connect(spk);
    }
    await ctx.resume();
  } catch (err) {
    if (st) st.getTracks().forEach(tr => tr.stop());
    if (sy) sy.stop();
    ctx.close();
    $('msg').textContent = kind === 'mic' ? micError(err) : kind === 'file' ? t('eDecode') : t('eStart', { m: err.message });
    starting = false;
    $('btn').disabled = $('source').disabled = false;
    refresh();
    return;
  }
  audioCtx = ctx; analyser = an; spkGain = spk; synth = sy; stream = st; runKind = kind;
  buf = new Float32Array(an.fftSize);
  specBuf = new Float32Array(an.frequencyBinCount);
  autoG = 4;
  lastFreqTime = 0;
  lastLoopT = 0;
  armed = false;
  starting = false;
  $('btn').disabled = $('source').disabled = false;
  setSpeaker();
  setWake(true);
  rafId = requestAnimationFrame(loop);
  refresh();
}

// Âm lượng chỉ ảnh hưởng tới LOA; đồ thị lấy tín hiệu trước bộ chỉnh này nên không đổi biên độ
const volFrac = () => Math.min(1, Math.max(0, Number($('volume').value) / 100));
function setSpeaker() {
  if (spkGain) spkGain.gain.value = $('speaker').checked && synth ? volFrac() * 0.5 : 0;   // 50% ≈ mức 0,25 như trước
  if (eggVol) eggVol.gain.value = volFrac() * 1.6;
  $('volVal').textContent = Math.round(volFrac() * 100) + '%';
}

// Thanh phát/tua cho nguồn file (kiểu trình phát nhạc): chỉ hiện khi đang chạy nguồn file
const mmss = sec => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
function updatePlayer() {
  const on = Boolean(audioCtx && synth && synth.duration);
  $('player').hidden = !on;
  if (!on) return;
  const d = synth.duration;
  if (!seeking) $('seek').value = Math.round((synth.getTime() / d) * 1000);
  $('timeLbl').textContent = `${mmss(seeking ? (Number($('seek').value) / 1000) * d : synth.getTime())} / ${mmss(d)}`;
  $('playBtn').textContent = t(synth.isPlaying() ? 'bPauseAud' : 'bPlay');
}

function syncRef() {
  const kind = $('source').value;
  if (!refTouched) $('refHz').value = kind === 'mic' || kind === 'phone' || kind === 'file' ? '' : pitch();
}

function drawQr() {
  try {
    const qr = qrcode(0, 'M');
    qr.addData(Remote.link());
    qr.make();
    $('phQr').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  } catch (e) { $('phQr').textContent = ''; }
}

let qKey = '';
function showQ(k) {   // cảnh báo chất lượng ở dòng thông báo dưới đồ thị (chỉ xoá thông báo do chính nó đặt)
  if (k === qKey) return;
  qKey = k;
  $('msg').textContent = k ? t(k) : '';
}

function phoneStatus(s, d) {
  const key = { wait: 'phWait', on: 'phOn', bye: 'phBye', err: 'phErr', rate: 'phRate', exp: 'phExp' }[s];
  $('phTxt').textContent = t(key, d) + (s === 'on' && d && d.fx ? ' ' + t('qFx') : '');
  $('phCopy').textContent = t('pCopy');
  $('phNew').textContent = t('pNew');
  $('phQr').hidden = s === 'on';
  if (s !== 'on') drawQr();
  if (s === 'rate' || (s === 'bye' && runKind === 'phone')) stop();
}

function syncSourceUI() {
  const kind = $('source').value;
  $('pitch').disabled = kind === 'mic' || kind === 'phone' || kind === 'file';
  $('speaker').disabled = kind === 'mic' || kind === 'phone';
  $('phoneRow').hidden = kind !== 'phone';
  if (kind === 'phone') Remote.open(phoneStatus); else Remote.close();
  $('fileRow').hidden = kind !== 'file';
  syncRef();
}

function toggleFreeze() {
  if (!audioCtx) return;
  if (frozen) {
    frozen = null;
    lastFreqTime = 0;
  } else {
    armed = false;
    const d = new Float32Array(buf.length);
    analyser.getFloatTimeDomainData(d);
    const sp = new Float32Array(analyser.frequencyBinCount);
    analyser.getFloatFrequencyData(sp);
    frozen = { data: d, sr: audioCtx.sampleRate, spec: sp, trigPos: null };
    lastRes = estimateFundamental(d, frozen.sr);
  }
  refresh();
}

const darkMQ = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
function setTheme(name) {
  if (!['light', 'dark', 'fumo', 'system'].includes(name)) name = 'fumo';
  document.documentElement.dataset.theme = name === 'system' ? (darkMQ && darkMQ.matches ? 'dark' : 'light') : name;
  $('theme').value = name;
  try { localStorage.setItem('theme', name); } catch (e) { /* bỏ qua */ }
  readTheme();
  Remote.theme(document.documentElement.dataset.theme);   // điện thoại đổi theo
  if (!$('phoneRow').hidden && !$('phQr').hidden) drawQr();
  refresh();
}

if (darkMQ) darkMQ.addEventListener('change', () => { if ($('theme').value === 'system' && !document.documentElement.classList.contains('sender-mode')) setTheme('system'); });

function applyLang() {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-html]').forEach(el => { el.innerHTML = t(el.dataset.i18nHtml); });
  document.querySelectorAll('[data-i18n-label]').forEach(el => { el.label = t(el.dataset.i18nLabel); });
  Array.from($('scale').options).forEach(o => { o.text = `${o.value} ${t('msDiv')}`; });
  [['lang', 'langTip'], ['fsBtn', 'tFs'], ['egg', 'eggTip'], ['seek', 'fSeek'], ['scope', 'canvasLbl']].forEach(([id, key]) => {
    $(id).title = t(key);
    $(id).setAttribute('aria-label', t(key));
  });
  buildPitch();
  renderLog();
  refresh();
}

function setLang(l) {
  lang = l === 'en' ? 'en' : 'vi';
  $('lang').dataset.lang = lang;   // CSS chọn ảnh EN/VI theo thuộc tính này
  try { localStorage.setItem('lang', lang); } catch (e) { /* bỏ qua */ }
  applyLang();
}

// ===== Bảng đo kiểm định: f_tb, độ lệch chuẩn và sai số tỉ đối δ =====
const delta = (f, ref) => (ref ? (Math.abs(f - ref) / ref) * 100 : null);
const fmt = (v, d = 2) => (v === null || v === undefined ? '—' : v.toFixed(d));
const threshold = () => { const v = parseFloat($('thresh').value); return v > 0 ? v : 5; };

// Các cột của bảng; hai cột "đo tay" chỉ hiện khi có dòng nào được ghi kèm f đo tay (bảng tự động gọn hơn)
function logCols() {
  const hand = logRows.some(r => r.fm !== null && r.fm !== undefined);
  const cols = [
    ['thNo', (r, i) => i + 1],
    ['thSrc', r => r.src],
    ['thRef', r => fmt(r.ref)],
    ['thSoft', r => fmt(r.f)],
    ['thDS', r => fmt(delta(r.f, r.ref))]
  ];
  if (hand) cols.push(['thHand', r => fmt(r.fm)], ['thDH', r => fmt(r.fm ? delta(r.fm, r.ref) : null)]);
  cols.push(['thClar', r => (r.cl === null || r.cl === undefined ? '—' : String(Math.round(r.cl * 100)))]);
  return cols;
}

function pushLog(row) {
  logRows.push(row);
  if (logRows.length > MAX_LOG) logRows.shift();
  renderLog();
}

// Chế độ thủ công (giữ nguyên như v2.0.0): bấm Ghi lần đo
function addLog() {
  if (!(lastRes && lastRes.f)) { $('msg').textContent = t('eNoF'); return; }
  $('msg').textContent = '';
  pushLog({ src: srcLabel(), ref: parseFloat($('refHz').value) || null, f: lastRes.f, fm: lastMan ? lastMan.f : null, cl: lastRes.clarity });
}

// Chế độ tự động: máy tự ghi n lần (mỗi 400 ms, chỉ khi tín hiệu đủ rõ), không cần bấm từng lần
async function startAutoRun() {
  if (autoRun) { endAuto('lpStopped'); return; }
  if (!audioCtx) {   // chưa thu thì tự bắt đầu thu bằng nguồn đang chọn (cú bấm này cũng là cử chỉ cho phép dùng micro)
    await start();
    if (!audioCtx) return;
  }
  $('msg').textContent = '';
  if (frozen) { frozen = null; lastFreqTime = 0; }
  armed = false;
  const need = clamp(Math.round(Number($('nRuns').value) || 5), 3, MAX_LOG);
  $('nRuns').value = need;
  autoRun = { need, got: 0, t0: performance.now(), next: 0, ref: parseFloat($('refHz').value) || null, src: srcLabel() };
  lastRun = null;
  refresh();
}

function stepAuto(now) {
  const r = autoRun;
  if (now - r.t0 > AUTO_TIMEOUT_MS) { endAuto('lpTimeout'); return; }
  if (now < r.next || !(lastRes && lastRes.f)) return;
  pushLog({ src: r.src, ref: r.ref, f: lastRes.f, fm: null, cl: lastRes.clarity });
  r.got++;
  r.next = now + AUTO_GAP_MS;
  if (r.got >= r.need) endAuto('lpDone');
}

function endAuto(key) {
  if (!autoRun) return;
  lastRun = { key, g: autoRun.got, n: autoRun.need };
  autoRun = null;
  refresh();
}

function updateRunUI() {
  const auto = $('logMode').value === 'auto';
  $('runsField').hidden = !auto;
  $('logRun').hidden = !auto;
  $('logAdd').hidden = auto;
  $('logRun').textContent = t(autoRun ? 'bRunStop' : 'bRun');
  $('logRun').classList.toggle('stop', Boolean(autoRun));
  let txt = '';
  if (autoRun) txt = t(frozen ? 'lpFrozen' : 'lpRun', { g: autoRun.got, n: autoRun.need }) + (!frozen && !(lastRes && lastRes.f) ? t('lpWait') : '');
  else if (lastRun && auto) txt = t(lastRun.key, { g: lastRun.g, n: lastRun.n });
  $('logProg').textContent = txt;
  $('logProg').hidden = !txt;
  $('logProg').dataset.state = autoRun ? 'run' : 'done';
  updateChip();
}

function renderLog() {
  const cols = logCols();
  const head = $('logHead');
  head.textContent = '';
  cols.forEach(([k]) => { const th = document.createElement('th'); th.textContent = t(k); head.appendChild(th); });
  const body = $('logBody');
  body.textContent = '';
  logRows.forEach((r, i) => {
    const tr = body.insertRow();
    cols.forEach(([k, fn]) => {
      const td = tr.insertCell();
      td.textContent = fn(r, i);
      td.dataset.label = t(k);   // màn hình hẹp: mỗi dòng thành một thẻ, nhãn cột lấy từ đây
    });
  });
  $('tblSum').textContent = t('pTable', { n: logRows.length });
  const box = $('logSummary'), badge = $('resBadge'), msg = $('resText');
  box.className = 'result';
  badge.hidden = true;
  lastVerdict = null;
  if (!logRows.length) msg.textContent = t('lgEmpty');
  else {
    const last = logRows[logRows.length - 1];
    if (!last.ref) msg.textContent = t('lgNoRef');
    else {
      const grp = logRows.filter(r => r.ref === last.ref);
      const n = grp.length;
      const avg = grp.reduce((a, r) => a + r.f, 0) / n;
      const sd = n > 1 ? Math.sqrt(grp.reduce((a, r) => a + (r.f - avg) * (r.f - avg), 0) / (n - 1)) : null;
      const d = delta(avg, last.ref);
      const th = threshold();
      const pass = d <= th;
      badge.hidden = false;
      badge.textContent = t(pass ? 'lgOk' : 'lgNo', { th: Number(th.toPrecision(3)) });
      box.classList.add(pass ? 'ok' : 'fail');
      msg.textContent = t('lgSum', { n, r: last.ref, f: avg.toFixed(2), sd: sd === null ? '' : ' ± ' + sd.toFixed(2), d: d.toFixed(2) });
      lastVerdict = { pass, d };
    }
  }
  updateChip();
}

// Chip trên màn hình chính: tiến độ đo tự động hoặc kết luận gần nhất; bấm vào để mở tab Kiểm định
function updateChip() {
  const chip = $('chk');
  let txt = '', cls = '';
  if (autoRun) { txt = t('chipRun', { g: autoRun.got, n: autoRun.need }); cls = 'run'; }
  else if (lastVerdict) { txt = t('chipRes', { ok: t(lastVerdict.pass ? 'passShort' : 'failShort'), d: lastVerdict.d.toFixed(2) }); cls = lastVerdict.pass ? 'ok' : 'fail'; }
  chip.hidden = !txt;
  chip.textContent = txt;
  chip.className = 'chip ' + cls;
}

function downloadCsv() {
  const cols = logCols();
  const q = v => `"${String(v).replace(/"/g, '""')}"`;
  const head = cols.map(([k]) => t(k));
  const text = '\ufeff' + [head, ...logRows.map((r, i) => cols.map(([, fn]) => fn(r, i)))].map(r => r.map(q).join(',')).join('\n');
  saveUrl(URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })), 'bang-do-kiem-dinh.csv', true);
}

// Gắn <a> vào trang rồi mới click (Firefox cần); chỉ thu hồi URL sau khi trình duyệt đã bắt đầu tải
function saveUrl(url, name, revoke) {
  const a = document.createElement('a');
  a.download = name;
  a.href = url;
  a.hidden = true;
  document.body.appendChild(a);
  a.click();
  a.remove();
  if (revoke) setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function snapshot() {
  const c = document.createElement('canvas');
  const bar = Math.round(70 * UNIT);
  c.width = canvas.width;
  c.height = canvas.height + bar;
  const g = c.getContext('2d');
  try {
    g.drawImage(canvas, 0, 0);
    g.fillStyle = COLOR_BG;
    g.fillRect(0, canvas.height, c.width, bar);
    g.fillStyle = COLOR_LABEL;
    g.font = `600 ${Math.round(18 * UNIT)}px system-ui, sans-serif`;
    g.fillText(t('snapTxt', { f: $('freq').textContent, T: $('period').textContent, c: $('cells').textContent, ms: $('scale').value, time: new Date().toLocaleString() }), Math.round(14 * UNIT), canvas.height + Math.round(40 * UNIT));
    saveUrl(c.toDataURL('image/png'), `dao-dong-ky-${Date.now()}.png`, false);
  } catch (err) {
    $('msg').textContent = t('eSnap', { m: err.message });
  }
}

// ===== Con trỏ đo & vạch mức trigger: kéo bằng chuột / ngón tay / bàn phím =====
function canvasPoint(e) {
  const r = canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width || 1, h: r.height || 1 };
}

// Các vạch đang hiện, kèm vị trí (px CSS) theo trục của chúng; L = mức trigger
function cursorLines(p) {
  const out = [];
  if (timeCursorsOn()) ['A', 'B'].forEach(id => out.push({ id, axis: 'x', at: (cur[id] / COLS) * p.w }));
  if ($('curU').checked) ['C', 'D'].forEach(id => out.push({ id, axis: 'y', at: (0.5 - cur[id] / 2) * p.h }));
  if (levelVisible()) out.push({ id: 'L', axis: 'y', at: clamp((0.5 - (trigLevel * lastGain) / 2) * p.h, 10, p.h - 10) });   // ngoài màn hình thì vạch dính mép (giống lúc vẽ) nên vẫn kéo được
  return out;
}

function moveLine(id, p) {
  if (id === 'A' || id === 'B') cur[id] = clamp((p.x / p.w) * COLS, 0, COLS);
  else if (id === 'C' || id === 'D') cur[id] = clamp(1 - (2 * p.y) / p.h, -1, 1);
  else if (id === 'L') setLevel((1 - (2 * p.y) / p.h) / lastGain);
}

canvas.addEventListener('pointerdown', e => {
  if (!audioCtx || $('view').value === 'spec' || (e.pointerType === 'mouse' && e.button !== 0)) return;
  const p = canvasPoint(e);
  const lines = cursorLines(p);
  if (!lines.length) return;
  const dist = l => Math.abs((l.axis === 'x' ? p.x : p.y) - l.at);
  const reach = e.pointerType === 'mouse' ? 12 : 24;
  const near = lines.filter(l => dist(l) <= reach).sort((a, b) => dist(a) - dist(b));
  let hit = near.find(l => l.id !== 'L') || near[0];   // con trỏ A–D được ưu tiên hơn vạch mức trigger khi hai vạch cắt nhau
  if (!hit) {
    // Bấm vào chỗ trống: đưa vạch con trỏ gần nhất tới đó (chỉ khi các con trỏ đang bật cùng một hướng, tránh nhầm)
    const fam = lines.filter(l => l.id !== 'L');
    if (!fam.length || new Set(fam.map(l => l.axis)).size !== 1) return;
    hit = fam.sort((a, b) => dist(a) - dist(b))[0];
  }
  drag = hit.id;
  cur.active = hit.id;
  moveLine(hit.id, p);
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* bỏ qua */ }
  canvas.focus({ preventScroll: true });
  e.preventDefault();
  refresh();
});
canvas.addEventListener('pointermove', e => {
  if (!drag) return;
  moveLine(drag, canvasPoint(e));
  refresh();
});
['pointerup', 'pointercancel'].forEach(ev => canvas.addEventListener(ev, () => { drag = null; }));

// Bàn phím khi đang chọn đồ thị: 1–5 chọn A, B, C, D, mức trigger; mũi tên dịch (Shift = bước lớn)
canvas.addEventListener('keydown', e => {
  const pick = { 1: 'A', 2: 'B', 3: 'C', 4: 'D', 5: 'L' }[e.key];
  if (pick) { cur.active = pick; refresh(); e.preventDefault(); return; }
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
  if (!dir) return;
  const id = cur.active, big = e.shiftKey;
  if ((id === 'A' || id === 'B') && dir[0]) cur[id] = clamp(cur[id] + dir[0] * (big ? 0.5 : 0.05), 0, COLS);
  else if ((id === 'C' || id === 'D') && dir[1]) cur[id] = clamp(cur[id] + dir[1] * (big ? 0.1 : 0.02), -1, 1);
  else if (id === 'L' && dir[1]) setLevel(trigLevel + dir[1] * (big ? 0.05 : 0.005));
  else return;
  e.preventDefault();
  refresh();
});

// Phím tắt toàn trang (không kích hoạt khi đang gõ hoặc đang đứng trên nút/ô chọn): Space = Tạm dừng/Tiếp tục, R = Thu/Dừng, A = Sẵn sàng
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target === canvas || $('help').open) return;
  if (/^(INPUT|SELECT|TEXTAREA|BUTTON|SUMMARY|A)$/.test(e.target.tagName) || e.target.isContentEditable) return;
  const k = e.key.toLowerCase();
  if (k === ' ' && audioCtx) { toggleFreeze(); e.preventDefault(); }
  else if (k === 'r') { $('btn').click(); e.preventDefault(); }
  else if (k === 'a' && isSingle() && audioCtx) { onArm(); e.preventDefault(); }
});

// ===== Ngăn kéo công cụ đo (☰): 2 tab (Trigger & con trỏ | Kiểm định); Esc / bấm ra ngoài để đóng =====
function setTab(name) {
  curTab = name === 'check' ? 'check' : 'tools';
  document.querySelectorAll('#drawer .tab').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === curTab)));
  document.querySelectorAll('#drawer .pane').forEach(p => { p.hidden = p.dataset.tab !== curTab; });
}
function setDrawer(open, tab) {
  if (tab) setTab(tab);
  $('drawer').classList.toggle('open', open);
  $('drawer').inert = !open;
  $('scrim').hidden = !open;
  $('menuBtn').setAttribute('aria-expanded', String(open));
  document.body.classList.toggle('drawer-open', open);
  if (open) $('drawerClose').focus({ preventScroll: true });
  else if ($('drawer').contains(document.activeElement) || document.activeElement === document.body) $('menuBtn').focus({ preventScroll: true });   // trả focus về nút ☰ (bàn phím, đọc màn hình)
}
const drawerOpen = () => $('drawer').classList.contains('open');
$('menuBtn').addEventListener('click', () => setDrawer(!drawerOpen()));
$('drawerClose').addEventListener('click', () => setDrawer(false));
$('scrim').addEventListener('click', () => setDrawer(false));
$('chk').addEventListener('click', () => setDrawer(true, 'check'));
document.querySelectorAll('#drawer .tab').forEach(b => {
  b.addEventListener('click', () => setTab(b.dataset.tab));
  b.addEventListener('keydown', e => {   // ← → chuyển tab (chuẩn ARIA)
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const other = document.querySelector(`#drawer .tab[data-tab="${b.dataset.tab === 'tools' ? 'check' : 'tools'}"]`);
    setTab(other.dataset.tab);
    other.focus();
    e.preventDefault();
  });
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && drawerOpen()) setDrawer(false); });

// ===== Hướng dẫn sử dụng (hộp thoại <dialog>: Esc đóng, focus bị giữ trong hộp) =====
$('helpBtn').addEventListener('click', () => $('help').showModal());
$('helpClose').addEventListener('click', () => $('help').close());
$('help').addEventListener('click', e => { if (e.target === $('help')) $('help').close(); });   // bấm vào nền mờ để đóng

$('btn').addEventListener('click', () => (audioCtx ? stop() : start()));
$('freeze').addEventListener('click', toggleFreeze);
$('arm').addEventListener('click', onArm);
$('scale').addEventListener('change', refresh);
$('gain').addEventListener('input', refresh);
$('nCyc').addEventListener('input', refresh);
$('view').addEventListener('change', refresh);
$('trigMode').addEventListener('change', () => { armed = false; refresh(); });
$('trigSlope').addEventListener('change', () => {
  trigSlope = $('trigSlope').value === 'fall' ? 'fall' : 'rise';
  if (frozen) frozen.trigPos = null;
  refresh();
});
$('trigLevel').addEventListener('input', () => { setLevel(Number($('trigLevel').value) / 100); refresh(); });
$('curT').addEventListener('change', () => { if (!isManual()) curTUser = $('curT').checked; refresh(); });
$('curU').addEventListener('change', refresh);
function syncMeasureUI() {
  // Đo tay dùng con trỏ A, B nên ô con trỏ thời gian bị khóa ở trạng thái bật; rời Đo tay thì trả lại lựa chọn trước đó
  $('curT').checked = isManual() ? true : curTUser;
  $('curT').disabled = isManual();
}
$('measure').addEventListener('change', () => {
  try { localStorage.setItem('measure', $('measure').value); } catch (e) { /* bỏ qua */ }
  syncMeasureUI();
  refresh();
});
$('source').addEventListener('change', () => {
  syncSourceUI();
  if ($('source').value === 'file') $('speaker').checked = true;   // nghe được file ngay khi chọn nguồn file
  if (audioCtx) start();
});
$('phCopy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(Remote.link()); $('phCopy').textContent = t('pCopied'); } catch (e) { /* bỏ qua */ }
  setTimeout(() => { $('phCopy').textContent = t('pCopy'); }, 1500);
});
$('phNew').addEventListener('click', () => { if (runKind === 'phone') stop(); Remote.renew(); });
$('pitch').addEventListener('change', () => { if (synth) synth.setFreq(pitch()); syncRef(); });
$('speaker').addEventListener('change', setSpeaker);
$('volume').addEventListener('input', () => {
  try { localStorage.setItem('volume', $('volume').value); } catch (e) { /* bỏ qua */ }
  setSpeaker();
});
$('playBtn').addEventListener('click', () => {
  if (!synth || !synth.duration) return;
  if (synth.isPlaying()) synth.pause(); else synth.play();
  updatePlayer();
});
$('seek').addEventListener('input', () => { seeking = true; updatePlayer(); });          // đang kéo: chỉ cập nhật số
$('seek').addEventListener('change', () => {                                              // thả tay: mới tua thật
  if (synth && synth.duration) synth.seek((Number($('seek').value) / 1000) * synth.duration);
  seeking = false;
  updatePlayer();
});
$('theme').addEventListener('change', e => setTheme(e.target.value));
$('lang').addEventListener('click', () => setLang(lang === 'vi' ? 'en' : 'vi'));
$('refHz').addEventListener('input', () => { refTouched = $('refHz').value !== ''; });
$('logMode').addEventListener('change', () => {
  if (autoRun) endAuto('lpStopped');
  lastRun = null;
  try { localStorage.setItem('logmode', $('logMode').value); } catch (e) { /* bỏ qua */ }
  refresh();
});
$('thresh').addEventListener('input', () => {
  try { localStorage.setItem('thresh', $('thresh').value); } catch (e) { /* bỏ qua */ }
  renderLog();
});
$('nRuns').addEventListener('change', () => {
  $('nRuns').value = clamp(Math.round(Number($('nRuns').value) || 5), 3, MAX_LOG);
  try { localStorage.setItem('runs', $('nRuns').value); } catch (e) { /* bỏ qua */ }
});
$('logRun').addEventListener('click', startAutoRun);
$('logAdd').addEventListener('click', addLog);
$('logClear').addEventListener('click', () => { logRows.length = 0; lastRun = null; renderLog(); refresh(); });
$('logCsv').addEventListener('click', downloadCsv);
$('snap').addEventListener('click', snapshot);
$('autoGain').addEventListener('change', e => {
  // Tắt tự động: thanh trượt giữ lại giá trị đang dùng để hình không nhảy
  if (!e.target.checked) $('gain').value = Math.min(10, Math.max(0.5, Math.round(autoG * 2) / 2));
  refresh();
});
$('fileIn').addEventListener('change', async e => {
  const file = e.target.files[0];
  if (!file) return;
  fileData = await file.arrayBuffer();
  fileName = file.name;
  if (audioCtx && $('source').value === 'file') start();
});
// Easter egg (chỉ hiện ở theme FUMO): bấm hình → tiếng Fumo đi qua AnalyserNode nên HIỆN LÊN ĐỒ THỊ rồi tự Freeze
// (và vẫn nghe được qua loa). Nạp sẵn file; nếu không nạp được (vd. mở file://) thì phát âm thanh thường.
const eggAudio = new Audio('assets/fumo.wav');
const eggReady = fetch('assets/fumo.wav').then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).catch(() => null);

async function playEgg() {
  $('msg').textContent = '';
  const raw = await eggReady;
  if (!raw) {
    eggAudio.currentTime = 0;
    eggAudio.play().then(() => { $('msg').textContent = t('eEggGraph'); }).catch(() => { $('msg').textContent = t('eEgg'); });
    return;
  }
  if (starting) return;
  if (!audioCtx) await start('none');       // chưa chạy: mở đồ thị trống (không xin quyền micro)
  const ctx = audioCtx;
  if (!ctx) return;
  let audio;
  try { audio = await decode(ctx, raw.slice(0)); } catch (err) { $('msg').textContent = t('eEgg'); return; }
  if (audioCtx !== ctx) return;             // người dùng đã bấm Stop trong lúc giải mã
  if (frozen) { frozen = null; lastFreqTime = 0; refresh(); }   // đang Freeze thì thả ra để nghe/thấy lần phát mới
  if (eggSrc) { try { eggSrc.stop(); } catch (err) { /* đã dừng */ } }
  const src = ctx.createBufferSource();
  const out = ctx.createGain();
  const vol = ctx.createGain();             // âm lượng loa; đồ thị lấy tín hiệu trước nút này
  vol.gain.value = volFrac() * 1.6;
  src.buffer = audio;
  src.connect(out);
  out.connect(analyser);                    // lên đồ thị
  out.connect(vol);
  vol.connect(ctx.destination);             // ra loa (không phụ thuộc ô "Phát ra loa")
  eggVol = vol;
  src.onended = () => { src.disconnect(); out.disconnect(); vol.disconnect(); if (eggSrc === src) eggSrc = null; if (eggVol === vol) eggVol = null; };
  src.start();
  eggSrc = src;
  // Tự động Freeze đúng lúc tiếng to nhất để đồ thị đứng yên và hiện rõ dạng sóng
  clearTimeout(eggTimer);
  eggTimer = setTimeout(() => {
    if (audioCtx === ctx && !frozen) toggleFreeze();   // không dựa vào eggSrc: sóng có thể đã phát xong
  }, loudestMs(audio) + 40);
}

// Thời điểm (ms) kết thúc cửa sổ 50 ms có năng lượng lớn nhất của một AudioBuffer
function loudestMs(audio) {
  const d = audio.getChannelData(0);
  const win = Math.max(1, Math.round(audio.sampleRate * 0.05));
  let best = -1, at = 0;
  for (let i = 0; i + win <= d.length; i += win) {
    let e = 0;
    for (let j = i; j < i + win; j++) e += d[j] * d[j];
    if (e > best) { best = e; at = i + win; }
  }
  return (at / audio.sampleRate) * 1000;
}
$('egg').addEventListener('click', playEgg);

// Vẽ lại khi kích thước thật của đồ thị đổi: xoay máy, gập/mở máy gập, đổi cỡ cửa sổ, thu phóng. Trạng thái đo không mất.
function onResize() { fitCanvas(); refresh(); }
if ('ResizeObserver' in window) new ResizeObserver(onResize).observe(canvas);
window.addEventListener('resize', onResize);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && audioCtx) setWake(true); });
window.addEventListener('pagehide', stop);

let savedTheme = 'fumo', savedLang = 'vi', savedMeasure = 'auto', savedVol = '50', savedLogMode = 'auto', savedThresh = '5', savedRuns = '5';
try {
  savedTheme = localStorage.getItem('theme') || savedTheme;
  savedLang = localStorage.getItem('lang') || savedLang;
  savedMeasure = localStorage.getItem('measure') || savedMeasure;
  savedVol = localStorage.getItem('volume') || savedVol;
  savedLogMode = localStorage.getItem('logmode') || savedLogMode;
  savedThresh = localStorage.getItem('thresh') || savedThresh;
  savedRuns = localStorage.getItem('runs') || savedRuns;
} catch (e) { /* bỏ qua */ }
// Nhớ vài cài đặt hay dùng (không nhớ nguồn "điện thoại" và "file" vì cần thao tác lại)
let uiSaved = {};
try { uiSaved = JSON.parse(localStorage.getItem('vo-ui')) || {}; } catch (e) { uiSaved = {}; }
const hasOpt = (id, v) => Array.from($(id).options).some(o => o.value === String(v));
if (hasOpt('scale', uiSaved.scale)) $('scale').value = String(uiSaved.scale);
if (typeof uiSaved.autoGain === 'boolean') $('autoGain').checked = uiSaved.autoGain;
if (uiSaved.gain >= 0.5 && uiSaved.gain <= 10) $('gain').value = uiSaved.gain;
if (hasOpt('view', uiSaved.view)) $('view').value = uiSaved.view;
if (uiSaved.source !== 'phone' && uiSaved.source !== 'file' && hasOpt('source', uiSaved.source)) $('source').value = uiSaved.source;
const saveUi = () => {
  try { localStorage.setItem('vo-ui', JSON.stringify({ scale: $('scale').value, autoGain: $('autoGain').checked, gain: Number($('gain').value), view: $('view').value, source: $('source').value })); } catch (e) { /* bỏ qua */ }
};
['scale', 'autoGain', 'gain', 'view', 'source'].forEach(id => $(id).addEventListener('change', saveUi));
$('gain').addEventListener('input', saveUi);
$('autoScale').addEventListener('click', () => {
  const f = lastRes && lastRes.f;
  if (!f) { $('msg').textContent = t('eAutoNo'); return; }
  $('scale').value = String(pickScale(f, Array.from($('scale').options).map(o => Number(o.value))));
  $('scale').dispatchEvent(new Event('change'));
});
// Toàn màn hình cho đồ thị (ẩn nếu trình duyệt không hỗ trợ, ví dụ iPhone)
const fsEl = document.querySelector('.scope-wrap');
if (document.fullscreenEnabled && fsEl.requestFullscreen) {
  $('fsBtn').hidden = false;
  $('fsBtn').addEventListener('click', () => { if (document.fullscreenElement) document.exitFullscreen(); else fsEl.requestFullscreen().catch(() => {}); });
  document.addEventListener('fullscreenchange', () => { fitCanvas(); refresh(); });
}
$('measure').value = savedMeasure === 'manual' ? 'manual' : 'auto';
$('logMode').value = savedLogMode === 'manual' ? 'manual' : 'auto';
$('thresh').value = parseFloat(savedThresh) > 0 ? parseFloat(savedThresh) : 5;
$('nRuns').value = /^\d{1,2}$/.test(savedRuns) ? clamp(Number(savedRuns), 3, MAX_LOG) : 5;
$('volume').value = /^\d{1,3}$/.test(savedVol) ? Math.min(100, Number(savedVol)) : 50;
syncMeasureUI();
fitCanvas();
setSpeaker();
setTheme(savedTheme);
setLang(savedLang);   // dựng danh sách cao độ trước…
syncSourceUI();       // …rồi mới đồng bộ ô tần số chuẩn (tránh đọc danh sách rỗng)

// ===== Đo chính xác cao (precision.js) =====
const HP_CAP = `class Cap2 extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(2048); this.n = 0; }
  process(inputs) {
    const x = inputs[0][0]; if (!x) return true;
    for (let k = 0; k < x.length; k++) { this.b[this.n++] = x[k]; if (this.n === 2048) { this.port.postMessage(this.b); this.b = new Float32Array(2048); this.n = 0; } }
    return true;
  } }
  registerProcessor('cap2', Cap2);`;
const clockKey = () => (runKind === 'phone' ? 'phone' : 'local');
function readClocks() { try { return JSON.parse(localStorage.getItem('vo-clock')) || {}; } catch (e) { return {}; } }
function writeClocks(o) { try { localStorage.setItem('vo-clock', JSON.stringify(o)); } catch (e) { /* bỏ qua */ } }

// Ghi liên tục `seconds` giây từ analyser (đi qua mọi nguồn: micro, điện thoại, file, âm mẫu)
async function hpCapture(seconds, onProgress) {
  const ctx = audioCtx, an = analyser;
  if (!ctx || !an) throw new Error('stopped');
  if (!ctx._hpCap) { await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([HP_CAP], { type: 'text/javascript' }))); ctx._hpCap = true; }
  const need = Math.round(seconds * ctx.sampleRate), out = new Float32Array(need);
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
        out.set(c.subarray(0, n), got); got += n;
        if (runKind === 'phone') { const q = Remote.quality(0); if (q.bad || q.glitches !== g0) { no(new Error('glitch')); return; } }
        onProgress(got / need);
        if (got >= need) ok();
      };
    });
  } finally {
    clearInterval(iv);
    try { an.disconnect(node); node.disconnect(); mute.disconnect(); } catch (e) { /* đã ngắt */ }
  }
  return out;
}

async function hpMeasure() {
  const sr = audioCtx.sampleRate;
  const x = await hpCapture(Number($('hpDur').value) || 2, p => { $('hpProg').textContent = t('hpRec', { p: Math.round(p * 100) }); });
  const r0 = estimateFundamental(x.subarray(x.length - 8192), sr);
  if (!r0 || !r0.f) throw new Error('weak');
  const m = Precision.analyze(x, sr, r0.f);
  if (!m) throw new Error('weak');
  globalThis.hpLast = { x, sr, m };   // bản ghi gần nhất cho THD và lưu WAV (tools.js)
  return m;
}

function hpFmt(f, u) {
  const d = Math.min(12, Math.max(0, 1 - Math.floor(Math.log10(u))));
  return `${f.toFixed(d)} ± ${u.toFixed(d)} Hz`;
}
function hpRel(r) {
  const ppm = r * 1e6, pct = r * 100;
  return `${ppm < 10 ? ppm.toPrecision(2) : ppm.toFixed(0)} ppm = ${pct.toFixed(Math.max(2, 1 - Math.floor(Math.log10(pct))))} %`;
}
function hpLines(m) {
  const L = [t('hpRaw', { v: hpFmt(m.f, m.u), r: hpRel(m.u / m.f) })];
  L.push(t('hpInfo', { a: m.amp.toFixed(3), s: m.snrDb.toFixed(1), n: m.N, sec: (m.N / m.sr).toFixed(1) }));
  if (m.drift) L.push(t('wDrift'));
  if (m.clipped) L.push(t('qClip'));
  if (m.snrDb < 20) L.push(t('wSnr'));
  return L;
}

async function hpGo(mode) {   // mode: 'run' hoặc 'cal'
  const out = $('hpOut');
  if (!audioCtx || !analyser) { out.textContent = t('hpNoRun'); return; }
  const fRef = mode === 'cal' ? Number($('refHz').value) : 0;
  if (mode === 'cal' && !(fRef > 0)) { out.textContent = t('hpNoRef'); return; }
  ['hpRun', 'hpCal', 'hpClr'].forEach(id => { $(id).disabled = true; });
  $('hpProg').hidden = false;
  out.textContent = '';
  try {
    const m = await hpMeasure();
    const L = hpLines(m);
    if (mode === 'run' && typeof hpAfterRun === 'function') hpAfterRun(m);   // thêm vào báo cáo (tools.js)
    if (mode === 'cal') {
      if (Math.abs(fRef / m.f - 1) > 1e-3) { out.textContent = t('hpCalBad', { f: m.f.toFixed(3), r: fRef }); return; }
      const cal = Precision.calibrate(m, fRef, Number($('hpRefU').value) || 0);
      const all = readClocks(); all[clockKey()] = cal; writeClocks(all);
      L.push(t('hpCalSaved', { k: cal.k.toFixed(9), r: hpRel(cal.uRel), sr: m.sr }));
    } else {
      const cal = readClocks()[clockKey()];
      if (cal && cal.sr === m.sr) {
        const c = Precision.apply(m, cal);
        L.splice(1, 0, t('hpCalLine', { v: hpFmt(c.f, c.u), r: hpRel(c.uRel), k: cal.k.toFixed(9), ref: cal.fRef }));
      } else {
        L.push(cal ? t('wCalSr', { a: cal.sr, b: m.sr }) : t('wNoCal'));
      }
    }
    out.textContent = L.join('\n');
  } catch (e) {
    out.textContent = e.message === 'weak' ? t('hpWeak') : e.message === 'stopped' ? t('hpStopped') : e.message === 'glitch' ? t('qGlitch') : t('hpErr', { m: e.message });
  } finally {
    ['hpRun', 'hpCal', 'hpClr'].forEach(id => { $(id).disabled = false; });
    $('hpProg').hidden = true;
  }
}
$('hpRun').addEventListener('click', () => hpGo('run'));
$('hpCal').addEventListener('click', () => hpGo('cal'));
$('hpClr').addEventListener('click', () => {
  const all = readClocks();
  if (audioCtx) delete all[clockKey()]; else { delete all.local; delete all.phone; }
  writeClocks(all);
  $('hpOut').textContent = t('hpCleared');
});

// PWA: đăng ký service worker (chỉ trên https hoặc localhost) để dùng được khi mất mạng
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => { /* bỏ qua */ }); });
}
