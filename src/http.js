const RENDER_BASE_URL = 'https://sqsqsq-t714.onrender.com/';
const DEFAULT_RENDER_HTTP = 'https://sqsqsq-t714.onrender.com';
const DEFAULT_RENDER_WS = 'wss://sqsqsq-t714.onrender.com';

export function buildHealthPayload(pathname = '/health', extra = {}) {
  return {
    ok: true,
    service: 'zerothelegend-render-backend',
    renderUrl: RENDER_BASE_URL,
    endpoint: DEFAULT_RENDER_HTTP,
    wsEndpoint: DEFAULT_RENDER_WS,
    path: pathname,
    ...extra
  };
}
