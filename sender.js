// Chế độ "điện thoại gửi âm thanh" ngay trong trang chính: mở liên kết/QR có #p=<phòng>.<khoá>.
(() => {
  const KEY = 'vo-sender';
  const ID = /^[\w-]{22}$/;
  let p = null;
  const m = /^#p=([\w-]{22})\.([\w-]{22})(?:&t=(light|dark|fumo))?$/.exec(location.hash);
  if (m) {
    p = { room: m[1], key: m[2], t: m[3] || '' };
    try { sessionStorage.setItem(KEY, JSON.stringify(p)); } catch { /* bỏ qua */ }
    history.replaceState(null, '', location.pathname + location.search);   // xoá khoá khỏi thanh địa chỉ
  } else {
    try { p = JSON.parse(sessionStorage.getItem(KEY)); } catch { p = null; }
  }
  if (!p || !ID.test(p.room || '') || !ID.test(p.key || '')) return;

  const WORKLET = `class Cap extends AudioWorkletProcessor {
    constructor() { super(); this.b = new Int16Array(4096); this.n = 0; }
    process(inputs) {
      const x = inputs[0][0]; if (!x) return true;
      for (let k = 0; k < x.length; k++) {
        const v = Math.max(-1, Math.min(1, x[k]));
        this.b[this.n++] = v < 0 ? v * 32768 : v * 32767;
        if (this.n === 4096) { const o = this.b.buffer; this.port.postMessage(o, [o]); this.b = new Int16Array(4096); this.n = 0; }
      }
      return true;
    } }
    registerProcessor('cap', Cap);`;

  let fx = false, ws = null, ready = false, ctx = null, stream = null, wake = null, running = false, sent = 0, tries = 0;
  const st = s => { $('snSt').textContent = s; };
  const label = () => {
    $('snTitle').textContent = t('snTitle');
    $('snHint').textContent = t('snHint');
    $('snBtn').textContent = t(running ? 'snStop' : 'snStart');
    $('snExit').textContent = t('snExit');
  };
  const applyTheme = th => { if (['light', 'dark', 'fumo'].includes(th)) document.documentElement.dataset.theme = th; };   // không ghi đè giao diện riêng của điện thoại
  applyTheme(p.t);
  $('senderView').hidden = false;
  document.documentElement.classList.add('sender-mode');
  label();

  function open() {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws?room=${p.room}`);
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => ws.send(JSON.stringify({ type: 'auth', role: 'sender', key: p.key }));
    ws.onmessage = e => {
      if (typeof e.data !== 'string') return;
      let msg; try { msg = JSON.parse(e.data); } catch { return; }
      if (msg.type === 'theme') { applyTheme(msg.theme); return; }
      if (msg.type === 'ok') { ready = true; tries = 0; ws.send(JSON.stringify({ type: 'hello', sr: ctx.sampleRate, fx })); }
    };
    ws.onclose = e => {
      ready = false; ws = null;
      if (!running) return;
      if (e.code === 4401 || e.code === 4408 || e.code === 4400) { stop(); st(t('snAuth')); return; }
      if (e.code === 1000 && e.reason === 'replaced') { stop(); st(t('snRep')); return; }
      st(t('snRetry'));
      setTimeout(() => { if (running && !ws) open(); }, Math.min(5000, 1000 * ++tries));
    };
  }

  async function wakeLock() { try { wake = await navigator.wakeLock.request('screen'); } catch { /* không bắt buộc */ } }
  document.addEventListener('visibilitychange', () => { if (running && document.visibilityState === 'visible') wakeLock(); });

  function stop() {
    running = false;
    if (ws) { try { ws.close(); } catch { /* bỏ qua */ } ws = null; }
    if (stream) { stream.getTracks().forEach(tr => tr.stop()); stream = null; }
    if (ctx) { ctx.close(); ctx = null; }
    if (wake) { wake.release().catch(() => {}); wake = null; }
    $('snLv').style.width = '0';
    $('snWarn').textContent = '';
    label();
  }

  async function start() {
    st(t('snConn'));
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const cfg = stream.getAudioTracks()[0].getSettings();
      fx = Boolean(cfg.echoCancellation || cfg.noiseSuppression || cfg.autoGainControl);   // máy có thật sự tắt xử lý không?
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      await ctx.resume();
      await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' })));
      const node = new AudioWorkletNode(ctx, 'cap');
      const mute = ctx.createGain(); mute.gain.value = 0;
      ctx.createMediaStreamSource(stream).connect(node); node.connect(mute); mute.connect(ctx.destination);
      sent = 0; tries = 0; running = true;
      node.port.onmessage = e => {
        if (!ws || !ready || ws.readyState !== 1) return;
        ws.send(e.data); sent++;
        const a = new Int16Array(e.data); let pk = 0;
        for (let i = 0; i < a.length; i += 8) pk = Math.max(pk, Math.abs(a[i]));
        $('snLv').style.width = Math.round((pk / 32768) * 100) + '%';
        $('snWarn').textContent = pk >= 32000 ? t('qClip') : fx ? t('qFx') : '';
        st(t('snSending', { sr: ctx.sampleRate, n: sent }));
      };
      open(); wakeLock(); label();
    } catch (err) {
      stop();
      st(t('snErr', { m: err && err.message ? err.message : String(err) }));
    }
  }

  $('snBtn').addEventListener('click', () => (running ? stop() : start()));
  $('snExit').addEventListener('click', () => {
    stop();
    try { sessionStorage.removeItem(KEY); } catch { /* bỏ qua */ }
    location.reload();
  });
})();
