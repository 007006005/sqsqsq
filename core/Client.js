import { WebSocket } from "ws";
import { Minion } from "./Minion.js";
import { buffers, logger } from "../utils/index.js";
import { SmartBuffer } from "smart-buffer";

const DEFAULT_TARGET_BOTS = 20000;

export default class Client {
  ws;
  bots;
  userX;
  userY;
  botAi;
  botName;
  botAmount;
  isAlive;
  rQuadrant;
  playerName;
  botVShield;
  startedBots;
  stoppedBots;
  connectedBots;
  server;
  botTimeout;
  botInt;
  countInt;

  constructor(ws) {
    this.ws = ws;
    this.bots = [];
    this.userX = 0;
    this.userY = 0;
    this.botAi = false;
    this.server = null;
    this.botName = "ȤÊɌØ IS GOD";
    this.botAmount = 10;
    this.rQuadrant = 0;
    this.botInt = null;
    this.playerName = "";
    this.countInt = null;
    this.botTimeout = [];
    this.isAlive = false;
    this.connectedBots = 0;
    this.botVShield = false;
    this.stoppedBots = true;
    this.startedBots = false;
  }

  canSendFarmAction(bot) {
    return Boolean(
      bot &&
        !bot.isClosed &&
        bot.ws?.readyState === WebSocket.OPEN &&
        (bot.isAlive || (Array.isArray(bot.ownCells) && bot.ownCells.length > 0)) &&
        !this.botAi &&
        bot.isNearMouse &&
        bot.followMouse
    );
  }

  async handleMessage(buffer) {
    const reader = SmartBuffer.fromBuffer(buffer);
    if (reader.remaining() < 1) return;
    const opcode = reader.readUInt8();

    switch (opcode) {
      case 0: {
        const nextServer = (reader.readStringNT() || "").trim();
        const nextName = (reader.readStringNT() || "").trim();
        const rawAmount =
          reader.remaining() >= 2 ? reader.readUInt16LE() : DEFAULT_TARGET_BOTS;

        const hasValidServer = Boolean(nextServer && nextServer.startsWith("ws"));
        const serverChanged = Boolean(
          hasValidServer && this.server && nextServer !== this.server
        );

        if (hasValidServer) this.server = nextServer;
        if (nextName) this.botName = nextName;

        const parsedAmount = Number(rawAmount);
        if (Number.isFinite(parsedAmount) && parsedAmount > 0) {
          this.botAmount = Math.max(DEFAULT_TARGET_BOTS, parsedAmount);
        } else if (!this.botAmount) {
          this.botAmount = DEFAULT_TARGET_BOTS;
        }

        if (serverChanged) {
          this.stopBots(false, false);
        }

        if (!this.stoppedBots && this.botInt) {
          return;
        }

        this.startBots();
        break;
      }

      case 1:
        this.stopBots(true, true);
        break;

      case 2:
        if (reader.remaining() >= 2) {
          const flag = reader.readUInt8();
          const val = !!reader.readUInt8();
          if (flag === 1) {
            this.botAi = val;
            if (Array.isArray(this.bots)) {
              for (const bot of this.bots) {
                if (
                  bot &&
                  !bot.isClosed &&
                  bot.ws?.readyState === WebSocket.OPEN
                ) {
                  bot.followMouse = true;
                  bot.ensureMoveLoop?.();
                  if (!bot.isAlive && this.botName) {
                    try {
                      bot.send(buffers.spawn(this.botName), true);
                    } catch (_) {}
                  }
                }
              }
            }
          } else {
            this.botVShield = val;
          }
        }
        break;

      case 3: {
        const ejectBuf = buffers.eject();
        for (const bot of this.bots) {
          if (this.canSendFarmAction(bot)) {
            bot.send(Buffer.from(ejectBuf), true);
          }
        }
        break;
      }

      case 4: {
        const splitBuf = buffers.split();
        for (const bot of this.bots) {
          if (this.canSendFarmAction(bot)) {
            bot.send(Buffer.from(splitBuf), true);
          }
        }
        break;
      }

      case 5:
        if (reader.remaining() >= 8) {
          const x = reader.readInt32LE();
          const y = reader.readInt32LE();
          if (Number.isFinite(x) && Number.isFinite(y)) {
            this.userX = x;
            this.userY = y;
          }
        }
        break;

      case 6:
        if (reader.remaining() >= 1) {
          this.isAlive = !!reader.readUInt8();
          this.playerName = reader.remaining() > 0 ? reader.readStringNT() : "";
        }
        break;

      case 7:
        if (reader.remaining() >= 1) {
          this.rQuadrant = reader.readUInt8();
        }
        break;
    }
  }

  startBots() {
    if (!this.server) return;
    if (!this.stoppedBots && this.botInt) return;

    this.stoppedBots = false;
    const targetBots = Math.max(
      DEFAULT_TARGET_BOTS,
      Number(this.botAmount) || DEFAULT_TARGET_BOTS
    );

    if (this.botInt) clearInterval(this.botInt);
    if (this.countInt) clearInterval(this.countInt);

    this.botInt = setInterval(() => {
      if (this.stoppedBots || !this.server) return;

      this.bots = this.bots.filter((bot) => {
        if (!bot || bot.isClosed) return false;
        const state = bot.ws?.readyState;
        if (state === WebSocket.CLOSED || state === WebSocket.CLOSING) {
          bot.isClosed = true;
          return false;
        }
        return true;
      });

      const activeCount = this.bots.length;
      const aliveCount = this.bots.filter(
        (bot) => bot.ws?.readyState === WebSocket.OPEN && bot.isAlive
      ).length;

      let batchSize = 0;
      if (activeCount < targetBots) {
        batchSize = Math.min(4, targetBots - activeCount);
      } else if (aliveCount < targetBots) {
        batchSize = Math.min(2, targetBots - aliveCount);
      }

      if (this.bots.length > targetBots + 80000) {
        const overflow = this.bots.splice(
          0,
          this.bots.length - (targetBots + 80000)
        );
        for (const oldBot of overflow) {
          try {
            oldBot.clearIntervals?.();
            oldBot.clearTimeouts?.();
            oldBot.isClosed = true;
            oldBot.releaseCurrentToken?.();
            oldBot.ws?.terminate();
          } catch (_) {}
        }
      }

      for (let i = 0; i < batchSize; i++) {
        try {
          this.bots.push(new Minion(this));
        } catch (_) {}
      }
    }, 70);

    this.countInt = setInterval(() => {
      if (this.stoppedBots) return;
      const aliveBots = this.bots.filter(
        (bot) =>
          bot &&
          !bot.isClosed &&
          bot.ws?.readyState === WebSocket.OPEN &&
          bot.isAlive
      ).length;
      const facebookBots = this.bots.filter(
        (bot) =>
          bot &&
          !bot.isClosed &&
          bot.ws?.readyState === WebSocket.OPEN &&
          bot.isAlive &&
          bot.facebookBots
      ).length;
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(
          buffers.sendBotCount(`${aliveBots}/${facebookBots}/${targetBots}`)
        );
      }
    }, 150);

    if (!this.startedBots) {
      this.startedBots = true;
      logger.info(`Client Starting Bots (continuous target: ${targetBots}).`);
    }
  }

  stopBots(notifyClient = true, logStop = true) {
    const wasRunning =
      this.startedBots || !this.stoppedBots || this.bots.length > 0;

    if (this.botInt) {
      clearInterval(this.botInt);
      this.botInt = null;
    }
    if (this.countInt) {
      clearInterval(this.countInt);
      this.countInt = null;
    }
    if (Array.isArray(this.botTimeout)) {
      this.botTimeout.forEach((id) => clearTimeout(id));
      this.botTimeout = [];
    }
    if (Array.isArray(this.bots)) {
      this.bots.forEach((bot) => {
        try {
          bot?.stop();
        } catch (_) {}
      });
    }
    this.bots = [];
    this.connectedBots = 0;
    this.stoppedBots = true;
    this.startedBots = false;

    if (notifyClient && this.ws?.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(Buffer.from([4]));
      } catch (_) {}
    }
    if (logStop && wasRunning) {
      logger.warn(`Client Bots Stopped!`);
    }
  }
}