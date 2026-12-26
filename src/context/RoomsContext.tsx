import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { Track } from '../types/music';
import type {
  ActiveRoomSession,
  GroupListeningRoom,
  LiveRoom,
  LiveRoomMessage,
  SharedTrackPayload,
} from '../types/social';
import { useAuth } from './AuthContext';
import { sharedTrackToTrack, toSharedTrackPayload, useChat } from './ChatContext';
import { usePlayer } from './PlayerContext';

export type SocialViewTab = 'groups' | 'rooms' | 'live';

export type RoomTarget =
  | { kind: 'group'; groupId: string; roomId: 'room_1' | 'room_2' }
  | { kind: 'live'; roomId: string };

interface CreateLiveRoomInput {
  title: string;
  description?: string;
  initialTrack?: Track | null;
}

interface RoomsContextValue {
  activeGroupRooms: GroupListeningRoom[];
  groupRoomsLoading: boolean;
  liveRooms: LiveRoom[];
  liveRoomsLoading: boolean;
  activeRoomSession: ActiveRoomSession | null;
  activeGroupRoomDoc: GroupListeningRoom | null;
  activeLiveRoomDoc: LiveRoom | null;
  activeLiveRoomMessages: LiveRoomMessage[];
  activeLiveMessagesLoading: boolean;
  requestedSocialTab: SocialViewTab | null;
  clearRequestedSocialTab: () => void;
  requestSocialTab: (tab: SocialViewTab) => void;
  ensureGroupRooms: (groupId: string) => Promise<void>;
  renameGroupRoom: (groupId: string, slot: 1 | 2, name: string) => Promise<void>;
  joinGroupRoom: (
    groupId: string,
    slot: 1 | 2,
    opts?: { beforePlay?: () => Promise<void> | void }
  ) => Promise<void>;
  createLiveRoom: (
    input: CreateLiveRoomInput,
    opts?: { beforePlay?: () => Promise<void> | void }
  ) => Promise<string>;
  joinLiveRoom: (
    roomId: string,
    opts?: { beforePlay?: () => Promise<void> | void }
  ) => Promise<void>;
  leaveRoom: () => void;
  playTrackInRoom: (target: RoomTarget, track: Track) => Promise<void>;
  enqueueTrackInRoom: (
    target: RoomTarget,
    track: Track,
    opts?: { autoPlayIfIdle?: boolean }
  ) => Promise<{ startedPlaying: boolean }>;
  removeTrackFromRoomQueue: (target: RoomTarget, index: number) => Promise<void>;
  moveRoomQueueItem: (target: RoomTarget, fromIndex: number, toIndex: number) => Promise<void>;
  clearRoomQueue: (target: RoomTarget) => Promise<void>;
  toggleRoomPlayPause: (target: RoomTarget) => Promise<void>;
  skipRoomNext: (target: RoomTarget) => Promise<void>;
  sendLiveRoomMessage: (roomId: string, text: string, track?: Track | null) => Promise<void>;
  deleteLiveRoom: (roomId: string) => Promise<void>;
}

const RoomsContext = createContext<RoomsContextValue | null>(null);

function isShareableTrack(track: Track): boolean {
  return (
    track.providerId !== 'local' &&
    !track.streamUrl?.startsWith('blob:') &&
    !track.isDemoSynth
  );
}

function parseSharedTrack(raw: unknown): SharedTrackPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.title !== 'string') return null;
  return {
    id: r.id,
    title: r.title,
    artist: typeof r.artist === 'string' ? r.artist : 'Unknown Artist',
    providerId: typeof r.providerId === 'string' ? r.providerId : 'audius',
    providerTrackId: typeof r.providerTrackId === 'string' ? r.providerTrackId : r.id,
    availability: (r.availability as Track['availability']) ?? 'full',
    artworkUrl: typeof r.artworkUrl === 'string' ? r.artworkUrl : undefined,
    durationSec: typeof r.durationSec === 'number' ? r.durationSec : 0,
    streamUrl: typeof r.streamUrl === 'string' ? r.streamUrl : undefined,
    isLive: typeof r.isLive === 'boolean' ? r.isLive : undefined,
  };
}

function parseGroupRoomDoc(
  data: Record<string, unknown>,
  fallbackGroupId: string,
  fallbackRoomId: string
): GroupListeningRoom {
  const id = data.id === 'room_2' || fallbackRoomId === 'room_2' ? 'room_2' : 'room_1';
  const slot: 1 | 2 = id === 'room_2' ? 2 : 1;
  const startedAtRaw = data.startedAt as { toMillis?: () => number } | undefined;
  const updatedAtRaw = data.updatedAt as { toDate?: () => Date } | undefined;
  return {
    id,
    groupId: String(data.groupId ?? fallbackGroupId),
    slot,
    name: String(data.name ?? `Music Room ${slot}`),
    currentTrack: parseSharedTrack(data.currentTrack),
    isPlaying: Boolean(data.isPlaying),
    positionSec: typeof data.positionSec === 'number' ? data.positionSec : 0,
    startedAtMs: startedAtRaw?.toMillis ? startedAtRaw.toMillis() : null,
    queue: Array.isArray(data.queue)
      ? data.queue.map(parseSharedTrack).filter((t): t is SharedTrackPayload => Boolean(t))
      : [],
    hostId: String(data.hostId ?? ''),
    hostUsername: String(data.hostUsername ?? ''),
    updatedBy: String(data.updatedBy ?? ''),
    updatedByUsername: String(data.updatedByUsername ?? ''),
    updatedAt: updatedAtRaw?.toDate?.()?.toISOString?.() ?? new Date().toISOString(),
  };
}

function parseLiveRoomDoc(data: Record<string, unknown>, fallbackId: string): LiveRoom {
  const startedAtRaw = data.startedAt as { toMillis?: () => number } | undefined;
  const createdAtRaw = data.createdAt as { toDate?: () => Date } | undefined;
  const updatedAtRaw = data.updatedAt as { toDate?: () => Date } | undefined;
  return {
    id: String(data.id ?? fallbackId),
    title: String(data.title ?? 'Live Room'),
    description: String(data.description ?? ''),
    visibility: 'public',
    hostId: String(data.hostId ?? ''),
    hostName: String(data.hostName ?? 'Host'),
    hostUsername: String(data.hostUsername ?? ''),
    currentTrack: parseSharedTrack(data.currentTrack),
    isPlaying: Boolean(data.isPlaying),
    positionSec: typeof data.positionSec === 'number' ? data.positionSec : 0,
    startedAtMs: startedAtRaw?.toMillis ? startedAtRaw.toMillis() : null,
    queue: Array.isArray(data.queue)
      ? data.queue.map(parseSharedTrack).filter((t): t is SharedTrackPayload => Boolean(t))
      : [],
    updatedBy: String(data.updatedBy ?? ''),
    updatedByUsername: String(data.updatedByUsername ?? ''),
    createdAt: createdAtRaw?.toDate?.()?.toISOString?.() ?? new Date().toISOString(),
    updatedAt: updatedAtRaw?.toDate?.()?.toISOString?.() ?? new Date().toISOString(),
  };
}

function getRoomDocRef(target: RoomTarget) {
  return target.kind === 'group'
    ? doc(db, 'chatGroups', target.groupId, 'rooms', target.roomId)
    : doc(db, 'liveRooms', target.roomId);
}

function computeTargetPosition(room: {
  positionSec: number;
  isPlaying: boolean;
  startedAtMs: number | null;
  currentTrack: SharedTrackPayload | null;
}): number {
  const base = Math.max(0, room.positionSec || 0);
  if (!room.isPlaying || !room.startedAtMs) return base;
  const elapsed = Math.max(0, (Date.now() - room.startedAtMs) / 1000);
  const rawPos = base + elapsed;
  const dur = room.currentTrack?.durationSec ?? 0;
  if (dur > 0 && !room.currentTrack?.isLive) {
    return Math.min(dur, rawPos);
  }
  return Math.min(86400, rawPos);
}

export function RoomsProvider({ children }: { children: React.ReactNode }) {
  const { user, profile, authReady } = useAuth();
  const { activeGroupId, groups } = useChat();
  const {
    currentTrack,
    isPlaying,
    playTrack,
    pausePlayback,
    resumePlayback,
    seek,
    setExternalTrackEndHandler,
    rememberTrack,
  } = usePlayer();

  const uid = user?.uid ?? null;
  const [activeGroupRooms, setActiveGroupRooms] = useState<GroupListeningRoom[]>([]);
  const [groupRoomsLoading, setGroupRoomsLoading] = useState(false);

  const [liveRooms, setLiveRooms] = useState<LiveRoom[]>([]);
  const [liveRoomsLoading, setLiveRoomsLoading] = useState(false);

  const [activeRoomSession, setActiveRoomSession] = useState<ActiveRoomSession | null>(null);
  const [activeGroupRoomDoc, setActiveGroupRoomDoc] = useState<GroupListeningRoom | null>(null);
  const [activeLiveRoomDoc, setActiveLiveRoomDoc] = useState<LiveRoom | null>(null);
  const [activeLiveRoomMessages, setActiveLiveRoomMessages] = useState<LiveRoomMessage[]>([]);
  const [activeLiveMessagesLoading, setActiveLiveMessagesLoading] = useState(false);

  const [requestedSocialTab, setRequestedSocialTab] = useState<SocialViewTab | null>(null);

  const ensuredGroupsRef = useRef<Set<string>>(new Set());
  const syncSignatureRef = useRef<string>('');
  const advancingEndRef = useRef<string>('');
  const beforePlayRef = useRef<(() => Promise<void> | void) | null>(null);

  const playerStateRef = useRef({
    currentTrack,
    isPlaying,
    playTrack,
    pausePlayback,
    resumePlayback,
    seek,
    rememberTrack,
  });
  playerStateRef.current = {
    currentTrack,
    isPlaying,
    playTrack,
    pausePlayback,
    resumePlayback,
    seek,
    rememberTrack,
  };

  const ensureGroupRooms = useCallback(
    async (groupId: string) => {
      if (!user || !profile || !groupId) return;
      try {
        const snap = await getDocs(collection(db, 'chatGroups', groupId, 'rooms'));
        const existingIds = new Set(snap.docs.map((d) => d.id));
        const missing: Array<1 | 2> = [];
        if (!existingIds.has('room_1')) missing.push(1);
        if (!existingIds.has('room_2')) missing.push(2);
        if (missing.length === 0) return;

        const batch = writeBatch(db);
        for (const slot of missing) {
          const roomId = `room_${slot}`;
          batch.set(doc(db, 'chatGroups', groupId, 'rooms', roomId), {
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
        await batch.commit();
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.WRITE, `chatGroups/${groupId}/rooms`);
        } catch {
          // Handled cleanly
        }
      }
    },
    [user, profile]
  );

  // Listen to the 2 private Music Rooms of the currently selected chat group
  useEffect(() => {
    if (!authReady || !uid || !activeGroupId) {
      setActiveGroupRooms([]);
      setGroupRoomsLoading(false);
      return;
    }

    setGroupRoomsLoading(true);
    const q = query(collection(db, 'chatGroups', activeGroupId, 'rooms'), limit(2));
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const parsed = snap.docs
          .map((d) => parseGroupRoomDoc(d.data() as Record<string, unknown>, activeGroupId, d.id))
          .sort((a, b) => a.slot - b.slot);
        setActiveGroupRooms(parsed);
        setGroupRoomsLoading(false);

        if (parsed.length < 2 && !ensuredGroupsRef.current.has(activeGroupId)) {
          ensuredGroupsRef.current.add(activeGroupId);
          ensureGroupRooms(activeGroupId).catch(() => undefined);
        }
      },
      (error) => {
        setGroupRoomsLoading(false);
        try {
          handleFirestoreError(error, OperationType.LIST, `chatGroups/${activeGroupId}/rooms`);
        } catch {
          // Already logged
        }
      }
    );

    return () => unsubscribe();
  }, [authReady, uid, activeGroupId, ensureGroupRooms]);

  // Drop active group room session if user leaves/loses access to that group
  useEffect(() => {
    if (
      activeRoomSession?.kind === 'group' &&
      groups.length > 0 &&
      !groups.some((g) => g.id === activeRoomSession.groupId)
    ) {
      setActiveRoomSession(null);
      setActiveGroupRoomDoc(null);
    }
  }, [groups, activeRoomSession]);

  // Listen to all Public Live Rooms worldwide (open to guests & signed-in users)
  useEffect(() => {
    if (!authReady) return;
    setLiveRoomsLoading(true);
    const q = query(
      collection(db, 'liveRooms'),
      where('visibility', '==', 'public'),
      limit(30)
    );

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const parsed = snap.docs
          .map((d) => parseLiveRoomDoc(d.data() as Record<string, unknown>, d.id))
          .sort((a, b) => {
            if (a.isPlaying !== b.isPlaying) return a.isPlaying ? -1 : 1;
            return b.updatedAt.localeCompare(a.updatedAt);
          });
        setLiveRooms(parsed);
        setLiveRoomsLoading(false);
      },
      (error) => {
        setLiveRoomsLoading(false);
        try {
          handleFirestoreError(error, OperationType.LIST, 'liveRooms');
        } catch {
          // Already logged
        }
      }
    );

    return () => unsubscribe();
  }, [authReady]);

  // Live single-doc listener + synchronized audio reconciliation for activeRoomSession
  useEffect(() => {
    if (!activeRoomSession) {
      setActiveGroupRoomDoc(null);
      setActiveLiveRoomDoc(null);
      setActiveLiveRoomMessages([]);
      syncSignatureRef.current = '';
      setExternalTrackEndHandler(null);
      return;
    }

    const sessionRef =
      activeRoomSession.kind === 'group'
        ? doc(db, 'chatGroups', activeRoomSession.groupId, 'rooms', activeRoomSession.roomId)
        : doc(db, 'liveRooms', activeRoomSession.roomId);

    const reconcilePlayback = async (room: {
      currentTrack: SharedTrackPayload | null;
      isPlaying: boolean;
      positionSec: number;
      startedAtMs: number | null;
    }) => {
      const p = playerStateRef.current;
      if (!room.currentTrack) {
        if (p.isPlaying) p.pausePlayback();
        syncSignatureRef.current = 'empty';
        return;
      }

      const sig = `${room.currentTrack.id}|${room.isPlaying ? '1' : '0'}|${room.startedAtMs ?? 'n'}|${Math.round(room.positionSec)}`;
      if (sig === syncSignatureRef.current) return;
      const prevSig = syncSignatureRef.current;
      syncSignatureRef.current = sig;

      const trackObj = sharedTrackToTrack(room.currentTrack);
      p.rememberTrack(trackObj);
      const targetPos = computeTargetPosition(room);
      const sameTrackLoaded = p.currentTrack?.id === trackObj.id;

      if (!sameTrackLoaded || !prevSig) {
        if (room.isPlaying && beforePlayRef.current) {
          await beforePlayRef.current();
        }
        p.playTrack(trackObj, [trackObj]);
        if (targetPos > 2 && !trackObj.isLive) {
          window.setTimeout(() => {
            playerStateRef.current.seek(targetPos);
          }, 260);
        }
        if (!room.isPlaying) {
          window.setTimeout(() => {
            playerStateRef.current.pausePlayback();
          }, 180);
        }
        return;
      }

      if (room.isPlaying) {
        if (targetPos > 2 && !trackObj.isLive) {
          p.seek(targetPos);
        }
        if (!p.isPlaying) {
          if (beforePlayRef.current) {
            await beforePlayRef.current();
          }
          p.resumePlayback();
        }
      } else if (p.isPlaying) {
        p.pausePlayback();
      }
    };

    const unsubRoom = onSnapshot(
      sessionRef,
      (snap) => {
        if (!snap.exists()) {
          setActiveRoomSession(null);
          setActiveGroupRoomDoc(null);
          setActiveLiveRoomDoc(null);
          return;
        }
        const raw = snap.data() as Record<string, unknown>;
        if (activeRoomSession.kind === 'group') {
          const parsed = parseGroupRoomDoc(raw, activeRoomSession.groupId, activeRoomSession.roomId);
          setActiveGroupRoomDoc(parsed);
          setActiveLiveRoomDoc(null);
          reconcilePlayback(parsed).catch(() => undefined);
        } else {
          const parsed = parseLiveRoomDoc(raw, activeRoomSession.roomId);
          setActiveLiveRoomDoc(parsed);
          setActiveGroupRoomDoc(null);
          reconcilePlayback(parsed).catch(() => undefined);
        }
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, sessionRef.path);
        } catch {
          // Already logged
        }
      }
    );

    let unsubMsgs: (() => void) | undefined;
    if (activeRoomSession.kind === 'live') {
      setActiveLiveMessagesLoading(true);
      const msgsQuery = query(
        collection(db, 'liveRooms', activeRoomSession.roomId, 'messages'),
        orderBy('createdAt', 'desc'),
        limit(60)
      );
      unsubMsgs = onSnapshot(
        msgsQuery,
        (snap) => {
          const list: LiveRoomMessage[] = snap.docs
            .map((d) => {
              const data = d.data() as Record<string, unknown>;
              const created = data.createdAt as { toDate?: () => Date } | undefined;
              return {
                id: String(data.id ?? d.id),
                roomId: String(data.roomId ?? activeRoomSession.roomId),
                senderId: String(data.senderId ?? ''),
                senderName: String(data.senderName ?? 'Listener'),
                senderUsername: String(data.senderUsername ?? ''),
                text: String(data.text ?? ''),
                sharedTrack: parseSharedTrack(data.sharedTrack) ?? undefined,
                createdAt: created?.toDate?.()?.toISOString?.() ?? new Date().toISOString(),
              };
            })
            .reverse();
          setActiveLiveRoomMessages(list);
          setActiveLiveMessagesLoading(false);
        },
        (error) => {
          setActiveLiveMessagesLoading(false);
          try {
            handleFirestoreError(
              error,
              OperationType.LIST,
              `liveRooms/${activeRoomSession.roomId}/messages`
            );
          } catch {
            // Logged cleanly
          }
        }
      );
    } else {
      setActiveLiveRoomMessages([]);
      setActiveLiveMessagesLoading(false);
    }

    return () => {
      unsubRoom();
      unsubMsgs?.();
    };
  }, [activeRoomSession, setExternalTrackEndHandler]);

  const advanceRoomOnEnd = useCallback(
    async (session: ActiveRoomSession, endedTrack: Track) => {
      if (!user || !profile) {
        playerStateRef.current.pausePlayback();
        return;
      }
      const key = `${session.kind}:${session.kind === 'group' ? `${session.groupId}:${session.roomId}` : session.roomId}:${endedTrack.id}`;
      if (advancingEndRef.current === key) return;
      advancingEndRef.current = key;
      window.setTimeout(() => {
        if (advancingEndRef.current === key) advancingEndRef.current = '';
      }, 2500);

      const ref = getRoomDocRef(session);
      try {
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists()) return;
          const data = snap.data() as Record<string, unknown>;
          const cur = parseSharedTrack(data.currentTrack);
          // Only advance if this exact track is still the active room track
          if (!cur || cur.id !== endedTrack.id) return;

          const qList = Array.isArray(data.queue)
            ? data.queue.map(parseSharedTrack).filter((t): t is SharedTrackPayload => Boolean(t))
            : [];

          if (qList.length > 0) {
            const [next, ...rest] = qList;
            tx.update(ref, {
              currentTrack: next,
              queue: rest,
              isPlaying: true,
              positionSec: 0,
              startedAt: serverTimestamp(),
              updatedBy: user.uid,
              updatedByUsername: profile.username,
              updatedAt: serverTimestamp(),
            });
          } else {
            tx.update(ref, {
              isPlaying: false,
              positionSec: 0,
              startedAt: deleteField(),
              updatedBy: user.uid,
              updatedByUsername: profile.username,
              updatedAt: serverTimestamp(),
            });
          }
        });
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.UPDATE, ref.path);
        } catch {
          // Handled cleanly
        }
      }
    },
    [user, profile]
  );

  // Wire track-end handler to synced room playback instead of personal playlist loop while tuned into a room
  useEffect(() => {
    if (!activeRoomSession) {
      setExternalTrackEndHandler(null);
      return;
    }
    setExternalTrackEndHandler((endedTrack) => {
      advanceRoomOnEnd(activeRoomSession, endedTrack).catch(() => undefined);
    });
    return () => setExternalTrackEndHandler(null);
  }, [activeRoomSession, advanceRoomOnEnd, setExternalTrackEndHandler]);

  const joinGroupRoom = useCallback(
    async (groupId: string, slot: 1 | 2, opts?: { beforePlay?: () => Promise<void> | void }) => {
      if (!user || !profile) throw new Error('Please sign in first to join a private music room.');
      if (opts?.beforePlay) beforePlayRef.current = opts.beforePlay;
      await ensureGroupRooms(groupId);
      syncSignatureRef.current = '';
      setActiveRoomSession({ kind: 'group', groupId, roomId: slot === 2 ? 'room_2' : 'room_1' });
    },
    [user, profile, ensureGroupRooms]
  );

  const renameGroupRoom = useCallback(
    async (groupId: string, slot: 1 | 2, rawName: string) => {
      if (!user || !profile) throw new Error('Please sign in first.');
      const cleanName = rawName.trim().slice(0, 60);
      if (!cleanName) throw new Error('Room name cannot be empty.');
      await ensureGroupRooms(groupId);
      const roomId = slot === 2 ? 'room_2' : 'room_1';
      try {
        await updateDoc(doc(db, 'chatGroups', groupId, 'rooms', roomId), {
          name: cleanName,
          updatedBy: user.uid,
          updatedByUsername: profile.username,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `chatGroups/${groupId}/rooms/${roomId}`);
      }
    },
    [user, profile, ensureGroupRooms]
  );

  const createLiveRoom = useCallback(
    async (input: CreateLiveRoomInput, opts?: { beforePlay?: () => Promise<void> | void }) => {
      if (!user || !profile) throw new Error('Please sign in first to start a public live room.');
      const title = input.title.trim().slice(0, 60);
      if (!title) throw new Error('Please enter a Live Room title.');
      const description = (input.description ?? '').trim().slice(0, 200);
      if (opts?.beforePlay) beforePlayRef.current = opts.beforePlay;

      const roomId = `live_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const payload: Record<string, unknown> = {
        id: roomId,
        title,
        description,
        visibility: 'public',
        hostId: user.uid,
        hostName: (profile.displayName || user.displayName || 'Listener').slice(0, 60),
        hostUsername: profile.username,
        isPlaying: false,
        positionSec: 0,
        queue: [],
        updatedBy: user.uid,
        updatedByUsername: profile.username,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      if (input.initialTrack && isShareableTrack(input.initialTrack)) {
        payload.currentTrack = toSharedTrackPayload(input.initialTrack);
        payload.isPlaying = true;
        payload.startedAt = serverTimestamp();
      }

      try {
        await setDoc(doc(db, 'liveRooms', roomId), payload);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `liveRooms/${roomId}`);
      }

      syncSignatureRef.current = '';
      setActiveRoomSession({ kind: 'live', roomId });
      return roomId;
    },
    [user, profile]
  );

  const joinLiveRoom = useCallback(
    async (roomId: string, opts?: { beforePlay?: () => Promise<void> | void }) => {
      if (opts?.beforePlay) beforePlayRef.current = opts.beforePlay;
      syncSignatureRef.current = '';
      setActiveRoomSession({ kind: 'live', roomId });
    },
    []
  );

  const leaveRoom = useCallback(() => {
    setActiveRoomSession(null);
    setActiveGroupRoomDoc(null);
    setActiveLiveRoomDoc(null);
    syncSignatureRef.current = '';
    setExternalTrackEndHandler(null);
    playerStateRef.current.pausePlayback();
  }, [setExternalTrackEndHandler]);

  const playTrackInRoom = useCallback(
    async (target: RoomTarget, track: Track) => {
      if (!user || !profile) throw new Error('Please sign in first to change room playback.');
      if (!isShareableTrack(track)) {
        throw new Error('Only streamable tracks can be shared into a synced room.');
      }
      if (target.kind === 'group') {
        await ensureGroupRooms(target.groupId);
      }
      rememberTrack(track);
      const ref = getRoomDocRef(target);
      try {
        await updateDoc(ref, {
          currentTrack: toSharedTrackPayload(track),
          isPlaying: true,
          positionSec: 0,
          startedAt: serverTimestamp(),
          updatedBy: user.uid,
          updatedByUsername: profile.username,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, ref.path);
      }
    },
    [user, profile, ensureGroupRooms, rememberTrack]
  );

  const enqueueTrackInRoom = useCallback(
    async (
      target: RoomTarget,
      track: Track,
      opts?: { autoPlayIfIdle?: boolean }
    ): Promise<{ startedPlaying: boolean }> => {
      if (!user || !profile) throw new Error('Please sign in first to add songs to the room queue.');
      if (!isShareableTrack(track)) {
        throw new Error('Only streamable tracks can be queued in a synced room.');
      }
      if (target.kind === 'group') {
        await ensureGroupRooms(target.groupId);
      }
      rememberTrack(track);
      const payload = toSharedTrackPayload(track);
      const ref = getRoomDocRef(target);
      let startedPlaying = false;

      try {
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists()) throw new Error('Listening room no longer exists.');
          const data = snap.data() as Record<string, unknown>;
          const cur = parseSharedTrack(data.currentTrack);
          const qList = Array.isArray(data.queue)
            ? data.queue.map(parseSharedTrack).filter((t): t is SharedTrackPayload => Boolean(t))
            : [];

          if (!cur && opts?.autoPlayIfIdle !== false) {
            startedPlaying = true;
            tx.update(ref, {
              currentTrack: payload,
              isPlaying: true,
              positionSec: 0,
              startedAt: serverTimestamp(),
              updatedBy: user.uid,
              updatedByUsername: profile.username,
              updatedAt: serverTimestamp(),
            });
            return;
          }

          if (qList.length >= 25) {
            throw new Error('Room queue has reached the 25-song limit.');
          }
          tx.update(ref, {
            queue: [...qList, payload],
            updatedBy: user.uid,
            updatedByUsername: profile.username,
            updatedAt: serverTimestamp(),
          });
        });
      } catch (error) {
        if (error instanceof Error && error.message.includes('limit')) throw error;
        handleFirestoreError(error, OperationType.UPDATE, ref.path);
      }

      return { startedPlaying };
    },
    [user, profile, ensureGroupRooms, rememberTrack]
  );

  const removeTrackFromRoomQueue = useCallback(
    async (target: RoomTarget, index: number) => {
      if (!user || !profile) throw new Error('Please sign in first.');
      const ref = getRoomDocRef(target);
      try {
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists()) return;
          const data = snap.data() as Record<string, unknown>;
          const qList = Array.isArray(data.queue)
            ? data.queue.map(parseSharedTrack).filter((t): t is SharedTrackPayload => Boolean(t))
            : [];
          if (index < 0 || index >= qList.length) return;
          const next = [...qList];
          next.splice(index, 1);
          tx.update(ref, {
            queue: next,
            updatedBy: user.uid,
            updatedByUsername: profile.username,
            updatedAt: serverTimestamp(),
          });
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, ref.path);
      }
    },
    [user, profile]
  );

  const moveRoomQueueItem = useCallback(
    async (target: RoomTarget, fromIndex: number, toIndex: number) => {
      if (!user || !profile) throw new Error('Please sign in first.');
      const ref = getRoomDocRef(target);
      try {
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists()) return;
          const data = snap.data() as Record<string, unknown>;
          const qList = Array.isArray(data.queue)
            ? data.queue.map(parseSharedTrack).filter((t): t is SharedTrackPayload => Boolean(t))
            : [];
          if (
            fromIndex === toIndex ||
            fromIndex < 0 ||
            toIndex < 0 ||
            fromIndex >= qList.length ||
            toIndex >= qList.length
          ) {
            return;
          }
          const next = [...qList];
          const [moved] = next.splice(fromIndex, 1);
          next.splice(toIndex, 0, moved);
          tx.update(ref, {
            queue: next,
            updatedBy: user.uid,
            updatedByUsername: profile.username,
            updatedAt: serverTimestamp(),
          });
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, ref.path);
      }
    },
    [user, profile]
  );

  const clearRoomQueue = useCallback(
    async (target: RoomTarget) => {
      if (!user || !profile) throw new Error('Please sign in first.');
      const ref = getRoomDocRef(target);
      try {
        await updateDoc(ref, {
          queue: [],
          updatedBy: user.uid,
          updatedByUsername: profile.username,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, ref.path);
      }
    },
    [user, profile]
  );

  const toggleRoomPlayPause = useCallback(
    async (target: RoomTarget) => {
      if (!user || !profile) throw new Error('Please sign in first.');
      const ref = getRoomDocRef(target);
      try {
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists()) return;
          const data = snap.data() as Record<string, unknown>;
          const cur = parseSharedTrack(data.currentTrack);
          const qList = Array.isArray(data.queue)
            ? data.queue.map(parseSharedTrack).filter((t): t is SharedTrackPayload => Boolean(t))
            : [];
          const startedAtRaw = data.startedAt as { toMillis?: () => number } | undefined;
          const currentlyPlaying = Boolean(data.isPlaying);
          const basePos = typeof data.positionSec === 'number' ? data.positionSec : 0;

          if (!cur && qList.length > 0) {
            const [next, ...rest] = qList;
            tx.update(ref, {
              currentTrack: next,
              queue: rest,
              isPlaying: true,
              positionSec: 0,
              startedAt: serverTimestamp(),
              updatedBy: user.uid,
              updatedByUsername: profile.username,
              updatedAt: serverTimestamp(),
            });
            return;
          }
          if (!cur) return;

          if (currentlyPlaying) {
            const elapsed = computeTargetPosition({
              currentTrack: cur,
              isPlaying: true,
              positionSec: basePos,
              startedAtMs: startedAtRaw?.toMillis ? startedAtRaw.toMillis() : null,
            });
            tx.update(ref, {
              isPlaying: false,
              positionSec: Math.round(elapsed * 10) / 10,
              startedAt: deleteField(),
              updatedBy: user.uid,
              updatedByUsername: profile.username,
              updatedAt: serverTimestamp(),
            });
          } else {
            tx.update(ref, {
              isPlaying: true,
              positionSec: Math.max(0, Math.min(86400, basePos)),
              startedAt: serverTimestamp(),
              updatedBy: user.uid,
              updatedByUsername: profile.username,
              updatedAt: serverTimestamp(),
            });
          }
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, ref.path);
      }
    },
    [user, profile]
  );

  const skipRoomNext = useCallback(
    async (target: RoomTarget) => {
      if (!user || !profile) throw new Error('Please sign in first.');
      const ref = getRoomDocRef(target);
      try {
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists()) return;
          const data = snap.data() as Record<string, unknown>;
          const qList = Array.isArray(data.queue)
            ? data.queue.map(parseSharedTrack).filter((t): t is SharedTrackPayload => Boolean(t))
            : [];

          if (qList.length > 0) {
            const [next, ...rest] = qList;
            tx.update(ref, {
              currentTrack: next,
              queue: rest,
              isPlaying: true,
              positionSec: 0,
              startedAt: serverTimestamp(),
              updatedBy: user.uid,
              updatedByUsername: profile.username,
              updatedAt: serverTimestamp(),
            });
          } else {
            tx.update(ref, {
              isPlaying: false,
              positionSec: 0,
              startedAt: deleteField(),
              updatedBy: user.uid,
              updatedByUsername: profile.username,
              updatedAt: serverTimestamp(),
            });
          }
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, ref.path);
      }
    },
    [user, profile]
  );

  const sendLiveRoomMessage = useCallback(
    async (roomId: string, rawText: string, track?: Track | null) => {
      if (!user || !profile) throw new Error('Please sign in to chat in this live room.');
      const text = rawText.trim().slice(0, 1000);
      const validTrack = track && isShareableTrack(track) ? track : null;
      if (!text && !validTrack) return;

      const msgId = `lmsg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const payload: Record<string, unknown> = {
        id: msgId,
        roomId,
        senderId: user.uid,
        senderName: (profile.displayName || user.displayName || 'Listener').slice(0, 60),
        senderUsername: profile.username,
        text,
        createdAt: serverTimestamp(),
      };
      if (validTrack) {
        payload.sharedTrack = toSharedTrackPayload(validTrack);
      }

      try {
        await setDoc(doc(db, 'liveRooms', roomId, 'messages', msgId), payload);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `liveRooms/${roomId}/messages/${msgId}`);
      }
    },
    [user, profile]
  );

  const deleteLiveRoom = useCallback(
    async (roomId: string) => {
      if (!user) return;
      try {
        const msgsSnap = await getDocs(
          query(collection(db, 'liveRooms', roomId, 'messages'), limit(100))
        );
        if (!msgsSnap.empty) {
          const batch = writeBatch(db);
          msgsSnap.docs.forEach((d) => batch.delete(d.ref));
          await batch.commit();
        }
        await deleteDoc(doc(db, 'liveRooms', roomId));
        if (activeRoomSession?.kind === 'live' && activeRoomSession.roomId === roomId) {
          leaveRoom();
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `liveRooms/${roomId}`);
      }
    },
    [user, activeRoomSession, leaveRoom]
  );

  const requestSocialTab = useCallback((tab: SocialViewTab) => {
    setRequestedSocialTab(tab);
  }, []);

  const clearRequestedSocialTab = useCallback(() => {
    setRequestedSocialTab(null);
  }, []);

  const value = useMemo<RoomsContextValue>(
    () => ({
      activeGroupRooms,
      groupRoomsLoading,
      liveRooms,
      liveRoomsLoading,
      activeRoomSession,
      activeGroupRoomDoc,
      activeLiveRoomDoc,
      activeLiveRoomMessages,
      activeLiveMessagesLoading,
      requestedSocialTab,
      clearRequestedSocialTab,
      requestSocialTab,
      ensureGroupRooms,
      renameGroupRoom,
      joinGroupRoom,
      createLiveRoom,
      joinLiveRoom,
      leaveRoom,
      playTrackInRoom,
      enqueueTrackInRoom,
      removeTrackFromRoomQueue,
      moveRoomQueueItem,
      clearRoomQueue,
      toggleRoomPlayPause,
      skipRoomNext,
      sendLiveRoomMessage,
      deleteLiveRoom,
    }),
    [
      activeGroupRooms,
      groupRoomsLoading,
      liveRooms,
      liveRoomsLoading,
      activeRoomSession,
      activeGroupRoomDoc,
      activeLiveRoomDoc,
      activeLiveRoomMessages,
      activeLiveMessagesLoading,
      requestedSocialTab,
      clearRequestedSocialTab,
      requestSocialTab,
      ensureGroupRooms,
      renameGroupRoom,
      joinGroupRoom,
      createLiveRoom,
      joinLiveRoom,
      leaveRoom,
      playTrackInRoom,
      enqueueTrackInRoom,
      removeTrackFromRoomQueue,
      moveRoomQueueItem,
      clearRoomQueue,
      toggleRoomPlayPause,
      skipRoomNext,
      sendLiveRoomMessage,
      deleteLiveRoom,
    ]
  );

  return <RoomsContext.Provider value={value}>{children}</RoomsContext.Provider>;
}

export function useRooms(): RoomsContextValue {
  const ctx = useContext(RoomsContext);
  if (!ctx) throw new Error('useRooms must be used inside RoomsProvider.');
  return ctx;
}
