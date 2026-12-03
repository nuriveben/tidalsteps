/*
 * Built-in SuperDirt bridge for the Mac app.
 *
 * On the website, sound for SuperDirt goes page --WebSocket--> `npx @strudel/osc` --OSC/UDP--> SuperDirt.
 * In the app the main process sends the OSC itself, so nothing extra has to run in a Terminal:
 *
 *   page --IPC--> this file --OSC over UDP :57120--> SuperDirt
 *
 * Messages have the same shape @strudel/osc accepts ({ address, args, timestamp }), and are encoded
 * the same way: whole numbers as int32, other numbers as float32, text as strings, and a timestamp
 * (milliseconds since 1970) turns the message into a timed OSC bundle.
 */
const dgram = require("node:dgram");

const NTP_OFFSET = 2208988800; // seconds from 1900 (OSC time) to 1970 (JavaScript time)

function oscString(s) {
  const b = Buffer.from(String(s) + "\0", "utf8");
  return Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]);
}

function oscMessage(address, args = []) {
  let types = ",";
  const parts = [];
  for (const a of args) {
    if (typeof a === "string") { types += "s"; parts.push(oscString(a)); }
    else if (typeof a === "number" && Number.isFinite(a)) {
      const b = Buffer.alloc(4);
      if (Number.isInteger(a) && a >= -2147483648 && a <= 2147483647) { types += "i"; b.writeInt32BE(a); }
      else { types += "f"; b.writeFloatBE(a); }
      parts.push(b);
    }
    // anything else (objects, NaN) is skipped, like the page already does
  }
  return Buffer.concat([oscString(address), oscString(types), ...parts]);
}

function oscBundle(msg, timestampMs) {
  const secs = timestampMs / 1000 + NTP_OFFSET;
  const tt = Buffer.alloc(8);
  tt.writeUInt32BE(Math.floor(secs) >>> 0, 0);
  tt.writeUInt32BE(Math.floor((secs % 1) * 2 ** 32) >>> 0, 4);
  const size = Buffer.alloc(4);
  size.writeInt32BE(msg.length);
  return Buffer.concat([oscString("#bundle"), tt, size, msg]);
}

// Only the address is needed from replies (for the handshake answer).
function oscAddress(buf) {
  const end = buf.indexOf(0);
  return end > 0 ? buf.toString("utf8", 0, end) : "";
}

function makeDirt({ host = "127.0.0.1", port = 57120 } = {}) {
  let sock = null;
  let lastError = null;
  const waiting = new Set();

  function socket() {
    if (sock) return sock;
    sock = dgram.createSocket("udp4");
    sock.on("error", (e) => { lastError = e; });
    sock.on("message", (buf) => {
      const addr = oscAddress(buf);
      for (const w of waiting) w(addr);
    });
    sock.bind(0);
    return sock;
  }

  function send(data) {
    if (!data || typeof data.address !== "string" || !data.address.startsWith("/")) return;
    let buf = oscMessage(data.address, Array.isArray(data.args) ? data.args : []);
    if (typeof data.timestamp === "number" && Number.isFinite(data.timestamp)) buf = oscBundle(buf, data.timestamp);
    socket().send(buf, port, host, (e) => { if (e) lastError = e; });
  }

  /*
   * "Connect": UDP has no connection, so we ask SuperDirt to answer (/dirt/handshake, which
   * TidalCycles also uses). If it answers within 1.5 s we know it's there. If not, we still send:
   * older SuperDirt versions don't answer, and the sound may work anyway.
   */
  function connect() {
    socket();
    lastError = null;
    return new Promise((resolve) => {
      const done = (result) => { waiting.delete(onReply); clearTimeout(timer); resolve(result); };
      // SuperDirt answers /dirt/handshake with /dirt/handshake/reply (SuperDirt.sc, netResponders)
      const onReply = (addr) => { if (addr === "/dirt/handshake/reply") done({ ok: true, confirmed: true }); };
      const timer = setTimeout(() => done({ ok: true, confirmed: false, error: lastError ? String(lastError.message) : null }), 1500);
      waiting.add(onReply);
      send({ address: "/dirt/handshake", args: [] });
    });
  }

  function close() {
    if (sock) { sock.close(); sock = null; }
  }

  return { send, connect, close, host, port };
}

module.exports = { makeDirt, oscMessage, oscBundle };
