/** 画面を固めないよう、別スレッドで曲を音声にする */
import { renderSong, type Options } from './render';
import type { Song } from './types';

onmessage = (e: MessageEvent<{ id: number; song: Song; opt: Options }>) => {
  const { id, song, opt } = e.data, r = renderSong(song, opt);
  (postMessage as (m: unknown, t: Transferable[]) => void)({ id, ...r }, [r.pcm.buffer, r.frames.buffer]);
};
