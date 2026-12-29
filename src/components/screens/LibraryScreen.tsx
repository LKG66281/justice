import { ChevronDown, ChevronUp, Heart, Play, Plus, Shuffle, Trash2, Upload, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { usePlayer } from '../../context/PlayerContext';
import { formatDuration, formatRelativeTime } from '../../lib/format';
import type { Track } from '../../types/music';
import { CatalogPlaylistsPanel } from '../CatalogPlaylistsPanel';
import { SafeImage } from '../SafeImage';

type LibraryTab = 'playlists' | 'catalog' | 'favourites' | 'local' | 'history';

export function LibraryScreen() {
  const {
    isCloudSynced,
    playlists,
    likedIds,
    localFiles,
    addLocalFiles,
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
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!focusedPlaylistId) return;
    setTab('playlists');
    setExpandedPlaylistId(focusedPlaylistId);
    setFocusedPlaylistId(null);
  }, [focusedPlaylistId, setFocusedPlaylistId]);

  const historyEvents = recentEvents.filter(
    (evt) => evt.eventType === 'search_performed' || evt.eventType === 'playlist_added'
  );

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
        accentColor: '#D99173',
        isDemoSynth: false,
      };
      rememberTrack(track);
      return track;
    });

    addLocalFiles(imported);
    setTab('local');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#EDE7EC]">Library</h1>
          <p className="mt-1 text-sm text-[#B5ACBE]">
            {isCloudSynced
              ? 'Your playlists, favourites, and activity synced to your account.'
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
            className="hud-btn inline-flex min-h-[40px] items-center gap-1.5 border-2 border-[#312B3E] bg-[#191620] px-3.5 py-2 font-display text-xs font-medium text-[#EDE7EC] transition-colors hover:border-[#E06C88]/60 hover:bg-[#221E2B] whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5 text-[#E8926A]" aria-hidden="true" />
            Import Audio Files
          </button>
          {!isCloudSynced && (
            <button
              type="button"
              onClick={() => setActiveScreen('profile')}
              className="hud-btn min-h-[40px] border-2 border-[#312B3E] bg-[#191620] px-3.5 py-2 font-display text-xs font-medium text-[#EDE7EC] transition-colors hover:border-[#E06C88] whitespace-nowrap"
            >
              Sign in to sync
            </button>
          )}
        </div>
      </div>

      {/* Segmented tabs */}
      <div className="hud-panel-sm flex w-fit flex-wrap items-center gap-1 border-2 border-[#312B3E] bg-[#191620] p-1">
        {(
          [
            { id: 'playlists', label: `Playlists (${playlists.length})` },
            { id: 'catalog', label: 'Shared Catalog' },
            { id: 'favourites', label: `Favourites (${likedTracks.length})` },
            { id: 'local', label: `Local Files (${localFiles.length})` },
            { id: 'history', label: `History (${historyEvents.length})` },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`hud-btn min-h-[36px] px-4 py-2 font-display text-xs font-medium transition-colors whitespace-nowrap ${
              tab === item.id ? 'bg-[#E06C88] text-[#121016]' : 'text-[#B5ACBE] hover:text-[#EDE7EC]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'playlists' && (
        <div className="space-y-6">
          <form onSubmit={handleCreate} className="hud-panel grid gap-3 p-5 sm:grid-cols-[1fr_1.4fr_auto]">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Playlist title"
              className="h-11 border-2 border-[#312B3E] bg-[#121016] px-3.5 text-sm text-[#EDE7EC] placeholder:text-[#8B8296] focus:border-[#E06C88] focus:outline-none"
            />
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short description (optional)"
              className="h-11 border-2 border-[#312B3E] bg-[#121016] px-3.5 text-sm text-[#EDE7EC] placeholder:text-[#8B8296] focus:border-[#E06C88] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!title.trim()}
              className="hud-btn inline-flex h-11 items-center justify-center gap-1.5 bg-[#E06C88] px-4 font-display text-xs font-semibold text-[#121016] transition-colors hover:bg-[#E8926A] disabled:opacity-50 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create
            </button>
          </form>

          {playlists.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#473F58]/75 bg-[#191620]/50 px-6 py-12 text-center">
              <p className="font-display text-sm font-medium text-[#EDE7EC]">No playlists yet</p>
              <p className="mt-1 text-xs text-[#B5ACBE]">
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
                  <div key={pl.id} className="rounded-xl border border-[#312B3E] bg-[#191620] p-5">
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => setExpandedPlaylistId(expanded ? null : pl.id)}
                        className="min-h-[44px] min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-2">
                          <h3 className="truncate font-display text-base font-semibold text-[#EDE7EC]">{pl.title}</h3>
                          {expanded ? (
                            <ChevronUp className="h-4 w-4 shrink-0 text-[#B5ACBE]" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-4 w-4 shrink-0 text-[#B5ACBE]" aria-hidden="true" />
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-[#B5ACBE] tabular-nums">
                          {pl.source === 'ai_draft' ? 'AI draft' : 'Custom playlist'} · {pl.trackIds.length} track
                          {pl.trackIds.length === 1 ? '' : 's'}
                        </p>
                        {pl.description && (
                          <p className="mt-2 text-sm leading-relaxed text-[#B5ACBE]">{pl.description}</p>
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
                            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#B5ACBE] transition-colors hover:bg-[#221E2B] hover:text-[#EDE7EC]"
                          >
                            <Shuffle className="h-4 w-4" aria-hidden="true" />
                          </button>
                        )}
                        {plTracks.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              playTrack(plTracks[0], plTracks, {
                                playlistId: pl.id,
                                playlistTitle: pl.title,
                              })
                            }
                            aria-label={`Play playlist ${pl.title}`}
                            className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--accent-color)] text-[#121016] transition-colors hover:opacity-90"
                          >
                            <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => deletePlaylist(pl.id)}
                          aria-label={`Delete playlist ${pl.title}`}
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#B5ACBE] transition-colors hover:bg-[#221E2B] hover:text-[var(--accent-color)]"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {expanded && (
                      <div className="mt-4 border-t border-[#312B3E] pt-3">
                        {plTracks.length === 0 ? (
                          <p className="py-3 text-xs text-[#B5ACBE]">
                            No playable tracks yet. Add songs from Search or Home.
                          </p>
                        ) : (
                          <div className="divide-y divide-[#312B3E]/70">
                            {plTracks.map((track, idx) => (
                              <div key={track.id} className="flex items-center justify-between gap-2 py-2.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    playTrack(track, plTracks, {
                                      playlistId: pl.id,
                                      playlistTitle: pl.title,
                                    })
                                  }
                                  className="flex min-h-[44px] min-w-0 flex-1 items-center gap-3 text-left"
                                >
                                  <span className="w-5 shrink-0 text-right font-mono text-[11px] text-[#B5ACBE] tabular-nums">
                                    {idx + 1}
                                  </span>
                                  <SafeImage
                                    src={track.artworkUrl}
                                    alt={track.title}
                                    accentColor={track.accentColor}
                                    className="h-9 w-9 shrink-0 rounded-md border border-[#312B3E]"
                                  />
                                  <div className="min-w-0">
                                    <p className="truncate text-sm text-[#EDE7EC]">{track.title}</p>
                                    <p className="truncate text-xs text-[#B5ACBE]">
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
                                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#B5ACBE] hover:bg-[#221E2B] hover:text-[#EDE7EC] disabled:opacity-25"
                                  >
                                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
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
                                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#B5ACBE] hover:bg-[#221E2B] hover:text-[#EDE7EC] disabled:opacity-25"
                                  >
                                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => removeTrackFromPlaylist(pl.id, track.id)}
                                    aria-label={`Remove ${track.title} from ${pl.title}`}
                                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#B5ACBE] hover:bg-[#221E2B] hover:text-[var(--accent-color)]"
                                  >
                                    <X className="h-3.5 w-3.5" aria-hidden="true" />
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

      {tab === 'catalog' && <CatalogPlaylistsPanel />}

      {tab === 'favourites' && (
        <div className="space-y-4">
          {likedTracks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#473F58]/75 bg-[#191620]/50 px-6 py-12 text-center">
              <p className="font-display text-sm font-medium text-[#EDE7EC]">No saved favourites yet</p>
              <p className="mt-1 text-xs text-[#B5ACBE]">
                Heart any full-length song in Search, Home, Discover, or the player to save it here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#312B3E]/70 overflow-hidden rounded-xl border border-[#312B3E] bg-[#191620]">
              {likedTracks.map((track) => (
                <div key={track.id} className="flex items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-[#221E2B]/50">
                  <button
                    type="button"
                    onClick={() => playTrack(track, likedTracks, { preserveQueue: true })}
                    className="flex min-h-[44px] min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <SafeImage src={track.artworkUrl} alt={track.title} accentColor={track.accentColor} className="h-10 w-10 shrink-0 rounded-lg border border-[#312B3E]" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[#EDE7EC]">{track.title}</p>
                      <p className="truncate text-xs text-[#B5ACBE]">
                        {track.artist} · {formatDuration(track.durationSec)}
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => playTrack(track, likedTracks, { preserveQueue: true })}
                      aria-label={`Play ${track.title}`}
                      className="flex h-10 w-10 items-center justify-center rounded-lg text-[#EDE7EC] hover:bg-[#221E2B]"
                    >
                      <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleLike(track)}
                      aria-label={`Remove ${track.title} from favourites`}
                      className="flex h-10 w-10 items-center justify-center rounded-lg text-[var(--accent-color)] hover:bg-[#221E2B]"
                    >
                      <Heart className="h-4 w-4 fill-current" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {unresolvedLikedIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E8926A]/25 bg-[#191620] px-4 py-3 text-xs text-[#B5ACBE]">
              <span>
                {unresolvedLikedIds.length} older saved favourite
                {unresolvedLikedIds.length === 1 ? '' : 's'} could not be loaded right now.
              </span>
              <button
                type="button"
                onClick={() => unresolvedLikedIds.forEach((id) => removeLikedById(id))}
                className="min-h-[38px] rounded-lg border border-[#312B3E] bg-[#221E2B] px-3 py-1.5 font-medium text-[#EDE7EC] transition-colors hover:border-[#E8926A]/45 whitespace-nowrap"
              >
                Clean up
              </button>
            </div>
          )}
        </div>
      )}

      {tab === 'local' && (
        <div className="space-y-4">
          <p className="text-xs text-[#B5ACBE]">
            Imported audio files play privately in your browser and clear when you reload.
          </p>
          {localFiles.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#473F58]/75 bg-[#191620]/50 px-6 py-12 text-center">
              <p className="font-display text-sm font-medium text-[#EDE7EC]">No local audio files imported</p>
              <p className="mt-1 text-xs text-[#B5ACBE]">
                Click <span className="text-[#EDE7EC]">Import Audio Files</span> above to play your own .mp3, .m4a, .wav, .flac, or .ogg tracks.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#312B3E]/70 overflow-hidden rounded-xl border border-[#312B3E] bg-[#191620]">
              {localFiles.map((track) => (
                <div key={track.id} className="flex items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-[#221E2B]/50">
                  <button
                    type="button"
                    onClick={() => playTrack(track, localFiles, { preserveQueue: true })}
                    className="flex min-h-[44px] min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <SafeImage src={track.artworkUrl} alt={track.title} accentColor={track.accentColor} className="h-10 w-10 shrink-0 rounded-lg border border-[#312B3E]" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[#EDE7EC]">{track.title}</p>
                      <p className="truncate text-xs text-[#B5ACBE]">Local audio file · Full length</p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => playTrack(track, localFiles, { preserveQueue: true })}
                    aria-label={`Play ${track.title}`}
                    className="flex h-10 w-10 items-center justify-center rounded-lg text-[#EDE7EC] hover:bg-[#221E2B]"
                  >
                    <Play className="h-4 w-4 fill-current" aria-hidden="true" />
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
            <p className="text-xs text-[#B5ACBE]">
              Recent searches and songs added to your playlists.
            </p>
            {historyEvents.length > 0 && (
              <button
                type="button"
                onClick={clearListeningEvents}
                className="min-h-[36px] text-xs font-medium text-[#B5ACBE] hover:text-[#EDE7EC]"
              >
                Clear history
              </button>
            )}
          </div>

          {historyEvents.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#473F58]/75 bg-[#191620]/50 px-6 py-12 text-center">
              <p className="font-display text-sm font-medium text-[#EDE7EC]">No saved history yet</p>
              <p className="mt-1 text-xs text-[#B5ACBE]">
                Search for songs or add tracks to a playlist to see your activity here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#312B3E]/70 overflow-hidden rounded-xl border border-[#312B3E] bg-[#191620]">
              {historyEvents.slice(0, 40).map((evt) => {
                const isSearch = evt.eventType === 'search_performed';
                const label = isSearch
                  ? `Searched: ${evt.query || evt.trackId.replace(/^search:/, '')}`
                  : `Added to ${evt.playlistTitle || 'Playlist'}: ${
                      evt.trackTitle || resolveTrack(evt.trackId)?.title || evt.artist || evt.trackId
                    }`;
                return (
                  <div key={evt.id} className="flex items-center justify-between gap-4 px-4 py-3 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[#EDE7EC]">{label}</p>
                      {!isSearch && evt.artist && (
                        <p className="truncate text-[#B5ACBE]">{evt.artist}</p>
                      )}
                    </div>
                    <span className="shrink-0 font-mono text-[#B5ACBE] tabular-nums">
                      {formatRelativeTime(evt.timestamp)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
