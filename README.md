# ZeroTheLegend Render Clean Package (v2.8.0)

Archivio privo della cartella `search` e configurato su **https://sqsqsq-t714.onrender.com/** e **wss://sqsqsq-t714.onrender.com**.

## Novità v2.8.0
- Rilevamento immediato del WebSocket dell'arena di gioco e invio automatico di `{ type: "sync_server", serverUrl, pageUrl }` verso `wss://sqsqsq-t714.onrender.com` non appena viene rilevato o all'apertura della connessione verso Render.
- Stato `Sync Server` visibile nell'HUD (`In attesa`, `In invio...`, `Sincronizzato`) e salvataggio di `syncedServerUrl` sul backend Render per allineare le sessioni.
