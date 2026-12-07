import { jest } from '@jest/globals';

class FakeWebSocket {
  static OPEN = 1;
  static CONNECTING = 0;
  static CLOSED = 3;
  constructor(url) {
    this.url = url;
    this.readyState = FakeWebSocket.CONNECTING;
    this.send = jest.fn();
    this.close = jest.fn(() => {
      this.readyState = FakeWebSocket.CLOSED;
    });
  }
}

jest.unstable_mockModule('ws', () => ({ default: FakeWebSocket }), { virtual: true });
jest.unstable_mockModule('smart-buffer', () => ({
  SmartBuffer: class {
    writeBuffer() { return this; }
    toBuffer() { return Buffer.alloc(0); }
    static fromBuffer() { return new this(); }
    readUInt8() { return 0; }
    readUInt32LE() { return 0; }
    readBuffer() { return Buffer.alloc(0); }
  },
}), { virtual: true });
jest.unstable_mockModule('p-queue', () => ({
  default: class {
    constructor() {}
    add(fn) { return Promise.resolve().then(fn); }
  },
}), { virtual: true });

const { default: TokenManager, isValidTokenShape } = await import('./TokenManager-hardened.mjs');

const silentLogger = { info: jest.fn(), warn: jest.fn(), log: jest.fn() };

function makeManager(overrides = {}) {
  return new TokenManager({
    autoConnect: false,
    tokensFilePath: '/path/that/does/not/exist/tokens.json',
    logger: silentLogger,
    ...overrides,
  });
}

describe('isValidTokenShape', () => {
  test.each([
    [null, false],
    [undefined, false],
    [123, false],
    ['', false],
    ['short', false],
    ['token con spazi e lunghezza sufficiente 123456', false],
    ['token\ncon newline 12345678901234567890', false],
  ])('rifiuta %p', (value, expected) => {
    expect(isValidTokenShape(value)).toBe(expected);
  });

  test('accetta una stringa non vuota nel range previsto senza caratteri di controllo', () => {
    expect(isValidTokenShape('A'.repeat(32))).toBe(true);
  });

  test('rimuove spazi esterni solo nel caricamento, non nella funzione pura', () => {
    expect(isValidTokenShape(`  ${'A'.repeat(32)}  `)).toBe(true);
  });
});

describe('gestione riconnessione WebSocket', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('pianifica un solo tentativo anche se scheduleReconnect viene chiamato due volte', () => {
    const setTimer = jest.fn(() => Symbol('timer'));
    const manager = makeManager({ random: () => 0, setTimer, reconnectBaseDelay: 1000, reconnectMaxDelay: 5000 });
    manager.scheduleReconnect();
    manager.scheduleReconnect();

    expect(manager.reconnectAttempt).toBe(1);
    expect(manager.reconnectTimer).not.toBeNull();
    expect(setTimer).toHaveBeenCalledTimes(1);
  });

  test('usa backoff esponenziale con limite massimo', () => {
    const timers = [];
    const setTimer = jest.fn((callback, delay) => {
      timers.push({ callback, delay });
      return timers.length;
    });
    const manager = makeManager({ random: () => 0, setTimer, reconnectBaseDelay: 1000, reconnectMaxDelay: 2500 });
    manager.scheduleReconnect();
    expect(setTimer).toHaveBeenLastCalledWith(expect.any(Function), 1000);
    timers.shift().callback();

    manager.scheduleReconnect();
    expect(setTimer).toHaveBeenLastCalledWith(expect.any(Function), 2000);
    timers.shift().callback();

    manager.scheduleReconnect();
    expect(setTimer).toHaveBeenLastCalledWith(expect.any(Function), 2500);
  });

  test('non riconnette dopo shutdown', () => {
    const setTimer = jest.fn();
    const manager = makeManager({ setTimer });
    manager.shutdown();
    manager.scheduleReconnect();
    expect(manager.reconnectTimer).toBeNull();
    expect(setTimer).not.toHaveBeenCalled();
  });

  test('ignora eventi close provenienti da un socket non più attivo', () => {
    const manager = makeManager();
    manager.connect();
    const first = manager.xnel;
    manager.connect();
    manager.onclose({ readyState: FakeWebSocket.CLOSED }, { code: 1006 });
    expect(manager.xnel).toBe(first);
    expect(manager.reconnectTimer).toBeNull();
  });
});
