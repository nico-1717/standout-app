import type { EngineError, EngineResult, EngineStart, SpeechEngine } from '../recognizer';

/** Un riconoscimento finto per i test: registra le richieste e lascia "dire" frasi a mano. */
export class FakeEngine implements SpeechEngine {
  granted = true;
  isAvailable = true;
  starts: EngineStart[] = [];
  update?: (lang: string, hints: string[]) => void;
  keepsAlive?: boolean;
  longSessions?: boolean;
  /** an abort that never says «end» (the phone sometimes does not) */
  silentAbort = false;
  aborts = 0;
  releases = 0;
  private cb = {
    result: new Set<(r: EngineResult) => void>(),
    error: new Set<(c: EngineError) => void>(),
    start: new Set<() => void>(),
    end: new Set<() => void>(),
    volume: new Set<(v: number) => void>(),
  };
  requestPermission = async () => this.granted;
  available = () => this.isAvailable;
  start = (o: EngineStart) => {
    this.starts.push(o);
    this.cb.start.forEach((f) => f());
  };
  stop = () => undefined;
  release = () => {
    this.releases++;
  };
  abort = () => {
    this.aborts++;
    if (!this.silentAbort) this.cb.end.forEach((f) => f());
  };
  onResult = (f: (r: EngineResult) => void) => (
    this.cb.result.add(f),
    () => this.cb.result.delete(f)
  );
  onError = (f: (c: EngineError) => void) => (this.cb.error.add(f), () => this.cb.error.delete(f));
  onStart = (f: () => void) => (this.cb.start.add(f), () => this.cb.start.delete(f));
  onEnd = (f: () => void) => (this.cb.end.add(f), () => this.cb.end.delete(f));
  onVolume?: (f: (v: number) => void) => () => void;
  /** the engine sends the loudness (like the phone's, in a long session) */
  withVolume() {
    this.onVolume = (f) => (this.cb.volume.add(f), () => this.cb.volume.delete(f));
    return this;
  }
  volume(v: number) {
    this.cb.volume.forEach((f) => f(v));
  }
  say(alternatives: string[], isFinal = true) {
    this.cb.result.forEach((f) => f({ alternatives, isFinal }));
  }
  fail(code: EngineError) {
    this.cb.error.forEach((f) => f(code));
  }
  finish() {
    this.cb.end.forEach((f) => f());
  }
}
