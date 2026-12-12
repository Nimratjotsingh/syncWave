import { escapeHtml } from '../../lib/html';

/**
 * Official YouTube IFrame Player API.
 *
 * We never download, proxy or extract streams. Playback happens inside
 * YouTube's own embedded player, which keeps ads, DRM and regional restrictions
 * intact and stays within the YouTube API Services Terms. No API key is needed
 * to embed; restrictions (age-gate, embedding disabled, live DRM) surface as
 * player errors which the UI turns into an "open in YouTube" action.
 */
/**
 * The WebView loads this page from an HTML string, which has no origin of its
 * own. YouTube rejects such players with error 153 (missing `HTTP Referer`), so
 * the WebView must load with this as its `baseUrl` and the player must be told
 * the same origin.
 */
export const YOUTUBE_WEBVIEW_ORIGIN = 'https://syncwave.app';

export interface EmbedOptions {
  videoId: string;
  start?: number;
  autoplay?: boolean;
  muted?: boolean;
  controls?: boolean;
  loop?: boolean;
  rate?: number;
  origin?: string;
}

export function buildYouTubeEmbedHtml(options: EmbedOptions): string {
  const {
    videoId,
    start = 0,
    autoplay = false,
    muted = true,
    controls = 0,
    loop = false,
    origin = YOUTUBE_WEBVIEW_ORIGIN,
  } = options;
  const id = escapeHtml(videoId);

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<meta name="referrer" content="strict-origin-when-cross-origin" />
<style>
  html,body{margin:0;padding:0;background:#000;height:100%;overflow:hidden;}
  #player{position:absolute;inset:0;width:100%;height:100%;}
  #fallback{position:absolute;inset:0;display:none;align-items:center;justify-content:center;
    color:#fff;font-family:-apple-system,system-ui,sans-serif;text-align:center;padding:24px;font-size:14px;line-height:1.5}
</style>
</head>
<body>
<div id="player"></div>
<div id="fallback">This video can't be played inside SyncWave.<br/>Open it in YouTube instead.</div>
<script>
(function () {
  var post = function (payload) {
    try { window.ReactNativeWebView.postMessage(JSON.stringify(payload)); } catch (e) {}
  };

  var tag = document.createElement('script');
  tag.src = 'https://www.youtube.com/iframe_api';
  tag.onerror = function () { showFallback('network'); };
  document.head.appendChild(tag);

  var player = null;
  var ready = false;
  var lastSent = 0;

  window.onYouTubeIframeAPIReady = function () {
    player = new YT.Player('player', {
      videoId: '${id}',
      playerVars: {
        autoplay: ${autoplay ? 1 : 0},
        controls: ${controls ? 1 : 0},
        rel: 0,
        playsinline: 1,
        modestbranding: 1,
        disablekb: 1,
        iv_load_policy: 3,
        fs: 0,
        start: ${Math.max(0, Math.floor(start))},
        mute: ${muted ? 1 : 0},
        origin: '${escapeHtml(origin)}',
        loop: ${loop ? 1 : 0}${loop ? ",\n        playlist: '" + id + "'" : ''}
      },
      events: {
        onReady: function (event) {
          ready = true;
          try {
            if (${muted ? 'true' : 'false'}) event.target.mute();
            if (${(options.rate ?? 1) !== 1 ? 'true' : 'false'}) event.target.setPlaybackRate(${options.rate ?? 1});
            if (${start > 0 ? 'true' : 'false'}) event.target.seekTo(${Math.max(0, start)}, true);
          } catch (e) {}
          post({ source: 'youtube', event: 'ready', duration: event.target.getDuration() });
          tick();
        },
        onStateChange: function (event) {
          post({
            source: 'youtube',
            event: 'state',
            state: event.data,
            position: safePosition(),
            duration: safeDuration(),
          });
        },
        // Still supported even though apps can no longer set a quality.
        onPlaybackQualityChange: function (event) {
          post({ source: 'youtube', event: 'quality', quality: event.data });
        },
        onError: function (event) {
          showFallback('player-error:' + event.data);
        }
      }
    });
  };

  function safePosition() { try { return player && ready ? player.getCurrentTime() : 0; } catch (e) { return 0; } }
  function safeDuration() { try { return player && ready ? player.getDuration() : 0; } catch (e) { return 0; } }

  function showFallback(reason) {
    var el = document.getElementById('fallback');
    if (el) el.style.display = 'flex';
    post({ source: 'youtube', event: 'error', reason: reason });
  }

  function tick() {
    if (ready) {
      var now = Date.now();
      if (now - lastSent > 1000) {
        lastSent = now;
        post({ source: 'youtube', event: 'time', position: safePosition(), duration: safeDuration() });
      }
    }
    requestAnimationFrame(tick);
  }

  // Commands from React Native (injectedJavaScript).
  window.__syncwaveCommand = function (cmd) {
    try {
      if (!player || !ready) return;
      if (cmd.type === 'play') player.playVideo();
      else if (cmd.type === 'pause') player.pauseVideo();
      else if (cmd.type === 'seek') player.seekTo(Math.max(0, cmd.position || 0), true);
      else if (cmd.type === 'rate') player.setPlaybackRate(cmd.rate || 1);
      else if (cmd.type === 'mute') cmd.muted ? player.mute() : player.unMute();
      else if (cmd.type === 'volume') player.setVolume(cmd.volume || 100);
      else if (cmd.type === 'reload') player.loadVideoById({ videoId: cmd.videoId, startSeconds: cmd.position || 0 });
    } catch (e) {}
  };
})();
</script>
</body>
</html>`;
}
