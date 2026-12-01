/**
 * Media adapter architecture
 * ---------------------------
 * The in-app browser injects a small script that discovers <video>/<audio>
 * elements, reports their state and accepts play/pause/seek commands. This is a
 * *cooperative* adapter: it only works for pages that expose plain HTML5 media
 * in the top document. Cross-origin iframes, DRM (EME/Widevine/FairPlay) and
 * sites that block embedding simply produce no media events, and the UI tells
 * the user synchronised playback is unavailable for that page and offers
 * "open in browser" instead. Nothing here bypasses DRM, CORS or paywalls.
 */

export const MEDIA_ADAPTER_VERSION = 1;

export function buildBrowserAdapterScript(): string {
  return `
(function () {
  if (window.__syncwaveAdapterInstalled) return;
  window.__syncwaveAdapterInstalled = true;
  var adapterVersion = ${MEDIA_ADAPTER_VERSION};
  var last = { position: 0, duration: 0, paused: true, src: '', found: false };
  var lastFound = null;

  function post(payload) {
    try { window.ReactNativeWebView.postMessage(JSON.stringify(payload)); } catch (e) {}
  }

  function describe(el) {
    var media = el || null;
    return {
      source: 'browser',
      event: 'media',
      adapter: adapterVersion,
      found: !!media,
      paused: media ? media.paused : true,
      position: media && isFinite(media.currentTime) ? media.currentTime : 0,
      duration: media && isFinite(media.duration) ? media.duration : 0,
      src: media ? (media.currentSrc || media.src || '') : '',
      title: (document.title || location.hostname).slice(0, 200),
      url: location.href
    };
  }

  function currentMedia() {
    var nodes = Array.prototype.slice.call(document.querySelectorAll('video, audio'));
    var playing = nodes.filter(function (n) { return !n.paused && !n.ended; });
    if (playing.length) return playing[0];
    return nodes.find(function (n) { return n.readyState > 0; }) || nodes[0] || null;
  }

  // Media often appears after the first scan (SPAs, players that mount late), so
  // report every change instead of only the first result.
  function reportFound(found) {
    if (lastFound === found) return;
    lastFound = found;
    post({ source: 'browser', event: 'media-found', found: found });
  }

  function emit(event) {
    var el = currentMedia();
    if (!el) {
      reportFound(false);
      return;
    }
    reportFound(true);
    var d = describe(el);
    d.event = event;
    last = { position: d.position, duration: d.duration, paused: d.paused, src: d.src, found: true };
    post(d);
  }

  function attach(el) {
    if (!el || el.__syncwaveBound) return;
    el.__syncwaveBound = true;
    ['play', 'pause', 'seeked', 'ratechange', 'ended', 'loadedmetadata'].forEach(function (evt) {
      el.addEventListener(evt, function () { emit(evt); }, true);
    });
  }

  function scan() {
    var nodes = document.querySelectorAll('video, audio');
    for (var i = 0; i < nodes.length; i++) attach(nodes[i]);
    emit('scan');
  }

  setInterval(scan, 1500);
  setInterval(function () {
    if (!last.found) return;
    var el = currentMedia();
    if (!el) return;
    post({
      source: 'browser', event: 'time',
      position: el.currentTime || 0, duration: el.duration || 0,
      paused: el.paused, src: el.currentSrc || el.src || ''
    });
  }, 1000);

  // Commands from React Native.
  window.__syncwaveMedia = {
    play: function () { var el = currentMedia(); if (el) { var p = el.play(); if (p && p.catch) p.catch(function () {}); } },
    pause: function () { var el = currentMedia(); if (el) el.pause(); },
    seek: function (position) { var el = currentMedia(); if (el) { try { el.currentTime = Math.max(0, position); } catch (e) {} } },
    rate: function (rate) { var el = currentMedia(); if (el) { try { el.playbackRate = rate; } catch (e) {} } },
    state: function () { emit('state'); }
  };

  scan();
})();
true;
`;
}

export function parseBrowserMessage(raw: string):
  | {
      source: 'browser';
      event: string;
      found?: boolean;
      paused?: boolean;
      position?: number;
      duration?: number;
      src?: string;
      title?: string;
      url?: string;
    }
  | null {
  try {
    const parsed = JSON.parse(raw) as { source?: string };
    if (parsed.source !== 'browser') return null;
    return parsed as never;
  } catch {
    return null;
  }
}

/** Command helper used with `webView.injectJavaScript(...)`. */
export function browserCommandScript(
  command: 'play' | 'pause' | 'seek' | 'rate' | 'state',
  value?: number,
): string {
  if (command === 'seek' || command === 'rate') {
    return `if (window.__syncwaveMedia) window.__syncwaveMedia.${command}(${Number(value ?? 0)}); true;`;
  }
  return `if (window.__syncwaveMedia) window.__syncwaveMedia.${command}(); true;`;
}

/**
 * Which sites are known to work with the cooperative adapter is not knowable in
 * advance; we surface capability instead of assuming. This helper explains the
 * result to the user.
 */
export function describeSyncCapability(found: boolean, isYouTube: boolean): {
  supported: boolean;
  label: string;
  detail: string;
} {
  if (isYouTube) {
    return {
      supported: true,
      label: 'Synced playback',
      detail: 'Playing through the official YouTube embed.',
    };
  }
  if (found) {
    return {
      supported: true,
      label: 'Synced media detected',
      detail: 'This page exposes HTML5 media, so the host can control playback.',
    };
  }
  return {
    supported: false,
    label: 'Sync unavailable',
    detail:
      'This site does not expose playable HTML5 media (it may block embedding, use DRM or load video in a cross-origin frame). You can still browse and chat, or open it externally.',
  };
}
