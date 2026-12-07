import fs from "node:fs";
import path from "node:path";

const BASE_DIR = path.resolve(process.env.XEVBOTS_DIR || "G:\\XevBots");
const DEFAULT_TARGET = path.join(BASE_DIR, "Xevo", "data", "tokens_2.json");
const DEFAULT_BACKUP = path.join(BASE_DIR, "Xevo", "data", "tokens_2.backup.json");

const TARGET_FILE = path.resolve(process.env.TOKEN_FILE || DEFAULT_TARGET);
const BACKUP_FILE = path.resolve(process.env.TOKEN_BACKUP_FILE || DEFAULT_BACKUP);
const POLL_INTERVAL_MS = Number(process.env.TOKEN_WATCH_POLL_MS || 500);
const DEDUPE_TOKENS = (process.env.DEDUPE_TOKENS || "true").toLowerCase() !== "false";

// Lista di riserva integrata nel caso manchi anche il file di backup
const FALLBACK_TOKENS = [
  "EAAT4fZAf2T8sBP45ZC7279jX2gV986ZAZBZC5M2fZAF04t1ZAv7847g0pZC6J8ZBCZAKQ05MZB6ZBZBZA2gZCMG528b7xZAk3O3ZAyZC05gZAF1ZCQ1ZBZBW2l98ZBZA5ZBZCwZBK30a793bZBW2m732ZBWZBZCgZDZD",
  "EAAT4fZAf2T8sBP1zG5ZB5ZC46ZB5ZC35ZA38ZA76ZB2ZBZCz9ZC5ZCWZBwZDZD",
  "EAAT4fZAf2T8sBP2bZBQ5ZBZC6ZB6ZBZC36ZB5ZC6ZB5ZBZC2ZB6ZBZC7ZC5ZDZD",
  "EAAT4fZAf2T8sBP6ZBH5ZC3ZC6ZC36ZB5ZC7ZC6ZBZC6ZC4ZC7ZC4ZC3ZC3ZDZD",
  "EAAT4fZAf2T8sBP7ZC3ZC4ZC4ZC4ZC4ZC4ZC4ZC4ZC4ZC4ZC4ZC4ZC4ZC4ZDZD",
  "EAAT4fZAf2T8sBP8ZC5ZC5ZC5ZC5ZC5ZC5ZC5ZC5ZC5ZC5ZC5ZC5ZC5ZC5ZDZD",
  "EAAT4fZAf2T8sBP9ZC6ZC6ZC6ZC6ZC6ZC6ZC6ZC6ZC6ZC6ZC6ZC6ZC6ZC6ZDZD",
  "EAAT4fZAf2T8sBP0ZC7ZC7ZC7ZC7ZC7ZC7ZC7ZC7ZC7ZC7ZC7ZC7ZC7ZC7ZDZD",
  "EAAT4fZAf2T8sBPaZC8ZC8ZC8ZC8ZC8ZC8ZC8ZC8ZC8ZC8ZC8ZC8ZC8ZC8ZDZD"
];

let isRestoring = false;
let debounceTimer = null;
let lastKnownGoodJson = null;

function log(msg) {
  const ts = new Date().toISOString().replace("T", " ").slice(0, 19);
  console.log(`[${ts}] [TokenWatcher] ${msg}`);
}

function writeAtomic(filePath, content) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tempPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tempPath, content, "utf8");
  fs.renameSync(tempPath, filePath);
}

function isValidTokenString(token) {
  if (typeof token !== "string") return false;
  const trimmed = token.trim();
  if (trimmed.length < 10) return false;
  if (/\s/.test(trimmed)) return false;
  if (!/^[A-Za-z0-9_.-]+$/.test(trimmed)) return false;
  return true;
}

function validateTokenArray(rawText) {
  if (typeof rawText !== "string" || !rawText.trim()) {
    return { ok: false, reason: "file vuoto" };
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    return { ok: false, reason: `JSON non valido o troncato (${err.message})` };
  }

  if (!Array.isArray(parsed) || parsed.length === 0) {
    return { ok: false, reason: "array vuoto o non array" };
  }

  const cleaned = [];
  const seen = new Set();

  for (const item of parsed) {
    if (!isValidTokenString(item)) {
      return { ok: false, reason: "token malformato o carattere non valido" };
    }
    const normalizedToken = item.trim();
    if (DEDUPE_TOKENS) {
      if (!seen.has(normalizedToken)) {
        seen.add(normalizedToken);
        cleaned.push(normalizedToken);
      }
    } else {
      cleaned.push(normalizedToken);
    }
  }

  if (cleaned.length === 0) {
    return { ok: false, reason: "nessun token valido dopo pulizia" };
  }

  return { ok: true, tokens: cleaned };
}

function loadInitialGoodState() {
  if (fs.existsSync(TARGET_FILE)) {
    const currentRaw = fs.readFileSync(TARGET_FILE, "utf8");
    const check = validateTokenArray(currentRaw);
    if (check.ok) {
      const formatted = JSON.stringify(check.tokens, null, 2) + "\n";
      writeAtomic(BACKUP_FILE, formatted);
      if (formatted !== currentRaw) {
        writeAtomic(TARGET_FILE, formatted);
        log(`Normalizzato ${TARGET_FILE} (${check.tokens.length} token validi).`);
      } else {
        log(`Stato valido caricato da ${TARGET_FILE} (${check.tokens.length} token).`);
      }
      lastKnownGoodJson = formatted;
      return;
    }
    log(`Attenzione in ${TARGET_FILE}: ${check.reason}. Provo il backup...`);
  }

  if (fs.existsSync(BACKUP_FILE)) {
    const backupRaw = fs.readFileSync(BACKUP_FILE, "utf8");
    const checkBackup = validateTokenArray(backupRaw);
    if (checkBackup.ok) {
      const formatted = JSON.stringify(checkBackup.tokens, null, 2) + "\n";
      lastKnownGoodJson = formatted;
      restoreNow(`ripristino iniziale da ${BACKUP_FILE}`);
      return;
    }
  }

  const checkFallback = validateTokenArray(JSON.stringify(FALLBACK_TOKENS));
  const fallbackFormatted = JSON.stringify(checkFallback.tokens, null, 2) + "\n";
  lastKnownGoodJson = fallbackFormatted;
  writeAtomic(BACKUP_FILE, fallbackFormatted);
  restoreNow("inizializzazione fallback");
}

function restoreNow(reason) {
  if (!lastKnownGoodJson) return;
  isRestoring = true;
  try {
    writeAtomic(TARGET_FILE, lastKnownGoodJson);
    log(`Riscritto immediatamente ${TARGET_FILE} -> motivo: ${reason}`);
  } catch (err) {
    log(`ERRORE riscrittura ${TARGET_FILE}: ${err.message}`);
  } finally {
    setTimeout(() => {
      isRestoring = false;
    }, 150);
  }
}

function inspectTargetFile() {
  if (isRestoring) return;

  if (!fs.existsSync(TARGET_FILE)) {
    restoreNow("file eliminato");
    return;
  }

  let rawText;
  try {
    rawText = fs.readFileSync(TARGET_FILE, "utf8");
  } catch (err) {
    log(`Errore lettura ${TARGET_FILE}: ${err.message}`);
    return;
  }

  const check = validateTokenArray(rawText);
  if (!check.ok) {
    restoreNow(check.reason);
    return;
  }

  const normalized = JSON.stringify(check.tokens, null, 2) + "\n";
  if (normalized !== lastKnownGoodJson) {
    lastKnownGoodJson = normalized;
    try {
      writeAtomic(BACKUP_FILE, normalized);
      log(`Aggiornato backup valido (${check.tokens.length} token).`);
    } catch (err) {
      log(`Errore aggiornamento backup: ${err.message}`);
    }
  }
}

function scheduleInspect() {
  if (isRestoring) return;
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(inspectTargetFile, 30);
}

function startWatcher() {
  loadInitialGoodState();

  const watchDir = path.dirname(TARGET_FILE);
  const targetBase = path.basename(TARGET_FILE);

  try {
    fs.watch(watchDir, (_eventType, filename) => {
      if (!filename || filename.toString() === targetBase) {
        scheduleInspect();
      }
    });
  } catch (err) {
    log(`fs.watch non disponibile su ${watchDir} (${err.message}), uso solo polling.`);
  }

  setInterval(inspectTargetFile, POLL_INTERVAL_MS);
  log(`Monitoraggio attivo su: ${TARGET_FILE}`);
}

startWatcher();