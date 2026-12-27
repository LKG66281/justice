import { Heart, ListMusic, Loader2, LogOut, Pause, Play, Radio, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePlayer } from '../context/PlayerContext';
import { useRooms } from '../context/RoomsContext';
import { formatDuration } from '../lib/format';
import { SafeImage } from './SafeImage';

export function MiniPlayer() {
  const { user } = useAuth();
  const {
    currentTrack,
    isPlaying,
    isBuffering,
    bufferedPercent,
    positionSec,
    durationSec,
    volume,
    isMuted,
    broadcastLock,
    likedIds,
    togglePlayPause,
    nextTrack,
    toggleLike,
    toggleMute,
    setVolume,
    setFullPlayerOpen,
    setPlayerPanel,
  } = usePlayer();
  const {
    activeRoomSession,
    activeGroupRoomDoc,
    activeLiveRoomDoc,
    leaveRoom,
    skipRoomNext,
  } = useRooms();

  if (!currentTrack) return null;

  const isSyncedRoom = Boolean(broadcastLock && activeRoomSession);
  const canSkipSyncedRoom = Boolean(
    user &&
      activeRoomSession?.kind === 'live' &&
      activeLiveRoomDoc?.hostId === user.uid
  );
  const roomName =
    activeRoomSession?.kind === 'group'
      ? activeGroupRoomDoc?.name ?? 'Music Room'
      : activeLiveRoomDoc?.title ?? 'Live Room';
  const roomQueueLen =
    activeRoomSession?.kind === 'group'
      ? activeGroupRoomDoc?.queue.length ?? 0
      : activeLiveRoomDoc?.queue.length ?? 0;

  const progress = currentTrack.isLive
    ? isPlaying
      ? 100
      : 0
    : durationSec > 0
    ? Math.min(100, (positionSec / durationSec) * 100)
    : 0;
  const liked = likedIds.includes(currentTrack.id);

  return (
    <div className="fixed bottom-[calc(3.5rem+env(safe-area-inset-bottom,0px))] left-0 right-0 z-[35] max-w-full overflow-hidden border-t border-white/[0.1] bg-[#121217] shadow-[0_-8px_24px_rgba(0,0,0,0.45)] md:bottom-0 md:left-60">
      {/* Dual-layer live fetching + playback progress bar */}
      <div
        className="relative h-[2px] w-full overflow-hidden bg-white/[0.08]"
        aria-label={`Fetched ${Math.round(bufferedPercent)}%`}
      >
        <div
          className={`absolute inset-y-0 left-0 bg-white/25 transition-[width] duration-300 ${
            isBuffering ? 'animate-pulse' : ''
          }`}
          style={{ width: `${Math.max(isBuffering ? 8 : 0, Math.min(100, bufferedPercent))}%` }}
        />
        <div
          className={`relative h-full transition-[width] duration-200 ${
            isSyncedRoom ? 'bg-emerald-400' : 'bg-[var(--accent-color)]'
          } ${currentTrack.isLive && isPlaying ? 'opacity-80' : ''}`}
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="flex h-14 min-w-0 max-w-full items-center justify-between gap-1.5 px-2.5 sm:gap-3 sm:px-5 md:h-16">
        {/* Track summary opens full-screen player */}
        <button
          type="button"
          onClick={() => {
            setPlayerPanel('now');
            setFullPlayerOpen(true);
          }}
          className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 text-left sm:gap-3"
          aria-label="Open full-screen player"
        >
          <SafeImage
            src={currentTrack.artworkUrl}
            alt={currentTrack.title}
            accentColor={currentTrack.accentColor}
            className="h-9 w-9 shrink-0 rounded-lg border border-white/[0.08] md:h-10 md:w-10"
          />
          <div className="min-w-0 flex-1 overflow-hidden">
            <p className="truncate text-sm font-medium text-[#F4F1F2]">{currentTrack.title}</p>
            <p className="truncate text-xs text-[#A1A1AA]">
              {isBuffering && !currentTrack.isDemoSynth ? (
                <span className="text-[#E34855]">
                  Buffering… {bufferedPercent > 0 ? `${bufferedPercent}% fetched` : ''}
                </span>
              ) : isSyncedRoom ? (
                <>
                  {currentTrack.artist} · <span className="text-emerald-300">Live Sync · {roomName}</span>
                </>
              ) : (
                <>
                  {currentTrack.artist}
                  {currentTrack.isLive ? ' · Live' : ''}
                </>
              )}
            </p>
          </div>
        </button>

        {/* Unified playback controls */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={() => {
              setPlayerPanel('queue');
              setFullPlayerOpen(true);
            }}
            aria-label="Open playback queue"
            title="Queue"
            className="flex h-11 w-9 items-center justify-center rounded-lg text-[#A1A1AA] transition-colors hover:bg-[#19191F] hover:text-[#F4F1F2] sm:w-10 md:h-10"
          >
            <ListMusic className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => toggleLike(currentTrack)}
            aria-label={liked ? 'Remove from favourites' : 'Save to favourites'}
            className={`hidden h-10 w-10 items-center justify-center rounded-lg transition-colors sm:flex ${
              liked ? 'text-[#E34855]' : 'text-[#A1A1AA] hover:bg-[#19191F] hover:text-[#F4F1F2]'
            }`}
          >
            <Heart className={`h-4 w-4 ${liked ? 'fill-current' : ''}`} aria-hidden="true" />
          </button>

          {isSyncedRoom && (
            <span className="hidden items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-300 sm:inline-flex">
              <Radio className="h-3 w-3 text-emerald-400" aria-hidden="true" />
              LIVE
            </span>
          )}

          <span
            className={`hidden font-mono text-xs tabular-nums lg:inline ${
              currentTrack.isLive ? 'font-medium text-[#E34855]' : 'text-[#A1A1AA]'
            }`}
          >
            {currentTrack.isLive
              ? 'LIVE'
              : `${formatDuration(positionSec)} / ${formatDuration(durationSec)}`}
          </span>

          {isSyncedRoom ? (
            <button
              type="button"
              onClick={() => leaveRoom()}
              aria-label="Leave synced room"
              title="Leave listening room"
              className="flex h-10 items-center gap-1 rounded-full border border-white/[0.12] bg-[#19191F] px-2.5 text-xs font-semibold text-[#F4F1F2] transition-colors hover:border-[#E34855]/50 hover:text-[#E34855] sm:h-11 sm:gap-1.5 sm:px-3 md:h-10"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0 text-[#E34855]" aria-hidden="true" />
              <span>Leave</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={togglePlayPause}
              aria-label={isBuffering ? 'Buffering' : isPlaying ? 'Pause' : 'Play'}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[#E34855] text-[#09090C] transition-colors hover:bg-[#E34855]/90 sm:h-11 sm:w-11 md:h-10 md:w-10"
            >
              {isBuffering && isPlaying ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : isPlaying ? (
                <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
              ) : (
                <Play className="ml-0.5 h-4 w-4 fill-current" aria-hidden="true" />
              )}
            </button>
          )}

          {(!isSyncedRoom || canSkipSyncedRoom) && (
            <button
              type="button"
              onClick={() => {
                if (isSyncedRoom && activeRoomSession) {
                  skipRoomNext(activeRoomSession).catch(() => undefined);
                } else {
                  nextTrack();
                }
              }}
              disabled={isSyncedRoom && (roomQueueLen === 0 && !currentTrack)}
              aria-label={isSyncedRoom ? 'Next song in room' : 'Next track'}
              title={isSyncedRoom ? 'Skip to next song in room' : 'Next track'}
              className="flex h-11 w-9 items-center justify-center rounded-lg text-[#F4F1F2] transition-colors hover:bg-[#19191F] disabled:opacity-40 sm:w-11 md:h-10 md:w-10"
            >
              <SkipForward className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <div className="ml-2 hidden items-center gap-2 lg:flex">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? 'Unmute' : 'Mute'}
              className="flex h-10 w-10 items-center justify-center rounded-lg text-[#A1A1AA] transition-colors hover:bg-[#19191F] hover:text-[#F4F1F2]"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={isMuted ? 0 : volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              aria-label="Volume"
              className="sona-slider w-20"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
