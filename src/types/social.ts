export type PresenceState = 'online' | 'listening' | 'browsing' | 'away' | 'hidden';

export interface UserPrivacySettings {
  shareActivity: boolean;
  shareRecentlyPlayed: boolean;
  showOnlineStatus: boolean;
  allowGroupInvites: boolean;
  publicProfile: boolean;
}

export interface UserProfile {
  uid: string;
  username: string;
  displayName: string;
  bio: string;
  avatarUrl?: string;
  favoriteArtists: string[];
  musicInterests: string[];
  privacy: UserPrivacySettings;
  createdAt: string;
}

export interface GroupSummary {
  id: string;
  name: string;
  description: string;
  inviteCode: string;
  isPrivate: boolean;
  memberCount: number;
  createdBy: string;
  createdAt: string;
}

export interface GroupMessage {
  id: string;
  groupId: string;
  senderId: string;
  senderName: string;
  type: 'text' | 'track_share' | 'playlist_share';
  content: string;
  referenceId?: string;
  reactions: Record<string, string[]>;
  createdAt: string;
}

export interface ListeningRoomState {
  id: string;
  name: string;
  hostId: string;
  currentTrackId: string | null;
  positionSec: number;
  isPlaying: boolean;
  syncMode: 'synchronized_audio' | 'shared_queue_only';
  memberCount: number;
  updatedAt: string;
}
