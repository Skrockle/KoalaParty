import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchPlaylistVideoIds } from './youtubePlaylist';

type Options = { playerVars: Record<string, unknown>; events: { onError: () => void } };
type TestWindow = Window & { YT?: { Player?: unknown } };

let playlist: string[] | null = null;
let options: Options | null = null;
let destroyed = 0;

class FakePlayer {
  constructor(_mount: HTMLElement, received: Options) {
    options = received;
  }
  getPlaylist() {
    return playlist;
  }
  destroy() {
    destroyed += 1;
  }
}

describe('playlist lookup through the embedded player', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    playlist = null;
    options = null;
    destroyed = 0;
    (window as TestWindow).YT = { Player: FakePlayer };
  });
  afterEach(() => {
    vi.useRealTimers();
    delete (window as TestWindow).YT;
    document.body.replaceChildren();
  });

  it('returns valid, unique IDs once the list has loaded and removes the player', async () => {
    const lookup = fetchPlaylistVideoIds('OLAK5uy_mm0ZkpscdA0_ZhzXT5fRE3JLwvW0aRqcw');
    await vi.advanceTimersByTimeAsync(300);
    expect(options?.playerVars).toMatchObject({
      listType: 'playlist',
      list: 'OLAK5uy_mm0ZkpscdA0_ZhzXT5fRE3JLwvW0aRqcw',
      autoplay: 0,
    });
    playlist = ['w8ZBJYQWM-U', 'CDouxxhebYw', 'w8ZBJYQWM-U', 'broken'];
    await vi.advanceTimersByTimeAsync(200);
    await expect(lookup).resolves.toEqual(['w8ZBJYQWM-U', 'CDouxxhebYw']);
    expect(destroyed).toBe(1);
    expect(document.body.childElementCount).toBe(0);
  });

  it('reports a private or missing playlist as empty soon after the player error', async () => {
    const lookup = fetchPlaylistVideoIds('PLdoesnotexist');
    await vi.advanceTimersByTimeAsync(0);
    options!.events.onError();
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(lookup).resolves.toEqual([]);
    expect(destroyed).toBe(1);
  });

  it('still uses a list that arrives right after an error for its first track', async () => {
    const lookup = fetchPlaylistVideoIds('PLfirsttrackgone');
    await vi.advanceTimersByTimeAsync(0);
    options!.events.onError();
    playlist = ['CDouxxhebYw'];
    await vi.advanceTimersByTimeAsync(200);
    await expect(lookup).resolves.toEqual(['CDouxxhebYw']);
  });

  it('gives up with an empty list when nothing arrives', async () => {
    const lookup = fetchPlaylistVideoIds('PLsilent0000');
    await vi.advanceTimersByTimeAsync(10_000);
    await expect(lookup).resolves.toEqual([]);
  });
});
