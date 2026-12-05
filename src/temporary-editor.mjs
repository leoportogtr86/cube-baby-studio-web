// Coalesce slider motion, serialize sends, and discard queued edits on every stop.
export class TemporaryEditor {
  #session = null; #slot = null; #pending = new Map(); #timer; #running = false; #epoch = 0; #status;
  constructor(status = () => {}) { this.#status = status; }
  get enabled() { return this.#session !== null; }
  enable(session, slot) {
    this.stop(); session.setLiveSlot(slot); this.#session = session; this.#slot = slot;
    this.#status(`Envio RAM ${'ABC'[slot]} ativo. Mova um controle; ajustes anteriores não são enviados.`);
  }
  stop(message = 'Ajustes locais · envio ao pedal desligado.') {
    this.#epoch++; clearTimeout(this.#timer); this.#pending.clear();
    this.#session?.setLiveSlot(null); this.#session = null; this.#slot = null;
    this.#status(message);
  }
  change(slot, key, value) {
    if (!this.enabled || slot !== this.#slot) return;
    this.#pending.set(key, value); clearTimeout(this.#timer);
    this.#status(`Aguardando envio à RAM ${'ABC'[slot]}…`);
    this.#timer = setTimeout(() => void this.#drain(), 100);
  }
  async #drain() {
    if (this.#running || !this.enabled) return;
    this.#running = true;
    const epoch = this.#epoch, session = this.#session, slot = this.#slot;
    try {
      while (epoch === this.#epoch && this.#pending.size) {
        const [key, value] = this.#pending.entries().next().value; this.#pending.delete(key);
        this.#status(`Enviando ${key} à RAM ${'ABC'[slot]}…`);
        const ack = await session.writeTemporary(slot, key, value);
        if (epoch === this.#epoch) this.#status(`RAM ${'ABC'[slot]} · ${key}=${value} · ACK ${ack.value}. Recebimento informado; som não verificado.`);
      }
    } catch (error) {
      if (epoch === this.#epoch) this.stop(`Envio interrompido: ${error.message} Resultado incerto; nenhum ajuste será repetido automaticamente.`);
    } finally {
      this.#running = false;
      if (this.enabled && this.#pending.size) this.#timer = setTimeout(() => void this.#drain(), 100);
    }
  }
}
