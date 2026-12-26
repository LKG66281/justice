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
    <div className="relative min-h-screen bg-[#09090b] text-[#f4f4f5]">
      <AmbientCanvas accentColor={accentColor} isPlaying={isPlaying} />

      <div className="relative z-10 flex min-h-screen">
        <DesktopSidebar />

        <div className="flex min-w-0 flex-1 flex-col">
          <MobileTopHeader />

          {!isOnline && (
            <div className="flex items-center justify-center gap-2 border-b border-amber-500/20 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
              <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              You are offline. Cached app shell and local library remain available.
            </div>
          )}

          {playerError && (
            <div className="flex items-center justify-between gap-3 border-b border-red-500/25 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
              <span>{playerError}</span>
              <button
                type="button"
                onClick={clearPlayerError}
                aria-label="Dismiss audio error"
                className="rounded p-1 hover:bg-white/10"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <main
            className={`mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-9 ${
              currentTrack ? 'pb-44 md:pb-36' : 'pb-32 md:pb-24'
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
        <AppShell />
      </ChatProvider>
    </PlayerProvider>
  );
}
