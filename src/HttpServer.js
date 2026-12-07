import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CONFIG_PATH = path.resolve(__dirname, '..', 'config.json');

export const DEFAULT_RENDER_HTTP = 'https://sqsqsq-t714.onrender.com';
export const DEFAULT_RENDER_WS = 'wss://sqsqsq-t714.onrender.com';

export function loadRemoteConfig() {
  const fallback = {
    panelTitle: 'ZeroTheLegend Bot Backend Panel (Render)',
    httpEndpoint: DEFAULT_RENDER_HTTP,
    wsEndpoint: DEFAULT_RENDER_WS,
    allowedWsPaths: ['/', '/ws'],
    defaultBotName: 'ZeroTheLegend',
    defaultBotCount: 15,
    maxBots: 50,
    defaultAiMode: 'follow',
    botSpawnDelayMs: 120,
    reconnectDelayMs: 3000,
    hotkeys: {
      split: 'KeyE',
      eject: 'KeyR',
      mode: 'KeyT'
    }
  };

  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
      return {
        ...fallback,
        ...parsed,
        hotkeys: {
          ...fallback.hotkeys,
          ...(parsed?.hotkeys || {})
        }
      };
    }
  } catch (_) {}

  return fallback;
}

export function sendJson(response, statusCode, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  response.end(body);
}

export function handleHttpRequest(request, response, extraState = {}) {
  if (request.method === 'OPTIONS') {
    response.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    response.end();
    return;
  }

  const cfg = loadRemoteConfig();
  const url = new URL(request.url || '/', cfg.httpEndpoint);

  if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/health' || url.pathname === '/status')) {
    sendJson(response, 200, {
      ok: true,
      service: 'zerothelegend-render-backend',
      endpoint: cfg.httpEndpoint,
      wsEndpoint: cfg.wsEndpoint,
      path: url.pathname,
      activeClients: extraState.activeClients ?? 0,
      activeBots: extraState.activeBots ?? 0
    });
    return;
  }

  if (request.method === 'GET' && url.pathname === '/config') {
    sendJson(response, 200, {
      ok: true,
      config: cfg
    });
    return;
  }

  sendJson(response, 404, {
    ok: false,
    error: 'Not found',
    endpoint: cfg.httpEndpoint,
    path: url.pathname
  });
}
