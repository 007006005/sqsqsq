import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket, { WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function loadHttpModule() {
  const candidates = [
    path.resolve(__dirname, 'search', 'http.js'),
    path.resolve(__dirname, '..', 'search', 'http.js')
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return import(`file://${candidate}`);
    }
  }
  return import('./search/http.js');
}

const {
  DEFAULT_RENDER_HTTP,
  DEFAULT_RENDER_WS,
  handleHttpRequest,
  loadRemoteConfig
} = await loadHttpModule();

const PORT = Number(process.env.PORT || 10000);
const HOST = '0.0.0.0';

class BotWorker {
  constructor(id, targetServerUrl, botName, reconnectDelayMs) {
    this.id = id;
    this.targetServerUrl = targetServerUrl;
    this.botName = `${botName} #${id}`;
    this.reconnectDelayMs = reconnectDelayMs;
    this.connected = false;
    this.alive = false;
    this.gameWs = null;
    this.lastTarget = { x: 0, y: 0 };
    this.reconnectTimer = null;
  }

  connect() {
    if (!this.targetServerUrl) return;

    try {
      this.gameWs = new WebSocket(this.targetServerUrl, {
        origin: 'https://agar.io',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
      });
      this.gameWs.binaryType = 'arraybuffer';

      this.gameWs.on('open', () => {
        this.connected = true;
        this.alive = true;
      });

      this.gameWs.on('message', (data) => {
        this.handleGamePacket(data);
      });

      this.gameWs.on('close', () => {
        this.connected = false;
        this.alive = false;
        this.scheduleReconnect();
      });

      this.gameWs.on('error', () => {
        this.connected = false;
        this.alive = false;
      });
    } catch (_) {
      this.connected = false;
      this.scheduleReconnect();
    }
  }

  scheduleReconnect() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      if (this.targetServerUrl) this.connect();
    }, this.reconnectDelayMs);
  }

  handleGamePacket(buffer) {
    void buffer;
  }

  moveTo(x, y) {
    this.lastTarget = { x, y };
    if (!this.connected || !this.gameWs || this.gameWs.readyState !== WebSocket.OPEN) return;

    const packet = Buffer.alloc(13);
    packet.writeUInt8(16, 0);
    packet.writeInt32LE(Math.round(x), 1);
    packet.writeInt32LE(Math.round(y), 5);
    packet.writeUInt32LE(0, 9);
    this.gameWs.send(packet);
  }

  split() {
    if (!this.connected || !this.gameWs || this.gameWs.readyState !== WebSocket.OPEN) return;
    this.gameWs.send(Buffer.from([17]));
  }

  eject() {
    if (!this.connected || !this.gameWs || this.gameWs.readyState !== WebSocket.OPEN) return;
    this.gameWs.send(Buffer.from([21]));
  }

  destroy() {
    this.targetServerUrl = null;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.gameWs) {
      try {
        this.gameWs.close();
      } catch (_) {}
      this.gameWs = null;
    }
    this.connected = false;
    this.alive = false;
  }
}

class BotPoolSession {
  constructor() {
    const cfg = loadRemoteConfig();
    this.bots = [];
    this.targetServerUrl = '';
    this.botName = cfg.defaultBotName || 'ZeroTheLegend';
    this.aiMode = ['follow', 'collect', 'hold'].includes(cfg.defaultAiMode) ? cfg.defaultAiMode : 'follow';
  }

  startBots(count, targetServerUrl, botName) {
    this.stopBots();
    const cfg = loadRemoteConfig();
    const maxBots = Math.max(1, Number(cfg.maxBots) || 50);
    const spawnDelay = Math.max(10, Number(cfg.botSpawnDelayMs) || 120);
    const reconnectDelay = Math.max(500, Number(cfg.reconnectDelayMs) || 3000);

    const safeCount = Math.max(1, Math.min(maxBots, Number(count) || cfg.defaultBotCount || 15));
    this.targetServerUrl = targetServerUrl;
    this.botName = (botName || cfg.defaultBotName || 'ZeroTheLegend').slice(0, 15);

    for (let i = 1; i <= safeCount; i++) {
      const bot = new BotWorker(i, this.targetServerUrl, this.botName, reconnectDelay);
      this.bots.push(bot);
      setTimeout(() => bot.connect(), i * spawnDelay);
    }
  }

  stopBots() {
    for (const bot of this.bots) {
      bot.destroy();
    }
    this.bots = [];
  }

  updateTarget(x, y) {
    if (this.aiMode === 'hold') return;
    for (const bot of this.bots) {
      bot.moveTo(x, y);
    }
  }

  triggerSplit() {
    for (const bot of this.bots) {
      bot.split();
    }
  }

  triggerEject() {
    for (const bot of this.bots) {
      bot.eject();
    }
  }

  getStats() {
    const total = this.bots.length;
    const connected = this.bots.filter((b) => b.connected).length;
    return {
      total,
      connected,
      aiMode: this.aiMode,
      targetServerUrl: this.targetServerUrl
    };
  }
}

const activeSessions = new Set();

function getTotalBotsCount() {
  let count = 0;
  for (const session of activeSessions) {
    count += session.bots.length;
  }
  return count;
}

const server = http.createServer((request, response) => {
  handleHttpRequest(request, response, {
    activeClients: activeSessions.size,
    activeBots: getTotalBotsCount()
  });
});

const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (request, socket, head) => {
  const cfg = loadRemoteConfig();
  const allowedPaths = new Set(Array.isArray(cfg.allowedWsPaths) ? cfg.allowedWsPaths : ['/', '/ws']);
  const url = new URL(request.url || '/', cfg.httpEndpoint || DEFAULT_RENDER_HTTP);

  if (!allowedPaths.has(url.pathname)) {
    socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
    socket.destroy();
    return;
  }

  wss.handleUpgrade(request, socket, head, (ws) => {
    wss.emit('connection', ws, request);
  });
});

wss.on('connection', (ws, request) => {
  const cfg = loadRemoteConfig();
  const session = new BotPoolSession();
  activeSessions.add(session);

  const pathName = new URL(request?.url || '/', cfg.httpEndpoint || DEFAULT_RENDER_HTTP).pathname;

  ws.send(JSON.stringify({
    type: 'ready',
    path: pathName,
    service: 'zerothelegend-render-backend',
    endpoint: cfg.wsEndpoint || DEFAULT_RENDER_WS
  }));

  ws.send(JSON.stringify({
    type: 'stats',
    payload: session.getStats()
  }));

  const statusInterval = setInterval(() => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'stats',
        payload: session.getStats()
      }));
    }
  }, 1000);

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    switch (msg.type) {
      case 'start':
        session.startBots(msg.count, msg.serverUrl, msg.botName);
        break;
      case 'stop':
        session.stopBots();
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

server.listen(PORT, HOST, () => {
  console.log(`[ZeroTheLegend Render Backend] Attivo su ${DEFAULT_RENDER_HTTP} (${DEFAULT_RENDER_WS}) porta ${PORT}`);
});
