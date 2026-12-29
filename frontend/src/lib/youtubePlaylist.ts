import { loadYouTubeAPI } from '#lib/youtubeApi';

interface PlaylistPlayer {
  getPlaylist?: () => string[] | null | undefined;
  destroy?: () => void;
}
type YouTubeWindow = Window & {
  YT?: { Player?: new (mount: HTMLElement, options: unknown) => PlaylistPlayer };
};

const POLL_MS = 150;
const TIMEOUT_MS = 10_000;
// The player can report an error for an unavailable first track although the
// list itself is fine, so an error only ends the lookup after a short grace.
const ERROR_GRACE_MS = 1_000;

/**
 * Lists the video IDs of a public or unlisted playlist through YouTube's own
 * embedded player, so importing needs no YouTube Data API key on the server.
 * Works for YouTube and YouTube Music (playlists, albums, mixes); the player
 * reports at most 200 entries. Resolves to an empty list when the playlist is
 * private, missing or empty, and rejects when the player itself cannot load.
 */
export async function fetchPlaylistVideoIds(listId: string): Promise<string[]> {
  await loadYouTubeAPI();
  const Player = (window as YouTubeWindow).YT?.Player;
  if (!Player) throw new Error('YouTube player API is unavailable.');

  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.inert = true;
  host.style.cssText = 'position:fixed;left:-9999px;top:0;width:200px;height:200px;pointer-events:none';
  const mount = document.createElement('div');
  host.appendChild(mount);
  document.body.appendChild(host);

  let player: PlaylistPlayer | undefined;
  let poll = 0;
  let timeout = 0;
  let grace = 0;
  try {
    return await new Promise<string[]>((resolve) => {
      const read = () => {
        // getPlaylist only exists once the iframe has reported ready.
        const ids = player?.getPlaylist?.();
        return Array.isArray(ids) ? ids.filter((id) => /^[A-Za-z0-9_-]{11}$/.test(id)) : [];
      };
      const check = () => {
        const ids = read();
        if (ids.length) resolve([...new Set(ids)]);
      };
      // Nothing plays: without autoplay the player only loads the list.
      player = new Player(mount, {
        host: 'https://www.youtube-nocookie.com',
        width: 200,
        height: 200,
        playerVars: { origin: location.origin, listType: 'playlist', list: listId, autoplay: 0 },
        events: {
          onError: () => {
            if (!grace) grace = window.setTimeout(() => resolve(read()), ERROR_GRACE_MS);
          },
        },
      });
      poll = window.setInterval(check, POLL_MS);
      timeout = window.setTimeout(() => resolve(read()), TIMEOUT_MS);
    });
  } finally {
    window.clearInterval(poll);
    window.clearTimeout(timeout);
    window.clearTimeout(grace);
    try {
      player?.destroy?.();
    } catch {
      // The iframe is removed with its host below either way.
    }
    host.remove();
  }
}
