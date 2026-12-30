/** AudioWorklet 側の入口。画面の処理と別スレッドで音を作る。 */
import { control, type ToPlayer } from './protocol';
import { Player } from './player';

declare const sampleRate: number;
declare function registerProcessor(name: string, c: unknown): void;
declare class AudioWorkletProcessor { readonly port: MessagePort }

registerProcessor('pikopiko', class extends AudioWorkletProcessor {
  private player = new Player(sampleRate);
  constructor() {
    super();
    const handle = control(this.player, (m) => this.port.postMessage(m));
    this.port.onmessage = (e: MessageEvent<ToPlayer>) => handle(e.data);
  }
  process(_in: Float32Array[][], out: Float32Array[][]) {
    const [first, ...rest] = out[0];
    this.player.process(first);
    for (const c of rest) c.set(first);
    return true;
  }
});
