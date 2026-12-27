import { ExternalLink, LogOut, Maximize2, Radio, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { usePlayer } from '../context/PlayerContext';
import { useRooms } from '../context/RoomsContext';

const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

/**
 * Single persistent official YouTube embedded player.
 * Mounted once at app-shell level ONLY while a YouTube track is active.
 * Never unmounts when switching app pages, opening/closing FullPlayer, or switching to Queue/Sound,
 * so pause, resume, seeking, and queue reordering never restart playback.
 */
export function PersistentYouTubeStage() {
  const {
    currentTrack,
    isFullPlayerOpen,
    playerPanel,
    playerError,
    broadcastLock,
    setFullPlayerOpen,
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
  const showExpanded = isFullPlayerOpen && playerPanel === 'now';
  const embedSrc = `https://www.youtube.com/embed/${videoId}?enablejsapi=1&autoplay=1&playsinline=1&rel=0&controls=1`;
  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;

  const positionClass = showExpanded
    ? 'fixed left-1/2 top-[70px] z-[60] aspect-video w-[min(78vw,272px)] -translate-x-1/2 overflow-hidden rounded-xl border border-white/[0.08] bg-[#09090C] shadow-2xl shadow-black/80 transition-all duration-300'
    : isFullPlayerOpen
    ? // Queue / Sound tab inside FullPlayer: compact visible stream dock above the backdrop
      'fixed bottom-5 right-4 z-[60] aspect-video w-[184px] overflow-hidden rounded-xl border border-white/[0.12] bg-[#09090C] shadow-2xl shadow-black/80 transition-all duration-300 sm:bottom-6 sm:right-6 sm:w-[220px]'
    : // Minimized across the app: clean compact corner stream dock directly above the unified MiniPlayer bar
      'fixed bottom-[122px] right-3 z-40 aspect-video w-[184px] overflow-hidden rounded-xl border border-white/[0.12] bg-[#09090C] shadow-xl shadow-black/75 transition-all duration-300 md:bottom-[76px] md:right-5 md:w-[216px]';

  return (
    <div className={positionClass}>
      {playerError ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[#121217] px-4 text-center">
          {currentTrack?.artworkUrl && (
            <img
              src={currentTrack.artworkUrl}
              alt={currentTrack.title}
              className="h-10 w-10 rounded border border-white/[0.08] object-cover opacity-85"
            />
          )}
          <p className="line-clamp-2 text-[11px] leading-snug text-[#F4F1F2]">{playerError}</p>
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

      {isSyncedBroadcast && !playerError && (
        <div className="pointer-events-none absolute left-2 top-2 inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-[#09090C]/85 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
          <Radio className="h-2.5 w-2.5 text-emerald-400" aria-hidden="true" />
          LIVE SYNC
        </div>
      )}

      {/* Subtle corner actions when minimized so you can expand or close/leave cleanly without a heavy header bar */}
      {!showExpanded && (
        <div className="pointer-events-none absolute right-1.5 top-1.5 flex items-center gap-1 opacity-95">
          <button
            type="button"
            onClick={() => setFullPlayerOpen(true)}
            aria-label="Expand music player"
            className="pointer-events-auto flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.12] bg-[#09090C]/85 text-[#F4F1F2] transition-colors hover:bg-[#19191F]"
          >
            <Maximize2 className="h-3 w-3" aria-hidden="true" />
          </button>
          {isSyncedBroadcast ? (
            <button
              type="button"
              onClick={() => leaveRoom()}
              aria-label="Leave synced room"
              title="Leave listening room"
              className="pointer-events-auto flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.12] bg-[#09090C]/85 text-[#E34855] transition-colors hover:bg-[#19191F]"
            >
              <LogOut className="h-3 w-3" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={closeEmbedTrack}
              aria-label="Close music stream"
              className="pointer-events-auto flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.12] bg-[#09090C]/85 text-[#F4F1F2] transition-colors hover:bg-[#19191F]"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
