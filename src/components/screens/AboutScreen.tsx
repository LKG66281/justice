import { Database, Disc3, ShieldCheck, Sparkles } from 'lucide-react';

const MUSIC_SOURCES = [
  { name: 'Audius', detail: 'Independent music streams, charts, and playlists.' },
  { name: 'Jamendo', detail: 'Licensed independent tracks and full-length albums.' },
  { name: 'YouTube Music', detail: 'Played via the official embedded YouTube player.' },
  { name: 'Internet Archive', detail: 'Public-domain recordings, jazz, classical, and folk archives.' },
  { name: 'Live Radio', detail: 'Free global HTTPS live radio stations across genres.' },
];

export function AboutScreen() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-[#F4F1F2]">About Justice</h1>
        <p className="mt-1 max-w-xl text-sm text-[#A1A1AA]">
          Fast, private music discovery, synchronized listening rooms, and automatic voice control.
        </p>
      </div>

      <section className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#121217] p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <Disc3 className="h-4.5 w-4.5 text-[var(--accent-color)]" aria-hidden="true" />
          <h2 className="text-base font-semibold text-[#F4F1F2]">Music Sources</h2>
        </div>
        <div className="divide-y divide-white/[0.06] border-t border-white/[0.08]">
          {MUSIC_SOURCES.map((src) => (
            <div key={src.name} className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-baseline sm:gap-2">
              <span className="text-sm font-semibold text-[#F4F1F2] sm:min-w-[140px]">{src.name}</span>
              <span className="text-xs text-[#A1A1AA]">{src.detail}</span>
            </div>
          ))}
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-2xl border border-white/[0.08] bg-[#121217] p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <Database className="h-4.5 w-4.5 text-[#E34855]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[#F4F1F2]">Library & Sync</h2>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[#A1A1AA]">
            Guests keep favourites, playlists, and taste stats locally in browser storage. Signing in with Google syncs your profile, playlists, private chat groups, and listening rooms via Firebase.
          </p>
        </section>

        <section className="rounded-2xl border border-white/[0.08] bg-[#121217] p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4.5 w-4.5 text-[#E34855]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[#F4F1F2]">Justice Music Assistant</h2>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[#A1A1AA]">
            Search and play tracks, manage queues and playlists, or message your chat groups by text or voice using custom wake words in Profile.
          </p>
        </section>
      </div>

      <section className="rounded-2xl border border-white/[0.08] bg-[#121217] p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4.5 w-4.5 text-[#E34855]" aria-hidden="true" />
          <h2 className="text-base font-semibold text-[#F4F1F2]">Privacy by Default</h2>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-[#A1A1AA]">
          Activity sharing and public profiles start turned off. Chat groups are strictly member-only, and you can delete your account and cloud data anytime from Profile.
        </p>
      </section>
    </div>
  );
}
