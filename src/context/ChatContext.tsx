import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { Track } from '../types/music';
import type { SharedTrackPayload } from '../types/social';
import { useAuth } from './AuthContext';

export type { SharedTrackPayload };

export interface ChatGroupSummary {
  id: string;
  name: string;
  description: string;
  ownerId: string;
  memberIds: string[];
  memberUsernames: Record<string, string>;
  lastMessageText?: string;
  lastMessageAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatGroupMessage {
  id: string;
  groupId: string;
  senderId: string;
  senderName: string;
  senderUsername: string;
  text: string;
  sharedTrack?: SharedTrackPayload;
  createdAt: string;
}

interface CreateGroupResult {
  groupId: string;
  addedHandles: string[];
  missingHandles: string[];
}

interface ChatContextValue {
  groups: ChatGroupSummary[];
  activeGroupId: string | null;
  setActiveGroupId: (id: string | null) => void;
  chatLoading: boolean;
  chatError: string | null;
  clearChatError: () => void;
  isCreateModalOpen: boolean;
  openCreateModal: () => void;
  closeCreateModal: () => void;
  createGroup: (name: string, description: string, usernames: string[]) => Promise<CreateGroupResult>;
  addMemberByUsername: (groupId: string, rawUsername: string) => Promise<{ username: string }>;
  sendMessage: (groupId: string, text: string, track?: Track | null) => Promise<void>;
  leaveGroup: (groupId: string) => Promise<void>;
  deleteGroup: (groupId: string) => Promise<void>;
}

const ChatContext = createContext<ChatContextValue | null>(null);

export function normalizeUsernameHandle(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

const SHARED_TRACK_AVAILABILITY = new Set<Track['availability']>([
  'full',
  'preview',
  'embed_only',
  'region_restricted',
  'unavailable',
  'local_synth_demo',
]);

export function toSharedTrackPayload(
  track: Track,
  addedBy?: { uid: string; username: string }
): SharedTrackPayload {
  const safeId = (track.id?.trim() || `${track.providerId}_${track.providerTrackId}` || 'track').slice(0, 160);
  const safeProviderId = (track.providerId?.trim() || 'audius').slice(0, 64);
  const safeProviderTrackId = (track.providerTrackId?.trim() || safeId).slice(0, 160);
  const safeAvailability: Track['availability'] = SHARED_TRACK_AVAILABILITY.has(track.availability)
    ? track.availability
    : 'full';

  const payload: SharedTrackPayload = {
    id: safeId,
    title: (track.title?.trim() || 'Untitled').slice(0, 160),
    artist: (track.artist?.trim() || 'Unknown Artist').slice(0, 120),
    providerId: safeProviderId,
    providerTrackId: safeProviderTrackId,
    availability: safeAvailability,
    durationSec: Number.isFinite(track.durationSec)
      ? Math.max(0, Math.min(86400, track.durationSec))
      : 0,
  };
  if (
    typeof track.artworkUrl === 'string' &&
    track.artworkUrl.length > 0 &&
    track.artworkUrl.length <= 600 &&
    !track.artworkUrl.startsWith('data:')
  ) {
    payload.artworkUrl = track.artworkUrl;
  }
  if (
    typeof track.streamUrl === 'string' &&
    track.streamUrl.length > 0 &&
    track.streamUrl.length <= 1000 &&
    track.providerId !== 'local' &&
    !track.streamUrl.startsWith('blob:')
  ) {
    payload.streamUrl = track.streamUrl;
  }
  if (typeof track.isLive === 'boolean') {
    payload.isLive = track.isLive;
  }
  if (addedBy?.uid?.trim() && /^[a-zA-Z0-9_-]{1,128}$/.test(addedBy.uid.trim())) {
    payload.addedBy = addedBy.uid.trim();
  }
  const safeAddedHandle = (addedBy?.username ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 30);
  if (safeAddedHandle.length >= 3) {
    payload.addedByUsername = safeAddedHandle;
  }
  return payload;
}

export function sharedTrackToTrack(p: SharedTrackPayload): Track {
  return {
    id: p.id,
    title: p.title,
    artist: p.artist,
    providerId: p.providerId,
    providerTrackId: p.providerTrackId,
    availability: p.availability,
    artworkUrl: p.artworkUrl ?? '',
    durationSec: p.durationSec,
    streamUrl: p.streamUrl ?? '',
    isLive: p.isLive,
    album: '',
    genre: '',
    mood: '',
    accentColor: '#E34855',
    isDemoSynth: false,
  };
}

export function ChatProvider({ children }: { children: React.ReactNode }) {
  const { user, profile, authReady } = useAuth();
  const uid = user?.uid ?? null;

  const [groups, setGroups] = useState<ChatGroupSummary[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  useEffect(() => {
    if (!authReady) return;
    if (!uid) {
      setGroups([]);
      setActiveGroupId(null);
      setChatLoading(false);
      return;
    }

    setChatLoading(true);
    const q = query(
      collection(db, 'chatGroups'),
      where('memberIds', 'array-contains', uid),
      limit(25)
    );

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const list: ChatGroupSummary[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: String(data.id ?? d.id),
              name: String(data.name ?? 'Untitled Group'),
              description: String(data.description ?? ''),
              ownerId: String(data.ownerId ?? ''),
              memberIds: Array.isArray(data.memberIds) ? data.memberIds.map(String) : [],
              memberUsernames:
                data.memberUsernames && typeof data.memberUsernames === 'object'
                  ? (data.memberUsernames as Record<string, string>)
                  : {},
              lastMessageText: typeof data.lastMessageText === 'string' ? data.lastMessageText : undefined,
              lastMessageAt: data.lastMessageAt?.toDate?.()?.toISOString?.(),
              createdAt: data.createdAt?.toDate?.()?.toISOString?.() ?? new Date().toISOString(),
              updatedAt: data.updatedAt?.toDate?.()?.toISOString?.() ?? new Date().toISOString(),
            };
          })
          .sort((a, b) => (b.lastMessageAt ?? b.updatedAt).localeCompare(a.lastMessageAt ?? a.updatedAt));

        setGroups(list);
        setActiveGroupId((prev) => {
          if (prev && list.some((g) => g.id === prev)) return prev;
          return list[0]?.id ?? null;
        });
        setChatLoading(false);
      },
      (error) => {
        setChatLoading(false);
        setChatError('Unable to load your chat groups.');
        try {
          handleFirestoreError(error, OperationType.LIST, 'chatGroups');
        } catch {
          // Already logged
        }
      }
    );

    return () => unsubscribe();
  }, [authReady, uid]);

  const createGroup = useCallback(
    async (rawName: string, rawDescription: string, rawUsernames: string[]): Promise<CreateGroupResult> => {
      if (!user || !profile) {
        throw new Error('Please sign in first to create a chat group.');
      }
      const name = rawName.trim().slice(0, 60);
      const description = rawDescription.trim().slice(0, 200);
      if (!name) {
        throw new Error('Please enter a group name.');
      }

      const memberIds: string[] = [user.uid];
      const memberUsernames: Record<string, string> = {
        [user.uid]: profile.username,
      };
      const addedHandles: string[] = [];
      const missingHandles: string[] = [];

      const uniqueHandles = Array.from(
        new Set(rawUsernames.map(normalizeUsernameHandle).filter(Boolean))
      ).slice(0, 20);

      for (const handle of uniqueHandles) {
        if (handle === profile.username) continue;
        if (!/^[a-z0-9_]{3,30}$/.test(handle)) {
          missingHandles.push(handle);
          continue;
        }
        const snap = await getDoc(doc(db, 'usernames', handle));
        if (!snap.exists()) {
          missingHandles.push(handle);
          continue;
        }
        const targetUid = String(snap.data().uid ?? '');
        if (!targetUid || memberIds.includes(targetUid) || memberIds.length >= 50) continue;
        memberIds.push(targetUid);
        memberUsernames[targetUid] = handle;
        addedHandles.push(handle);
      }

      const groupId = `grp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      try {
        await setDoc(doc(db, 'chatGroups', groupId), {
          id: groupId,
          name,
          description,
          ownerId: user.uid,
          memberIds,
          memberUsernames,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        // Initialize 2 private synchronized music rooms for this group after parent doc exists
        const roomBatch = writeBatch(db);
        for (const slot of [1, 2] as const) {
          const roomId = `room_${slot}`;
          roomBatch.set(doc(db, 'chatGroups', groupId, 'rooms', roomId), {
            id: roomId,
            groupId,
            slot,
            name: `Music Room ${slot}`,
            isPlaying: false,
            positionSec: 0,
            queue: [],
            hostId: user.uid,
            hostUsername: profile.username,
            updatedBy: user.uid,
            updatedByUsername: profile.username,
            updatedAt: serverTimestamp(),
          });
        }
        await roomBatch.commit().catch(() => undefined);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `chatGroups/${groupId}`);
      }

      setActiveGroupId(groupId);
      return { groupId, addedHandles, missingHandles };
    },
    [user, profile]
  );

  const addMemberByUsername = useCallback(
    async (groupId: string, rawUsername: string): Promise<{ username: string }> => {
      if (!user) throw new Error('Please sign in first.');
      const group = groups.find((g) => g.id === groupId);
      if (!group) throw new Error('Group not found.');

      const handle = normalizeUsernameHandle(rawUsername);
      if (!/^[a-z0-9_]{3,30}$/.test(handle)) {
        throw new Error('Usernames are 3–30 lowercase letters, numbers, or underscores.');
      }
      if (group.memberIds.length >= 50) {
        throw new Error('This group has reached the 50-member limit.');
      }

      const snap = await getDoc(doc(db, 'usernames', handle));
      if (!snap.exists()) {
        throw new Error(`No user found with @${handle}.`);
      }

      const targetUid = String(snap.data().uid ?? '');
      if (!targetUid) {
        throw new Error(`Could not resolve @${handle}.`);
      }
      if (group.memberIds.includes(targetUid)) {
        throw new Error(`@${handle} is already in this group.`);
      }

      const nextMemberIds = [...group.memberIds, targetUid];
      const nextMemberUsernames = {
        ...group.memberUsernames,
        [targetUid]: handle,
      };

      try {
        await updateDoc(doc(db, 'chatGroups', groupId), {
          memberIds: nextMemberIds,
          memberUsernames: nextMemberUsernames,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `chatGroups/${groupId}`);
      }

      return { username: handle };
    },
    [user, groups]
  );

  const sendMessage = useCallback(
    async (groupId: string, rawText: string, track?: Track | null) => {
      if (!user || !profile) {
        throw new Error('Please sign in to send messages.');
      }
      const text = rawText.trim().slice(0, 1000);
      if (!text && !track) return;

      const msgId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const msgRef = doc(db, 'chatGroups', groupId, 'messages', msgId);
      const groupRef = doc(db, 'chatGroups', groupId);

      const messagePayload: Record<string, unknown> = {
        id: msgId,
        groupId,
        senderId: user.uid,
        senderName: (profile.displayName || user.displayName || 'Listener').slice(0, 60),
        senderUsername: profile.username,
        text,
        createdAt: serverTimestamp(),
      };

      if (track) {
        messagePayload.sharedTrack = toSharedTrackPayload(track);
      }

      const previewText = (
        text ||
        (track ? `Shared track: ${track.title} — ${track.artist}` : '')
      ).slice(0, 160);

      try {
        const batch = writeBatch(db);
        batch.set(msgRef, messagePayload);
        batch.update(groupRef, {
          lastMessageText: previewText,
          lastMessageAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `chatGroups/${groupId}/messages/${msgId}`);
      }
    },
    [user, profile]
  );

  const leaveGroup = useCallback(
    async (groupId: string) => {
      if (!user) return;
      const group = groups.find((g) => g.id === groupId);
      if (!group) return;
      if (group.ownerId === user.uid) {
        throw new Error('Group owners can delete the group instead of leaving.');
      }

      const nextIds = group.memberIds.filter((id) => id !== user.uid);
      const nextUsernames = { ...group.memberUsernames };
      delete nextUsernames[user.uid];

      try {
        await updateDoc(doc(db, 'chatGroups', groupId), {
          memberIds: nextIds,
          memberUsernames: nextUsernames,
          updatedAt: serverTimestamp(),
        });
        setActiveGroupId((prev) => (prev === groupId ? null : prev));
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `chatGroups/${groupId}`);
      }
    },
    [user, groups]
  );

  const deleteGroup = useCallback(
    async (groupId: string) => {
      if (!user) return;
      const group = groups.find((g) => g.id === groupId);
      if (!group || group.ownerId !== user.uid) return;

      try {
        // Delete bounded recent messages and private music rooms first, then parent doc
        const [msgsSnap, roomsSnap] = await Promise.all([
          getDocs(query(collection(db, 'chatGroups', groupId, 'messages'), limit(100))),
          getDocs(query(collection(db, 'chatGroups', groupId, 'rooms'), limit(5))),
        ]);
        if (!msgsSnap.empty || !roomsSnap.empty) {
          const batch = writeBatch(db);
          msgsSnap.docs.forEach((d) => batch.delete(d.ref));
          roomsSnap.docs.forEach((d) => batch.delete(d.ref));
          await batch.commit();
        }
        await deleteDoc(doc(db, 'chatGroups', groupId));
        setActiveGroupId((prev) => (prev === groupId ? null : prev));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `chatGroups/${groupId}`);
      }
    },
    [user, groups]
  );

  const openCreateModal = useCallback(() => setIsCreateModalOpen(true), []);
  const closeCreateModal = useCallback(() => setIsCreateModalOpen(false), []);
  const clearChatError = useCallback(() => setChatError(null), []);

  const value = useMemo<ChatContextValue>(
    () => ({
      groups,
      activeGroupId,
      setActiveGroupId,
      chatLoading,
      chatError,
      clearChatError,
      isCreateModalOpen,
      openCreateModal,
      closeCreateModal,
      createGroup,
      addMemberByUsername,
      sendMessage,
      leaveGroup,
      deleteGroup,
    }),
    [
      groups,
      activeGroupId,
      chatLoading,
      chatError,
      clearChatError,
      isCreateModalOpen,
      openCreateModal,
      closeCreateModal,
      createGroup,
      addMemberByUsername,
      sendMessage,
      leaveGroup,
      deleteGroup,
    ]
  );

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export function useChat(): ChatContextValue {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error('useChat must be used inside ChatProvider.');
  return ctx;
}
