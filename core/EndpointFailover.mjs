export default class EndpointFailover {
  constructor({
    endpoints,
    connect,
    logger = console,
    maxAttemptsPerEndpoint = 2,
  }) {
    if (!Array.isArray(endpoints) || endpoints.length === 0) {
      throw new Error('Nessun endpoint configurato');
    }
    if (typeof connect !== 'function') {
      throw new TypeError('connect deve essere una funzione');
    }

    this.endpoints = endpoints;
    this.connect = connect;
    this.logger = logger;
    this.maxAttemptsPerEndpoint = maxAttemptsPerEndpoint;
    this.endpointIndex = 0;
    this.closed = false;
  }

  async open() {
    if (this.closed) throw new Error('Failover chiuso');

    const errors = [];
    const total = this.endpoints.length;

    for (let offset = 0; offset < total; offset++) {
      const index = (this.endpointIndex + offset) % total;
      const endpoint = this.endpoints[index];

      for (let attempt = 1; attempt <= this.maxAttemptsPerEndpoint; attempt++) {
        try {
          this.logger.info?.(
            `[Failover] Connessione endpoint ${index + 1}/${total}, tentativo ${attempt}`,
          );
          const socket = await this.connect(endpoint);
          this.endpointIndex = index;
          this.logger.info?.(`[Failover] Connessione stabilita all'endpoint ${index + 1}`);
          return socket;
        } catch (error) {
          errors.push({ index, attempt, message: error?.message || 'errore sconosciuto' });
          this.logger.warn?.(`[Failover] Endpoint ${index + 1} non raggiungibile`);
        }
      }
    }

    throw new Error(`Nessun endpoint disponibile: ${errors.length} tentativi falliti`);
  }

  close() {
    this.closed = true;
  }
}
