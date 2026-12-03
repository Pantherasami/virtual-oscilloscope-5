// Trung chuyển âm thanh điện thoại -> máy tính. Mỗi phiên ghép đôi = một Durable Object.
// Bảo mật: khoá viewer (laptop) và khoá sender (điện thoại) khác nhau, gửi qua tin nhắn đầu tiên
// (không nằm trong URL), server chỉ lưu băm SHA-256. Phiên tự hết hạn.
import { DurableObject } from "cloudflare:workers";

const ID_RE = /^[A-Za-z0-9_-]{22}$/;
const DEFAULT_SESSION_MS = 3 * 3600 * 1000;   // phiên tối đa 3 giờ
const MAX_VIEWERS = 4;
const THEMES = ["light", "dark", "fumo"];

const sha = async s =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))]
    .map(b => b.toString(16).padStart(2, "0")).join("");

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname !== "/ws") return env.ASSETS.fetch(req);
    if (req.headers.get("Upgrade") !== "websocket") return new Response("Expected WebSocket", { status: 426 });
    const origin = req.headers.get("Origin");
    if (origin && new URL(origin).host !== url.host) return new Response("Forbidden", { status: 403 });
    const room = url.searchParams.get("room") || "";
    if (!ID_RE.test(room)) return new Response("Bad request", { status: 400 });
    return env.ROOM.get(env.ROOM.idFromName(room)).fetch(req);
  },
};

export class Room extends DurableObject {
  async fetch() {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ role: null });
    return new Response(null, { status: 101, webSocket: client });
  }

  #peers(role) {
    return this.ctx.getWebSockets().filter(w => w.readyState === 1 && w.deserializeAttachment()?.role === role);
  }
  #toViewers(data) {
    for (const v of this.#peers("viewer")) { try { v.send(data); } catch {} }
  }

  async #auth(ws, msg) {
    let m;
    try { m = typeof msg === "string" ? JSON.parse(msg) : null; } catch { m = null; }
    if (!m || m.type !== "auth" || !ID_RE.test(m.key || "")) return ws.close(4400, "auth");
    const h = await sha(m.key);
    if (m.role === "viewer") {
      const vk = await this.ctx.storage.get("vk");
      if (!vk) {   // viewer đầu tiên "nhận phòng" và đặt khoá cho điện thoại
        if (!ID_RE.test(m.sender || "")) return ws.close(4400, "auth");
        await this.ctx.storage.put({ vk: h, sk: await sha(m.sender) });
        await this.ctx.storage.setAlarm(Date.now() + (Number(this.env.SESSION_MS) || DEFAULT_SESSION_MS));
      } else if (vk !== h) return ws.close(4401, "auth");
      if (this.#peers("viewer").length >= MAX_VIEWERS) return ws.close(4429, "full");
      ws.serializeAttachment({ role: "viewer" });
      ws.send('{"type":"ok"}');
      const hello = await this.ctx.storage.get("hello");
      if (hello) ws.send(hello);
    } else if (m.role === "sender") {
      const sk = await this.ctx.storage.get("sk");
      if (!sk || sk !== h) return ws.close(4401, "auth");
      const old = this.#peers("sender");
      ws.serializeAttachment({ role: "sender" });
      for (const o of old) { try { o.close(1000, "replaced"); } catch {} }   // điện thoại mới thay cái cũ
      ws.send('{"type":"ok"}');
      const theme = await this.ctx.storage.get("theme");   // giao diện hiện tại của máy tính
      if (theme) ws.send(theme);
    } else ws.close(4400, "auth");
  }

  async webSocketMessage(ws, msg) {
    const role = ws.deserializeAttachment()?.role;
    if (!role) return this.#auth(ws, msg);
    if (role === "viewer") {   // máy tính báo giao diện (sáng/tối/FUMO) để điện thoại đổi theo
      if (typeof msg !== "string") return;
      let m; try { m = JSON.parse(msg); } catch { return; }
      if (m.type === "theme" && THEMES.includes(m.theme)) {
        const t = JSON.stringify({ type: "theme", theme: m.theme });
        await this.ctx.storage.put("theme", t);
        for (const s of this.#peers("sender")) { try { s.send(t); } catch {} }
      }
      return;
    }
    if (typeof msg === "string") {
      let m; try { m = JSON.parse(msg); } catch { return; }
      if (m.type !== "hello" || !(m.sr >= 8000 && m.sr <= 96000)) return;
      const hello = JSON.stringify({ type: "hello", sr: Math.round(m.sr), fx: m.fx === true });
      await this.ctx.storage.put("hello", hello);
      this.#toViewers(hello);
      return;
    }
    if (msg.byteLength > 65536) return;
    this.#toViewers(msg);
  }

  async webSocketClose(ws) {
    try { ws.close(1000, "bye"); } catch {}
    if (ws.deserializeAttachment()?.role !== "sender") return;
    if (this.#peers("sender").some(s => s !== ws)) return;
    await this.ctx.storage.delete("hello");
    this.#toViewers(JSON.stringify({ type: "bye" }));
  }
  async webSocketError(ws) { await this.webSocketClose(ws); }

  async alarm() {   // hết hạn phiên: đóng hết và xoá khoá
    for (const w of this.ctx.getWebSockets()) { try { w.close(4408, "expired"); } catch {} }
    await this.ctx.storage.deleteAll();
  }
}
