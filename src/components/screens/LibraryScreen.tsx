import { ChevronDown, ChevronUp, Heart, Play, Plus, Shuffle, Trash2, Upload, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { usePlayer } from '../../context/PlayerContext';
import { formatDuration, formatRelativeTime } from '../../lib/format';
import type { Track } from '../../types/music';
import { SafeImage } from '../SafeImage';

type LibraryTab = 'playlists' | 'favourites' | 'local' | 'history';

export function LibraryScreen() {
  const {
    isCloudSynced,
    playlists,
    likedIds,
    recentEvents,
    demoTracks,
    trackCache,
    focusedPlaylistId,
    setFocusedPlaylistId,
    createPlaylist,
    deletePlaylist,
    removeTrackFromPlaylist,
    reorderPlaylistTracks,
    playTrack,
    toggleLike,
    removeLikedById,
    rememberTrack,
    clearListeningEvents,
    setActiveScreen,
  } = usePlayer();

  const [tab, setTab] = useState<LibraryTab>('playlists');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [expandedPlaylistId, setExpandedPlaylistId] = useState<string | null>(null);
  const [localFiles, setLocalFiles] = useState<Track[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!focusedPlaylistId) return;
    setTab('playlists');
    setExpandedPlaylistId(focusedPlaylistId);
    setFocusedPlaylistId(null);
  }, [focusedPlaylistId, setFocusedPlaylistId]);

  const demoMap = new Map(demoTracks.map((t) => [t.id, t]));
  const localMap = new Map(localFiles.map((t) => [t.id, t]));
  const resolveTrack = (id: string) => localMap.get(id) ?? trackCache[id] ?? demoMap.get(id);

  const likedTracks = likedIds
    .map((id) => resolveTrack(id))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  const unresolvedLikedIds = likedIds.filter((id) => !resolveTrack(id));

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    createPlaylist(title, description, 'user');
    setTitle('');
    setDescription('');
  };

  const handleImportFiles = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (files.length === 0) return;

    const imported: Track[] = files.map((file, idx) => {
      const url = URL.createObjectURL(file);
      const cleanName = file.name.replace(/\.[^/.]+$/, '');
      const track: Track = {
        id: `local_${Date.now()}_${idx}`,
        providerId: 'local_file',
        providerTrackId: file.name,
        title: cleanName,
        artist: 'Local Audio File',
        album: 'Imported on this device',
        durationSec: 180,
        availability: 'full',
        streamUrl: url,
        licenseInfo: 'User-supplied local file (played privately in browser, never uploaded)',
        accentColor: '#c97b4a',
        isDemoSynth: false,
      };
      rememberTrack(track);
      return track;
    });

    setLocalFiles((prev) => [...imported, ...prev]);
    setTab('local');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-zinc-50">Library</h1>
          <p className="mt-1 text-sm text-zinc-400">
            {isCloudSynced
              ? 'Your playlists, favourites, and listening history synced to your account.'
              : 'Saved locally on this device. Sign in on Profile to sync across devices.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            multiple
            onChange={handleImportFiles}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.08] px-3.5 py-2 text-xs font-medium text-zinc-100 transition-colors hover:bg-white/[0.14] whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Import Audio Files
          </button>
          {!isCloudSynced && (
            <button
              type="button"
              onClick={() => setActiveScreen('profile')}
              className="rounded-lg border border-white/15 bg-white/[0.05] px-3.5 py-2 text-xs font-medium text-zinc-100 transition-colors hover:bg-white/[0.1] whitespace-nowrap"
            >
              Sign in to sync
            </button>
          )}
        </div>
      </div>

      {/* Segmented tabs */}
      <div className="flex w-fit flex-wrap items-center gap-1 rounded-xl bg-white/[0.05] p-1">
        {(
          [
            { id: 'playlists', label: `Playlists (${playlists.length})` },
            { id: 'favourites', label: `Favourites (${likedTracks.length})` },
            { id: 'local', label: `Local Files (${localFiles.length})` },
            { id: 'history', label: `History (${recentEvents.length})` },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-lg px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === item.id ? 'bg-white/[0.14] text-white' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'playlists' && (
        <div className="space-y-6">
          <form onSubmit={handleCreate} className="grid gap-3 rounded-2xl border border-white/[0.08] bg-[#121216]/85 p-5 sm:grid-cols-[1fr_1.4fr_auto]">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Playlist title"
              className="h-11 rounded-xl border border-white/10 bg-black/30 px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500"
            />
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short description (optional)"
              className="h-11 rounded-xl border border-white/10 bg-black/30 px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500"
            />
            <button
              type="submit"
              disabled={!title.trim()}
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-[#e85d3f] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#d85033] disabled:opacity-50 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create
            </button>
          </form>

          {playlists.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/[0.12] px-6 py-12 text-center">
              <p className="text-sm font-medium text-zinc-300">No playlists yet</p>
              <p className="mt-1 text-xs text-zinc-500">
                Create one above, save an AI draft from Assistant, or add full-length tracks directly from Search.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {playlists.map((pl) => {
                const expanded = expandedPlaylistId === pl.id;
                const plTracks = pl.trackIds
                  .map((id) => resolveTrack(id))
                  .filter((t): t is NonNullable<typeof t> => Boolean(t));

                return (
                  <div key={pl.id} className="rounded-2xl border border-white/[0.08] bg-[#121216]/85 p-5">
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => setExpandedPlaylistId(expanded ? null : pl.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-2">
                          <h3 className="truncate text-base font-semibold text-zinc-100">{pl.title}</h3>
                          {expanded ? (
                            <ChevronUp className="h-4 w-4 shrink-0 text-zinc-400" />
                          ) : (
                            <ChevronDown className="h-4 w-4 shrink-0 text-zinc-400" />
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-zinc-500">
                          {pl.source === 'ai_draft' ? 'AI draft' : 'Custom playlist'} · {pl.trackIds.length} track
                          {pl.trackIds.length === 1 ? '' : 's'}
                        </p>
                        {pl.description && (
                          <p className="mt-2 text-sm leading-relaxed text-zinc-400">{pl.description}</p>
                        )}
                      </button>

                      <div className="flex items-center gap-1">
                        {pl.trackIds.length >= 2 && (
                          <button
                            type="button"
                            onClick={() => {
                              const shuffled = [...pl.trackIds];
                              for (let k = shuffled.length - 1; k > 0; k -= 1) {
                                const j = Math.floor(Math.random() * (k + 1));
                                [shuffled[k], shuffled[j]] = [shuffled[j], shuffled[k]];
                              }
                              reorderPlaylistTracks(pl.id, shuffled);
                            }}
                            aria-label={`Shuffle order of ${pl.title}`}
                            title="Shuffle playlist order"
                            className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-100"
                          >
                            <Shuffle className="h-4 w-4" />
                          </button>
                        )}
                        {plTracks.length > 0 && (
                          <button
                            type="button"
                            onClick={() => playTrack(plTracks[0], plTracks)}
                            aria-label={`Play playlist ${pl.title}`}
                            className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/[0.08] text-zinc-100 hover:bg-white/[0.15]"
                          >
                            <Play className="h-4 w-4 fill-current" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => deletePlaylist(pl.id)}
                          aria-label={`Delete playlist ${pl.title}`}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-white/[0.08] hover:text-zinc-200"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {expanded && (
                      <div className="mt-4 border-t border-white/[0.08] pt-3">
                        {plTracks.length === 0 ? (
                          <p className="py-3 text-xs text-zinc-500">
                            No playable tracks yet. Add songs from Search or Home.
                          </p>
                        ) : (
                          <div className="divide-y divide-white/[0.05]">
                            {plTracks.map((track, idx) => (
                              <div key={track.id} className="flex items-center justify-between gap-2 py-2.5">
                                <button
                                  type="button"
                                  onClick={() => playTrack(track, plTracks)}
                                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                                >
                                  <span className="w-5 shrink-0 text-right font-mono text-[11px] text-zinc-500 tabular-nums">
                                    {idx + 1}
                                  </span>
                                  <SafeImage
                                    src={track.artworkUrl}
                                    alt={track.title}
                                    accentColor={track.accentColor}
                                    className="h-9 w-9 shrink-0 rounded-md"
                                  />
                                  <div className="min-w-0">
                                    <p className="truncate text-sm text-zinc-100">{track.title}</p>
                                    <p className="truncate text-xs text-zinc-400">
                                      {track.artist} · Full length
                                    </p>
                                  </div>
                                </button>
                                <div className="flex items-center gap-0.5">
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => {
                                      const pos = pl.trackIds.indexOf(track.id);
                                      if (pos <= 0) return;
                                      const next = [...pl.trackIds];
                                      [next[pos - 1], next[pos]] = [next[pos], next[pos - 1]];
                                      reorderPlaylistTracks(pl.id, next);
                                    }}
                                    aria-label={`Move ${track.title} up`}
                                    className="flex h-7 w-7 items-center justify-center rounded-full text-zinc-500 hover:bg-white/[0.08] hover:text-zinc-200 disabled:opacity-25"
                                  >
                                    <ChevronUp className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === plTracks.length - 1}
                                    onClick={() => {
                                      const pos = pl.trackIds.indexOf(track.id);
                                      if (pos === -1 || pos >= pl.trackIds.length - 1) return;
                                      const next = [...pl.trackIds];
                                      [next[pos + 1], next[pos]] = [next[pos], next[pos + 1]];
                                      reorderPlaylistTracks(pl.id, next);
                                    }}
                                    aria-label={`Move ${track.title} down`}
                                    className="flex h-7 w-7 items-center justify-center rounded-full text-zinc-500 hover:bg-white/[0.08] hover:text-zinc-200 disabled:opacity-25"
                                  >
                                    <ChevronDown className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => removeTrackFromPlaylist(pl.id, track.id)}
                                    aria-label={`Remove ${track.title} from ${pl.title}`}
                                    className="flex h-7 w-7 items-center justify-center rounded-full text-zinc-500 hover:bg-white/[0.08] hover:text-zinc-200"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'favourites' && (
        <div className="space-y-4">
          {likedTracks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/[0.12] px-6 py-12 text-center">
              <p className="text-sm font-medium text-zinc-300">No saved favourites yet</p>
              <p className="mt-1 text-xs text-zinc-500">
                Heart any full-length song in Search, Home, Discover, or the player to save it here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06] rounded-2xl border border-white/[0.08] bg-[#121216]/80">
              {likedTracks.map((track) => (
                <div key={track.id} className="flex items-center justify-between gap-4 px-4 py-3">
                  <button
                    type="button"
                    onClick={() => playTrack(track, likedTracks)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <SafeImage src={track.artworkUrl} alt={track.title} accentColor={track.accentColor} className="h-10 w-10 shrink-0 rounded-lg" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-zinc-100">{track.title}</p>
                      <p className="truncate text-xs text-zinc-400">
                        {track.artist} · {formatDuration(track.durationSec)}
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => playTrack(track, likedTracks)}
                      aria-label={`Play ${track.title}`}
                      className="flex h-9 w-9 items-center justify-center rounded-full text-zinc-300 hover:bg-white/[0.08]"
                    >
                      <Play className="h-4 w-4 fill-current" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleLike(track)}
                      aria-label={`Remove ${track.title} from favourites`}
                      className="flex h-9 w-9 items-center justify-center rounded-full text-[#e85d3f] hover:bg-white/[0.08]"
                    >
                      <Heart className="h-4 w-4 fill-current" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {unresolvedLikedIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-xs text-zinc-400">
              <span>
                {unresolvedLikedIds.length} older saved favourite
                {unresolvedLikedIds.length === 1 ? '' : 's'} could not be loaded right now.
              </span>
              <button
                type="button"
                onClick={() => unresolvedLikedIds.forEach((id) => removeLikedById(id))}
                className="rounded-lg border border-white/12 bg-white/[0.06] px-3 py-1.5 font-medium text-zinc-200 transition-colors hover:bg-white/[0.12] whitespace-nowrap"
              >
                Clean up
              </button>
            </div>
          )}
        </div>
      )}

      {tab === 'local' && (
        <div className="space-y-4">
          <p className="text-xs text-zinc-400">
            Imported audio files play privately in your browser and clear when you reload.
          </p>
          {localFiles.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/[0.12] px-6 py-12 text-center">
              <p className="text-sm font-medium text-zinc-300">No local audio files imported</p>
              <p className="mt-1 text-xs text-zinc-500">
                Click <span className="text-zinc-300">Import Audio Files</span> above to play your own .mp3, .m4a, .wav, .flac, or .ogg tracks.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06] rounded-2xl border border-white/[0.08] bg-[#121216]/85">
              {localFiles.map((track) => (
                <div key={track.id} className="flex items-center justify-between gap-4 px-4 py-3">
                  <button
                    type="button"
                    onClick={() => playTrack(track, localFiles)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <SafeImage src={track.artworkUrl} alt={track.title} accentColor={track.accentColor} className="h-10 w-10 shrink-0 rounded-lg" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-zinc-100">{track.title}</p>
                      <p className="truncate text-xs text-zinc-400">Local audio file · Full length</p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => playTrack(track, localFiles)}
                    aria-label={`Play ${track.title}`}
                    className="flex h-9 w-9 items-center justify-center rounded-full text-zinc-200 hover:bg-white/[0.08]"
                  >
                    <Play className="h-4 w-4 fill-current" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'history' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-zinc-400">
              Lightweight listening events recorded without storing audio files.
            </p>
            {recentEvents.length > 0 && (
              <button
                type="button"
                onClick={clearListeningEvents}
                className="text-xs font-medium text-zinc-400 hover:text-zinc-100"
              >
                Clear history
              </button>
            )}
          </div>

          {recentEvents.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/[0.12] px-6 py-12 text-center">
              <p className="text-sm font-medium text-zinc-300">No listening events recorded yet</p>
              <p className="mt-1 text-xs text-zinc-500">
                Play, skip, like, or search to see real events logged here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06] rounded-2xl border border-white/[0.08] bg-[#121216]/80">
              {recentEvents.slice(0, 40).map((evt) => (
                <div key={evt.id} className="flex items-center justify-between gap-4 px-4 py-3 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-zinc-200">
                      {evt.eventType.replace(/_/g, ' ')}
                      {evt.query ? ` · “${evt.query}”` : ''}
                    </p>
                    <p className="truncate text-zinc-500">
                      {evt.providerId} · {evt.trackId}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-zinc-500 tabular-nums">
                    {formatRelativeTime(evt.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
