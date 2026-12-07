import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { jest } from '@jest/globals';
import EndpointFailover from './EndpointFailover.mjs';
import { loadConfig } from './load-config.mjs';

describe('EndpointFailover', () => {
  test('usa il secondo endpoint quando il primo non è raggiungibile', async () => {
    const connect = jest.fn()
      .mockRejectedValueOnce(new Error('primary offline'))
      .mockResolvedValueOnce({ readyState: 1 });
    const logger = { info: jest.fn(), warn: jest.fn() };
    const failover = new EndpointFailover({
      endpoints: ['ws://127.0.0.1:3001', 'ws://127.0.0.1:3002'],
      connect,
      logger,
      maxAttemptsPerEndpoint: 1,
    });

    const socket = await failover.open();

    expect(socket.readyState).toBe(1);
    expect(connect).toHaveBeenNthCalledWith(1, 'ws://127.0.0.1:3001');
    expect(connect).toHaveBeenNthCalledWith(2, 'ws://127.0.0.1:3002');
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });
});

describe('loadConfig', () => {
  let directory;
  let logger;

  beforeEach(async () => {
    directory = await fs.mkdtemp(path.join(os.tmpdir(), 'xevbots-config-'));
    logger = { warn: jest.fn() };
  });

  test('usa i default quando il JSON è corrotto', async () => {
    const filePath = path.join(directory, 'config.json');
    await fs.writeFile(filePath, '{"websocket":{"endpoints":[', 'utf8');

    const config = loadConfig(filePath, logger);

    expect(config.websocket.endpoints).toEqual([
      'ws://127.0.0.1:3001',
      'ws://127.0.0.1:3002',
    ]);
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  test('usa i default per null, endpoint vuoto e schema errato', async () => {
    for (const content of ['null', '{"websocket":{"endpoints":[]}}', '{"websocket":{"endpoints":[123]}}']) {
      const filePath = path.join(directory, `config-${Math.random()}.json`);
      await fs.writeFile(filePath, content, 'utf8');
      const config = loadConfig(filePath, logger);
      expect(config.websocket.endpoints.length).toBeGreaterThan(0);
    }
    expect(logger.warn).toHaveBeenCalledTimes(3);
  });
});
