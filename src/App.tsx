import { WifiOff, X } from 'lucide-react';
import { useState } from 'react';
import { AmbientCanvas } from './components/AmbientCanvas';
import { CreateChatGroupModal } from './components/CreateChatGroupModal';
import { FloatingAIChat } from './components/FloatingAIChat';
import { FullPlayer } from './components/FullPlayer';
import { MiniPlayer } from './components/MiniPlayer';
import { DesktopSidebar, MobileBottomNav, MobileTopHeader } from './components/Navigation';
import { AboutScreen } from './components/screens/AboutScreen';
import { AIAssistantScreen } from './components/screens/AIAssistantScreen';
import { DiscoverScreen } from './components/screens/DiscoverScreen';
import { HomeScreen } from './components/screens/HomeScreen';
import { LibraryScreen } from './components/screens/LibraryScreen';
import { ProfileScreen } from './components/screens/ProfileScreen';
import { SearchScreen } from './components/screens/SearchScreen';
import { SocialScreen } from './components/screens/SocialScreen';
import { PersistentYouTubeStage } from './components/YouTubeEmbedPlayer';
import { ChatProvider } from './context/ChatContext';
import { PlayerProvider, usePlayer } from './context/PlayerContext';
import { RoomsProvider } from './context/RoomsContext';
import { useOnlineStatus } from './hooks/useOnlineStatus';

function AppShell() {
  const { activeScreen, accentColor, isPlaying, currentTrack, playerError, clearPlayerError } = usePlayer();
  const isOnline = useOnlineStatus();
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);

  const renderScreen = () => {
    switch (activeScreen) {
      case 'home':
        return <HomeScreen />;
      case 'search':
        return <SearchScreen />;
      case 'discover':
        return <DiscoverScreen />;
      case 'assistant':
        return <AIAssistantScreen />;
      case 'library':
        return <LibraryScreen />;
      case 'social':
        return <SocialScreen />;
      case 'profile':
        return <ProfileScreen />;
      case 'about':
        return <AboutScreen />;
      default:
        return <HomeScreen />;
    }
  };

  return (
    <div className="relative min-h-screen max-w-full overflow-x-clip bg-[#09090C] text-[#F4F1F2]">
      <AmbientCanvas accentColor={accentColor} isPlaying={isPlaying} />

      <div className="relative z-10 flex min-h-screen max-w-full overflow-x-clip">
        <DesktopSidebar />

        <div className="flex min-w-0 max-w-full flex-1 flex-col overflow-x-clip">
          <MobileTopHeader />

          {!isOnline && (
            <div
              role="status"
              className="flex items-center justify-center gap-2 border-b border-[#F18A48]/25 bg-[#121217] px-4 py-2 text-xs text-[#F18A48]"
            >
              <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>You are offline. Cached app shell and local library remain available.</span>
            </div>
          )}

          {playerError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 border-b border-[#E34855]/30 bg-[#761B2B]/25 px-4 py-2 text-xs text-[#F4F1F2]"
            >
              <span className="min-w-0 break-words">{playerError}</span>
              <button
                type="button"
                onClick={clearPlayerError}
                aria-label="Dismiss audio error"
                className="-my-2 -mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#F4F1F2] transition-colors hover:bg-white/[0.08]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          <main
            className={`mx-auto w-full min-w-0 max-w-6xl flex-1 overflow-x-clip px-4 py-6 sm:px-6 lg:px-10 lg:py-9 ${
              currentTrack
                ? 'pb-[calc(10rem+env(safe-area-inset-bottom,0px))] md:pb-36'
                : 'pb-[calc(6.5rem+env(safe-area-inset-bottom,0px))] md:pb-24'
            }`}
          >
            {renderScreen()}
          </main>
        </div>
      </div>

      <FloatingAIChat
        isOpen={aiDrawerOpen}
        onToggle={() => setAiDrawerOpen((prev) => !prev)}
        onClose={() => setAiDrawerOpen(false)}
      />
      <CreateChatGroupModal />
      <MiniPlayer />
      <MobileBottomNav />
      <FullPlayer />
      <PersistentYouTubeStage />
    </div>
  );
}

export default function App() {
  return (
    <PlayerProvider>
      <ChatProvider>
        <RoomsProvider>
          <AppShell />
        </RoomsProvider>
      </ChatProvider>
    </PlayerProvider>
  );
}
