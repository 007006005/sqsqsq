import fs from 'node:fs';

export const DEFAULT_CONFIG = Object.freeze({
  websocket: {
    endpoints: ['ws://127.0.0.1:3001', 'ws://127.0.0.1:3002'],
    connectTimeoutMs: 5000,
    maxAttemptsPerEndpoint: 2,
  },
});

function cloneDefaults() {
  return {
    websocket: { ...DEFAULT_CONFIG.websocket, endpoints: [...DEFAULT_CONFIG.websocket.endpoints] },
  };
}

export function loadConfig(filePath, logger = console) {
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    const endpoints = parsed?.websocket?.endpoints;

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('la configurazione deve essere un oggetto JSON');
    }
    if (!Array.isArray(endpoints) || endpoints.length === 0) {
      throw new Error('websocket.endpoints deve essere un array non vuoto');
    }
    if (endpoints.some((url) => typeof url !== 'string' || !/^wss?:\/\//.test(url))) {
      throw new Error('gli endpoint devono usare ws:// o wss://');
    }
    if (parsed.websocket.maxAttemptsPerEndpoint != null &&
        (!Number.isInteger(parsed.websocket.maxAttemptsPerEndpoint) || parsed.websocket.maxAttemptsPerEndpoint < 1)) {
      throw new Error('maxAttemptsPerEndpoint non valido');
    }

    return {
      ...cloneDefaults(),
      ...parsed,
      websocket: { ...DEFAULT_CONFIG.websocket, ...parsed.websocket, endpoints: [...endpoints] },
    };
  } catch (error) {
    logger.warn?.(`[Config] Configurazione non valida; uso i default: ${error.message}`);
    return cloneDefaults();
  }
}
