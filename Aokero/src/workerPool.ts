export class WorkerPool<T> {
  private workers: Worker[] = [];
  private queue: { payload: T; resolve: (value: any) => void; reject: (err: any) => void }[] = [];
  private active = 0;
  constructor(private url: string, private size: number) {
    for (let i = 0; i < size; i++) {
      this.workers.push(new Worker(url, { type: 'module' }));
    }
  }
  run(payload: T): Promise<any> {
    return new Promise((resolve, reject) => {
      this.queue.push({ payload, resolve, reject });
      this.process();
    });
  }
  private process() {
    if (this.active >= this.workers.length) return;
    const item = this.queue.shift();
    if (!item) return;
    const worker = this.workers[this.active++ % this.workers.length];
    const onMessage = (ev: MessageEvent) => {
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
      this.active--;
      item.resolve(ev.data);
      this.process();
    };
    const onError = (err: ErrorEvent) => {
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
      this.active--;
      item.reject(err);
      this.process();
    };
    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    worker.postMessage(item.payload);
  }
  terminate() {
    this.workers.forEach((w) => w.terminate());
    this.queue = [];
  }
}
