import workletCode from 'virtual:worklet';
import { Player } from './player';
import { control, type FromPlayer, type ToPlayer } from './protocol';

/** ブラウザの音声出力。最初のクリックまでは何も作らない。 */
export class Engine {
  playing = false;
  onmessage: (m: FromPlayer) => void = () => {};
  /** どの方式で鳴らしているか(確認用) */
  mode: 'none' | 'worklet' | 'script' = 'none';
  private ctx: AudioContext | null = null;
  private gain!: GainNode;
  private send: ((m: ToPlayer) => void) | null = null;
  private pending: ToPlayer[] = [];
  private ready: Promise<void> | null = null;
  private volume = 0.7;

  post(m: ToPlayer) { if (this.send) this.send(m); else this.pending.push(m); }

  /** 必ずクリックなどの操作の中から呼ぶ */
  async play() {
    this.playing = true;
    if (!this.ctx) {
      // iPhoneの消音スイッチが入っていても鳴るようにする
      const nav = navigator as Navigator & { audioSession?: { type: string } };
      if (nav.audioSession) nav.audioSession.type = 'playback';
      this.ctx = new AudioContext({ latencyHint: 'playback' });
      this.gain = this.ctx.createGain();
      this.gain.gain.value = 0;
      this.gain.connect(this.ctx.destination);
      this.ready = this.build(this.ctx);
    }
    const resumed = this.ctx.resume();
    await this.ready;
    await resumed;
    this.ramp(this.playing ? this.volume : 0, 0.03);
  }
  pause() {
    this.playing = false;
    if (!this.ctx) return;
    this.ramp(0, 0.03);
    setTimeout(() => { if (!this.playing) void this.ctx!.suspend(); }, 120);
  }
  setVolume(v: number) { this.volume = v; if (this.playing && this.ctx) this.ramp(v, 0.02); }
  /** 計算してから耳に届くまでの遅れ(秒) */
  get latency() { return this.ctx ? this.ctx.outputLatency || this.ctx.baseLatency || 0 : 0; }

  private ramp(v: number, t: number) { this.gain.gain.setTargetAtTime(v, this.ctx!.currentTime, t); }

  private async build(ctx: AudioContext) {
    try {
      // 公開先の制限によって使える読み込み方が違うので、順に試す
      const blob = URL.createObjectURL(new Blob([workletCode], { type: 'text/javascript' }));
      const urls = [blob, 'worklet.js', `data:text/javascript;charset=utf-8,${encodeURIComponent(workletCode)}`];
      let ok = false;
      for (const u of urls) {
        try { await ctx.audioWorklet.addModule(u); ok = true; break; } catch { /* 次の方法へ */ }
      }
      URL.revokeObjectURL(blob);
      if (!ok) throw new Error('AudioWorkletを読み込めません');
      const node = new AudioWorkletNode(ctx, 'pikopiko', { numberOfInputs: 0, outputChannelCount: [2] });
      node.port.onmessage = (e: MessageEvent<FromPlayer>) => this.onmessage(e.data);
      node.connect(this.gain);
      this.send = (m) => node.port.postMessage(m);
      this.mode = 'worklet';
    } catch {
      // AudioWorkletが使えない環境向け。画面と同じスレッドで音を作る
      const player = new Player(ctx.sampleRate), handle = control(player, (m) => this.onmessage(m));
      const node = ctx.createScriptProcessor(4096, 0, 2);
      node.onaudioprocess = (e) => {
        const a = e.outputBuffer.getChannelData(0);
        player.process(a);
        e.outputBuffer.getChannelData(1).set(a);
      };
      node.connect(this.gain);
      this.send = handle;
      this.mode = 'script';
    }
    for (const m of this.pending.splice(0)) this.send!(m);
  }
}
