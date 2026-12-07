import { config } from './config/index.js';
import Client from './core/Client.js';
import { helper, logger } from './utils/index.js';
import { WebSocketServer } from 'ws';
import TokenManager from './core/TokenManager.js';

const manager = new TokenManager();
const server = helper.createServer();
const wss = new WebSocketServer({ server });

let activeClient = null;
let disconnectTimer = null;

manager.checkTokens((validTokenCount) => {
  const totalTokens = Array.isArray(manager.ts) ? manager.ts.length : 0;

  logger.info(
    `Checking token done ${validTokenCount} of ${totalTokens} tokens`,
    'TokenManager',
  );

  server.listen(config.serverSettings.port, () => {
    logger.info(`Server started on port ${config.serverSettings.port}.`);
  });

  wss.on('connection', (ws) => {
    if (disconnectTimer) {
      clearTimeout(disconnectTimer);
      disconnectTimer = null;
    }

    if (activeClient && activeClient.ws !== ws) {
      try {
        activeClient.stopBots(false, false);
      } catch (_) {}
    }

    const client = new Client(ws);
    activeClient = client;
    logger.info('Client Connected');

    let disconnected = false;

    const handleDisconnect = () => {
      if (disconnected) return;
      disconnected = true;

      logger.warn('Client Disconnected!');

      if (disconnectTimer) {
        clearTimeout(disconnectTimer);
      }

      // Aspetta 1800ms prima di fermare i bot, nel caso il client si riconnetta subito
      disconnectTimer = setTimeout(() => {
        disconnectTimer = null;
        if (activeClient !== client) return;

        try {
          client.stopBots(false, true);
        } catch (error) {
          logger.warn(
            `Errore arrestando i bot: ${error?.message || 'errore sconosciuto'}`,
            'Client',
          );
        }
        activeClient = null;
      }, 1800);
    };

    ws.on('message', (buffer, isBinary) => {
      const data = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
      const firstByte = data.length > 0 ? data[0] : undefined;

      if (
        !isBinary ||
        data.length === 0 ||
        firstByte === 0x7b || // {
        firstByte === 0x5b    // [
      ) {
        logger.warn('Messaggio non binario, JSON o vuoto ignorato', 'Client');
        return;
      }

      try {
        client.handleMessage(data);
      } catch (error) {
        logger.warn(
          `Pacchetto binario non valido ignorato: ${error?.message || 'errore sconosciuto'}`,
          'Client',
        );
      }
    });

    ws.on('close', handleDisconnect);
    ws.on('error', handleDisconnect);
  });
});

export { manager };