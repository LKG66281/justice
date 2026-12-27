import { Database, Disc3, Heart, Info, ShieldCheck, Sparkles } from 'lucide-react';

const MUSIC_SOURCES = [
  {
    name: 'Audius',
    detail: 'Full-length independent music streams, artist profiles, trending charts, and playlists.',
  },
  {
    name: 'Jamendo',
    detail: 'Licensed full-length Creative Commons and independent tracks and albums (when configured with a valid server client ID).',
  },
  {
    name: 'YouTube Music (Official Embedded Player)',
    detail: 'Music-category tracks (videoCategoryId=10) discovered via YouTube Data API v3 and played exclusively through the official embedded YouTube player.',
  },
  {
    name: 'Internet Archive Audio',
    detail: 'Public-domain recordings, classic jazz, classical performances, folk collections, and live concert archives.',
  },
  {
    name: 'Radio Browser Live',
    detail: 'Community-maintained directory of free HTTPS live radio broadcasts across genres and countries.',
  },
];

export function AboutScreen() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-[#F4F1F2]">About Justice</h1>
        <p className="mt-1 max-w-2xl text-sm text-[#A1A1AA]">
          Everything about the music sources, saved library data, privacy defaults, and assistant powering Justice.
        </p>
      </div>

      {/* Overview */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#121217] p-6">
        <div className="flex items-center gap-2.5 text-[#E34855]">
          <Info className="h-4.5 w-4.5" aria-hidden="true" />
          <h2 className="text-sm font-semibold uppercase tracking-wider">Overview</h2>
        </div>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[#A1A1AA]">
          Justice is a music listening and social discovery app built to keep playback fast, clean, and private. Guests can browse, search, play songs, and save local playlists without creating an account. Signing in with Google unlocks cloud sync, a unique @username for private chat groups, and the interactive voice assistant.
        </p>
      </section>

      {/* Music Sources & Attribution */}
      <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#121217] p-6">
        <div className="flex items-center gap-2.5">
          <Disc3 className="h-4.5 w-4.5 text-[#E34855]" aria-hidden="true" />
          <h2 className="text-base font-semibold text-[#F4F1F2]">Music Sources & Attribution</h2>
        </div>
        <p className="text-xs leading-relaxed text-[#A1A1AA]">
          Justice plays music strictly through official APIs, direct open streams, and licensed embedded players. No audio scraping, extraction, or DRM bypass is performed.
        </p>
        <div className="divide-y divide-white/[0.06] border-t border-white/[0.08]">
          {MUSIC_SOURCES.map((src) => (
            <div key={src.name} className="py-3.5">
              <p className="text-sm font-semibold text-[#F4F1F2]">{src.name}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-[#A1A1AA]">{src.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Library, Favorites & Listening Events */}
      <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#121217] p-6">
        <div className="flex items-center gap-2.5">
          <Heart className="h-4.5 w-4.5 text-[#E34855]" aria-hidden="true" />
          <h2 className="text-base font-semibold text-[#F4F1F2]">Library, Favourites & Listening Events</h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-white/[0.08] bg-[#19191F] p-4">
            <h3 className="text-sm font-semibold text-[#F4F1F2]">Favourites & Playlists</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#A1A1AA]">
              Saved favourites, custom playlists, and AI-drafted playlists store lightweight track references only (never re-hosted audio files). Local audio files you import play privately inside your browser and are never uploaded.
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#19191F] p-4">
            <h3 className="text-sm font-semibold text-[#F4F1F2]">Listening Events & Taste Profile</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#A1A1AA]">
              Actions like playing, completing, liking, skipping, and searching record lightweight listening events and update a compact 12-category taste counter (Romantic, Bollywood, Pop, Lo-Fi, Rock, Acoustic, Jazz, Classical, Electronic, Hip-Hop, Ambient, and Live Radio). You can inspect or reset both anytime from Profile or Library.
            </p>
          </div>
        </div>
      </section>

      {/* Storage, Accounts & AI */}
      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-2xl border border-white/[0.08] bg-[#121217] p-6">
          <div className="flex items-center gap-2.5">
            <Database className="h-4.5 w-4.5 text-[#E34855]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[#F4F1F2]">Storage & Sync</h2>
          </div>
          <p className="mt-2.5 text-xs leading-relaxed text-[#A1A1AA]">
            For guests, favourites, playlists, listening events, and taste counters stay locally in browser <span className="font-mono text-[#F4F1F2]">localStorage</span>. When signed in with Google, they sync privately to Firebase Cloud Firestore protected by per-user and group-member security rules.
          </p>
        </section>

        <section className="rounded-2xl border border-white/[0.08] bg-[#121217] p-6">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-4.5 w-4.5 text-[#E34855]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[#F4F1F2]">Gemini Assistant</h2>
          </div>
          <p className="mt-2.5 text-xs leading-relaxed text-[#A1A1AA]">
            The interactive robot assistant works securely through the server endpoint when configured. It can search and play music, create playlists and add songs, clear the queue, check or remove liked tracks, control playback, and post messages inside your private chat groups. Optional hands-free listening supports up to 5 customizable wake phrases (English and Hinglish, such as &ldquo;Hey Justice&rdquo; or &ldquo;bhai&rdquo;) from Profile, runs through your browser&apos;s speech engine only when enabled, and never uploads raw microphone audio.
          </p>
        </section>
      </div>

      <section className="rounded-2xl border border-white/[0.08] bg-[#121217] p-6">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-4.5 w-4.5 text-[#E34855]" aria-hidden="true" />
          <h2 className="text-base font-semibold text-[#F4F1F2]">Privacy by Default</h2>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-[#A1A1AA]">
          Live activity sharing, recently played visibility, and public profiles are turned off by default. Chat groups are strictly member-only and invite friends using exact unique <span className="font-mono text-[#F4F1F2]">@username</span> lookups. You can delete your account and all cloud data anytime from Profile.
        </p>
      </section>
    </div>
  );
}
