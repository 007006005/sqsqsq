import http from 'node:http';
import WebSocket, { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT || 10000);
const HOST = '0.0.0.0';
const DEFAULT_RENDER_HTTP = 'https://sqsqsq-t714.onrender.com';
const DEFAULT_RENDER_WS = 'wss://sqsqsq-t714.onrender.com';
const allowedWsPaths = new Set(['/', '/ws']);

const CONFIG = {
  panelTitle: 'ZeroTheLegend Bot Backend Panel (Render)',
  httpEndpoint: DEFAULT_RENDER_HTTP,
  wsEndpoint: DEFAULT_RENDER_WS,
  defaultBotName: 'ZeroTheLegend',
  defaultBotCount: 15,
  maxBots: 50,
  defaultAiMode: 'follow',
  botSpawnDelayMs: 120,
  reconnectDelayMs: 3000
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

class BotWorker {
  constructor(id, targetServerUrl, botName, reconnectDelayMs) {
    this.id = id;
    this.targetServerUrl = targetServerUrl;
    this.botName = `${botName} #${id}`;
    this.reconnectDelayMs = reconnectDelayMs;
    this.connected = false;
    this.alive = false;
    this.gameWs = null;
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

  moveTo(x, y) {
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
    this.bots = [];
    this.targetServerUrl = '';
    this.botName = CONFIG.defaultBotName;
    this.aiMode = CONFIG.defaultAiMode;
  }

  startBots(count, targetServerUrl, botName) {
    this.stopBots();
    const safeCount = Math.max(1, Math.min(CONFIG.maxBots, Number(count) || CONFIG.defaultBotCount));
    this.targetServerUrl = targetServerUrl;
    this.botName = (botName || CONFIG.defaultBotName).slice(0, 15);

    for (let i = 1; i <= safeCount; i++) {
      const bot = new BotWorker(i, this.targetServerUrl, this.botName, CONFIG.reconnectDelayMs);
      this.bots.push(bot);
      setTimeout(() => bot.connect(), i * CONFIG.botSpawnDelayMs);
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

  const url = new URL(request.url || '/', CONFIG.httpEndpoint);

  if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/health' || url.pathname === '/status')) {
    sendJson(response, 200, {
      ok: true,
      service: 'zerothelegend-render-backend',
      endpoint: CONFIG.httpEndpoint,
      wsEndpoint: CONFIG.wsEndpoint,
      path: url.pathname,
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
    endpoint: CONFIG.httpEndpoint,
    path: url.pathname
  });
});

const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (request, socket, head) => {
  const url = new URL(request.url || '/', CONFIG.httpEndpoint);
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
  const session = new BotPoolSession();
  activeSessions.add(session);

  const pathName = new URL(request?.url || '/', CONFIG.httpEndpoint).pathname;

  ws.send(JSON.stringify({
    type: 'ready',
    path: pathName,
    service: 'zerothelegend-render-backend',
    endpoint: CONFIG.wsEndpoint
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
