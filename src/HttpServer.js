import http from 'node:http';
import { WebSocketServer } from 'ws';

const port = Number(process.env.PORT || 802);
const allowedWsPaths = new Set(['/', '/ws']);

const server = http.createServer((request, response) => {
  const url = new URL(
    request.url || '/',
    `http://${request.headers.host || '127.0.0.1'}`
  );

  if (request.method === 'GET' && url.pathname === '/health') {
    response.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    });

    response.end(JSON.stringify({
      ok: true,
      service: 'local-websocket-test-server'
    }));

    return;
  }

  response.writeHead(404, {
    'Content-Type': 'application/json; charset=utf-8'
  });

  response.end(JSON.stringify({
    error: 'Not found'
  }));
});

const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (request, socket, head) => {
  const url = new URL(
    request.url || '/',
    `http://${request.headers.host || '127.0.0.1'}`
  );

  if (!allowedWsPaths.has(url.pathname)) {
    socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
    socket.destroy();
    return;
  }

  wss.handleUpgrade(request, socket, head, (ws) => {
    wss.emit('connection', ws, request);
  });
});

wss.on('connection', (socket, request) => {
  const pathName = new URL(
    request?.url || '/',
    `http://${request?.headers?.host || '127.0.0.1'}`
  ).pathname;

  console.log(`[WebSocket] Connessione stabilita su ${pathName}`);

  socket.send(JSON.stringify({
    type: 'ready',
    path: pathName,
    service: 'local-websocket-test-server'
  }));

  socket.on('message', (data) => {
    socket.send(JSON.stringify({
      type: 'ack',
      path: pathName,
      bytes: Buffer.byteLength(data)
    }));
  });
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Server HTTP/WebSocket locale sulla porta ${port}`);
});