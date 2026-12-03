// Nhận âm thanh điện thoại qua WebSocket và đưa vào AnalyserNode (không phát ra loa).
const Remote = (() => {
  const RX = `class RX extends AudioWorkletProcessor {
    constructor(o) { super(); const p = o.processorOptions; this.min = p.min; this.max = p.max;
      this.q = []; this.n = 0; this.o = 0; this.pre = true; this.ovr = false;
      this.port.onmessage = e => {
        if (e.data === 'reset') { this.q = []; this.n = 0; this.o = 0; this.pre = true; this.port.postMessage('u'); return; }
        this.q.push(e.data); this.n += e.data.length;
        if (this.n > this.max) {   // tràn đệm: bỏ phần cũ về mức tối thiểu và báo gián đoạn
          while (this.n > this.min && this.q.length > 1) { const c = this.q.shift(); this.n -= c.length - this.o; this.o = 0; }
          this.ovr = true;
        } }; }
    process(_, outs) {
      const out = outs[0][0]; let i = 0;
      if (this.ovr) { this.ovr = false; this.port.postMessage('o'); }
      if (this.pre) { if (this.n < this.min) return true; this.pre = false; this.port.postMessage('r'); }
      while (i < out.length && this.q.length) {
        const c = this.q[0];
        while (i < out.length && this.o < c.length) { out[i++] = c[this.o++] / 32768; this.n--; }
        if (this.o >= c.length) { this.q.shift(); this.o = 0; }
      }
      if (i < out.length) { this.pre = true; this.port.postMessage('u'); }   // hụt dữ liệu: đệm lại
      return true;
    } }
    registerProcessor('rx', RX);`;
  const SESSION_MS = 3 * 3600 * 1000;
  const rnd = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  let bad = true, badT = 0, glitches = 0, clipT = 0, authed = false, lastTheme = '';
  let ws = null, node = null, info = null, S = null, wanted = false, status = () => {}, attachedSr = 0;

  function session() {
    if (!S) { try { S = JSON.parse(sessionStorage.getItem('vo-pair')); } catch { S = null; } }
    if (!S || Date.now() - S.t0 > SESSION_MS - 60000) {
      S = { room: rnd(), vk: rnd(), sk: rnd(), t0: Date.now() };
      try { sessionStorage.setItem('vo-pair', JSON.stringify(S)); } catch { /* bỏ qua */ }
    }
    return S;
  }
  // Khoá nằm sau dấu # nên không bị gửi tới server/nhật ký; điện thoại đọc rồi xoá khỏi thanh địa chỉ
  const link = () => `${location.origin}/#p=${session().room}.${session().sk}${lastTheme ? '&t=' + lastTheme : ''}`;
  function sendTheme() { if (ws && authed && ws.readyState === 1 && lastTheme) ws.send(JSON.stringify({ type: 'theme', theme: lastTheme })); }

  function connect() {
    const s = session();
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws?room=${s.room}`);
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => ws.send(JSON.stringify({ type: 'auth', role: 'viewer', key: s.vk, sender: s.sk }));
    ws.onmessage = e => {
      if (typeof e.data === 'string') {
        let m; try { m = JSON.parse(e.data); } catch { return; }
        if (m.type === 'ok') { authed = true; sendTheme(); if (!info) status('wait'); }
        else if (m.type === 'hello') {
          const changed = attachedSr && m.sr !== attachedSr;
          info = { sr: m.sr, fx: m.fx === true };
          status(changed ? 'rate' : 'on', { sr: m.sr, fx: m.fx === true });
        } else if (m.type === 'bye') { info = null; if (node) node.port.postMessage('reset'); status('bye'); }
      } else if (node) {
        const a = new Int16Array(e.data);
        let pk = 0;
        for (let i = 0; i < a.length; i += 4) { const v = a[i] < 0 ? -a[i] : a[i]; if (v > pk) pk = v; }
        if (pk >= 32000) clipT = performance.now();
        node.port.postMessage(a, [a.buffer]);
      }
    };
    ws.onerror = () => status('err');
    ws.onclose = e => {
      ws = null; authed = false;
      if (e.code === 4408 || e.code === 4401) { renew(); status('exp'); return; }   // hết hạn / sai khoá: tạo phiên mới
      if (e.code === 4429) { status('err'); return; }
      if (wanted) setTimeout(() => { if (wanted && !ws) connect(); }, 2000);
    };
  }

  function renew() {   // phiên mới = khoá mới, QR/liên kết cũ vô hiệu
    S = null; info = null;
    try { sessionStorage.removeItem('vo-pair'); } catch { /* bỏ qua */ }
    if (ws) { ws.onclose = null; ws.close(); ws = null; }
    authed = false;
    session();
    if (wanted) { status('wait'); connect(); }
  }

  return {
    get ready() { return Boolean(info); },
    get sr() { return info ? info.sr : 0; },
    link, renew,
    theme(name) { if (!['light', 'dark', 'fumo'].includes(name) || name === lastTheme) return; lastTheme = name; sendTheme(); },
    get fx() { return Boolean(info && info.fx); },
    // Chất lượng luồng: bad = đang hụt/tràn đệm (hoặc vừa xong, chờ dữ liệu lỗi trôi khỏi cửa sổ đo)
    quality(holdMs) {
      const now = performance.now();
      return { bad: bad || now - badT < holdMs, glitches, clip: now - clipT < 1500 };
    },
    open(cb) { wanted = true; status = cb; if (ws) return; connect(); },
    close() { wanted = false; info = null; if (ws) { ws.close(); ws = null; } },
    async attach(ctx, an) {
      if (ctx.sampleRate !== info.sr) throw new Error(`sampleRate ${ctx.sampleRate} ≠ ${info.sr}`);
      attachedSr = ctx.sampleRate;
      await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([RX], { type: 'text/javascript' })));
      node = new AudioWorkletNode(ctx, 'rx', {
        numberOfInputs: 0, outputChannelCount: [1],
        processorOptions: { min: Math.round(ctx.sampleRate * 0.17), max: Math.round(ctx.sampleRate * 0.6) }
      });
      bad = true; badT = 0; glitches = 0; clipT = 0;
      node.port.onmessage = e => {
        if (e.data === 'u') { bad = true; glitches++; }
        else if (e.data === 'o') { badT = performance.now(); glitches++; }
        else if (e.data === 'r') { bad = false; badT = performance.now(); }
      };
      node.connect(an);
    },
    detach() { if (node) { node.disconnect(); node = null; } attachedSr = 0; }
  };
})();
