import { Heart, Loader2, Pause, Play, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { formatDuration } from '../lib/format';
import { SafeImage } from './SafeImage';

export function MiniPlayer() {
  const {
    currentTrack,
    isPlaying,
    isBuffering,
    bufferedPercent,
    positionSec,
    durationSec,
    volume,
    isMuted,
    likedIds,
    togglePlayPause,
    nextTrack,
    toggleLike,
    toggleMute,
    setVolume,
    setFullPlayerOpen,
  } = usePlayer();

  if (!currentTrack) return null;

  const progress = currentTrack.isLive
    ? isPlaying
      ? 100
      : 0
    : durationSec > 0
    ? Math.min(100, (positionSec / durationSec) * 100)
    : 0;
  const liked = likedIds.includes(currentTrack.id);

  return (
    <div className="fixed bottom-14 left-0 right-0 z-30 border-t border-white/[0.1] bg-[#101014]/95 backdrop-blur-xl md:bottom-0 md:left-60">
      {/* Dual-layer live fetching + playback progress bar */}
      <div
        className="relative h-[3px] w-full overflow-hidden bg-white/[0.08]"
        aria-label={`Fetched ${Math.round(bufferedPercent)}%`}
      >
        <div
          className={`absolute inset-y-0 left-0 bg-white/30 transition-[width] duration-300 ${
            isBuffering ? 'animate-pulse' : ''
          }`}
          style={{ width: `${Math.max(isBuffering ? 8 : 0, Math.min(100, bufferedPercent))}%` }}
        />
        <div
          className={`relative h-full bg-[#e85d3f] transition-[width] duration-200 ${
            currentTrack.isLive && isPlaying ? 'opacity-75' : ''
          }`}
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="flex h-14 items-center justify-between gap-3 px-3 sm:px-5 md:h-16">
        {/* Track summary opens full-screen player (Play/Pause button never opens popup) */}
        <button
          type="button"
          onClick={() => setFullPlayerOpen(true)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
          aria-label="Open full-screen player"
        >
          <SafeImage
            src={currentTrack.artworkUrl}
            alt={currentTrack.title}
            accentColor={currentTrack.accentColor}
            className="h-9 w-9 shrink-0 rounded-lg md:h-10 md:w-10"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-zinc-100">{currentTrack.title}</p>
            <p className="truncate text-xs text-zinc-400">
              {isBuffering && !currentTrack.isDemoSynth ? (
                <span className="text-[#f07d63]">
                  Buffering… {bufferedPercent > 0 ? `${bufferedPercent}% fetched` : ''}
                </span>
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
        <div className="flex items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={() => toggleLike(currentTrack)}
            aria-label={liked ? 'Remove from favourites' : 'Save to favourites'}
            className={`hidden h-10 w-10 items-center justify-center rounded-full transition-colors sm:flex ${
              liked ? 'text-[#e85d3f]' : 'text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100'
            }`}
          >
            <Heart className={`h-4 w-4 ${liked ? 'fill-current' : ''}`} />
          </button>

          <span
            className={`hidden font-mono text-xs tabular-nums lg:inline ${
              currentTrack.isLive ? 'font-semibold text-[#f07d63]' : 'text-zinc-500'
            }`}
          >
            {currentTrack.isLive
              ? 'LIVE'
              : `${formatDuration(positionSec)} / ${formatDuration(durationSec)}`}
          </span>

          <button
            type="button"
            onClick={togglePlayPause}
            aria-label={isBuffering ? 'Buffering' : isPlaying ? 'Pause' : 'Play'}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-zinc-100 text-zinc-950 transition-transform hover:scale-105 active:scale-95"
          >
            {isBuffering && isPlaying ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : isPlaying ? (
              <Pause className="h-4 w-4 fill-current" />
            ) : (
              <Play className="ml-0.5 h-4 w-4 fill-current" />
            )}
          </button>

          <button
            type="button"
            onClick={nextTrack}
            aria-label="Next track"
            className="flex h-10 w-10 items-center justify-center rounded-full text-zinc-300 transition-colors hover:bg-white/[0.06] hover:text-white"
          >
            <SkipForward className="h-4 w-4" />
          </button>

          <div className="ml-2 hidden items-center gap-2 lg:flex">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? 'Unmute' : 'Mute'}
              className="flex h-9 w-9 items-center justify-center rounded-full text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100"
            >
              {isMuted || volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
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
