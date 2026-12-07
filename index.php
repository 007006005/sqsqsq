<?php
declare(strict_types=1);

header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
header('Referrer-Policy: strict-origin-when-cross-origin');

$localBaseUrl = 'http://localhost:80/';
$localHttpUrl = 'http://localhost:80';
$localWsUrl   = 'ws://localhost:80';
$portalTitle   = 'ZeroTheLegend — Portal & Bot Sync';
$versionLabel  = 'v2.9.5';
$maxBots       = 50;
$defaultCount  = 50;
$defaultName   = 'ZeroTheLegend';
$spawnDelayMs  = 1200;
$backoffMs        = 20000;
$max1006          = 3;
$unofficialMax1006= 5;

$userscriptFile = __DIR__ . '/zerothelegend-bot-hud.user.js';
$configFile     = __DIR__ . '/config.json';
$readmeFile     = __DIR__ . '/README.md';

if (isset($_GET['api'])) {
    header('Content-Type: application/json; charset=utf-8');
    $action = (string) $_GET['api'];

    if ($action === 'config') {
        $cfgData = is_file($configFile) ? json_decode((string) file_get_contents($configFile), true) : null;
        if (!is_array($cfgData)) {
            $cfgData = [
                'panelTitle'        => 'ZeroTheLegend Bot Backend Panel (Local)',
                'renderBaseUrl'     => $localBaseUrl,
                'httpEndpoint'      => $localHttpUrl,
                'wsEndpoint'        => $localWsUrl,
                'allowedWsPaths'    => ['/', '/ws'],
                'defaultBotName'    => $defaultName,
                'defaultBotCount'   => $defaultCount,
                'maxBots'           => $maxBots,
                'defaultAiMode'     => 'follow',
                'botSpawnDelayMs'   => $spawnDelayMs,
                'reconnectDelayMs'  => 12000,
                'rateLimitBackoffMs' => $backoffMs,
                'maxConsecutive1006' => $max1006,
                'unofficialMax1006'=> $unofficialMax1006,
                'hotkeys'           => ['split' => 'KeyE', 'eject' => 'KeyR', 'mode' => 'KeyT'],
            ];
        }
        echo json_encode([
            'ok'     => true,
            'source' => 'config.json',
            'config' => $cfgData,
        ], JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
        exit;
    }

    if ($action === 'userscript') {
        if (!is_file($userscriptFile)) {
            http_response_code(404);
            echo json_encode(['ok' => false, 'error' => 'zerothelegend-bot-hud.user.js non trovato'], JSON_UNESCAPED_SLASHES);
            exit;
        }
        $raw = (string) file_get_contents($userscriptFile);
        echo json_encode([
            'ok'       => true,
            'filename' => 'zerothelegend-bot-hud.user.js',
            'bytes'    => strlen($raw),
            'sha256'   => hash('sha256', $raw),
            'code'     => $raw,
        ], JSON_UNESCAPED_SLASHES);
        exit;
    }

    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'Azione API non supportata'], JSON_UNESCAPED_SLASHES);
    exit;
}

if (isset($_GET['download'])) {
    $dl = (string) $_GET['download'];
    if ($dl === 'userscript' && is_file($userscriptFile)) {
        header('Content-Type: application/javascript; charset=utf-8');
        header('Content-Disposition: attachment; filename="zerothelegend-bot-hud.user.js"');
        header('Content-Length: ' . (string) filesize($userscriptFile));
        readfile($userscriptFile);
        exit;
    }
    if ($dl === 'config' && is_file($configFile)) {
        header('Content-Type: application/json; charset=utf-8');
        header('Content-Disposition: attachment; filename="config.json"');
        header('Content-Length: ' . (string) filesize($configFile));
        readfile($configFile);
        exit;
    }
    if ($dl === 'readme' && is_file($readmeFile)) {
        header('Content-Type: text/markdown; charset=utf-8');
        header('Content-Disposition: attachment; filename="README.md"');
        header('Content-Length: ' . (string) filesize($readmeFile));
        readfile($readmeFile);
        exit;
    }
}
?>
<!DOCTYPE html>
<html lang="it">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title><?= htmlspecialchars($portalTitle, ENT_QUOTES, 'UTF-8') ?></title>
  <style>
    :root {
      --bg: #05070a;
      --panel: #0a111a;
      --panel-2: #0c141f;
      --panel-3: #070d14;
      --cyan: #00e5ff;
      --cyan-soft: rgba(0, 229, 255, 0.25);
      --cyan-glow: rgba(0, 229, 255, 0.18);
      --text: #e6f7ff;
      --muted: #8aa4b8;
      --ok: #00ff9d;
      --warn: #ffb86c;
      --err: #ff5c5c;
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    body {
      background: radial-gradient(circle at top, #0d1b2a 0%, var(--bg) 68%);
      color: var(--text);
      font-family: "Segoe UI", Arial, sans-serif;
      min-height: 100vh;
      padding: 24px 16px;
      display: flex;
      justify-content: center;
      align-items: flex-start;
    }

    .container {
      width: 100%;
      max-width: 980px;
      background: var(--panel);
      border: 1px solid var(--cyan);
      border-radius: 12px;
      box-shadow: 0 0 28px var(--cyan-glow);
      overflow: hidden;
    }

    header {
      padding: 18px 22px;
      background: var(--panel-3);
      border-bottom: 1px solid var(--cyan-soft);
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
    }

    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .dot {
      width: 11px;
      height: 11px;
      border-radius: 50%;
      background: var(--err);
      box-shadow: 0 0 10px currentColor;
      transition: background 0.2s ease;
    }

    h1 {
      font-size: 18px;
      color: var(--cyan);
      letter-spacing: 0.4px;
    }

    .header-meta {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .badge {
      font-size: 12px;
      padding: 4px 10px;
      border-radius: 999px;
      background: var(--panel-2);
      border: 1px solid var(--cyan-soft);
      color: var(--text);
    }

    main {
      padding: 22px;
      display: grid;
      gap: 18px;
    }

    .grid-4 {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(195px, 1fr));
      gap: 12px;
    }

    .grid-2 {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
      gap: 14px;
    }

    .card {
      background: var(--panel-2);
      border: 1px solid rgba(0, 229, 255, 0.18);
      border-radius: 10px;
      padding: 14px 16px;
    }

    .card-label {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.6px;
      color: var(--muted);
      margin-bottom: 6px;
    }

    .card-value {
      font-size: 15px;
      font-weight: 700;
      word-break: break-word;
    }

    .card-sub {
      font-size: 11px;
      color: var(--muted);
      margin-top: 4px;
      word-break: break-all;
    }

    .section-title {
      font-size: 13px;
      font-weight: 700;
      color: var(--cyan);
      margin-bottom: 10px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
    }

    .form-row {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 10px;
      margin-bottom: 12px;
    }

    label.field-label {
      display: block;
      font-size: 11px;
      color: var(--muted);
      margin-bottom: 4px;
    }

    input[type="text"],
    input[type="number"],
    select {
      width: 100%;
      background: #060b11;
      border: 1px solid #1e3a4c;
      color: var(--text);
      padding: 8px 10px;
      border-radius: 6px;
      font-size: 12px;
      outline: none;
    }

    input:focus,
    select:focus {
      border-color: var(--cyan);
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    button, a.btn {
      appearance: none;
      border: 1px solid var(--cyan);
      background: var(--cyan);
      color: #001018;
      font-weight: 700;
      font-size: 12px;
      padding: 8px 13px;
      border-radius: 7px;
      cursor: pointer;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      transition: opacity 0.15s ease, transform 0.1s ease;
    }

    button:hover, a.btn:hover {
      opacity: 0.92;
    }

    button:active {
      transform: translateY(1px);
    }

    button.secondary, a.btn.secondary {
      background: var(--panel-2);
      color: var(--text);
      border-color: var(--cyan-soft);
    }

    button.warn-btn {
      background: rgba(255, 184, 108, 0.15);
      color: var(--warn);
      border-color: rgba(255, 184, 108, 0.45);
    }

    button.danger-btn {
      background: rgba(255, 92, 92, 0.15);
      color: var(--err);
      border-color: rgba(255, 92, 92, 0.45);
    }

    .diag-box {
      padding: 10px 12px;
      border-radius: 8px;
      border: 1px solid rgba(255, 184, 108, 0.35);
      background: rgba(255, 184, 108, 0.08);
      color: var(--warn);
      font-size: 12px;
      display: none;
    }

    pre {
      background: #04070b;
      border: 1px solid rgba(0, 229, 255, 0.18);
      border-radius: 8px;
      padding: 12px 14px;
      font-size: 12px;
      color: #bfefff;
      overflow-x: auto;
      max-height: 240px;
      white-space: pre-wrap;
      word-break: break-word;
    }

    .hotkey-list {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      font-size: 12px;
      color: var(--muted);
    }

    .hotkey-chip {
      background: #060b11;
      border: 1px solid rgba(0, 229, 255, 0.2);
      border-radius: 6px;
      padding: 5px 9px;
      color: var(--text);
    }

    .ok { color: var(--ok); }
    .warn { color: var(--warn); }
    .err { color: var(--err); }
    .muted { color: var(--muted); }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div class="brand">
        <span id="ztl-health-dot" class="dot"></span>
        <h1><?= htmlspecialchars($portalTitle, ENT_QUOTES, 'UTF-8') ?></h1>
      </div>
      <div class="header-meta">
        <span id="ztl-ws-badge" class="badge err">WS: Disconnesso</span>
        <span id="ztl-poll-badge" class="badge">Auto-Sync: 2s</span>
        <span class="badge"><?= htmlspecialchars($versionLabel, ENT_QUOTES, 'UTF-8') ?></span>
      </div>
    </header>

    <main>
      <div class="grid-4">
        <div class="card">
          <div class="card-label">Backend HTTP</div>
          <div id="ztl-http-status" class="card-value warn">Verifica in corso...</div>
          <div class="card-sub"><?= htmlspecialchars($localHttpUrl, ENT_QUOTES, 'UTF-8') ?></div>
        </div>
        <div class="card">
          <div class="card-label">Bot Attivi / Spawn</div>
          <div id="ztl-bots-status" class="card-value" style="color: var(--cyan);">0 / <?= $maxBots ?></div>
          <div id="ztl-spawn-sub" class="card-sub">Spawn inviati: 0 / 0 · 429: 0</div>
        </div>
        <div class="card">
          <div class="card-label">Sessioni &amp; Modalità AI</div>
          <div id="ztl-ai-status" class="card-value" style="color: var(--cyan);">FOLLOW</div>
          <div id="ztl-clients-sub" class="card-sub">Client attivi: 0 · Sync: In attesa</div>
        </div>
        <div class="card">
          <div class="card-label">Server di Gioco Rilevato</div>
          <div id="ztl-detected-server" class="card-value muted">In attesa partita...</div>
          <div id="ztl-page-sub" class="card-sub">Nessuna arena sincronizzata</div>
        </div>
      </div>

      <div id="ztl-diag-banner" class="diag-box"></div>

      <div class="grid-2">
        <div class="card">
          <div class="section-title">
            <span>Controllo Sessione &amp; Bot (Max <?= $maxBots ?>)</span>
            <span id="ztl-sync-pill" class="badge">Sync: In attesa</span>
          </div>

          <div class="form-row">
            <div>
              <label class="field-label" for="ztl-input-ws">Endpoint WebSocket</label>
              <input id="ztl-input-ws" type="text" value="<?= htmlspecialchars($localWsUrl, ENT_QUOTES, 'UTF-8') ?>">
            </div>
            <div>
              <label class="field-label" for="ztl-input-name">Nome Bot</label>
              <input id="ztl-input-name" type="text" maxlength="15" value="<?= htmlspecialchars($defaultName, ENT_QUOTES, 'UTF-8') ?>">
            </div>
            <div>
              <label class="field-label" for="ztl-input-count">Numero Bot (1-<?= $maxBots ?>)</label>
              <input id="ztl-input-count" type="number" min="1" max="<?= $maxBots ?>" value="<?= $defaultCount ?>">
            </div>
            <div>
              <label class="field-label" for="ztl-select-mode">Modalità AI</label>
              <select id="ztl-select-mode">
                <option value="follow">FOLLOW</option>
                <option value="collect">COLLECT</option>
                <option value="hold">HOLD</option>
              </select>
            </div>
          </div>

          <div class="form-row">
            <div>
              <label class="field-label" for="ztl-input-server">Server Arena (wss://...)</label>
              <input id="ztl-input-server" type="text" placeholder="wss://...">
            </div>
            <div>
              <label class="field-label" for="ztl-input-x">Target X</label>
              <input id="ztl-input-x" type="number" value="0">
            </div>
            <div>
              <label class="field-label" for="ztl-input-y">Target Y</label>
              <input id="ztl-input-y" type="number" value="0">
            </div>
          </div>

          <div class="actions">
            <button id="ztl-btn-max50" type="button" class="secondary">Imposta 50</button>
            <button id="ztl-btn-sync" type="button" class="secondary">Sync Server</button>
            <button id="ztl-btn-start" type="button">Avvia Bot</button>
            <button id="ztl-btn-respawn" type="button" class="secondary">Respawn</button>
            <button id="ztl-btn-split" type="button" class="warn-btn">Split</button>
            <button id="ztl-btn-eject" type="button" class="warn-btn">Eject</button>
            <button id="ztl-btn-target" type="button" class="secondary">Invia Target</button>
            <button id="ztl-btn-stop" type="button" class="danger-btn">Stop</button>
          </div>
        </div>

        <div class="card">
          <div class="section-title">
            <span>Connessione, Script &amp; File</span>
            <button id="ztl-btn-toggle-poll" type="button" class="secondary" style="padding: 4px 9px; font-size: 11px;">Pausa Poll</button>
          </div>

          <div class="actions" style="margin-bottom: 12px;">
            <button id="ztl-check-health" type="button" class="secondary">Controlla /health</button>
            <button id="ztl-check-config" type="button" class="secondary">Leggi /config</button>
            <button id="ztl-ws-connect" type="button">Connetti WS</button>
            <button id="ztl-ws-disconnect" type="button" class="secondary">Disconnetti WS</button>
          </div>

          <div class="actions" style="margin-bottom: 12px;">
            <button id="ztl-copy-script" type="button" class="secondary">Copia Userscript</button>
            <a class="btn secondary" href="?download=userscript">Scarica .user.js</a>
            <a class="btn secondary" href="?download=config">Scarica config.json</a>
            <a class="btn secondary" href="?download=readme">Scarica README.md</a>
            <a class="btn secondary" href="<?= htmlspecialchars($localBaseUrl, ENT_QUOTES, 'UTF-8') ?>health" target="_blank" rel="noopener noreferrer">Apri /health</a>
          </div>

          <div class="hotkey-list">
            <span class="hotkey-chip"><strong>E</strong> Split Bot</span>
            <span class="hotkey-chip"><strong>R</strong> Eject Bot</span>
            <span class="hotkey-chip"><strong>T</strong> Cicla AI</span>
            <span class="hotkey-chip">Delay spawn: <strong><?= $spawnDelayMs ?>ms</strong></span>
            <span class="hotkey-chip">1006 Uff/Non-Uff: <strong>1 / <?= $unofficialMax1006 ?></strong></span>
            <span class="hotkey-chip">Backoff 429: <strong><?= $backoffMs ?>ms</strong></span>
          </div>
        </div>
      </div>

      <div>
        <div class="section-title">
          <span>Log Diagnostico &amp; Eventi Live</span>
          <button id="ztl-clear-log" type="button" class="secondary" style="padding: 4px 9px; font-size: 11px;">Pulisci Log</button>
        </div>
        <pre id="ztl-log">Inizializzazione portale su <?= htmlspecialchars($localBaseUrl, ENT_QUOTES, 'UTF-8') ?>...</pre>
      </div>
    </main>
  </div>

  <script>
    (function () {
      const LOCAL_HTTP    = <?= json_encode($localHttpUrl, JSON_UNESCAPED_SLASHES) ?>;
      const LOCAL_WS      = <?= json_encode($localWsUrl, JSON_UNESCAPED_SLASHES) ?>;
      const MAX_BOTS       = <?= (int) $maxBots ?>;
      const DEFAULT_COUNT  = <?= (int) $defaultCount ?>;
      const DEFAULT_NAME   = <?= json_encode($defaultName, JSON_UNESCAPED_SLASHES) ?>;

      const dotEl          = document.getElementById('ztl-health-dot');
      const wsBadgeEl      = document.getElementById('ztl-ws-badge');
      const pollBadgeEl    = document.getElementById('ztl-poll-badge');
      const httpEl         = document.getElementById('ztl-http-status');
      const botsEl         = document.getElementById('ztl-bots-status');
      const spawnSubEl     = document.getElementById('ztl-spawn-sub');
      const aiEl           = document.getElementById('ztl-ai-status');
      const clientsSubEl   = document.getElementById('ztl-clients-sub');
      const serverEl       = document.getElementById('ztl-detected-server');
      const pageSubEl      = document.getElementById('ztl-page-sub');
      const syncPillEl     = document.getElementById('ztl-sync-pill');
      const diagBannerEl   = document.getElementById('ztl-diag-banner');
      const logEl          = document.getElementById('ztl-log');

      const inputWs        = document.getElementById('ztl-input-ws');
      const inputName      = document.getElementById('ztl-input-name');
      const inputCount     = document.getElementById('ztl-input-count');
      const selectMode     = document.getElementById('ztl-select-mode');
      const inputServer    = document.getElementById('ztl-input-server');
      const inputX         = document.getElementById('ztl-input-x');
      const inputY         = document.getElementById('ztl-input-y');

      let ws = null;
      let manualClose = false;
      let reconnectTimer = null;
      let pollTimer = null;
      let pollPaused = false;
      let lastStats = null;

      function appendLog(line) {
        const now = new Date().toLocaleTimeString('it-IT');
        logEl.textContent += `
[${now}] ${line}`;
        logEl.scrollTop = logEl.scrollHeight;
      }

      function normalizeWsUrl(raw) {
        let val = String(raw || '').trim();
        if (!val) return LOCAL_WS;
        if (val.startsWith('https://')) val = 'wss://' + val.slice(8);
        else if (val.startsWith('http://')) val = 'ws://' + val.slice(7);
        return (val.startsWith('ws://') || val.startsWith('wss://')) ? val : LOCAL_WS;
      }

      function normalizeHttpBase(wsUrl) {
        const clean = normalizeWsUrl(wsUrl);
        if (clean.startsWith('ws://')) return 'http://' + clean.slice(5);
        if (clean.startsWith('wss://')) return 'https://' + clean.slice(6);
        return LOCAL_HTTP;
      }

      function renderDiagnostics(stats) {
        if (!stats) {
          diagBannerEl.style.display = 'none';
          diagBannerEl.textContent = '';
          return;
        }
        let msg = '';
        if (stats.autoStopped1006) {
          msg = 'Stop automatico dopo chiusura 1006: l'arena esterna respinge i socket dal server Render.';
        } else if (stats.rateLimitedCount > 0) {
          msg = `Rate limit 429 rilevato (${stats.rateLimitedCount} worker): backoff attivo sul backend Render.`;
        } else if (stats.lastError) {
          msg = `Diagnostica: ${stats.lastError}`;
        } else if (stats.total > 0 && stats.connected === 0) {
          msg = 'Socket non connessi (0 attivi): verifica se l'arena richiede token/sessione dal client.';
        }

        if (msg) {
          diagBannerEl.style.display = 'block';
          diagBannerEl.textContent = msg;
        } else {
          diagBannerEl.style.display = 'none';
          diagBannerEl.textContent = '';
        }
      }

      function renderStats(stats) {
        if (!stats) return;
        lastStats = stats;

        const maxB = Number(stats.maxBots) || MAX_BOTS;
        const conn = Number(stats.connected) || 0;
        const spwn = Number(stats.spawned) || 0;
        const tot  = Number(stats.total) || 0;
        const rl429 = Number(stats.rateLimitedCount) || 0;
        const mode = String(stats.aiMode || 'follow').toUpperCase();

        botsEl.textContent = `${conn} / ${maxB}`;
        spawnSubEl.textContent = `Spawn inviati: ${spwn} / ${tot} · 429: ${rl429}`;
        aiEl.textContent = mode;
        selectMode.value = String(stats.aiMode || 'follow').toLowerCase();

        const activeSrv = String(stats.syncedServerUrl || stats.targetServerUrl || localStorage.getItem('ztl_last_game_server') || '').trim();
        if (activeSrv) {
          serverEl.textContent = activeSrv;
          serverEl.className = 'card-value';
          serverEl.style.color = '#00e5ff';
          if (!inputServer.value.trim()) {
            inputServer.value = activeSrv;
          }
          syncPillEl.textContent = 'Sync: Sincronizzato';
          syncPillEl.className = 'badge ok';
        } else {
          serverEl.textContent = 'In attesa partita...';
          serverEl.className = 'card-value muted';
          syncPillEl.textContent = 'Sync: In attesa';
          syncPillEl.className = 'badge';
        }

        renderDiagnostics(stats);
      }

      async function checkHealth(silent = false) {
        const baseHttp = normalizeHttpBase(inputWs.value);
        if (!silent) {
          httpEl.textContent = 'Verifica in corso...';
          httpEl.className = 'card-value warn';
        }
        try {
          const res = await fetch(`${baseHttp}/health`, { cache: 'no-store' });
          const data = await res.json();
          if (res.ok && data && data.ok) {
            const activeBots = Number(data.activeBots ?? 0);
            const maxB = Number(data.maxBots ?? MAX_BOTS);
            const activeClients = Number(data.activeClients ?? 0);
            httpEl.textContent = `Online (${activeBots}/${maxB} bot)`;
            httpEl.className = 'card-value ok';
            dotEl.style.background = '#00ff9d';
            clientsSubEl.textContent = `Client attivi: ${activeClients} · Sync: ${lastStats && (lastStats.syncedServerUrl || lastStats.targetServerUrl) ? 'Sincronizzato' : 'In attesa'}`;
            if (!silent) {
              appendLog(`HTTP /health OK -> ${JSON.stringify(data)}`);
            }
          } else {
            httpEl.textContent = `HTTP ${res.status}`;
            httpEl.className = 'card-value err';
            dotEl.style.background = '#ff5c5c';
            if (!silent) appendLog(`HTTP /health anomala (${res.status})`);
          }
        } catch (err) {
          httpEl.textContent = 'Non raggiungibile';
          httpEl.className = 'card-value err';
          dotEl.style.background = '#ff5c5c';
          if (!silent) appendLog(`Errore fetch /health: ${err && err.message ? err.message : String(err)}`);
        }
      }

      async function loadConfig() {
        try {
          const res = await fetch('?api=config', { cache: 'no-store' });
          const data = await res.json();
          if (res.ok && data && data.ok && data.config) {
            appendLog(`Configurazione caricata (${data.source}): maxBots=${data.config.maxBots}, delay=${data.config.botSpawnDelayMs}ms`);
          }
        } catch (err) {
          appendLog(`Errore lettura config: ${err && err.message ? err.message : String(err)}`);
        }
      }

      function sendWs(payload) {
        if (!ws || ws.readyState !== WebSocket.OPEN) {
          appendLog(`WebSocket non connesso: impossibile inviare "${payload.type}"`);
          return false;
        }
        ws.send(JSON.stringify(payload));
        return true;
      }

      function connectWs(isManual = true) {
        if (isManual) manualClose = false;
        if (reconnectTimer) {
          clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }

        const targetWs = normalizeWsUrl(inputWs.value);
        inputWs.value = targetWs;
        localStorage.setItem('ztl_backend_url', targetWs);

        if (ws) {
          try {
            ws.onopen = null;
            ws.onmessage = null;
            ws.onclose = null;
            ws.onerror = null;
            ws.close();
          } catch (_) {}
          ws = null;
        }

        wsBadgeEl.textContent = 'WS: Connessione...';
        wsBadgeEl.className = 'badge warn';
        appendLog(`Connessione WebSocket verso ${targetWs}...`);

        try {
          const socket = new WebSocket(targetWs);
          ws = socket;

          socket.onopen = () => {
            wsBadgeEl.textContent = 'WS: Connesso';
            wsBadgeEl.className = 'badge ok';
            appendLog('WebSocket connesso al backend Render.');
            const srv = inputServer.value.trim() || localStorage.getItem('ztl_last_game_server') || '';
            if (srv) {
              sendWs({ type: 'sync_server', serverUrl: srv, pageUrl: window.location.href });
            }
          };

          socket.onmessage = (ev) => {
            try {
              const msg = JSON.parse(ev.data);
              if (msg.type === 'ready') {
                appendLog(`Backend ready (${msg.service || 'render'}) · maxBots=${msg.maxBots || MAX_BOTS}`);
              } else if (msg.type === 'stats' && msg.payload) {
                renderStats(msg.payload);
              } else {
                appendLog(`WS msg: ${ev.data}`);
              }
            } catch (_) {
              appendLog(`WS raw: ${ev.data}`);
            }
          };

          socket.onerror = () => {
            wsBadgeEl.textContent = 'WS: Errore';
            wsBadgeEl.className = 'badge err';
            appendLog('Errore su WebSocket.');
          };

          socket.onclose = () => {
            wsBadgeEl.textContent = 'WS: Disconnesso';
            wsBadgeEl.className = 'badge err';
            appendLog('WebSocket disconnesso.');
            if (!manualClose) {
              reconnectTimer = setTimeout(() => connectWs(false), 3000);
            }
          };
        } catch (err) {
          wsBadgeEl.textContent = 'WS: Errore';
          wsBadgeEl.className = 'badge err';
          appendLog(`Eccezione WebSocket: ${err && err.message ? err.message : String(err)}`);
        }
      }

      function disconnectWs() {
        manualClose = true;
        if (reconnectTimer) {
          clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        if (ws) {
          try { ws.close(); } catch (_) {}
          ws = null;
        }
        wsBadgeEl.textContent = 'WS: Disconnesso';
        wsBadgeEl.className = 'badge err';
        appendLog('WebSocket chiuso manualmente.');
      }

      function startPolling() {
        if (pollTimer) clearInterval(pollTimer);
        pollTimer = setInterval(() => {
          if (!pollPaused) {
            checkHealth(true);
          }
        }, 2000);
      }

      document.getElementById('ztl-btn-max50').addEventListener('click', () => {
        inputCount.value = String(MAX_BOTS);
        localStorage.setItem('ztl_bot_count', String(MAX_BOTS));
        appendLog(`Conteggio bot impostato a ${MAX_BOTS}.`);
      });

      document.getElementById('ztl-btn-sync').addEventListener('click', () => {
        const srv = inputServer.value.trim();
        if (!srv) {
          appendLog('Inserisci un URL server (wss://...) prima di sincronizzare.');
          return;
        }
        localStorage.setItem('ztl_last_game_server', srv);
        serverEl.textContent = srv;
        serverEl.className = 'card-value';
        serverEl.style.color = '#00e5ff';
        if (sendWs({ type: 'sync_server', serverUrl: srv, pageUrl: window.location.href })) {
          appendLog(`Inviato sync_server -> ${srv}`);
        }
      });

      document.getElementById('ztl-btn-start').addEventListener('click', () => {
        const count = Math.min(MAX_BOTS, Math.max(1, Number(inputCount.value) || DEFAULT_COUNT));
        const botName = (inputName.value || DEFAULT_NAME).trim().slice(0, 15) || DEFAULT_NAME;
        const srv = inputServer.value.trim() || localStorage.getItem('ztl_last_game_server') || '';
        inputCount.value = String(count);
        inputName.value = botName;
        localStorage.setItem('ztl_bot_count', String(count));
        localStorage.setItem('ztl_bot_name', botName);
        if (!srv) {
          appendLog('Attenzione: nessun server arena impostato. Inserisci wss://... o entra in partita.');
          return;
        }
        if (sendWs({ type: 'start', count, botName, serverUrl: srv })) {
          appendLog(`Comando START inviato: ${count} bot ("${botName}") su ${srv}`);
        }
      });

      document.getElementById('ztl-btn-respawn').addEventListener('click', () => {
        if (sendWs({ type: 'respawn' })) appendLog('Comando RESPAWN inviato.');
      });

      document.getElementById('ztl-btn-split').addEventListener('click', () => {
        if (sendWs({ type: 'split' })) appendLog('Comando SPLIT inviato.');
      });

      document.getElementById('ztl-btn-eject').addEventListener('click', () => {
        if (sendWs({ type: 'eject' })) appendLog('Comando EJECT inviato.');
      });

      document.getElementById('ztl-btn-target').addEventListener('click', () => {
        const x = Number(inputX.value) || 0;
        const y = Number(inputY.value) || 0;
        if (sendWs({ type: 'target', x, y })) appendLog(`Comando TARGET inviato (${x}, ${y}).`);
      });

      document.getElementById('ztl-btn-stop').addEventListener('click', () => {
        if (sendWs({ type: 'stop' })) appendLog('Comando STOP inviato.');
      });

      selectMode.addEventListener('change', () => {
        const mode = selectMode.value;
        if (sendWs({ type: 'mode', mode })) appendLog(`Modalità AI impostata su ${mode.toUpperCase()}.`);
      });

      document.getElementById('ztl-btn-toggle-poll').addEventListener('click', (ev) => {
        pollPaused = !pollPaused;
        ev.currentTarget.textContent = pollPaused ? 'Riprendi Poll' : 'Pausa Poll';
        pollBadgeEl.textContent = pollPaused ? 'Auto-Sync: Pausa' : 'Auto-Sync: 2s';
        appendLog(pollPaused ? 'Polling /health in pausa.' : 'Polling /health riattivato (2s).');
      });

      document.getElementById('ztl-check-health').addEventListener('click', () => checkHealth(false));
      document.getElementById('ztl-check-config').addEventListener('click', loadConfig);
      document.getElementById('ztl-ws-connect').addEventListener('click', () => connectWs(true));
      document.getElementById('ztl-ws-disconnect').addEventListener('click', disconnectWs);

      document.getElementById('ztl-copy-script').addEventListener('click', async () => {
        try {
          const res = await fetch('?api=userscript', { cache: 'no-store' });
          const data = await res.json();
          if (res.ok && data && data.ok && typeof data.code === 'string') {
            await navigator.clipboard.writeText(data.code);
            appendLog(`Userscript copiato negli appunti (${data.bytes} byte, sha256 ${data.sha256.slice(0, 12)}...).`);
          } else {
            appendLog('Impossibile leggere zerothelegend-bot-hud.user.js');
          }
        } catch (err) {
          appendLog(`Errore copia userscript: ${err && err.message ? err.message : String(err)}`);
        }
      });

      document.getElementById('ztl-clear-log').addEventListener('click', () => {
        logEl.textContent = 'Log azzerato.';
      });

      window.addEventListener('storage', (e) => {
        if (e.key === 'ztl_last_game_server' && e.newValue) {
          inputServer.value = e.newValue;
          serverEl.textContent = e.newValue;
          serverEl.className = 'card-value';
          serverEl.style.color = '#00e5ff';
          appendLog(`Aggiornato server arena da localStorage: ${e.newValue}`);
        }
      });

      const savedWs = localStorage.getItem('ztl_backend_url');
      if (savedWs) inputWs.value = normalizeWsUrl(savedWs);

      const savedName = localStorage.getItem('ztl_bot_name');
      if (savedName) inputName.value = savedName;

      const savedCount = localStorage.getItem('ztl_bot_count');
      if (savedCount) {
        inputCount.value = String(Math.min(MAX_BOTS, Math.max(1, Number(savedCount) || DEFAULT_COUNT)));
      }

      const savedServer = localStorage.getItem('ztl_last_game_server') || '';
      if (savedServer) {
        inputServer.value = savedServer;
        serverEl.textContent = savedServer;
        serverEl.className = 'card-value';
        serverEl.style.color = '#00e5ff';
        pageSubEl.textContent = 'Ripristinato da localStorage';
      }

      checkHealth(false);
      startPolling();
      connectWs(false);
    })();
  </script>
</body>
</html>
