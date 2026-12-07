# Failover sicuro per test locali

Questo pacchetto contiene:

- `EndpointFailover.mjs`: prova gli endpoint in ordine e passa al successivo se il precedente fallisce.
- `load-config.mjs`: valida il JSON e usa endpoint locali predefiniti se il file è corrotto.
- `config.example.json`: configurazione di esempio con `127.0.0.1`.
- `failover.integration.test.mjs`: test Jest automatici, senza rete reale e senza token.
- `jest.config.mjs`: configurazione Jest ESM.

## Installazione in Git Bash

Copia i file nella cartella del progetto, per esempio:

```bash
cd /g/XevBots
mkdir -p core config tests
cp /percorso/EndpointFailover.mjs core/
cp /percorso/load-config.mjs config/
cp /percorso/config.example.json config/config.json
cp /percorso/failover.integration.test.mjs tests/
cp /percorso/jest.config.mjs .
```

Installa Jest se il progetto non lo contiene già:

```bash
npm install --save-dev jest
```

Esegui i test:

```bash
NODE_OPTIONS=--experimental-vm-modules npx jest --config jest.config.mjs --runInBand
```

Gli endpoint di esempio sono esclusivamente locali. Per ambienti reali usa soltanto server che controlli e endpoint autorizzati; non inserire token, password o credenziali negli URL o nei log.
