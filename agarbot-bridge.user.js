// ==UserScript==
// @name         AGARBOT.OVH Bridge
// @namespace    https://agarbot.ovh/
// @version      1.0.0
// @description  Collega la pagina di gioco al pannello AGARBOT.OVH
// @match        *://*.agar.io/*
// @match        *://*.senpa.io/*
// @match        *://*.sigmally.com/*
// @match        *://play.gota.io/*
// @match        *://delt.io/*
// @run-at       document-idle
// @noframes
// @grant        none
// @connect      agar-assist-pro.base44.app
// ==/UserScript==

(() => {
  'use strict';

  const ORIGIN = 'https://agar-assist-pro.base44.app';
  const KEY = 'e463213d0c234a28a5357ba2b1894b07';
  const POLL_MS = 1500;

  // Base mass of a bot; the Facebook spawn gets the 3x bonus.
  const BASE_MASS = 200;
  const FACEBOOK_NAME = 'Facebook';
  const FACEBOOK_MASS = BASE_MASS * 3;

  let lastMode = '';
  const encoder = new TextEncoder();

  function startPacket(server, name, mass) {
    const s = encoder.encode(String(server || ''));
    const n = encoder.encode(String(name || 'AGARBOT'));
    const buf = new Uint8Array(1 + s.length + 1 + n.length + 1 + 2);
    const view = new DataView(buf.buffer);
    let o = 0;
    buf[o++] = 0;
    buf.set(s, o); o += s.length; buf[o++] = 0;
    buf.set(n, o); o += n.length; buf[o++] = 0;
    view.setUint16(o, Math.min(65535, Math.max(10, Math.round(Number(mass) || BASE_MASS))), true);
    return buf;
  }

  const stopPacket = () => new Uint8Array([1]);
  const modePacket = (ai, vshield) => new Uint8Array([2, vshield ? 1 : 0, ai ? 1 : 0]);

  function apply(state) {
    const gg = window.gg;
    if (!gg || typeof gg.send !== 'function' || !gg.bots) return;

    const facebook = Boolean(state.facebook);
    const name = facebook ? FACEBOOK_NAME : state.bot_name || 'AGARBOT';
    const mass = facebook ? FACEBOOK_MASS : BASE_MASS;

    gg.bots.name = name;
    if (state.bot_amount) gg.bots.amount = String(state.bot_amount);

    if (state.running && !gg.bots.started) {
      gg.send(startPacket(gg.server, name, mass));
      lastMode = '';
    }
    if (!state.running && gg.bots.started) {
      gg.send(stopPacket());
      lastMode = '';
    }

    if (state.running && lastMode !== state.mode) {
      const ai = state.mode === 'pellet' || state.mode === 'ptvs';
      const vshield = state.mode === 'vshield' || state.mode === 'ptvs';
      gg.bots.ai = ai;
      gg.bots.vshield = vshield;
      gg.send(modePacket(ai, vshield));
      lastMode = state.mode;
    }
  }

  async function poll() {
    const gg = window.gg;
    const started = gg && gg.bots && gg.bots.started ? '1' : '0';
    const player = encodeURIComponent((gg && gg.player && gg.player.name) || '');
    const server = encodeURIComponent((gg && gg.server) || '');
    try {
      const res = await fetch(
        ORIGIN + '/api/bot/state?key=' + encodeURIComponent(KEY) + '&started=' + started + '&player=' + player + '&server=' + server,
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      const state = await res.json();
      if (state && state.ready) apply(state);
    } catch (e) {
      /* the panel is unreachable: try again on the next tick */
    }
  }

  setInterval(poll, POLL_MS);
  poll();
})();
