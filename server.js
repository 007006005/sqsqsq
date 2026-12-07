import http from 'node:http';
import WebSocket, { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT || 10000);
const HOST = '0.0.0.0';
const RENDER_BASE_URL = 'https://sqsqsq-t714.onrender.com/';
const DEFAULT_RENDER_HTTP = 'https://sqsqsq-t714.onrender.com';
const DEFAULT_RENDER_WS = 'wss://sqsqsq-t714.onrender.com';
const allowedWsPaths = new Set(['/', '/ws']);

const CONFIG = {
  panelTitle: 'ZeroTheLegend Bot Backend Panel (Render)',
  renderBaseUrl: RENDER_BASE_URL,
  httpEndpoint: DEFAULT_RENDER_HTTP,
  wsEndpoint: DEFAULT_RENDER_WS,
  defaultBotName: 'ZeroTheLegend',
  defaultBotCount: 5,
  maxBots: 50,
  defaultAiMode: 'follow',
  botSpawnDelayMs: 1200,
  reconnectDelayMs: 12000,
  rateLimitBackoffMs: 20000,
  maxConsecutive1006: 3,
  unofficialMax1006: 5
};

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  response.end(JSON.stringify(payload));
}

function buildSpawnPacket(nickname) {
  const cleanName = String(nickname || CONFIG.defaultBotName).trim().slice(0, 15) || CONFIG.defaultBotName;
  const nameBytes = Buffer.from(cleanName, 'utf8');
  const utf16Bytes = Buffer.alloc(nameBytes.length * 2 + 2);
  for (let i = 0; i < cleanName.length; i++) {
    utf16Bytes.writeUInt16LE(cleanName.charCodeAt(i), i * 2);
  }
  const packet = Buffer.alloc(1 + utf16Bytes.length);
  packet.writeUInt8(0x00, 0);
  utf16Bytes.copy(packet, 1);
  return packet;
}

function isOfficialAgarioArena(targetServerUrl) {
  try {
    const parsed = new URL(targetServerUrl);
    return parsed.hostname.includes('agario.miniclippt.com') || parsed.hostname.endsWith('.agar.io');
  } catch (_) {
    return false;
  }
}

class BotWorker {
  constructor(id, targetServerUrl, botName, reconnectDelayMs, rateLimitBackoffMs, maxConsecutive1006, onStatsChange, onExhausted, unofficialMax1006 = 5) {
    this.id = id;
    this.targetServerUrl = targetServerUrl;
    this.baseName = botName;
    this.botName = `${botName} #${id}`;
    this.reconnectDelayMs = reconnectDelayMs;
    this.rateLimitBackoffMs = rateLimitBackoffMs;
    this.maxConsecutive1006 = maxConsecutive1006;
    this.unofficialMax1006 = unofficialMax1006;
    this.onStatsChange = onStatsChange;
    this.onExhausted = onExhausted;
    this.connected = false;
    this.spawned = false;
    this.rateLimited = false;
    this.consecutive429 = 0;
    this.consecutive1006 = 0;
    this.exhausted = false;
    this.lastCloseCode = 0;
    this.lastError = '';
    this.gameWs = null;
    this.reconnectTimer = null;
    this.destroyed = false;
  }

  connect() {
    if (this.destroyed || this.exhausted || !this.targetServerUrl) return;

    try {
      let targetOrigin = 'https://agar.io';
      try {
        const parsed = new URL(this.targetServerUrl);
        if (parsed.hostname.includes('delt.io') || parsed.hostname.includes('delta')) {
          targetOrigin = 'https://delt.io';
        } else if (parsed.hostname.includes('master-elettroerosioni.it')) {
          targetOrigin = 'https://legend.master-elettroerosioni.it';
        }
      } catch (_) {}

      const ws = new WebSocket(this.targetServerUrl, {
        origin: targetOrigin,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
        }
      });
      ws.binaryType = 'arraybuffer';
      this.gameWs = ws;

      ws.on('open', () => {
        if (this.destroyed || this.gameWs !== ws) return;
        this.connected = true;
        this.rateLimited = false;
        this.consecutive429 = 0;
        this.consecutive1006 = 0;
        this.exhausted = false;
        this.lastCloseCode = 0;
        this.lastError = '';
        try {
          const hello = Buffer.alloc(5);
          hello.writeUInt8(0xfe, 0);
          hello.writeUInt32LE(5, 1);
          ws.send(hello);

          const key = Buffer.alloc(5);
          key.writeUInt8(0xff, 0);
          key.writeUInt32LE(154669603, 1);
          ws.send(key);

          ws.send(buildSpawnPacket(this.botName));
          this.spawned = true;
        } catch (err) {
          this.lastError = err?.message || 'spawn_send_error';
        }
        if (typeof this.onStatsChange === 'function') this.onStatsChange();
      });

      ws.on('unexpected-response', (_req, res) => {
        if (this.destroyed) return;
        const statusCode = res?.statusCode || 0;
        if (statusCode === 429) {
          this.rateLimited = true;
          this.consecutive429 += 1;
          this.lastError = 'Rate limit 429 (server arena)';
          console.warn(`[BotWorker #${this.id}] HTTP 429 su ${this.targetServerUrl} (tentativo ${this.consecutive429})`);
        } else {
          this.rateLimited = false;
          this.lastError = `Unexpected response ${statusCode}`;
          console.warn(`[BotWorker #${this.id}] Risposta HTTP ${statusCode} su ${this.targetServerUrl}`);
        }
        this.connected = false;
        this.spawned = false;
        if (typeof this.onStatsChange === 'function') this.onStatsChange();
      });

      ws.on('close', (code, reason) => {
        if (this.destroyed) return;
        const reasonStr = reason ? reason.toString() : '';
        const effectiveCode = code || 1006;
        this.lastCloseCode = effectiveCode;
        this.connected = false;
        this.spawned = false;

        if (effectiveCode === 1006) {
          this.consecutive1006 += 1;
          const isOfficial = isOfficialAgarioArena(this.targetServerUrl);
          const limitForHost = isOfficial ? 1 : (this.unofficialMax1006 || this.maxConsecutive1006);
          if (this.consecutive1006 >= limitForHost) {
            this.exhausted = true;
            this.lastError = isOfficial
              ? 'Stop immediato (1006): arena ufficiale Agar.io richiede sessione/token client'
              : `Stop automatico dopo ${this.consecutive1006}/${limitForHost} chiusure 1006 su server non ufficiale (${this.targetServerUrl})`;
            console.warn(`[BotWorker #${this.id}] Raggiunte ${this.consecutive1006} chiusure 1006 (limite ${limitForHost}, ufficiale=${isOfficial}): stop riconnessioni automatiche.`);
            if (typeof this.onStatsChange === 'function') this.onStatsChange();
            if (typeof this.onExhausted === 'function') this.onExhausted(this);
            return;
          }
          if (!this.lastError) {
            this.lastError = `Chiuso (1006) [${this.consecutive1006}/${limitForHost}] prima di aprire la sessione`;
          }
        } else {
          this.consecutive1006 = 0;
        }

        if (!this.rateLimited) {
          console.log(`[BotWorker #${this.id}] Chiuso (${code}) ${reasonStr} su ${this.targetServerUrl}`);
        }
        if (typeof this.onStatsChange === 'function') this.onStatsChange();
        this.scheduleReconnect();
      });

      ws.on('error', (error) => {
        if (this.destroyed) return;
        const msg = error?.message || 'ws_error';
        if (msg.includes('429')) {
          this.rateLimited = true;
          this.consecutive429 = Math.max(1, this.consecutive429);
          this.lastError = 'Rate limit 429 (server arena)';
        } else {
          this.lastError = msg;
        }
        this.connected = false;
        this.spawned = false;
        if (typeof this.onStatsChange === 'function') this.onStatsChange();
      });
    } catch (error) {
      if (this.destroyed) return;
      this.lastError = error?.message || 'init_error';
      this.connected = false;
      this.spawned = false;
      if (typeof this.onStatsChange === 'function') this.onStatsChange();
      this.scheduleReconnect();
    }
  }

  respawn() {
    if (this.destroyed || this.exhausted || !this.connected || !this.gameWs || this.gameWs.readyState !== WebSocket.OPEN) return;
    try {
      this.gameWs.send(buildSpawnPacket(this.botName));
      this.spawned = true;
    } catch (_) {}
  }

  scheduleReconnect() {
    if (this.destroyed || this.exhausted || !this.targetServerUrl) return;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);

    const multiplier = Math.min(4, Math.max(1, this.consecutive429));
    const baseDelay = this.rateLimited ? this.rateLimitBackoffMs * multiplier : this.reconnectDelayMs;
    const jitter = Math.floor(Math.random() * 1200);
    const delay = baseDelay + jitter;

    this.reconnectTimer = setTimeout(() => {
      if (!this.destroyed && !this.exhausted && this.targetServerUrl) this.connect();
    }, delay);
  }

  moveTo(x, y) {
    if (this.destroyed || this.exhausted || !this.connected || !this.gameWs || this.gameWs.readyState !== WebSocket.OPEN) return;
    const packet = Buffer.alloc(13);
    packet.writeUInt8(16, 0);
    packet.writeInt32LE(Math.round(x), 1);
    packet.writeInt32LE(Math.round(y), 5);
    packet.writeUInt32LE(0, 9);
    this.gameWs.send(packet);
  }

  split() {
    if (this.destroyed || this.exhausted || !this.connected || !this.gameWs || this.gameWs.readyState !== WebSocket.OPEN) return;
    this.gameWs.send(Buffer.from([17]));
  }

  eject() {
    if (this.destroyed || this.exhausted || !this.connected || !this.gameWs || this.gameWs.readyState !== WebSocket.OPEN) return;
    this.gameWs.send(Buffer.from([21]));
  }

  destroy() {
    this.destroyed = true;
    this.targetServerUrl = null;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const ws = this.gameWs;
    this.gameWs = null;
    if (ws) {
      ws.on('error', () => {});
      ws.removeAllListeners('open');
      ws.removeAllListeners('message');
      ws.removeAllListeners('close');
      ws.removeAllListeners('unexpected-response');
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.close();
        } else if (ws.readyState === WebSocket.CONNECTING) {
          ws.terminate();
        }
      } catch (_) {}
    }
    this.connected = false;
    this.spawned = false;
  }
}

class BotPoolSession {
  constructor(onUpdate) {
    this.bots = [];
    this.spawnTimers = [];
    this.targetServerUrl = '';
    this.syncedServerUrl = '';
    this.botName = CONFIG.defaultBotName;
    this.aiMode = CONFIG.defaultAiMode;
    this.onUpdate = onUpdate;
    this.lastTargetX = 0;
    this.lastTargetY = 0;
    this.autoStopped1006 = false;
  }

  syncServer(serverUrl, pageUrl = '') {
    const cleanUrl = String(serverUrl || '').trim();
    if (!cleanUrl || !/^wss?:\/\//i.test(cleanUrl)) return;

    const changed = this.syncedServerUrl && this.syncedServerUrl !== cleanUrl;
    this.syncedServerUrl = cleanUrl;
    if (!this.targetServerUrl) {
      this.targetServerUrl = cleanUrl;
    }

    if (changed && this.bots.length > 0) {
      console.log(`[BotPoolSession] Cambio server rilevato (${this.syncedServerUrl}): arresto pool precedente.`);
      this.stopBots();
      this.syncedServerUrl = cleanUrl;
      this.targetServerUrl = cleanUrl;
    }

    console.log(`[BotPoolSession] Server sincronizzato: ${cleanUrl}${pageUrl ? ` (page: ${pageUrl})` : ''}`);
    if (typeof this.onUpdate === 'function') this.onUpdate();
  }

  clearSpawnTimers() {
    for (const timer of this.spawnTimers) {
      clearTimeout(timer);
    }
    this.spawnTimers = [];
  }

  handleWorkerExhausted() {
    if (this.bots.length > 0 && this.bots.every((b) => b.exhausted)) {
      this.autoStopped1006 = true;
      this.clearSpawnTimers();
      console.log(`[BotPoolSession] Tutti i ${this.bots.length} bot hanno raggiunto il limite 1006: loop fermato automaticamente.`);
      if (typeof this.onUpdate === 'function') this.onUpdate();
    }
  }

  startBots(count, targetServerUrl, botName) {
    this.stopBots();
    this.autoStopped1006 = false;
    const safeCount = Math.max(1, Math.min(CONFIG.maxBots, Number(count) || CONFIG.defaultBotCount));
    const resolvedUrl = String(targetServerUrl || this.syncedServerUrl || '').trim();
    this.targetServerUrl = resolvedUrl;
    if (resolvedUrl) {
      this.syncedServerUrl = resolvedUrl;
    }
    this.botName = String(botName || CONFIG.defaultBotName).trim().slice(0, 15) || CONFIG.defaultBotName;

    console.log(`[BotPoolSession] Avvio graduale ${safeCount} bot ("${this.botName}") ogni ${CONFIG.botSpawnDelayMs}ms verso ${this.targetServerUrl}`);

    for (let i = 1; i <= safeCount; i++) {
      const bot = new BotWorker(
        i,
        this.targetServerUrl,
        this.botName,
        CONFIG.reconnectDelayMs,
        CONFIG.rateLimitBackoffMs,
        CONFIG.maxConsecutive1006,
        () => {
          if (typeof this.onUpdate === 'function') this.onUpdate();
        },
        () => {
          this.handleWorkerExhausted();
        },
        CONFIG.unofficialMax1006
      );
      this.bots.push(bot);
      const timer = setTimeout(() => {
        if (!bot.destroyed && !bot.exhausted && !this.autoStopped1006) bot.connect();
      }, (i - 1) * CONFIG.botSpawnDelayMs);
      this.spawnTimers.push(timer);
    }

    if (typeof this.onUpdate === 'function') this.onUpdate();
  }

  stopBots() {
    this.clearSpawnTimers();
    for (const bot of this.bots) {
      bot.destroy();
    }
    this.bots = [];
    this.autoStopped1006 = false;
    if (typeof this.onUpdate === 'function') this.onUpdate();
  }

  updateTarget(x, y) {
    this.lastTargetX = x;
    this.lastTargetY = y;
    if (this.aiMode === 'hold' || this.autoStopped1006) return;

    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];
      if (this.aiMode === 'collect') {
        const angle = (i / Math.max(1, this.bots.length)) * Math.PI * 2;
        const radius = 260;
        bot.moveTo(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
      } else {
        bot.moveTo(x, y);
      }
    }
  }

  triggerSplit() {
    if (this.autoStopped1006) return;
    for (const bot of this.bots) {
      bot.split();
    }
  }

  triggerEject() {
    if (this.autoStopped1006) return;
    for (const bot of this.bots) {
      bot.eject();
    }
  }

  triggerRespawnAll() {
    if (this.autoStopped1006) return;
    for (const bot of this.bots) {
      bot.respawn();
    }
  }

  getStats() {
    const total = this.bots.length;
    const connected = this.bots.filter((b) => b.connected).length;
    const spawned = this.bots.filter((b) => b.spawned).length;
    const rateLimitedCount = this.bots.filter((b) => b.rateLimited).length;
    const exhaustedCount = this.bots.filter((b) => b.exhausted).length;
    const lastErrorBot = [...this.bots].reverse().find((b) => b.lastError) || this.bots.find((b) => b.lastError);
    return {
      total,
      connected,
      spawned,
      rateLimitedCount,
      exhaustedCount,
      autoStopped1006: this.autoStopped1006,
      maxConsecutive1006: CONFIG.maxConsecutive1006,
      unofficialMax1006: CONFIG.unofficialMax1006,
      maxBots: CONFIG.maxBots,
      aiMode: this.aiMode,
      syncedServerUrl: this.syncedServerUrl,
      targetServerUrl: this.targetServerUrl,
      lastError: lastErrorBot ? lastErrorBot.lastError : ''
    };
  }
}

const activeSessions = new Set();

function getTotalBotsCount() {
  let total = 0;
  for (const session of activeSessions) {
    total += session.bots.length;
  }
  return total;
}

const server = http.createServer((request, response) => {
  if (request.method === 'OPTIONS') {
    response.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    response.end();
    return;
  }

  const url = new URL(request.url || '/', RENDER_BASE_URL);

  if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/health' || url.pathname === '/status')) {
    sendJson(response, 200, {
      ok: true,
      service: 'zerothelegend-render-backend',
      renderUrl: RENDER_BASE_URL,
      endpoint: CONFIG.httpEndpoint,
      wsEndpoint: CONFIG.wsEndpoint,
      path: url.pathname,
      maxBots: CONFIG.maxBots,
      botSpawnDelayMs: CONFIG.botSpawnDelayMs,
      rateLimitBackoffMs: CONFIG.rateLimitBackoffMs,
      maxConsecutive1006: CONFIG.maxConsecutive1006,
      unofficialMax1006: CONFIG.unofficialMax1006,
      activeClients: activeSessions.size,
      activeBots: getTotalBotsCount()
    });
    return;
  }

  if (request.method === 'GET' && url.pathname === '/config') {
    sendJson(response, 200, {
      ok: true,
      config: CONFIG
    });
    return;
  }

  sendJson(response, 404, {
    ok: false,
    error: 'Not found',
    renderUrl: RENDER_BASE_URL,
    endpoint: CONFIG.httpEndpoint,
    path: url.pathname
  });
});

const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (request, socket, head) => {
  const url = new URL(request.url || '/', RENDER_BASE_URL);
  if (!allowedWsPaths.has(url.pathname)) {
    socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
    socket.destroy();
    return;
  }

  wss.handleUpgrade(request, socket, head, (ws) => {
    wss.emit('connection', ws, request);
  });
});

wss.on('connection', (ws, request) => {
  const pushStats = () => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'stats',
        payload: session.getStats()
      }));
    }
  };

  const session = new BotPoolSession(pushStats);
  activeSessions.add(session);

  const pathName = new URL(request?.url || '/', RENDER_BASE_URL).pathname;

  ws.send(JSON.stringify({
    type: 'ready',
    path: pathName,
    service: 'zerothelegend-render-backend',
    renderUrl: RENDER_BASE_URL,
    endpoint: CONFIG.wsEndpoint,
    maxBots: CONFIG.maxBots
  }));

  pushStats();

  const statusInterval = setInterval(pushStats, 1000);

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    switch (msg.type) {
      case 'sync_server':
        session.syncServer(msg.serverUrl, msg.pageUrl);
        break;
      case 'start':
        session.startBots(msg.count, msg.serverUrl, msg.botName);
        break;
      case 'stop':
        session.stopBots();
        break;
      case 'respawn':
        session.triggerRespawnAll();
        break;
      case 'target':
        if (typeof msg.x === 'number' && typeof msg.y === 'number') {
          session.updateTarget(msg.x, msg.y);
        }
        break;
      case 'split':
        session.triggerSplit();
        break;
      case 'eject':
        session.triggerEject();
        break;
      case 'mode':
        if (['follow', 'collect', 'hold'].includes(msg.mode)) {
          session.aiMode = msg.mode;
          pushStats();
        }
        break;
    }
  });

  ws.on('close', () => {
    clearInterval(statusInterval);
    session.stopBots();
    activeSessions.delete(session);
  });
});

server.on('error', (error) => {
  console.error('[Server] Errore bind:', error);
});

process.on('uncaughtException', (err) => {
  console.error('[Process] uncaughtException intercettata:', err?.message || err);
});

process.on('unhandledRejection', (reason) => {
  console.error('[Process] unhandledRejection intercettata:', reason);
});

server.listen(PORT, HOST, () => {
  console.log(`[ZeroTheLegend Render Backend] Attivo su ${RENDER_BASE_URL} (${DEFAULT_RENDER_WS}) porta ${PORT}`);
});
