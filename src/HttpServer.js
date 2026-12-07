import http from 'node:http';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT || 10000);
const HOST = '0.0.0.0';
const RENDER_BASE_URL = 'https://sqsqsq-t714.onrender.com/';
const DEFAULT_RENDER_HTTP = 'https://sqsqsq-t714.onrender.com';
const DEFAULT_RENDER_WS = 'wss://sqsqsq-t714.onrender.com';
const allowedWsPaths = new Set(['/', '/ws']);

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
      endpoint: DEFAULT_RENDER_HTTP,
      wsEndpoint: DEFAULT_RENDER_WS,
      path: url.pathname
    });
    return;
  }

  sendJson(response, 404, {
    ok: false,
    error: 'Not found',
    renderUrl: RENDER_BASE_URL,
    endpoint: DEFAULT_RENDER_HTTP,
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
  const pathName = new URL(request?.url || '/', RENDER_BASE_URL).pathname;

  console.log(`[WebSocket] Connessione stabilita su ${pathName}`);

  ws.send(JSON.stringify({
    type: 'ready',
    path: pathName,
    service: 'zerothelegend-render-backend',
    renderUrl: RENDER_BASE_URL,
    endpoint: DEFAULT_RENDER_WS
  }));

  ws.on('message', (data) => {
    ws.send(JSON.stringify({
      type: 'ack',
      path: pathName,
      bytes: Buffer.byteLength(data)
    }));
  });
});

server.on('error', (error) => {
  console.error('[HttpServer] Errore di avvio:', error);
});

server.listen(PORT, HOST, () => {
  console.log(`[ZeroTheLegend Render Backend] Attivo su ${RENDER_BASE_URL} (${DEFAULT_RENDER_WS}) porta ${PORT}`);
});
