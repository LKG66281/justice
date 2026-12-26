import {
  Compass,
  Home,
  Info,
  Library,
  LogIn,
  MessageSquare,
  Plus,
  Search,
  Sparkles,
  User,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useChat } from '../context/ChatContext';
import { type AppScreen, usePlayer } from '../context/PlayerContext';
import { PWAInstallButton } from './PWAInstallButton';
import { SafeImage } from './SafeImage';

interface NavItem {
  id: AppScreen;
  label: string;
  shortLabel: string;
  icon: typeof Home;
}

const ALL_NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Home', shortLabel: 'Home', icon: Home },
  { id: 'search', label: 'Search', shortLabel: 'Search', icon: Search },
  { id: 'discover', label: 'Discover', shortLabel: 'Discover', icon: Compass },
  { id: 'assistant', label: 'AI Assistant', shortLabel: 'Assistant', icon: Sparkles },
  { id: 'library', label: 'Library', shortLabel: 'Library', icon: Library },
  { id: 'social', label: 'Social & Groups', shortLabel: 'Social', icon: Users },
  { id: 'profile', label: 'Profile', shortLabel: 'Profile', icon: User },
  { id: 'about', label: 'About', shortLabel: 'About', icon: Info },
];

const MOBILE_TABS: NavItem[] = [
  ALL_NAV_ITEMS[0], // Home
  ALL_NAV_ITEMS[1], // Search
  ALL_NAV_ITEMS[2], // Discover
  ALL_NAV_ITEMS[5], // Social
  ALL_NAV_ITEMS[4], // Library
];

export function DesktopSidebar() {
  const { activeScreen, setActiveScreen } = usePlayer();
  const { user, profile } = useAuth();
  const { groups, activeGroupId, setActiveGroupId, openCreateModal } = useChat();

  return (
    <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-white/[0.08] bg-[#09090b]/90 px-4 py-6 backdrop-blur-md md:flex">
      <button
        type="button"
        onClick={() => setActiveScreen('home')}
        className="mb-6 flex items-center gap-2.5 px-2 text-left whitespace-nowrap shrink-0"
      >
        <svg viewBox="0 0 32 32" className="h-6 w-6 shrink-0" fill="none" aria-hidden="true">
          <circle cx="16" cy="16" r="13" stroke="#e85d3f" strokeWidth="2" strokeOpacity="0.4" />
          <circle cx="16" cy="16" r="8" stroke="#f4f4f5" strokeWidth="2" />
          <circle cx="16" cy="16" r="2.8" fill="#e85d3f" />
        </svg>
        <span className="font-display text-xl font-bold tracking-tight text-zinc-100">Justice</span>
      </button>

      <nav aria-label="Primary navigation" className="flex flex-col gap-1">
        {ALL_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeScreen === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveScreen(item.id)}
              className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-white/[0.09] text-zinc-50'
                  : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100'
              }`}
              aria-current={active ? 'page' : undefined}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${active ? 'text-[#e85d3f]' : 'text-zinc-500'}`}
                aria-hidden="true"
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Chat Groups Section */}
      <div className="mt-5 flex min-h-0 flex-1 flex-col border-t border-white/[0.08] pt-4">
        <div className="mb-2 flex items-center justify-between px-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            Chat Groups
          </span>
          <button
            type="button"
            onClick={openCreateModal}
            aria-label="Create chat group or add people"
            title="Create chat group"
            className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-white/[0.1] hover:text-white"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-1 overflow-y-auto pr-0.5">
          {!user ? (
            <button
              type="button"
              onClick={openCreateModal}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-zinc-500 transition-colors hover:bg-white/[0.04] hover:text-zinc-300"
            >
              <MessageSquare className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Start a group chat</span>
            </button>
          ) : groups.length === 0 ? (
            <button
              type="button"
              onClick={openCreateModal}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-zinc-500 transition-colors hover:bg-white/[0.04] hover:text-zinc-300"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Create your first group</span>
            </button>
          ) : (
            groups.map((grp) => {
              const isSelected = activeScreen === 'social' && activeGroupId === grp.id;
              return (
                <button
                  key={grp.id}
                  type="button"
                  onClick={() => {
                    setActiveGroupId(grp.id);
                    setActiveScreen('social');
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition-colors ${
                    isSelected
                      ? 'bg-white/[0.1] text-zinc-50'
                      : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100'
                  }`}
                >
                  <MessageSquare
                    className={`h-3.5 w-3.5 shrink-0 ${isSelected ? 'text-[#e85d3f]' : 'text-zinc-500'}`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium">{grp.name}</p>
                    <p className="truncate text-[10px] text-zinc-500">
                      {grp.memberIds.length} {grp.memberIds.length === 1 ? 'member' : 'members'}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Bottom Footer */}
      <div className="mt-3 space-y-2.5 border-t border-white/[0.08] pt-3">
        <PWAInstallButton />
        {!user ? (
          <button
            type="button"
            onClick={() => setActiveScreen('profile')}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/[0.06] px-3 py-2.5 text-xs font-semibold text-zinc-100 transition-colors hover:bg-white/[0.12]"
          >
            <LogIn className="h-3.5 w-3.5 text-[#e85d3f]" aria-hidden="true" />
            <span>Log in / Sign up</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setActiveScreen('profile')}
            className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-white/[0.05]"
          >
            {user.photoURL ? (
              <SafeImage
                src={user.photoURL}
                alt={profile?.displayName ?? 'Profile'}
                className="h-8 w-8 shrink-0 rounded-full"
              />
            ) : (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.1] text-zinc-300">
                <User className="h-4 w-4" aria-hidden="true" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-zinc-100">
                {profile?.displayName ?? user.displayName ?? 'Listener'}
              </p>
              {profile?.username && (
                <p className="truncate font-mono text-[10px] text-zinc-500">@{profile.username}</p>
              )}
            </div>
          </button>
        )}
      </div>
    </aside>
  );
}

export function MobileTopHeader() {
  const { activeScreen, setActiveScreen } = usePlayer();

  return (
    <header className="sticky top-0 z-30 flex h-12 items-center justify-between border-b border-white/[0.08] bg-[#09090b]/85 px-4 backdrop-blur-md md:hidden">
      <button
        type="button"
        onClick={() => setActiveScreen('home')}
        className="flex items-center gap-2 whitespace-nowrap shrink-0"
      >
        <svg viewBox="0 0 32 32" className="h-5 w-5 shrink-0" fill="none" aria-hidden="true">
          <circle cx="16" cy="16" r="13" stroke="#e85d3f" strokeWidth="2" strokeOpacity="0.4" />
          <circle cx="16" cy="16" r="8" stroke="#f4f4f5" strokeWidth="2" />
          <circle cx="16" cy="16" r="2.8" fill="#e85d3f" />
        </svg>
        <span className="font-display text-lg font-bold tracking-tight text-zinc-100">Justice</span>
      </button>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => setActiveScreen('about')}
          aria-label="About Justice"
          className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
            activeScreen === 'about' ? 'text-[#e85d3f]' : 'text-zinc-400 hover:text-zinc-100'
          }`}
        >
          <Info className="h-4.5 w-4.5" />
        </button>
        <button
          type="button"
          onClick={() => setActiveScreen('profile')}
          aria-label="Profile"
          className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
            activeScreen === 'profile' ? 'text-[#e85d3f]' : 'text-zinc-400 hover:text-zinc-100'
          }`}
        >
          <User className="h-4.5 w-4.5" />
        </button>
      </div>
    </header>
  );
}

export function MobileBottomNav() {
  const { activeScreen, setActiveScreen } = usePlayer();

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-white/[0.08] bg-[#09090b]/92 pb-safe backdrop-blur-lg md:hidden"
    >
      <div className="grid h-14 grid-cols-5 items-center">
        {MOBILE_TABS.map((item) => {
          const Icon = item.icon;
          const active = activeScreen === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveScreen(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`flex h-full flex-col items-center justify-center gap-0.5 transition-colors ${
                active ? 'text-[#e85d3f]' : 'text-zinc-500 hover:text-zinc-200'
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span className="text-[10px] font-medium leading-none">{item.shortLabel}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
