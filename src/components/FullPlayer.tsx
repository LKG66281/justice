import {
  ChevronDown,
  ChevronUp,
  Clock,
  GripVertical,
  Heart,
  ListMusic,
  ListPlus,
  Loader2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { usePlayer } from '../context/PlayerContext';
import { formatDuration } from '../lib/format';
import { EQ_PRESETS } from '../lib/mediaAssets';
import type { EqPresetId } from '../types/music';
import { AudioVisualizer } from './AudioVisualizer';
import { SafeImage } from './SafeImage';

export function FullPlayer() {
  const {
    isFullPlayerOpen,
    setFullPlayerOpen,
    playerPanel: panel,
    setPlayerPanel: setPanel,
    currentTrack,
    queue,
    isPlaying,
    isBuffering,
    bufferedPercent,
    positionSec,
    durationSec,
    volume,
    isMuted,
    shuffle,
    repeat,
    playbackRate,
    eq,
    sleepTimerSecLeft,
    likedIds,
    playlists,
    togglePlayPause,
    nextTrack,
    prevTrack,
    seek,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    setPlaybackRate,
    setEqPreset,
    updateEqBand,
    setSleepTimer,
    toggleLike,
    playTrack,
    removeFromQueue,
    reorderQueue,
    clearQueue,
    addTrackToPlaylist,
    createPlaylist,
  } = usePlayer();

  const [showPlaylistPicker, setShowPlaylistPicker] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const queueContainerRef = useRef<HTMLDivElement | null>(null);
  const draggingIndexRef = useRef<number | null>(null);

  if (!isFullPlayerOpen || !currentTrack) return null;

  const handleQueuePointerDown = (index: number, e: React.PointerEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    draggingIndexRef.current = index;
    setDraggingIndex(index);
  };

  const handleQueuePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const activeIdx = draggingIndexRef.current;
    const container = queueContainerRef.current;
    if (activeIdx === null || !container) return;

    const children = Array.from(container.children) as HTMLElement[];
    for (let i = 0; i < children.length; i++) {
      if (i === activeIdx) continue;
      const rect = children[i].getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      if ((i < activeIdx && e.clientY < midY) || (i > activeIdx && e.clientY > midY)) {
        reorderQueue(activeIdx, i);
        draggingIndexRef.current = i;
        setDraggingIndex(i);
        break;
      }
    }
  };

  const handleQueuePointerUp = (e: React.PointerEvent<HTMLElement>) => {
    if (draggingIndexRef.current !== null) {
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {
        // Already released
      }
    }
    draggingIndexRef.current = null;
    setDraggingIndex(null);
  };

  const liked = likedIds.includes(currentTrack.id);
  const speeds = [0.75, 1, 1.25, 1.5];
  const timerOptions: Array<number | null> = [null, 5, 15, 30, 60];

  const handleCreateAndAdd = () => {
    const title = newPlaylistName.trim();
    if (!title) return;
    const pl = createPlaylist(title, 'Created from player');
    addTrackToPlaylist(pl.id, currentTrack);
    setNewPlaylistName('');
    setShowPlaylistPicker(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-[#09090b]/98 backdrop-blur-2xl"
      role="dialog"
      aria-modal="true"
      aria-label="Full-screen audio player"
    >
      {/* Ambient artwork tint */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-25"
        style={{
          backgroundImage: `radial-gradient(circle at 50% 24%, ${currentTrack.accentColor ?? '#e85d3f'}, transparent 62%)`,
        }}
      />

      <div className="relative z-10 mx-auto flex min-h-full w-full max-w-5xl flex-col px-5 py-4 sm:px-8 sm:py-6">
        {/* Top controls */}
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setFullPlayerOpen(false)}
            aria-label="Close full-screen player"
            className="flex h-11 w-11 items-center justify-center rounded-full text-zinc-300 transition-colors hover:bg-white/[0.08] hover:text-white"
          >
            <ChevronDown className="h-6 w-6" />
          </button>

          <div className="flex items-center gap-1 rounded-xl bg-white/[0.06] p-1">
            {(
              [
                { id: 'now', label: 'Player' },
                { id: 'queue', label: `Queue (${queue.length})` },
                { id: 'audio', label: 'Sound' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPanel(tab.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  panel === tab.id ? 'bg-white/[0.14] text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowPlaylistPicker((prev) => !prev)}
            aria-label="Add to playlist"
            className="flex h-11 w-11 items-center justify-center rounded-full text-zinc-300 transition-colors hover:bg-white/[0.08] hover:text-white"
          >
            <ListPlus className="h-5 w-5" />
          </button>
        </div>

        {/* Add-to-playlist popover */}
        {showPlaylistPicker && (
          <div className="mx-auto mt-3 w-full max-w-md rounded-2xl border border-white/10 bg-[#141419] p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-100">Add to playlist</h3>
              <button
                type="button"
                onClick={() => setShowPlaylistPicker(false)}
                aria-label="Close playlist picker"
                className="rounded p-1 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 flex gap-2">
              <input
                type="text"
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
                placeholder="New playlist name"
                className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500"
              />
              <button
                type="button"
                onClick={handleCreateAndAdd}
                className="rounded-lg bg-[#e85d3f] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#d85033] whitespace-nowrap"
              >
                Create & Add
              </button>
            </div>
            {playlists.length > 0 && (
              <div className="mt-3 max-h-40 space-y-1 overflow-y-auto">
                {playlists.map((pl) => {
                  const alreadyIn = pl.trackIds.includes(currentTrack.id);
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => {
                        if (!alreadyIn) addTrackToPlaylist(pl.id, currentTrack);
                        setShowPlaylistPicker(false);
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm text-zinc-200 hover:bg-white/[0.06]"
                    >
                      <span className="truncate">{pl.title}</span>
                      <span className="text-xs text-zinc-500">{alreadyIn ? 'Added' : 'Add'}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Main view */}
        {panel === 'now' && (
          currentTrack.availability === 'embed_only' ? (
            <div className="flex flex-1 flex-col items-center justify-start gap-6 pb-8">
              {/* Reserves exact space aligned with the single persistent YouTube stage (zero remount) */}
              <div className="mt-2 aspect-video w-full max-w-[720px] rounded-2xl bg-transparent" aria-hidden="true" />

              <div className="w-full max-w-[720px] space-y-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs text-[#f07d63]">YouTube · Official embedded player</p>
                    <h2 className="mt-0.5 truncate font-display text-xl font-bold text-zinc-50 sm:text-2xl">
                      {currentTrack.title}
                    </h2>
                    <p className="mt-0.5 truncate text-sm text-zinc-400">{currentTrack.artist}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleLike(currentTrack)}
                    aria-label={liked ? 'Remove from favourites' : 'Save to favourites'}
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors ${
                      liked ? 'text-[#e85d3f]' : 'text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100'
                    }`}
                  >
                    <Heart className={`h-5 w-5 ${liked ? 'fill-current' : ''}`} />
                  </button>
                </div>

                {/* Live synced seek + fetching/buffer progress bar */}
                <div className="space-y-2">
                  <div className="relative flex h-5 items-center">
                    <div className="pointer-events-none relative h-1.5 w-full overflow-hidden rounded-full bg-white/[0.1]">
                      {/* Fetched / buffered bar */}
                      <div
                        className={`absolute inset-y-0 left-0 rounded-full bg-white/30 transition-[width] duration-300 ${
                          isBuffering ? 'animate-pulse' : ''
                        }`}
                        style={{ width: `${Math.max(isBuffering ? 6 : 0, Math.min(100, bufferedPercent))}%` }}
                      />
                      {/* Played bar */}
                      <div
                        className="absolute inset-y-0 left-0 rounded-full bg-[#e85d3f] transition-[width] duration-150"
                        style={{
                          width: `${durationSec > 0 ? Math.min(100, (positionSec / durationSec) * 100) : 0}%`,
                        }}
                      />
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, durationSec)}
                      step={0.5}
                      value={Math.min(positionSec, Math.max(1, durationSec))}
                      onChange={(e) => seek(Number(e.target.value))}
                      aria-label="Seek position"
                      className="sona-slider sona-slider-overlay absolute inset-0 w-full"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 font-mono text-xs text-zinc-400 tabular-nums">
                    <span>{formatDuration(positionSec)}</span>
                    <span
                      className={`inline-flex items-center gap-1.5 text-[11px] font-sans ${
                        isBuffering ? 'font-medium text-[#f07d63]' : 'text-zinc-500'
                      }`}
                    >
                      {isBuffering && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
                      {isBuffering
                        ? `Buffering… ${bufferedPercent}% fetched`
                        : bufferedPercent >= 99
                        ? 'Fetched 100%'
                        : bufferedPercent > 0
                        ? `Fetched ${bufferedPercent}%`
                        : 'Fetching…'}
                    </span>
                    <span>{formatDuration(durationSec)}</span>
                  </div>
                </div>

                {/* Real transport controls */}
                <div className="flex items-center justify-between gap-2 sm:justify-center sm:gap-6">
                  <button
                    type="button"
                    onClick={toggleShuffle}
                    aria-label="Toggle shuffle"
                    aria-pressed={shuffle}
                    className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
                      shuffle ? 'text-[#e85d3f]' : 'text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100'
                    }`}
                  >
                    <Shuffle className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={prevTrack}
                    aria-label="Previous track"
                    className="flex h-12 w-12 items-center justify-center rounded-full text-zinc-100 transition-colors hover:bg-white/[0.08]"
                  >
                    <SkipBack className="h-6 w-6 fill-current" />
                  </button>
                  <button
                    type="button"
                    onClick={togglePlayPause}
                    aria-label={isBuffering ? 'Buffering' : isPlaying ? 'Pause' : 'Play'}
                    className="flex h-14 w-14 items-center justify-center rounded-full bg-zinc-50 text-zinc-950 shadow-xl transition-transform hover:scale-105 active:scale-95"
                  >
                    {isBuffering && isPlaying ? (
                      <Loader2 className="h-6 w-6 animate-spin" />
                    ) : isPlaying ? (
                      <Pause className="h-6 w-6 fill-current" />
                    ) : (
                      <Play className="ml-0.5 h-6 w-6 fill-current" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={nextTrack}
                    aria-label="Next track"
                    className="flex h-12 w-12 items-center justify-center rounded-full text-zinc-100 transition-colors hover:bg-white/[0.08]"
                  >
                    <SkipForward className="h-6 w-6 fill-current" />
                  </button>
                  <button
                    type="button"
                    onClick={cycleRepeat}
                    aria-label={`Repeat mode: ${repeat}`}
                    className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
                      repeat !== 'off' ? 'text-[#e85d3f]' : 'text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100'
                    }`}
                  >
                    {repeat === 'one' ? <Repeat1 className="h-5 w-5" /> : <Repeat className="h-5 w-5" />}
                  </button>
                </div>

                {/* Volume row */}
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={isMuted ? 'Unmute' : 'Mute'}
                    className="flex h-10 w-10 items-center justify-center rounded-full text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100"
                  >
                    {isMuted || volume === 0 ? <VolumeX className="h-4.5 w-4.5" /> : <Volume2 className="h-4.5 w-4.5" />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => setVolume(Number(e.target.value))}
                    aria-label="Volume"
                    className="sona-slider flex-1"
                  />
                  <span className="w-10 text-right font-mono text-xs text-zinc-400 tabular-nums">
                    {Math.round((isMuted ? 0 : volume) * 100)}%
                  </span>
                </div>
              </div>
            </div>
          ) : (
          <div className="my-auto grid flex-1 items-center gap-8 py-6 lg:grid-cols-[1fr_1.05fr] lg:gap-12">
            <div className="mx-auto w-full max-w-sm">
              <SafeImage
                src={currentTrack.artworkUrl}
                alt={currentTrack.title}
                accentColor={currentTrack.accentColor}
                className="aspect-square w-full rounded-3xl shadow-2xl shadow-black/60"
              />
            </div>

            <div className="flex flex-col justify-center">
              <p className="text-xs text-zinc-400">
                {currentTrack.isDemoSynth
                  ? 'Ambient soundscape'
                  : currentTrack.providerId === 'local_file'
                  ? 'Local audio file'
                  : currentTrack.isLive
                  ? `Live radio · ${currentTrack.genre || 'Music'}`
                  : currentTrack.album || currentTrack.genre || 'Now playing'}
              </p>

              <div className="mt-2 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <h2 className="truncate font-display text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">
                    {currentTrack.title}
                  </h2>
                  <p className="mt-1 text-base text-zinc-400">{currentTrack.artist}</p>
                </div>
                <button
                  type="button"
                  onClick={() => toggleLike(currentTrack)}
                  aria-label={liked ? 'Remove from favourites' : 'Save to favourites'}
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors ${
                    liked ? 'text-[#e85d3f]' : 'text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100'
                  }`}
                >
                  <Heart className={`h-5 w-5 ${liked ? 'fill-current' : ''}`} />
                </button>
              </div>

              {/* Real AnalyserNode Visualizer (local Web Audio only) */}
              {currentTrack.isDemoSynth ? (
                <div className="mt-6 rounded-2xl border border-white/[0.06] bg-white/[0.02] px-4 py-3">
                  <AudioVisualizer className="h-14 w-full" bars={40} />
                </div>
              ) : currentTrack.isLive ? (
                <div className="mt-6 flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-xs text-zinc-300">
                  <span className="font-semibold text-[#f07d63]">LIVE BROADCAST</span>
                  <span className="text-zinc-400">
                    {currentTrack.bitrateKbps ? `${currentTrack.bitrateKbps} kbps · ` : ''}Continuous stream
                  </span>
                </div>
              ) : (
                <p className="mt-6 rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3 text-xs leading-relaxed text-zinc-400">
                  Playing full-length audio natively with seek, speed, queue, and sleep timer support.
                </p>
              )}

              {/* Seek + live fetching/buffer bar (disabled cleanly on live radio broadcasts) */}
              {currentTrack.isLive ? (
                <div className="mt-6 flex items-center justify-between font-mono text-xs text-zinc-500 tabular-nums">
                  <span>Elapsed: {formatDuration(positionSec)}</span>
                  <span>
                    {isBuffering ? 'Buffering stream…' : 'Live stream'}
                  </span>
                </div>
              ) : (
                <div className="mt-6 space-y-2">
                  <div className="relative flex h-5 items-center">
                    <div className="pointer-events-none relative h-1.5 w-full overflow-hidden rounded-full bg-white/[0.1]">
                      {/* Fetched / buffered bar */}
                      <div
                        className={`absolute inset-y-0 left-0 rounded-full bg-white/30 transition-[width] duration-300 ${
                          isBuffering ? 'animate-pulse' : ''
                        }`}
                        style={{ width: `${Math.max(isBuffering ? 6 : 0, Math.min(100, bufferedPercent))}%` }}
                      />
                      {/* Played bar */}
                      <div
                        className="absolute inset-y-0 left-0 rounded-full bg-[#e85d3f] transition-[width] duration-150"
                        style={{
                          width: `${durationSec > 0 ? Math.min(100, (positionSec / durationSec) * 100) : 0}%`,
                        }}
                      />
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, durationSec)}
                      step={0.5}
                      value={Math.min(positionSec, Math.max(1, durationSec))}
                      onChange={(e) => seek(Number(e.target.value))}
                      aria-label="Seek position"
                      className="sona-slider sona-slider-overlay absolute inset-0 w-full"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 font-mono text-xs text-zinc-400 tabular-nums">
                    <span>{formatDuration(positionSec)}</span>
                    {!currentTrack.isDemoSynth && (
                      <span
                        className={`inline-flex items-center gap-1.5 text-[11px] font-sans ${
                          isBuffering ? 'font-medium text-[#f07d63]' : 'text-zinc-500'
                        }`}
                      >
                        {isBuffering && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
                        {isBuffering
                          ? `Buffering… ${bufferedPercent}% fetched`
                          : bufferedPercent >= 99
                          ? 'Fetched 100%'
                          : bufferedPercent > 0
                          ? `Fetched ${bufferedPercent}%`
                          : 'Fetching…'}
                      </span>
                    )}
                    <span>{formatDuration(durationSec)}</span>
                  </div>
                </div>
              )}

              {/* Primary transport */}
              <div className="mt-5 flex items-center justify-between gap-2 sm:justify-center sm:gap-6">
                <button
                  type="button"
                  onClick={toggleShuffle}
                  aria-label="Toggle shuffle"
                  aria-pressed={shuffle}
                  className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
                    shuffle ? 'text-[#e85d3f]' : 'text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100'
                  }`}
                >
                  <Shuffle className="h-5 w-5" />
                </button>

                <button
                  type="button"
                  onClick={prevTrack}
                  aria-label="Previous track"
                  className="flex h-12 w-12 items-center justify-center rounded-full text-zinc-100 transition-colors hover:bg-white/[0.08]"
                >
                  <SkipBack className="h-6 w-6 fill-current" />
                </button>

                <button
                  type="button"
                  onClick={togglePlayPause}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  className="flex h-16 w-16 items-center justify-center rounded-full bg-zinc-50 text-zinc-950 shadow-xl transition-transform hover:scale-105 active:scale-95"
                >
                  {isPlaying ? (
                    <Pause className="h-7 w-7 fill-current" />
                  ) : (
                    <Play className="ml-0.5 h-7 w-7 fill-current" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={nextTrack}
                  aria-label="Next track"
                  className="flex h-12 w-12 items-center justify-center rounded-full text-zinc-100 transition-colors hover:bg-white/[0.08]"
                >
                  <SkipForward className="h-6 w-6 fill-current" />
                </button>

                <button
                  type="button"
                  onClick={cycleRepeat}
                  aria-label={`Repeat mode: ${repeat}`}
                  className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
                    repeat !== 'off' ? 'text-[#e85d3f]' : 'text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100'
                  }`}
                >
                  {repeat === 'one' ? <Repeat1 className="h-5 w-5" /> : <Repeat className="h-5 w-5" />}
                </button>
              </div>

              {/* Volume row */}
              <div className="mt-6 flex items-center gap-3">
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted ? 'Unmute' : 'Mute'}
                  className="flex h-10 w-10 items-center justify-center rounded-full text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100"
                >
                  {isMuted || volume === 0 ? <VolumeX className="h-4.5 w-4.5" /> : <Volume2 className="h-4.5 w-4.5" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => setVolume(Number(e.target.value))}
                  aria-label="Volume"
                  className="sona-slider flex-1"
                />
                <span className="w-10 text-right font-mono text-xs text-zinc-400 tabular-nums">
                  {Math.round((isMuted ? 0 : volume) * 100)}%
                </span>
              </div>

              {sleepTimerSecLeft !== null && (
                <p className="mt-4 flex items-center gap-2 text-xs text-zinc-400">
                  <Clock className="h-3.5 w-3.5 text-[#e85d3f]" aria-hidden="true" />
                  Sleep timer pauses playback in {formatDuration(sleepTimerSecLeft)}
                </p>
              )}
            </div>
          </div>
          )
        )}

        {panel === 'queue' && (
          <div className={`mx-auto mt-6 w-full max-w-2xl flex-1 ${currentTrack.availability === 'embed_only' ? 'pb-44' : 'pb-10'}`}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ListMusic className="h-4.5 w-4.5 text-[#e85d3f]" aria-hidden="true" />
                <h3 className="text-base font-semibold text-zinc-100">Playback Queue</h3>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-[11px] text-zinc-500">Hold & drag handle to reorder</span>
                {queue.length > 1 && (
                  <button
                    type="button"
                    onClick={clearQueue}
                    className="text-xs font-medium text-zinc-400 hover:text-zinc-100"
                  >
                    Clear upcoming
                  </button>
                )}
              </div>
            </div>

            {queue.length === 0 ? (
              <p className="py-12 text-center text-sm text-zinc-500">Your queue is empty.</p>
            ) : (
              <div
                ref={queueContainerRef}
                className="divide-y divide-white/[0.06] rounded-2xl border border-white/[0.08] bg-[#121216]/80"
              >
                {queue.map((track, idx) => {
                  const active = track.id === currentTrack.id;
                  const isDragging = draggingIndex === idx;
                  return (
                    <div
                      key={track.id}
                      className={`flex items-center gap-2 px-3 py-2.5 transition-colors sm:px-4 ${
                        isDragging ? 'relative z-10 rounded-xl bg-white/[0.1] ring-1 ring-[#e85d3f]/60' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onPointerDown={(e) => handleQueuePointerDown(idx, e)}
                        onPointerMove={handleQueuePointerMove}
                        onPointerUp={handleQueuePointerUp}
                        onPointerCancel={handleQueuePointerUp}
                        aria-label={`Drag to reorder ${track.title}`}
                        className="flex h-10 w-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-200 active:cursor-grabbing"
                      >
                        <GripVertical className="h-4 w-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => playTrack(track)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <SafeImage
                          src={track.artworkUrl}
                          alt={track.title}
                          accentColor={track.accentColor}
                          className="h-10 w-10 shrink-0 rounded-lg"
                        />
                        <div className="min-w-0">
                          <p className={`truncate text-sm font-medium ${active ? 'text-[#f07d63]' : 'text-zinc-100'}`}>
                            {track.title}
                          </p>
                          <p className="truncate text-xs text-zinc-400">
                            {track.artist} · {track.isLive ? 'LIVE' : formatDuration(track.durationSec)}
                          </p>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => reorderQueue(idx, idx - 1)}
                          aria-label={`Move ${track.title} up`}
                          className="flex h-8 w-7 items-center justify-center rounded-md text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-200 disabled:opacity-25"
                        >
                          <ChevronUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === queue.length - 1}
                          onClick={() => reorderQueue(idx, idx + 1)}
                          aria-label={`Move ${track.title} down`}
                          className="flex h-8 w-7 items-center justify-center rounded-md text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-200 disabled:opacity-25"
                        >
                          <ChevronDown className="h-3.5 w-3.5" />
                        </button>
                        {!active && (
                          <button
                            type="button"
                            onClick={() => removeFromQueue(track.id)}
                            aria-label={`Remove ${track.title} from queue`}
                            className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-500 hover:bg-white/[0.08] hover:text-zinc-200"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {panel === 'audio' && (
          <div className="mx-auto mt-6 w-full max-w-2xl flex-1 space-y-8 pb-8">
            <div className="rounded-2xl border border-white/[0.08] bg-[#121216]/80 p-5 sm:p-6">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4.5 w-4.5 text-[#e85d3f]" aria-hidden="true" />
                <h3 className="text-base font-semibold text-zinc-100">3-Band Web Audio Equalizer</h3>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                {currentTrack.isDemoSynth
                  ? 'Active live via Web Audio BiquadFilterNode on local calibration signals.'
                  : 'Remote audio streams play natively for reliable seeking and full-length playback, so direct Web Audio EQ applies to local Web Audio signals. Volume, playback speed, and sleep timer work on all tracks.'}
              </p>

              <div className="mt-4 flex flex-wrap gap-2">
                {(Object.keys(EQ_PRESETS) as EqPresetId[]).map((presetId) => (
                  <button
                    key={presetId}
                    type="button"
                    onClick={() => setEqPreset(presetId)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      eq.preset === presetId
                        ? 'bg-[#e85d3f] text-white'
                        : 'bg-white/[0.06] text-zinc-300 hover:bg-white/[0.1]'
                    }`}
                  >
                    {EQ_PRESETS[presetId].label}
                  </button>
                ))}
              </div>

              <div className="mt-6 space-y-5">
                {(
                  [
                    { key: 'bassDb', label: 'Bass (180 Hz)' },
                    { key: 'midDb', label: 'Mid (1.1 kHz)' },
                    { key: 'trebleDb', label: 'Treble (3.8 kHz)' },
                  ] as const
                ).map((band) => (
                  <div key={band.key} className="space-y-2">
                    <div className="flex justify-between text-xs">
                      <span className="text-zinc-300">{band.label}</span>
                      <span className="font-mono text-zinc-400 tabular-nums">
                        {eq[band.key] > 0 ? `+${eq[band.key]}` : eq[band.key]} dB
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={1}
                      value={eq[band.key]}
                      onChange={(e) => updateEqBand(band.key, Number(e.target.value))}
                      aria-label={band.label}
                      className="sona-slider w-full"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-white/[0.08] bg-[#121216]/80 p-5">
                <h4 className="text-sm font-semibold text-zinc-100">Playback Speed</h4>
                <div className="mt-3 flex flex-wrap gap-2">
                  {speeds.map((speed) => (
                    <button
                      key={speed}
                      type="button"
                      onClick={() => setPlaybackRate(speed)}
                      className={`rounded-lg px-3 py-1.5 font-mono text-xs tabular-nums transition-colors ${
                        playbackRate === speed
                          ? 'bg-zinc-100 text-zinc-950'
                          : 'bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]'
                      }`}
                    >
                      {speed}×
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-white/[0.08] bg-[#121216]/80 p-5">
                <h4 className="text-sm font-semibold text-zinc-100">Sleep Timer</h4>
                <div className="mt-3 flex flex-wrap gap-2">
                  {timerOptions.map((mins) => {
                    const active = mins === null ? sleepTimerSecLeft === null : false;
                    return (
                      <button
                        key={mins ?? 'off'}
                        type="button"
                        onClick={() => setSleepTimer(mins)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                          active
                            ? 'bg-zinc-100 text-zinc-950'
                            : 'bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]'
                        }`}
                      >
                        {mins === null ? 'Off' : `${mins}m`}
                      </button>
                    );
                  })}
                </div>
                {sleepTimerSecLeft !== null && (
                  <p className="mt-3 font-mono text-xs text-[#f07d63] tabular-nums">
                    Remaining: {formatDuration(sleepTimerSecLeft)}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
