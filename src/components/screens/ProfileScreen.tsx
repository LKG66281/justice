import { AlertCircle, LogIn, LogOut, Mic, Plus, RotateCcw, Save, ShieldCheck, Trash2, User, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { usePlayer } from '../../context/PlayerContext';
import { buildPreferenceProfile } from '../../lib/recommendations';
import { getTopTasteCategories, TASTE_CATEGORIES } from '../../lib/tasteProfile';
import {
  DEFAULT_WAKE_LANG,
  DEFAULT_WAKE_WORDS,
  loadWakeWordConfig,
  MAX_WAKE_WORDS,
  sanitizeWakePhrase,
  saveWakeWordConfig,
  WAKE_LANGUAGE_OPTIONS,
  type WakeLanguageCode,
  type WakeWordConfig,
} from '../../lib/voiceAssistant';
import type { UserPrivacySettings } from '../../types/social';
import { SafeImage } from '../SafeImage';

const WAKE_SUGGESTIONS = ['bhai', 'hey bhai', 'suno', 'hey justice', 'hello'];

export function ProfileScreen() {
  const {
    user,
    authReady,
    authBusy,
    authError,
    clearAuthError,
    profile,
    preferences,
    signInWithGoogle,
    signOutUser,
    saveProfile,
    updatePreferences,
    deleteAccount,
  } = useAuth();
  const { recentEvents, tasteProfile, clearListeningEvents, resetTasteProfile } = usePlayer();

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [artistsText, setArtistsText] = useState('');
  const [interestsText, setInterestsText] = useState('');
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [wakeConfig, setWakeConfig] = useState<WakeWordConfig>(() => loadWakeWordConfig());
  const [newWakePhrase, setNewWakePhrase] = useState('');
  const [wakeHint, setWakeHint] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName);
      setUsername(profile.username);
      setBio(profile.bio);
      setArtistsText(profile.favoriteArtists.join(', '));
      setInterestsText(profile.musicInterests.join(', '));
    }
  }, [profile]);

  const prefProfile = useMemo(() => buildPreferenceProfile(recentEvents), [recentEvents]);
  const topTaste = useMemo(() => getTopTasteCategories(tasteProfile, 12), [tasteProfile]);
  const maxTasteScore = topTaste[0]?.score ?? 1;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveMessage(null);
    setSaveError(null);
    try {
      await saveProfile({
        displayName,
        username,
        bio,
        favoriteArtists: artistsText.split(','),
        musicInterests: interestsText.split(','),
      });
      setSaveMessage('Profile saved to Firestore.');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save profile.');
    }
  };

  const togglePrivacy = (key: keyof UserPrivacySettings) => {
    updatePreferences({ [key]: !preferences[key] }).catch(() => undefined);
  };

  const handleDeleteAccount = async () => {
    try {
      await deleteAccount();
      setConfirmDelete(false);
    } catch {
      // Error surfaced via authError
    }
  };

  const addWakePhrase = (raw: string) => {
    const clean = sanitizeWakePhrase(raw);
    if (clean.length < 2) {
      setWakeHint('Type at least 2 characters for a wake word.');
      return;
    }
    if (wakeConfig.words.includes(clean)) {
      setWakeHint(`"${clean}" is already active.`);
      return;
    }
    if (wakeConfig.words.length >= MAX_WAKE_WORDS) {
      setWakeHint(`Maximum ${MAX_WAKE_WORDS} wake words reached. Remove one first.`);
      return;
    }
    const next = saveWakeWordConfig({ ...wakeConfig, words: [...wakeConfig.words, clean] });
    setWakeConfig(next);
    setNewWakePhrase('');
    setWakeHint(`Added "${clean}" — active immediately.`);
  };

  const removeWakePhrase = (phrase: string) => {
    if (wakeConfig.words.length <= 1) {
      setWakeHint('Keep at least 1 wake word active.');
      return;
    }
    const next = saveWakeWordConfig({
      ...wakeConfig,
      words: wakeConfig.words.filter((w) => w !== phrase),
    });
    setWakeConfig(next);
    setWakeHint(`Removed "${phrase}".`);
  };

  const changeWakeLang = (lang: WakeLanguageCode) => {
    const next = saveWakeWordConfig({ ...wakeConfig, lang });
    setWakeConfig(next);
    setWakeHint(lang === 'en-IN' ? 'Switched to English + Hinglish.' : 'Switched to English (US).');
  };

  const resetWakeDefaults = () => {
    const next = saveWakeWordConfig({ words: [...DEFAULT_WAKE_WORDS], lang: DEFAULT_WAKE_LANG });
    setWakeConfig(next);
    setWakeHint('Reset wake words to defaults.');
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-zinc-50">Profile & Privacy</h1>
        <p className="mt-1 max-w-2xl text-sm text-zinc-400">
          Manage your Firebase account, unique username, privacy defaults, and evolving listening-preference profile.
        </p>
      </div>

      {authError && (
        <div className="flex items-start justify-between gap-3 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4.5 w-4.5 shrink-0" aria-hidden="true" />
            <p>{authError}</p>
          </div>
          <button
            type="button"
            onClick={clearAuthError}
            className="text-xs font-medium text-red-200 hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Authentication / Account Card */}
      {!authReady ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#121216]/85 p-6 text-sm text-zinc-400">
          Checking sign-in session…
        </div>
      ) : !user ? (
        <section className="flex flex-col gap-5 rounded-2xl border border-white/[0.08] bg-[#121216]/85 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <h2 className="text-base font-semibold text-zinc-100">Sign in to sync across devices</h2>
            <p className="max-w-xl text-sm leading-relaxed text-zinc-400">
              Sign in with Google to save your profile, unique username, privacy settings, playlists, favourites, and lightweight listening events to Cloud Firestore.
            </p>
          </div>
          <button
            type="button"
            onClick={signInWithGoogle}
            disabled={authBusy}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#e85d3f] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#d85033] disabled:opacity-50 whitespace-nowrap"
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            {authBusy ? 'Signing in…' : 'Continue with Google'}
          </button>
        </section>
      ) : (
        <section className="space-y-6 rounded-2xl border border-white/[0.08] bg-[#121216]/85 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
            <div className="flex items-center gap-4">
              {user.photoURL ? (
                <SafeImage
                  src={user.photoURL}
                  alt={profile?.displayName ?? 'Profile picture'}
                  className="h-14 w-14 rounded-full"
                />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-white/[0.08] text-zinc-300">
                  <User className="h-6 w-6" aria-hidden="true" />
                </div>
              )}
              <div>
                <h2 className="text-lg font-semibold text-zinc-50">{profile?.displayName ?? user.displayName}</h2>
                <p className="text-xs text-zinc-400">
                  @{profile?.username ?? 'setting_up'} · {user.email}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={signOutUser}
              disabled={authBusy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.05] px-3.5 py-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.1] whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign out
            </button>
          </div>

          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1.5">
                <span className="text-xs font-medium text-zinc-300">Display name</span>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={60}
                  className="h-11 w-full rounded-xl border border-white/10 bg-black/30 px-3.5 text-sm text-zinc-100"
                />
              </label>
              <label className="space-y-1.5">
                <span className="text-xs font-medium text-zinc-300">Unique username</span>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value.toLowerCase())}
                  maxLength={30}
                  className="h-11 w-full rounded-xl border border-white/10 bg-black/30 px-3.5 text-sm text-zinc-100 font-mono"
                />
              </label>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-zinc-300">Bio</span>
              <textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                rows={2}
                maxLength={240}
                placeholder="Share a short note about what you enjoy listening to…"
                className="w-full rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500"
              />
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1.5">
                <span className="text-xs font-medium text-zinc-300">Favorite artists (comma-separated)</span>
                <input
                  type="text"
                  value={artistsText}
                  onChange={(e) => setArtistsText(e.target.value)}
                  placeholder="Up to 10 artists"
                  className="h-11 w-full rounded-xl border border-white/10 bg-black/30 px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500"
                />
              </label>
              <label className="space-y-1.5">
                <span className="text-xs font-medium text-zinc-300">Music interests (comma-separated)</span>
                <input
                  type="text"
                  value={interestsText}
                  onChange={(e) => setInterestsText(e.target.value)}
                  placeholder="e.g. Hindi Indie, Ambient, Acoustic"
                  className="h-11 w-full rounded-xl border border-white/10 bg-black/30 px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="text-xs">
                {saveMessage && <span className="text-emerald-300">{saveMessage}</span>}
                {saveError && <span className="text-red-300">{saveError}</span>}
              </div>
              <button
                type="submit"
                disabled={authBusy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-100 px-4 py-2.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-white disabled:opacity-50 whitespace-nowrap"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                Save profile
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Privacy Controls */}
      <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#121216]/85 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4.5 w-4.5 text-[#e85d3f]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-zinc-100">Privacy controls</h2>
          </div>
          <span className="text-xs text-zinc-500">
            {user ? 'Synced to Firestore' : 'Local preview until signed in'}
          </span>
        </div>

        <div className="divide-y divide-white/[0.06]">
          {(
            [
              {
                key: 'shareActivity',
                label: 'Share live listening activity',
                hint: 'Off by default. Lets consented group members see your current track.',
              },
              {
                key: 'shareRecentlyPlayed',
                label: 'Show recently played on profile',
                hint: 'Off by default. Keeps your listening history private.',
              },
              {
                key: 'publicProfile',
                label: 'Make profile discoverable',
                hint: 'Off by default. Controls visibility of bio and public playlists.',
              },
              {
                key: 'showOnlineStatus',
                label: 'Show online status in groups',
                hint: 'Disable anytime to browse quietly.',
              },
              {
                key: 'allowGroupInvites',
                label: 'Allow group invitations',
                hint: 'Restrict unwanted group invitations.',
              },
            ] as const
          ).map((item) => (
            <div key={item.key} className="flex items-center justify-between gap-4 py-3.5">
              <div>
                <p className="text-sm font-medium text-zinc-100">{item.label}</p>
                <p className="text-xs text-zinc-400">{item.hint}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={preferences[item.key]}
                aria-label={item.label}
                onClick={() => togglePrivacy(item.key)}
                className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                  preferences[item.key] ? 'bg-[#e85d3f]' : 'bg-white/[0.15]'
                }`}
              >
                <span
                  className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-transform ${
                    preferences[item.key] ? 'left-[22px]' : 'left-0.5'
                  }`}
                />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* AI Personalization: Voice & Wake Words */}
      <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#121216]/85 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Mic className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[#e85d3f]" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-zinc-100">AI Personalization · Wake Words</h2>
              <p className="text-xs text-zinc-400">
                Set up to {MAX_WAKE_WORDS} custom voice phrases to summon Justice — works in English and Hinglish (like “bhai” or “suno”). Changes apply live without reloading.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-lg bg-white/[0.07] px-2.5 py-1 font-mono text-[11px] font-medium text-zinc-300 tabular-nums">
              {wakeConfig.words.length} / {MAX_WAKE_WORDS}
            </span>
            <button
              type="button"
              onClick={resetWakeDefaults}
              className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:bg-white/[0.1]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Reset
            </button>
          </div>
        </div>

        {/* Active wake words */}
        <div className="flex flex-wrap gap-2">
          {wakeConfig.words.map((phrase) => (
            <span
              key={phrase}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#e85d3f]/35 bg-[#e85d3f]/12 px-3 py-1.5 text-xs font-medium text-zinc-100"
            >
              <span>“{phrase}”</span>
              <button
                type="button"
                onClick={() => removeWakePhrase(phrase)}
                aria-label={`Remove wake word ${phrase}`}
                className="rounded-full p-0.5 text-zinc-300 transition-colors hover:bg-white/15 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>

        {/* Add wake word input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addWakePhrase(newWakePhrase);
          }}
          className="flex flex-col gap-2 sm:flex-row"
        >
          <input
            type="text"
            value={newWakePhrase}
            onChange={(e) => {
              setNewWakePhrase(e.target.value);
              if (wakeHint) setWakeHint(null);
            }}
            maxLength={32}
            disabled={wakeConfig.words.length >= MAX_WAKE_WORDS}
            placeholder={
              wakeConfig.words.length >= MAX_WAKE_WORDS
                ? `Limit of ${MAX_WAKE_WORDS} reached — remove one to add`
                : 'Add a wake word (e.g. bhai, hey bhai, suno)'
            }
            className="h-10 flex-1 rounded-xl border border-white/10 bg-black/30 px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={wakeConfig.words.length >= MAX_WAKE_WORDS || sanitizeWakePhrase(newWakePhrase).length < 2}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#e85d3f] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#d85033] disabled:opacity-45 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add phrase
          </button>
        </form>

        {/* Quick suggestions */}
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="text-zinc-500">Quick add:</span>
          {WAKE_SUGGESTIONS.filter((s) => !wakeConfig.words.includes(s)).map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              disabled={wakeConfig.words.length >= MAX_WAKE_WORDS}
              onClick={() => addWakePhrase(suggestion)}
              className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 font-medium text-zinc-300 transition-colors hover:border-[#e85d3f]/40 hover:bg-white/[0.08] hover:text-white disabled:opacity-40"
            >
              + {suggestion}
            </button>
          ))}
        </div>

        {/* Recognition language */}
        <div className="border-t border-white/[0.07] pt-4">
          <p className="mb-2 text-xs font-medium text-zinc-300">Voice recognition language</p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {WAKE_LANGUAGE_OPTIONS.map((opt) => {
              const active = wakeConfig.lang === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => changeWakeLang(opt.id)}
                  className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                    active
                      ? 'border-[#e85d3f]/60 bg-[#e85d3f]/12 text-zinc-50'
                      : 'border-white/[0.09] bg-black/20 text-zinc-300 hover:bg-white/[0.05]'
                  }`}
                >
                  <p className="text-xs font-semibold">{opt.label}</p>
                  <p className="mt-0.5 text-[11px] text-zinc-400">{opt.hint}</p>
                </button>
              );
            })}
          </div>
        </div>

        {wakeHint && <p className="text-xs text-emerald-300">{wakeHint}</p>}
      </section>

      {/* Compact Music Taste Variables */}
      <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#121216]/85 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">Your music taste</h2>
            <p className="text-xs text-zinc-400">
              Lightweight {TASTE_CATEGORIES.length}-category counters updated automatically as you listen, like, skip, or search
              {user ? ' (saved to your account).' : ' (saved locally on this device).'}
            </p>
          </div>
          <button
            type="button"
            onClick={resetTasteProfile}
            disabled={tasteProfile.totalSignals === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.1] disabled:opacity-40 whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Reset taste
          </button>
        </div>

        {topTaste.length === 0 ? (
          <p className="rounded-xl border border-dashed border-white/[0.1] px-4 py-6 text-center text-xs text-zinc-500">
            Play, like, or search for a few songs to build your compact taste profile across Romantic, Bollywood, Lo-Fi, Pop, Rock, Jazz, and more.
          </p>
        ) : (
          <div className="grid gap-3 border-t border-white/[0.07] pt-4 sm:grid-cols-2">
            {topTaste.map((item) => {
              const pct = Math.max(8, Math.round((item.score / maxTasteScore) * 100));
              return (
                <div key={item.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-zinc-200">{item.label}</span>
                    <span className="font-mono text-zinc-400 tabular-nums">{item.score}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className="h-full rounded-full bg-[#e85d3f] transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Real Recommendation Profile summary */}
      <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#121216]/85 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">Listening stats</h2>
            <p className="text-xs text-zinc-400">
              Computed strictly from your recorded listening events.
            </p>
          </div>
          <button
            type="button"
            onClick={clearListeningEvents}
            disabled={recentEvents.length === 0 && tasteProfile.totalSignals === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.1] disabled:opacity-40 whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Reset profile
          </button>
        </div>

        <div className="grid gap-4 border-t border-white/[0.07] pt-4 sm:grid-cols-3">
          <div>
            <p className="text-xs text-zinc-500">Recorded events</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-zinc-100 tabular-nums">
              {prefProfile.totalEvents}
            </p>
          </div>
          <div>
            <p className="text-xs text-zinc-500">Completion rate</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-zinc-100 tabular-nums">
              {Math.round(prefProfile.avgCompletionRate * 100)}%
            </p>
          </div>
          <div>
            <p className="text-xs text-zinc-500">Skip rate</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-zinc-100 tabular-nums">
              {Math.round(prefProfile.skipRate * 100)}%
            </p>
          </div>
        </div>
      </section>

      {/* Account Deletion */}
      {user && (
        <section className="rounded-2xl border border-red-500/20 bg-red-500/[0.04] p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-red-200">Delete account</h2>
              <p className="mt-1 text-xs text-zinc-400">
                Permanently deletes your profile, username reservation, playlists, favourites, listening events, and preferences.
              </p>
            </div>
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="shrink-0 rounded-lg border border-red-500/35 px-4 py-2 text-xs font-medium text-red-200 transition-colors hover:bg-red-500/15 whitespace-nowrap"
              >
                Delete account
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="rounded-lg border border-white/15 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDeleteAccount}
                  disabled={authBusy}
                  className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50"
                >
                  Confirm delete
                </button>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
