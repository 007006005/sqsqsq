import fs from 'node:fs';
import path from 'node:path';
import WebSocket from 'ws';
import { fileURLToPath } from 'node:url';
import { SmartBuffer } from 'smart-buffer';
import PQueue from 'p-queue';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_TOKENS_FILE = path.join(__dirname, '../data/tokens.json');
const DEFAULT_WS_URL = 'wss://svr99.xevbots.com:3000';

export function isValidTokenShape(value) {
  if (typeof value !== 'string') return false;
  const token = value.trim();
  return token.length >= 20 && token.length <= 4096 && !/[\s\0-\x1f\x7f]/.test(token);
}

function redactError(error) {
  return String(error?.message || error || 'unknown error')
    .replace(/([?&](?:access_token|token|authorization)=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/\b(?:EA|EAA)[A-Za-z0-9_-]{8,}\b/g, '[REDACTED_TOKEN]');
}

export default class TokenManager {
  constructor({
    tokensFilePath = DEFAULT_TOKENS_FILE,
    wsUrl = DEFAULT_WS_URL,
    WebSocketImpl = WebSocket,
    logger = console,
    autoConnect = true,
    reconnectBaseDelay = 1000,
    reconnectMaxDelay = 60000,
    random = Math.random,
    setTimer = setTimeout,
    clearTimer = clearTimeout,
  } = {}) {
    this.tokensFilePath = tokensFilePath;
    this.wsUrl = wsUrl;
    this.WebSocketImpl = WebSocketImpl;
    this.logger = logger;
    this.reconnectBaseDelay = reconnectBaseDelay;
    this.reconnectMaxDelay = reconnectMaxDelay;
    this.random = random;
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;
    this.key = 0;
    this.ts = this.loadTokens();
    this.vt = [];
    this.ut = {};
    this.reqs = {};
    this.pr = {};
    this.xnel = null;
    this.reconnectTimer = null;
    this.reconnectAttempt = 0;
    this.isShuttingDown = false;
    if (autoConnect) this.connect();
  }

  log(level, message, meta = {}) {
    const safeMeta = { ...meta };
    delete safeMeta.token;
    delete safeMeta.accessToken;
    delete safeMeta.authorization;
    const line = `[TokenManager] ${message}`;
    const fn = this.logger?.[level] || this.logger?.log || (() => {});
    fn.call(this.logger, line, safeMeta);
  }

  loadTokens() {
    try {
      const parsed = JSON.parse(fs.readFileSync(this.tokensFilePath, 'utf8'));
      if (!Array.isArray(parsed)) {
        this.log('warn', 'tokens.json deve contenere un array');
        return [];
      }
      const unique = new Set();
      const tokens = parsed.filter((value) => {
        if (!isValidTokenShape(value)) return false;
        const token = value.trim();
        if (unique.has(token)) return false;
        unique.add(token);
        return true;
      });
      this.log('info', `Caricati ${tokens.length} token con formato valido su ${parsed.length}`);
      return tokens;
    } catch (error) {
      this.log('warn', `Impossibile leggere tokens.json: ${redactError(error)}`);
      return [];
    }
  }

  connect() {
    if (this.isShuttingDown || this.reconnectTimer) return;
    const OPEN = this.WebSocketImpl.OPEN ?? 1;
    const CONNECTING = this.WebSocketImpl.CONNECTING ?? 0;
    if (this.xnel && [OPEN, CONNECTING].includes(this.xnel.readyState)) return;

    let socket;
    try {
      socket = new this.WebSocketImpl(this.wsUrl);
      this.xnel = socket;
      socket.binaryType = 'nodebuffer';
      socket.onopen = () => this.onopen(socket);
      socket.onclose = (event) => this.onclose(socket, event);
      socket.onerror = (error) => this.onerror(error);
      socket.onmessage = (event) => this.onmessage(event);
      this.log('info', 'Tentativo di connessione WebSocket avviato', { attempt: this.reconnectAttempt + 1 });
    } catch (error) {
      this.log('warn', `Creazione WebSocket fallita: ${redactError(error)}`);
      this.scheduleReconnect();
    }
  }

  onopen(socket = this.xnel) {
    if (socket !== this.xnel) return;
    this.reconnectAttempt = 0;
    this.log('info', 'Connessione WebSocket stabilita');
    const handshake = new SmartBuffer().writeBuffer(Buffer.from([0x00, 0x07, 0x02, 0x09]));
    this.send(handshake.toBuffer());
  }

  onerror(error) {
    this.log('warn', `Errore WebSocket: ${redactError(error)}`);
  }

  onclose(socket = this.xnel, event = {}) {
    if (socket !== this.xnel || this.isShuttingDown) return;
    this.xnel = null;
    this.log('warn', 'Connessione WebSocket chiusa', { code: event?.code ?? 'unknown' });
    this.scheduleReconnect();
  }

  scheduleReconnect() {
    if (this.isShuttingDown || this.reconnectTimer) return;
    const exponential = Math.min(this.reconnectBaseDelay * 2 ** this.reconnectAttempt, this.reconnectMaxDelay);
    const delay = Math.min(this.reconnectMaxDelay, exponential + Math.floor(this.random() * exponential * 0.25));
    this.reconnectAttempt += 1;
    this.log('warn', `Riconnessione pianificata tra ${delay} ms`, { attempt: this.reconnectAttempt });
    this.reconnectTimer = this.setTimer(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  send(buffer) {
    const OPEN = this.WebSocketImpl.OPEN ?? 1;
    if (this.xnel?.readyState === OPEN) this.xnel.send(buffer);
  }

  shutdown() {
    this.isShuttingDown = true;
    if (this.reconnectTimer) this.clearTimer(this.reconnectTimer);
    this.reconnectTimer = null;
    const socket = this.xnel;
    this.xnel = null;
    if (socket && typeof socket.close === 'function') socket.close();
    this.log('info', 'TokenManager arrestato');
  }

  t() {
    for (let i = 0; i < this.vt.length; i++) {
      if (!this.ut[i]) {
        this.ut[i] = { name: this.vt[i].name };
        return i;
      }
    }
    return -1;
  }

  x(data, key) {
    const out = Buffer.alloc(data.length);
    const keyBytes = [(key >> 16) & 0xff, (key >> 8) & 0xff, key & 0xff];
    for (let i = 0; i < data.length; i++) out[i] = data[i] ^ keyBytes[i % 3];
    return out;
  }

  sendCommand(opcode, tokenIndex, callback, extra = (packet) => packet.writeUInt32LE(this.key)) {
    const packet = new SmartBuffer().writeUInt8(opcode).writeUInt8(tokenIndex);
    extra(packet);
    this.send(packet.toBuffer());
    if (!this.reqs[tokenIndex]) this.reqs[tokenIndex] = [];
    this.reqs[tokenIndex].push(callback);
  }

  requestLogin(tokenIndex, callback) {
    const packet = new SmartBuffer().writeUInt8(0x02).writeInt16LE(tokenIndex).writeUInt32LE(this.key);
    this.send(packet.toBuffer());
    this.reqs[tokenIndex] = [callback];
  }

  buyXpBoost(tokenIndex, callback) { this.sendCommand(0x03, tokenIndex, callback); }
  useXpBoost(tokenIndex, callback) { this.sendCommand(0x04, tokenIndex, callback); }
  buyMassBoost(tokenIndex, callback) { this.sendCommand(0x05, tokenIndex, callback); }
  useMassBoost(tokenIndex, callback) { this.sendCommand(0x06, tokenIndex, callback); }

  openPotion(tokenIndex, potionType, callback) {
    const packet = new SmartBuffer().writeUInt8(0x07).writeUInt8(potionType).writeUInt8(tokenIndex).writeUInt32LE(this.key);
    this.send(packet.toBuffer());
    if (!this.reqs[tokenIndex]) this.reqs[tokenIndex] = [];
    this.reqs[tokenIndex].push(callback);
  }

  brewPotion(tokenIndex, potionType, callback) {
    const packet = new SmartBuffer().writeUInt8(0x08).writeUInt8(potionType).writeUInt8(tokenIndex).writeUInt32LE(this.key);
    this.send(packet.toBuffer());
    if (!this.reqs[tokenIndex]) this.reqs[tokenIndex] = [];
    this.reqs[tokenIndex].push(callback);
  }

  changeSkin(tokenIndex, skinName, callback) {
    const packet = new SmartBuffer().writeUInt8(0x09).writeUInt8(tokenIndex).writeUInt32LE(this.key).writeStringNT(skinName);
    this.send(packet.toBuffer());
    this.reqs[tokenIndex] = [callback];
  }

  collectFreeCoins(tokenIndex, callback) { this.sendCommand(0x0a, tokenIndex, callback); }

  releaseToken(tokenIndex, callback) {
    const packet = new SmartBuffer().writeUInt8(0x0b).writeUInt8(tokenIndex);
    this.send(packet.toBuffer());
    this.pr[tokenIndex] = callback ? [callback] : [];
  }

  clearTokenUsage() {
    this.send(new SmartBuffer().writeUInt8(0x0c).toBuffer());
    this.ut = {};
  }

  onmessage({ data }) {
    const reader = SmartBuffer.fromBuffer(data);
    const opcode = reader.readUInt8();
    if (opcode === 0x09) this.key = reader.readUInt32LE();
    if (opcode === 0x07) {
      const id = reader.readUInt8();
      const callback = this.reqs[id]?.shift();
      if (callback) callback(this.x(reader.readBuffer(), this.key));
      if (this.reqs[id]?.length === 0) delete this.reqs[id];
    }
    if (opcode === 0x0c) {
      const id = reader.readUInt8();
      const callback = this.pr[id]?.shift();
      if (callback) {
        callback();
        delete this.ut[id];
      }
      if (this.pr[id]?.length === 0) delete this.pr[id];
    }
  }

  async verify(token) {
    try {
      const response = await fetch('https://graph.facebook.com/me?access_token=' + encodeURIComponent(token));
      if (!response.ok) return null;
      const profile = await response.json();
      return profile?.id && profile?.name ? { id: profile.id, name: profile.name, token } : null;
    } catch {
      return null;
    }
  }

  async checkTokens(done = () => {}) {
    if (this.ts.length === 0) {
      this.log('warn', 'Nessun token disponibile');
      done(0);
      return;
    }
    const queue = new PQueue({ concurrency: 5 });
    const valid = [];
    await Promise.all(this.ts.map((token) => queue.add(async () => {
      const profile = await this.verify(token);
      if (profile && !valid.some((item) => item.id === profile.id && item.name === profile.name)) valid.push(profile);
    })));
    fs.writeFileSync(this.tokensFilePath, JSON.stringify(valid.map((item) => item.token), null, 2));
    this.vt = valid;
    done(valid.length);
  }
}
