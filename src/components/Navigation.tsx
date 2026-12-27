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
import { JusticeLogo } from './JusticeLogo';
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
  { id: 'assistant', label: 'Music Assistant', shortLabel: 'Assistant', icon: Sparkles },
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
    <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-white/[0.08] bg-[#09090C] px-3.5 py-6 md:flex">
      <button
        type="button"
        onClick={() => setActiveScreen('home')}
        className="mb-6 flex min-h-[44px] items-center rounded-lg px-2.5 text-left whitespace-nowrap shrink-0 transition-opacity hover:opacity-90"
      >
        <JusticeLogo
          markClassName="h-6 w-6 shrink-0"
          wordmarkClassName="font-display text-lg font-semibold tracking-[0.14em] text-[#F4F1F2]"
        />
      </button>

      <nav aria-label="Primary navigation" className="flex flex-col gap-0.5">
        {ALL_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeScreen === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveScreen(item.id)}
              className={`relative flex min-h-[40px] items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#121217] text-[#F4F1F2]'
                  : 'text-[#A1A1AA] hover:bg-[#121217]/70 hover:text-[#F4F1F2]'
              }`}
              aria-current={active ? 'page' : undefined}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-full bg-[#E34855]"
                />
              )}
              <Icon
                className={`h-4 w-4 shrink-0 ${active ? 'text-[#E34855]' : 'text-[#71717A]'}`}
                aria-hidden="true"
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Chat Groups Section */}
      <div className="mt-5 flex min-h-0 flex-1 flex-col border-t border-white/[0.08] pt-4">
        <div className="mb-2 flex items-center justify-between px-2.5">
          <span className="text-[11px] font-medium tracking-wider text-[#A1A1AA]">
            Chat Groups
          </span>
          <button
            type="button"
            onClick={openCreateModal}
            aria-label="Create chat group or add people"
            title="Create chat group"
            className="-my-2.5 -mr-2.5 flex h-11 w-11 items-center justify-center rounded-lg text-[#A1A1AA] transition-colors hover:bg-[#121217] hover:text-[#F4F1F2]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="justice-scrollbar flex-1 space-y-0.5 overflow-y-auto pr-1">
          {!user ? (
            <button
              type="button"
              onClick={openCreateModal}
              className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-[#A1A1AA] transition-colors hover:bg-[#121217] hover:text-[#F4F1F2]"
            >
              <MessageSquare className="h-3.5 w-3.5 shrink-0 text-[#71717A]" aria-hidden="true" />
              <span className="truncate">Start a group chat</span>
            </button>
          ) : groups.length === 0 ? (
            <button
              type="button"
              onClick={openCreateModal}
              className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-[#A1A1AA] transition-colors hover:bg-[#121217] hover:text-[#F4F1F2]"
            >
              <Plus className="h-3.5 w-3.5 shrink-0 text-[#71717A]" aria-hidden="true" />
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
                  className={`relative flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition-colors ${
                    isSelected
                      ? 'bg-[#121217] text-[#F4F1F2]'
                      : 'text-[#A1A1AA] hover:bg-[#121217]/70 hover:text-[#F4F1F2]'
                  }`}
                >
                  {isSelected && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-full bg-[#E34855]"
                    />
                  )}
                  <MessageSquare
                    className={`h-3.5 w-3.5 shrink-0 ${isSelected ? 'text-[#E34855]' : 'text-[#71717A]'}`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium">{grp.name}</p>
                    <p className="truncate text-[11px] text-[#A1A1AA] tabular-nums">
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
      <div className="mt-3 space-y-2 border-t border-white/[0.08] pt-3">
        <PWAInstallButton />
        {!user ? (
          <button
            type="button"
            onClick={() => setActiveScreen('profile')}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-white/[0.08] bg-[#121217] px-3 py-2.5 text-xs font-semibold text-[#F4F1F2] transition-colors hover:border-[#E34855]/35 hover:bg-[#19191F]"
          >
            <LogIn className="h-3.5 w-3.5 text-[#E34855]" aria-hidden="true" />
            <span>Log in / Sign up</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setActiveScreen('profile')}
            className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-[#121217]"
          >
            {(profile?.avatarUrl || user.photoURL) ? (
              <SafeImage
                src={profile?.avatarUrl || user.photoURL || undefined}
                alt={profile?.displayName ?? 'Profile'}
                className="h-8 w-8 shrink-0 rounded-full border border-white/[0.08]"
              />
            ) : (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/[0.08] bg-[#19191F] text-[#A1A1AA]">
                <User className="h-4 w-4" aria-hidden="true" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-[#F4F1F2]">
                {profile?.displayName ?? user.displayName ?? 'Listener'}
              </p>
              {profile?.username && (
                <p className="truncate font-mono text-[11px] text-[#A1A1AA]">@{profile.username}</p>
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
    <header className="sticky top-0 z-30 flex h-12 items-center justify-between border-b border-white/[0.08] bg-[#09090C] px-4 md:hidden">
      <button
        type="button"
        onClick={() => setActiveScreen('home')}
        className="flex h-11 items-center whitespace-nowrap shrink-0"
      >
        <JusticeLogo
          markClassName="h-5 w-5 shrink-0"
          wordmarkClassName="font-display text-base font-semibold tracking-[0.14em] text-[#F4F1F2]"
        />
      </button>

      <div className="-mr-2 flex items-center gap-1">
        <PWAInstallButton compact />
        <button
          type="button"
          onClick={() => setActiveScreen('about')}
          aria-label="About Justice"
          aria-current={activeScreen === 'about' ? 'page' : undefined}
          className={`relative flex h-11 w-11 items-center justify-center rounded-lg transition-colors ${
            activeScreen === 'about' ? 'text-[#E34855]' : 'text-[#A1A1AA] hover:text-[#F4F1F2]'
          }`}
        >
          <Info className="h-4.5 w-4.5" aria-hidden="true" />
          {activeScreen === 'about' && (
            <span
              aria-hidden="true"
              className="absolute bottom-1.5 left-1/2 h-[2px] w-4 -translate-x-1/2 rounded-full bg-[#E34855]"
            />
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveScreen('profile')}
          aria-label="Profile"
          aria-current={activeScreen === 'profile' ? 'page' : undefined}
          className={`relative flex h-11 w-11 items-center justify-center rounded-lg transition-colors ${
            activeScreen === 'profile' ? 'text-[#E34855]' : 'text-[#A1A1AA] hover:text-[#F4F1F2]'
          }`}
        >
          <User className="h-4.5 w-4.5" aria-hidden="true" />
          {activeScreen === 'profile' && (
            <span
              aria-hidden="true"
              className="absolute bottom-1.5 left-1/2 h-[2px] w-4 -translate-x-1/2 rounded-full bg-[#E34855]"
            />
          )}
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
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-white/[0.08] bg-[#09090C] pb-safe md:hidden"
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
              className={`relative flex h-full min-h-[44px] flex-col items-center justify-center gap-1 transition-colors ${
                active ? 'text-[#F4F1F2]' : 'text-[#A1A1AA] hover:text-[#F4F1F2]'
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-1/2 h-[2px] w-6 -translate-x-1/2 rounded-b-full bg-[#E34855]"
                />
              )}
              <Icon
                className={`h-5 w-5 ${active ? 'text-[#E34855]' : 'text-[#A1A1AA]'}`}
                aria-hidden="true"
              />
              <span className="text-[10px] font-medium leading-none">{item.shortLabel}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
