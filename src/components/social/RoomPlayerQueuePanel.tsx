import {
  ArrowDown,
  ArrowUp,
  Check,
  Headphones,
  ListMusic,
  Loader2,
  Lock,
  Music2,
  Pencil,
  Play,
  Plus,
  Radio,
  Search,
  SkipForward,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { sharedTrackToTrack } from '../../context/ChatContext';
import { usePlayer } from '../../context/PlayerContext';
import { type RoomTarget, useRooms } from '../../context/RoomsContext';
import { searchCatalogue } from '../../lib/api';
import { formatDuration } from '../../lib/format';
import type { Track } from '../../types/music';
import type { SharedTrackPayload } from '../../types/social';
import { SafeImage } from '../SafeImage';

interface RoomPlayerQueuePanelProps {
  target: RoomTarget;
  title: string;
  subtitle?: string;
  canRename?: boolean;
  onRename?: (nextName: string) => Promise<void>;
  canDelete?: boolean;
  onDelete?: () => Promise<void>;
  currentTrack: SharedTrackPayload | null;
  isPlaying: boolean;
  positionSec?: number;
  queue: SharedTrackPayload[];
  isJoined: boolean;
  canControl: boolean;
  canAddTracks?: boolean;
  canSkipOrControlQueue?: boolean;
  currentUserId?: string | null;
  activeListenerCount?: number;
  adminUsername?: string;
  onJoinOrLeave: () => Promise<void> | void;
  onBeforePlay?: () => Promise<void> | void;
}

export function RoomPlayerQueuePanel({
  target,
  title,
  subtitle,
  canRename,
  onRename,
  canDelete,
  onDelete,
  currentTrack,
  isPlaying,
  positionSec = 0,
  queue,
  isJoined,
  canControl,
  canAddTracks,
  canSkipOrControlQueue,
  currentUserId,
  activeListenerCount = 0,
  adminUsername,
  onJoinOrLeave,
  onBeforePlay,
}: RoomPlayerQueuePanelProps) {
  const { currentTrack: personalTrack } = usePlayer();
  const {
    playTrackInRoom,
    enqueueTrackInRoom,
    removeTrackFromRoomQueue,
    moveRoomQueueItem,
    clearRoomQueue,
    startRoomQueue,
    skipRoomNext,
  } = useRooms();

  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<Track[]>([]);
  const [searchEmpty, setSearchEmpty] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [recentlyQueuedIds, setRecentlyQueuedIds] = useState<Record<string, boolean>>({});
  const [queueBadgePulseKey, setQueueBadgePulseKey] = useState(0);

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(title);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const prevQueueLenRef = useRef(queue.length);
  const queuedTimersRef = useRef<Record<string, number>>({});

  useEffect(() => {
    if (queue.length > prevQueueLenRef.current) {
      setQueueBadgePulseKey((k) => k + 1);
    }
    prevQueueLenRef.current = queue.length;
  }, [queue.length]);

  useEffect(() => {
    const timers = queuedTimersRef.current;
    return () => {
      Object.values(timers).forEach((t) => window.clearTimeout(t));
    };
  }, []);

  const markTrackQueuedVisual = (trackId: string) => {
    if (queuedTimersRef.current[trackId]) {
      window.clearTimeout(queuedTimersRef.current[trackId]);
    }
    setRecentlyQueuedIds((prev) => ({ ...prev, [trackId]: true }));
    setQueueBadgePulseKey((k) => k + 1);
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(20);
      } catch {
        // Ignore haptic refusal
      }
    }
    queuedTimersRef.current[trackId] = window.setTimeout(() => {
      delete queuedTimersRef.current[trackId];
      setRecentlyQueuedIds((prev) => {
        if (!prev[trackId]) return prev;
        const next = { ...prev };
        delete next[trackId];
        return next;
      });
    }, 1500);
  };

  const effectiveCanAdd = canAddTracks ?? canControl;
  const effectiveCanManageQueue = canSkipOrControlQueue ?? canControl;
  const canStartIdleTrack = target.kind === 'group' ? effectiveCanAdd : effectiveCanManageQueue;
  const canOverwriteCurrent = target.kind === 'live' ? effectiveCanManageQueue : !currentTrack && effectiveCanAdd;

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q || searching) return;
    setSearching(true);
    setErrorText(null);
    setSearchEmpty(false);
    try {
      const { status, data } = await searchCatalogue<Track>(q, 'tracks', 8, {
        provider: 'all',
        reason: 'room_search',
      });
      if (status >= 400) throw new Error(data.error || 'Search failed.');
      const items = (data.items ?? []).filter(
        (t) => t.providerId !== 'local' && !t.streamUrl?.startsWith('blob:') && !t.isDemoSynth
      );
      setSearchResults(items);
      setSearchEmpty(items.length === 0);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Unable to search songs.');
    } finally {
      setSearching(false);
    }
  };

  const handlePlayTrack = async (track: Track) => {
    if (!canOverwriteCurrent || busyAction) return;
    setBusyAction(`play_${track.id}`);
    setErrorText(null);
    try {
      if (!isJoined) {
        await onJoinOrLeave();
      }
      await onBeforePlay?.();
      await playTrackInRoom(target, track);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Could not start track.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleQueueTrack = async (track: Track) => {
    if (!effectiveCanAdd || busyAction) return;
    setBusyAction(`queue_${track.id}`);
    setErrorText(null);
    try {
      await enqueueTrackInRoom(target, track);
      markTrackQueuedVisual(track.id);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Could not add song to queue.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onRename || !nameDraft.trim()) {
      setEditingName(false);
      return;
    }
    try {
      await onRename(nameDraft.trim());
      setEditingName(false);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Could not rename room.');
    }
  };

  const canSharePersonal = Boolean(
    personalTrack &&
      personalTrack.providerId !== 'local' &&
      !personalTrack.streamUrl?.startsWith('blob:') &&
      !personalTrack.isDemoSynth
  );

  const isEmptyPaused = Boolean(currentTrack && !isPlaying && activeListenerCount === 0);
  const personalQueuedJustNow = personalTrack ? Boolean(recentlyQueuedIds[personalTrack.id]) : false;

  return (
    <div className="min-w-0 max-w-full space-y-4 overflow-hidden">
      {/* Top Synced Song Bar */}
      <div className="min-w-0 max-w-full overflow-hidden rounded-2xl border border-white/[0.08] bg-[#09090C] p-3.5 sm:p-4">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2.5 border-b border-white/[0.08] pb-3 sm:gap-3">
          <div className="min-w-0 flex-1 overflow-hidden">
            {editingName ? (
              <form onSubmit={handleSaveName} className="flex items-center gap-2">
                <input
                  type="text"
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  maxLength={60}
                  autoFocus
                  className="h-9 w-full max-w-xs rounded-lg border border-[var(--accent-color)]/50 bg-[#121217] px-2.5 text-sm font-semibold text-[#F4F1F2] focus:outline-none"
                />
                <button
                  type="submit"
                  className="h-9 rounded-lg bg-[var(--accent-color)] px-3 text-xs font-semibold text-[#09090C]"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setEditingName(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] text-[#A1A1AA] hover:text-[#F4F1F2]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </form>
            ) : (
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span
                  className={`inline-flex h-2.5 w-2.5 shrink-0 rounded-full ${
                    isPlaying
                      ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.65)]'
                      : 'bg-[#71717A]'
                  }`}
                  aria-hidden="true"
                />
                <h3 className="truncate font-display text-base font-bold text-[#F4F1F2]">{title}</h3>
                {canRename && onRename && (
                  <button
                    type="button"
                    onClick={() => {
                      setNameDraft(title);
                      setEditingName(true);
                    }}
                    aria-label="Rename room"
                    className="flex h-7 w-7 items-center justify-center rounded-md text-[#71717A] hover:bg-[#19191F] hover:text-[#F4F1F2]"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                )}
                {isPlaying && (
                  <span className="rounded-md border border-emerald-500/30 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                    LIVE
                  </span>
                )}
                <span
                  className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                    activeListenerCount > 0
                      ? 'border-white/[0.1] bg-[#19191F] text-[#F4F1F2]'
                      : 'border-white/[0.06] bg-[#121217] text-[#71717A]'
                  }`}
                >
                  <Users className="h-2.5 w-2.5" aria-hidden="true" />
                  {activeListenerCount > 0 ? `${activeListenerCount} in room` : 'Empty'}
                </span>
              </div>
            )}
            {subtitle && <p className="mt-0.5 truncate text-xs text-[#A1A1AA]">{subtitle}</p>}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onJoinOrLeave()}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                isJoined
                  ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                  : 'bg-[var(--accent-color)] text-[#09090C] hover:opacity-90'
              }`}
            >
              <Headphones className="h-3.5 w-3.5" aria-hidden="true" />
              {isJoined ? 'Synced · Leave' : isEmptyPaused ? 'Resume Live' : 'Listen Live'}
            </button>

            {canDelete && onDelete && (
              !confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  aria-label="Delete live room"
                  title="End & delete room"
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.08] text-[#A1A1AA] hover:border-[var(--accent-color)]/45 hover:bg-[var(--accent-soft)]/25 hover:text-[#F4F1F2]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDelete(false);
                    onDelete();
                  }}
                  className="min-h-[36px] rounded-xl bg-[var(--accent-color)] px-3 py-1.5 text-xs font-semibold text-[#09090C]"
                >
                  End Room
                </button>
              )
            )}
          </div>
        </div>

        {/* Currently Playing Row */}
        <div className="mt-3 flex min-w-0 flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-3 overflow-hidden">
            {currentTrack?.artworkUrl ? (
              <SafeImage
                src={currentTrack.artworkUrl}
                alt={currentTrack.title}
                className="h-12 w-12 shrink-0 rounded-xl border border-white/[0.08]"
              />
            ) : (
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-[#19191F] text-[var(--accent-color)]">
                <Music2 className="h-5 w-5" />
              </div>
            )}
            <div className="min-w-0 flex-1 overflow-hidden">
              <p className="truncate text-sm font-semibold text-[#F4F1F2]">
                {currentTrack ? currentTrack.title : 'Nothing playing right now'}
              </p>
              <p className="truncate text-xs text-[#A1A1AA]">
                {currentTrack
                  ? `${currentTrack.artist} · ${currentTrack.providerId}${
                      isPlaying
                        ? ' · Synced continuous stream'
                        : isEmptyPaused
                        ? ` · Paused at ${formatDuration(positionSec)} (no listeners)`
                        : ' · Paused'
                    }`
                  : effectiveCanAdd
                  ? 'Search below or ask Justice to drop a track'
                  : adminUsername
                  ? `Waiting for room admin (@${adminUsername}) to add a song`
                  : 'Waiting for a song to start'}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {currentTrack && isPlaying ? (
              <span className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-300">
                <Radio className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                <span>Synced Live</span>
              </span>
            ) : canStartIdleTrack && (queue.length > 0 || Boolean(currentTrack)) ? (
              <button
                type="button"
                onClick={async () => {
                  try {
                    if (!isJoined) await onJoinOrLeave();
                    await onBeforePlay?.();
                    await startRoomQueue(target);
                  } catch (err) {
                    setErrorText(err instanceof Error ? err.message : 'Unable to start queue.');
                  }
                }}
                aria-label="Start room broadcast"
                className="flex h-10 items-center gap-1.5 rounded-xl bg-[var(--accent-color)] px-3.5 text-xs font-semibold text-[#09090C] transition-opacity hover:opacity-90"
              >
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>{currentTrack ? 'Resume Room' : 'Start Queue'}</span>
              </button>
            ) : null}

            {effectiveCanManageQueue && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    setErrorText(null);
                    await skipRoomNext(target);
                  } catch (err) {
                    setErrorText(err instanceof Error ? err.message : 'Could not skip track.');
                  }
                }}
                disabled={queue.length === 0 && !currentTrack}
                aria-label="Skip to next song in room"
                title="Next in room queue"
                className="flex h-10 items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#121217] px-3 text-xs font-medium text-[#F4F1F2] hover:border-[var(--accent-color)]/45 disabled:opacity-40"
              >
                <SkipForward className="h-3.5 w-3.5 text-[var(--accent-color)]" />
                <span className="hidden sm:inline">Next</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {errorText && (
        <p role="alert" className="text-xs text-[var(--accent-color)] break-words [overflow-wrap:anywhere]">
          {errorText}
        </p>
      )}

      {/* Search & Add Song to Room Queue */}
      {effectiveCanAdd ? (
        <div className="min-w-0 max-w-full space-y-3 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#121217] p-3.5 sm:p-4">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#F4F1F2]">
              {target.kind === 'group'
                ? 'Queue a song (adds to the end; members can remove queued songs)'
                : 'Add or play any song (Admin control)'}
            </span>
            {canSharePersonal && personalTrack && (
              <button
                type="button"
                onClick={() => handleQueueTrack(personalTrack)}
                disabled={Boolean(busyAction)}
                className={`inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-all duration-200 ${
                  personalQueuedJustNow
                    ? 'scale-105 border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                    : 'border-white/[0.08] bg-[#19191F] text-[#F4F1F2] hover:border-[var(--accent-color)]/45'
                }`}
              >
                {personalQueuedJustNow ? (
                  <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                ) : (
                  <Plus className="h-3 w-3 shrink-0 text-[var(--accent-color)]" />
                )}
                <span className="truncate">Queue &ldquo;{personalTrack.title.slice(0, 26)}&rdquo;</span>
              </button>
            )}
          </div>

          <form onSubmit={handleSearch} className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#71717A]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search song or artist to add to queue…"
                className="h-11 w-full rounded-xl border border-white/[0.08] bg-[#09090C] pl-9 pr-3 text-sm text-[#F4F1F2] placeholder:text-[#71717A] focus:border-[var(--accent-color)] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={searching || !searchQuery.trim()}
              className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-color)] px-4 text-xs font-semibold text-[#09090C] hover:opacity-90 disabled:opacity-50"
            >
              {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Find'}
            </button>
          </form>

          {searchEmpty && (
            <p className="text-xs text-[#A1A1AA]">No streamable results matched that search.</p>
          )}

          {searchResults.length > 0 && (
            <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
              <div className="flex items-center justify-between px-1">
                <span className="text-[11px] font-medium text-[#A1A1AA]">Search Results</span>
                <button
                  type="button"
                  onClick={() => setSearchResults([])}
                  className="text-[11px] text-[#71717A] hover:text-[#F4F1F2]"
                >
                  Clear
                </button>
              </div>
              {searchResults.map((tr) => {
                const justQueued = Boolean(recentlyQueuedIds[tr.id]);
                return (
                  <div
                    key={tr.id}
                    className="flex min-w-0 max-w-full items-center gap-2 overflow-hidden rounded-xl border border-white/[0.06] bg-[#09090C] p-2 sm:gap-2.5"
                  >
                    {tr.artworkUrl ? (
                      <SafeImage src={tr.artworkUrl} alt={tr.title} className="h-9 w-9 shrink-0 rounded-lg" />
                    ) : (
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#19191F] text-[var(--accent-color)]">
                        <Music2 className="h-4 w-4" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1 overflow-hidden">
                      <p className="truncate text-xs font-semibold text-[#F4F1F2]">{tr.title}</p>
                      <p className="truncate text-[11px] text-[#A1A1AA]">
                        {tr.artist} · {tr.providerId}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {canOverwriteCurrent && (
                        <button
                          type="button"
                          onClick={() => handlePlayTrack(tr)}
                          disabled={Boolean(busyAction)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/[0.08] bg-[#19191F] px-2 text-[11px] font-medium text-[#F4F1F2] hover:border-[var(--accent-color)]/50 sm:px-2.5"
                        >
                          <Play className="h-3 w-3 text-[var(--accent-color)]" />
                          <span className="hidden xs:inline sm:inline">Play</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleQueueTrack(tr)}
                        disabled={Boolean(busyAction)}
                        aria-label={justQueued ? `Added ${tr.title} to queue` : `Queue ${tr.title}`}
                        className={`inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition-all duration-200 sm:px-2.5 ${
                          justQueued
                            ? 'scale-105 bg-emerald-400 text-[#09090C]'
                            : 'bg-[var(--accent-color)] text-[#09090C] hover:opacity-90'
                        }`}
                      >
                        {justQueued ? <Check className="h-3.5 w-3.5 stroke-[2.5]" /> : <Plus className="h-3 w-3" />}
                        Queue
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : target.kind === 'live' ? (
        <div className="flex min-w-0 items-start gap-2.5 rounded-2xl border border-white/[0.08] bg-[#121217] px-4 py-3 text-xs text-[#A1A1AA]">
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-color)]" aria-hidden="true" />
          <p className="min-w-0 break-words leading-relaxed">
            Only room admin{' '}
            <span className="font-mono text-[#F4F1F2]">@{adminUsername || 'host'}</span> can add,
            skip, or remove songs here. Tune in to listen synced live and join the public chat below.
          </p>
        </div>
      ) : null}

      {/* Room Queue List */}
      <div className="min-w-0 max-w-full overflow-hidden rounded-2xl border border-white/[0.08] bg-[#121217] p-3.5 sm:p-4">
        <div className="mb-3 flex min-w-0 items-center justify-between gap-2">
          <div
            key={queueBadgePulseKey}
            className={`flex min-w-0 items-center gap-2 ${
              queueBadgePulseKey > 0 ? 'animate-queue-pop' : ''
            }`}
          >
            <ListMusic
              className="h-4 w-4 shrink-0 text-[var(--accent-color)]"
              aria-hidden="true"
            />
            <h4 className="truncate text-xs font-semibold text-[#F4F1F2]">
              Room Queue (
              <span
                className={`inline-block tabular-nums ${
                  queueBadgePulseKey > 0 ? 'text-[var(--accent-color)]' : ''
                }`}
              >
                {queue.length}
              </span>
              )
            </h4>
          </div>
          {effectiveCanManageQueue && queue.length > 0 && (
            <button
              type="button"
              onClick={async () => {
                try {
                  setErrorText(null);
                  await clearRoomQueue(target);
                } catch (err) {
                  setErrorText(err instanceof Error ? err.message : 'Could not clear queue.');
                }
              }}
              className="shrink-0 text-[11px] font-medium text-[#A1A1AA] hover:text-[var(--accent-color)]"
            >
              Clear queue
            </button>
          )}
        </div>

        {queue.length === 0 ? (
          <p className="py-3 text-xs text-[#A1A1AA]">
            {effectiveCanAdd
              ? 'Queue is empty. Search above or ask the Music Assistant to add tracks here.'
              : `Queue is empty. Waiting for room admin (@${adminUsername || 'host'}) to add more tracks.`}
          </p>
        ) : (
          <div className="max-h-52 space-y-1.5 overflow-x-hidden overflow-y-auto pr-1">
            {queue.map((item, idx) => {
              const canRemoveThisItem =
                effectiveCanManageQueue ||
                (target.kind === 'group' && Boolean(currentUserId));

              return (
                <div
                  key={`${item.id}_${idx}`}
                  className="flex w-full min-w-0 max-w-full items-center gap-1.5 overflow-hidden rounded-xl border border-white/[0.06] bg-[#09090C] px-2 py-2 sm:gap-2.5 sm:px-2.5"
                >
                  <span className="w-4 shrink-0 text-center font-mono text-[11px] text-[#71717A] tabular-nums sm:w-5">
                    {idx + 1}
                  </span>
                  {item.artworkUrl ? (
                    <SafeImage src={item.artworkUrl} alt={item.title} className="h-8 w-8 shrink-0 rounded-md" />
                  ) : (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#19191F] text-[var(--accent-color)]">
                      <Music2 className="h-3.5 w-3.5" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 overflow-hidden">
                    <p className="w-full truncate text-xs font-medium text-[#F4F1F2]">{item.title}</p>
                    <p className="w-full truncate text-[11px] text-[#A1A1AA]">
                      {item.artist}
                      {item.addedByUsername ? ` · added by @${item.addedByUsername}` : ''}
                    </p>
                  </div>

                  {(effectiveCanManageQueue || canRemoveThisItem) && (
                    <div className="flex shrink-0 items-center gap-0.5">
                      {effectiveCanManageQueue && (
                        <>
                          <button
                            type="button"
                            onClick={() => handlePlayTrack(sharedTrackToTrack(item))}
                            aria-label={`Play ${item.title} now`}
                            className="flex h-8 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--accent-color)] hover:bg-[#19191F] sm:w-8"
                          >
                            <Play className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveRoomQueueItem(target, idx, idx - 1)}
                            disabled={idx === 0}
                            aria-label="Move up"
                            className="flex h-8 w-7 shrink-0 items-center justify-center rounded-lg text-[#A1A1AA] hover:bg-[#19191F] disabled:opacity-30 sm:w-8"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveRoomQueueItem(target, idx, idx + 1)}
                            disabled={idx === queue.length - 1}
                            aria-label="Move down"
                            className="flex h-8 w-7 shrink-0 items-center justify-center rounded-lg text-[#A1A1AA] hover:bg-[#19191F] disabled:opacity-30 sm:w-8"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                      {canRemoveThisItem && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              setErrorText(null);
                              await removeTrackFromRoomQueue(target, idx);
                            } catch (err) {
                              setErrorText(err instanceof Error ? err.message : 'Could not remove song.');
                            }
                          }}
                          aria-label="Remove from queue"
                          className="flex h-8 w-7 shrink-0 items-center justify-center rounded-lg text-[#A1A1AA] hover:bg-[#19191F] hover:text-[var(--accent-color)] sm:w-8"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
