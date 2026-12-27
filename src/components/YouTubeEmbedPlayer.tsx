import { ExternalLink, ListMusic, LogOut, Maximize2, Radio, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { usePlayer } from '../context/PlayerContext';
import { useRooms } from '../context/RoomsContext';

const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

/**
 * Single persistent official YouTube embedded player.
 * Mounted once at app-shell level ONLY while a YouTube track is active.
 * Never unmounts or hides the iframe when switching screens, expanding FullPlayer,
 * or opening Queue/Sound tabs.
 *
 * YouTube API & Embed Policy Compliance:
 * - Minimum visible viewport strictly >= 200x200px in every layout mode:
 *   - Expanded FullPlayer (Player tab): 300x200 (responsive max 300px, min 200x200)
 *   - Expanded FullPlayer (Queue / Sound tabs): 200x200 compact top dock above scrollable panel
 *   - Minimized dock: 200x200 pure unobstructed iframe below a separate 28px header bar
 */
export function PersistentYouTubeStage() {
  const {
    currentTrack,
    isFullPlayerOpen,
    playerPanel,
    playerError,
    broadcastLock,
    setFullPlayerOpen,
    setPlayerPanel,
    closeEmbedTrack,
    attachYouTubeIframe,
  } = usePlayer();
  const { activeRoomSession, leaveRoom } = useRooms();

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const videoId = currentTrack?.availability === 'embed_only' ? currentTrack.providerTrackId : null;

  useEffect(() => {
    if (!videoId || !VIDEO_ID_RE.test(videoId)) {
      attachYouTubeIframe(null);
      return;
    }
    attachYouTubeIframe(iframeRef.current);
    return () => {
      attachYouTubeIframe(null);
    };
  }, [videoId, attachYouTubeIframe]);

  if (!videoId || !VIDEO_ID_RE.test(videoId)) {
    return null;
  }

  const isSyncedBroadcast = Boolean(broadcastLock && activeRoomSession);
  const showExpandedNow = isFullPlayerOpen && playerPanel === 'now';
  const embedSrc = `https://www.youtube.com/embed/${videoId}?enablejsapi=1&autoplay=1&playsinline=1&rel=0&controls=1`;
  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;

  // Use flex-col-reverse when minimized so child[0] (the iframe wrapper) stays at DOM index 0 forever (never remounts!)
  const containerClass = showExpandedNow
    ? 'fixed left-1/2 top-[68px] z-[60] flex w-[min(calc(100vw-32px),300px)] min-w-[200px] -translate-x-1/2 flex-col overflow-hidden rounded-xl border border-white/[0.1] bg-[#09090C] shadow-2xl shadow-black/80 transition-all duration-200'
    : isFullPlayerOpen
    ? // Queue / Sound tab: strictly 200x200 compact top dock pinned below FullPlayer header so queue controls never overlap
      'fixed left-1/2 top-[68px] z-[60] flex w-[200px] -translate-x-1/2 flex-col overflow-hidden rounded-xl border border-white/[0.1] bg-[#09090C] shadow-2xl shadow-black/80 transition-all duration-200'
    : // Minimized across app: positioned cleanly above MiniPlayer + MobileBottomNav on mobile (left-3 avoids Robot/AI on right)
      'fixed bottom-[calc(3.5rem+3.75rem+env(safe-area-inset-bottom,0px)+8px)] left-3 z-40 flex w-[200px] flex-col-reverse overflow-hidden rounded-xl border border-white/[0.12] bg-[#121217] shadow-2xl shadow-black/85 transition-all duration-200 md:bottom-[76px] md:left-auto md:right-5';

  const iframeBoxClass = showExpandedNow
    ? 'relative h-[200px] w-full shrink-0 bg-[#09090C]'
    : 'relative h-[200px] w-[200px] shrink-0 bg-[#09090C]';

  return (
    <div className={containerClass}>
      {/* Child 0 (constant DOM position): strictly >= 200x200 unobstructed YouTube viewport */}
      <div className={iframeBoxClass}>
        {playerError ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[#121217] px-3 text-center">
            {currentTrack?.artworkUrl && (
              <img
                src={currentTrack.artworkUrl}
                alt={currentTrack.title}
                className="h-12 w-12 rounded-lg border border-white/[0.08] object-cover opacity-85"
              />
            )}
            <p className="line-clamp-3 text-[11px] leading-snug text-[#F4F1F2]">{playerError}</p>
            <a
              href={watchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg bg-[#E34855] px-2.5 py-1 text-[11px] font-semibold text-[#09090C] transition-colors hover:bg-[#E34855]/90"
            >
              Open on YouTube
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
        ) : (
          <iframe
            key={videoId}
            ref={iframeRef}
            src={embedSrc}
            title={currentTrack?.title ?? 'YouTube Music player'}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            onLoad={() => attachYouTubeIframe(iframeRef.current)}
            className={`h-full w-full border-0 bg-[#09090C] ${isSyncedBroadcast ? 'pointer-events-none' : ''}`}
          />
        )}

        {isSyncedBroadcast && !playerError && isFullPlayerOpen && (
          <div className="pointer-events-none absolute left-2 top-2 inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-[#09090C]/85 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
            <Radio className="h-2.5 w-2.5 text-emerald-400" aria-hidden="true" />
            LIVE SYNC
          </div>
        )}
      </div>

      {/* Minimized-only slim 28px top bar (rendered visually above iframe via flex-col-reverse, zero overlap on video) */}
      {!isFullPlayerOpen && (
        <div className="flex h-8 w-full shrink-0 items-center justify-between gap-1 border-b border-white/[0.08] bg-[#121217] px-2">
          <button
            type="button"
            onClick={() => {
              setPlayerPanel('now');
              setFullPlayerOpen(true);
            }}
            className="min-w-0 flex-1 truncate text-left text-[11px] font-medium text-[#F4F1F2] hover:text-[#E34855]"
            title="Expand player"
          >
            {isSyncedBroadcast ? 'Live Sync · ' : ''}
            {currentTrack?.title ?? 'YouTube Music'}
          </button>

          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={() => {
                setPlayerPanel('queue');
                setFullPlayerOpen(true);
              }}
              aria-label="Open queue"
              title="Open queue"
              className="flex h-7 w-7 items-center justify-center rounded text-[#A1A1AA] transition-colors hover:bg-[#19191F] hover:text-[#F4F1F2]"
            >
              <ListMusic className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                setPlayerPanel('now');
                setFullPlayerOpen(true);
              }}
              aria-label="Expand music player"
              title="Expand player"
              className="flex h-7 w-7 items-center justify-center rounded text-[#A1A1AA] transition-colors hover:bg-[#19191F] hover:text-[#F4F1F2]"
            >
              <Maximize2 className="h-3 w-3" aria-hidden="true" />
            </button>
            {isSyncedBroadcast ? (
              <button
                type="button"
                onClick={() => leaveRoom()}
                aria-label="Leave synced room"
                title="Leave listening room"
                className="flex h-7 w-7 items-center justify-center rounded text-[#E34855] transition-colors hover:bg-[#19191F]"
              >
                <LogOut className="h-3 w-3" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={closeEmbedTrack}
                aria-label="Close video player"
                title="Stop and close video player"
                className="flex h-7 w-7 items-center justify-center rounded text-[#A1A1AA] transition-colors hover:bg-[#19191F] hover:text-[#E34855]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
