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
  RoomListenerInfo,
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
  leaveRoom: (opts?: { skipPause?: boolean }) => void;
  playTrackInRoom: (target: RoomTarget, track: Track) => Promise<void>;
  enqueueTrackInRoom: (
    target: RoomTarget,
    track: Track,
    opts?: { autoPlayIfIdle?: boolean }
  ) => Promise<{ startedPlaying: boolean }>;
  removeTrackFromRoomQueue: (target: RoomTarget, index: number) => Promise<void>;
  moveRoomQueueItem: (target: RoomTarget, fromIndex: number, toIndex: number) => Promise<void>;
  clearRoomQueue: (target: RoomTarget) => Promise<void>;
  startRoomQueue: (target: RoomTarget) => Promise<void>;
  skipRoomNext: (target: RoomTarget) => Promise<void>;
  sendLiveRoomMessage: (roomId: string, text: string, track?: Track | null) => Promise<void>;
  deleteLiveRoom: (roomId: string) => Promise<void>;
}

const RoomsContext = createContext<RoomsContextValue | null>(null);

const LISTENER_HEARTBEAT_MS = 12_000;
const LISTENER_STALE_MS = 28_000;

function isShareableTrack(track: Track): boolean {
  return (
    track.providerId !== 'local' &&
    !track.streamUrl?.startsWith('blob:') &&
    !track.isDemoSynth
  );
}

const VALID_AVAILABILITY = new Set<Track['availability']>([
  'full',
  'preview',
  'embed_only',
  'region_restricted',
  'unavailable',
  'local_synth_demo',
]);

function parseSharedTrack(raw: unknown): SharedTrackPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.title !== 'string') return null;

  const id = r.id.trim().slice(0, 160);
  const title = (r.title.trim() || 'Untitled').slice(0, 160);
  const artist =
    typeof r.artist === 'string' && r.artist.trim()
      ? r.artist.trim().slice(0, 120)
      : 'Unknown Artist';
  const providerId =
    typeof r.providerId === 'string' && r.providerId.trim()
      ? r.providerId.trim().slice(0, 64)
      : 'audius';
  const providerTrackId =
    typeof r.providerTrackId === 'string' && r.providerTrackId.trim()
      ? r.providerTrackId.trim().slice(0, 160)
      : id;

  if (!id || !providerTrackId) return null;

  const rawAvailability = r.availability as Track['availability'];
  const availability: Track['availability'] = VALID_AVAILABILITY.has(rawAvailability)
    ? rawAvailability
    : 'full';

  const durationSec =
    typeof r.durationSec === 'number' && Number.isFinite(r.durationSec)
      ? Math.max(0, Math.min(86400, r.durationSec))
      : 0;

  const parsed: SharedTrackPayload = {
    id,
    title,
    artist,
    providerId,
    providerTrackId,
    availability,
    durationSec,
  };

  if (
    typeof r.artworkUrl === 'string' &&
    r.artworkUrl.length > 0 &&
    r.artworkUrl.length <= 600 &&
    !r.artworkUrl.startsWith('data:')
  ) {
    parsed.artworkUrl = r.artworkUrl;
  }

  if (
    typeof r.streamUrl === 'string' &&
    r.streamUrl.length > 0 &&
    r.streamUrl.length <= 1000 &&
    !r.streamUrl.startsWith('blob:')
  ) {
    parsed.streamUrl = r.streamUrl;
  }

  if (typeof r.isLive === 'boolean') {
    parsed.isLive = r.isLive;
  }

  if (typeof r.addedBy === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(r.addedBy)) {
    parsed.addedBy = r.addedBy;
  }

  if (typeof r.addedByUsername === 'string' && /^[a-z0-9_]{3,30}$/.test(r.addedByUsername)) {
    parsed.addedByUsername = r.addedByUsername;
  }

  return parsed;
}

function parseActiveListeners(raw: unknown): Record<string, RoomListenerInfo> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, RoomListenerInfo> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!val || typeof val !== 'object') continue;
    const entry = val as Record<string, unknown>;
    const uid = typeof entry.uid === 'string' && entry.uid.trim() ? entry.uid.trim().slice(0, 128) : key.slice(0, 128);
    const lastSeenMs = typeof entry.lastSeenMs === 'number' && Number.isFinite(entry.lastSeenMs) ? entry.lastSeenMs : 0;
    if (!uid || lastSeenMs <= 0) continue;
    const username =
      typeof entry.username === 'string' && entry.username.trim()
        ? entry.username.trim().toLowerCase().slice(0, 30)
        : 'listener';
    const displayName =
      typeof entry.displayName === 'string' && entry.displayName.trim()
        ? entry.displayName.trim().slice(0, 60)
        : username;
    result[uid] = { uid, username, displayName, lastSeenMs };
  }
  return result;
}

function pruneStaleListeners(
  map: Record<string, RoomListenerInfo>,
  nowMs: number
): Record<string, RoomListenerInfo> {
  const clean: Record<string, RoomListenerInfo> = {};
  for (const [uid, info] of Object.entries(map)) {
    if (nowMs - info.lastSeenMs <= LISTENER_STALE_MS) {
      clean[uid] = info;
    }
  }
  return clean;
}

function getMaxLastSeenMs(map: Record<string, RoomListenerInfo>): number | null {
  let maxMs: number | null = null;
  for (const info of Object.values(map)) {
    if (maxMs === null || info.lastSeenMs > maxMs) {
      maxMs = info.lastSeenMs;
    }
  }
  return maxMs;
}

export function getRoomActiveListenerList(
  activeListeners: Record<string, RoomListenerInfo>,
  nowMs = Date.now()
): RoomListenerInfo[] {
  return Object.values(pruneStaleListeners(activeListeners, nowMs));
}

function computeStoppedPositionFromRaw(
  data: Record<string, unknown>,
  cur: SharedTrackPayload | null,
  nowMs: number
): number {
  const basePos =
    typeof data.positionSec === 'number' && Number.isFinite(data.positionSec)
      ? Math.max(0, data.positionSec)
      : 0;
  if (!Boolean(data.isPlaying) || !cur) {
    return basePos;
  }
  const startedAtRaw = data.startedAt as { toMillis?: () => number } | undefined;
  const startedAtMs = startedAtRaw?.toMillis ? startedAtRaw.toMillis() : null;
  if (!startedAtMs) return basePos;

  const rawListeners = parseActiveListeners(data.activeListeners);
  const liveListeners = pruneStaleListeners(rawListeners, nowMs);
  const hasLive = Object.keys(liveListeners).length > 0;
  const refMs = hasLive ? nowMs : (getMaxLastSeenMs(rawListeners) ?? startedAtMs);
  const elapsed = Math.max(0, (refMs - startedAtMs) / 1000);
  const rawPos = basePos + elapsed;

  if (cur.durationSec > 0 && !cur.isLive) {
    return Math.min(cur.durationSec, rawPos);
  }
  return Math.min(86400, rawPos);
}

function parseGroupRoomDoc(
  data: Record<string, unknown>,
  fallbackGroupId: string,
  fallbackRoomId: string
): GroupListeningRoom {
  const nowMs = Date.now();
  const id = data.id === 'room_2' || fallbackRoomId === 'room_2' ? 'room_2' : 'room_1';
  const slot: 1 | 2 = id === 'room_2' ? 2 : 1;
  const startedAtRaw = data.startedAt as { toMillis?: () => number } | undefined;
  const updatedAtRaw = data.updatedAt as { toDate?: () => Date } | undefined;
  const currentTrack = parseSharedTrack(data.currentTrack);
  const rawListeners = parseActiveListeners(data.activeListeners);
  const activeListeners = pruneStaleListeners(rawListeners, nowMs);
  const hasLiveListeners = Object.keys(activeListeners).length > 0;
  const effectiveIsPlaying = Boolean(data.isPlaying) && hasLiveListeners;
  const positionSec = effectiveIsPlaying
    ? (typeof data.positionSec === 'number' ? Math.max(0, data.positionSec) : 0)
    : computeStoppedPositionFromRaw(data, currentTrack, nowMs);

  return {
    id,
    groupId: String(data.groupId ?? fallbackGroupId),
    slot,
    name: String(data.name ?? `Music Room ${slot}`),
    currentTrack,
    isPlaying: effectiveIsPlaying,
    positionSec,
    startedAtMs: effectiveIsPlaying && startedAtRaw?.toMillis ? startedAtRaw.toMillis() : null,
    queue: Array.isArray(data.queue)
      ? data.queue.map(parseSharedTrack).filter((t): t is SharedTrackPayload => Boolean(t))
      : [],
    activeListeners,
    hostId: String(data.hostId ?? ''),
    hostUsername: String(data.hostUsername ?? ''),
    updatedBy: String(data.updatedBy ?? ''),
    updatedByUsername: String(data.updatedByUsername ?? ''),
    updatedAt: updatedAtRaw?.toDate?.()?.toISOString?.() ?? new Date().toISOString(),
  };
}

function parseLiveRoomDoc(data: Record<string, unknown>, fallbackId: string): LiveRoom {
  const nowMs = Date.now();
  const startedAtRaw = data.startedAt as { toMillis?: () => number } | undefined;
  const createdAtRaw = data.createdAt as { toDate?: () => Date } | undefined;
  const updatedAtRaw = data.updatedAt as { toDate?: () => Date } | undefined;
  const currentTrack = parseSharedTrack(data.currentTrack);
  const rawListeners = parseActiveListeners(data.activeListeners);
  const activeListeners = pruneStaleListeners(rawListeners, nowMs);
  const hasLiveListeners = Object.keys(activeListeners).length > 0;
  const effectiveIsPlaying = Boolean(data.isPlaying) && hasLiveListeners;
  const positionSec = effectiveIsPlaying
    ? (typeof data.positionSec === 'number' ? Math.max(0, data.positionSec) : 0)
    : computeStoppedPositionFromRaw(data, currentTrack, nowMs);

  return {
    id: String(data.id ?? fallbackId),
    title: String(data.title ?? 'Live Room'),
    description: String(data.description ?? ''),
    visibility: 'public',
    hostId: String(data.hostId ?? ''),
    hostName: String(data.hostName ?? 'Host'),
    hostUsername: String(data.hostUsername ?? ''),
    currentTrack,
    isPlaying: effectiveIsPlaying,
    positionSec,
    startedAtMs: effectiveIsPlaying && startedAtRaw?.toMillis ? startedAtRaw.toMillis() : null,
    queue: Array.isArray(data.queue)
      ? data.queue.map(parseSharedTrack).filter((t): t is SharedTrackPayload => Boolean(t))
      : [],
    activeListeners,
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
    isBuffering,
    positionSec,
    durationSec: playerDurationSec,
    playTrack,
    pausePlayback,
    resumePlayback,
    syncSeek,
    setBroadcastLock,
    setBeforePersonalPlayHandler,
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
  const finalizedStaleRef = useRef<Set<string>>(new Set());
  const syncSignatureRef = useRef<string>('');
  const advancingEndRef = useRef<string>('');
  const beforePlayRef = useRef<(() => Promise<void> | void) | null>(null);
  const activeSessionRef = useRef<ActiveRoomSession | null>(null);
  activeSessionRef.current = activeRoomSession;

  const activeRoomDocRef = useRef<{
    currentTrack: SharedTrackPayload | null;
    isPlaying: boolean;
    positionSec: number;
    startedAtMs: number | null;
  } | null>(null);

  const playerStateRef = useRef({
    currentTrack,
    isPlaying,
    isBuffering,
    positionSec,
    durationSec: playerDurationSec,
    playTrack,
    pausePlayback,
    resumePlayback,
    syncSeek,
    rememberTrack,
  });
  playerStateRef.current = {
    currentTrack,
    isPlaying,
    isBuffering,
    positionSec,
    durationSec: playerDurationSec,
    playTrack,
    pausePlayback,
    resumePlayback,
    syncSeek,
    rememberTrack,
  };

  const userProfileRef = useRef({ user, profile });
  userProfileRef.current = { user, profile };

  // Helper: Freeze any stale room doc whose last listener timed out without firing clean Leave
  const finalizeStaleRoomIfNeeded = useCallback(
    (target: RoomTarget, raw: Record<string, unknown>, updatedAtIso: string) => {
      const { user: u, profile: p } = userProfileRef.current;
      if (!u || !p) return;
      const nowMs = Date.now();
      const rawListeners = parseActiveListeners(raw.activeListeners);
      const liveListeners = pruneStaleListeners(rawListeners, nowMs);
      if (!Boolean(raw.isPlaying) || Object.keys(liveListeners).length > 0) return;

      const dedupeKey = `${target.kind}:${target.kind === 'group' ? `${target.groupId}_${target.roomId}` : target.roomId}:${updatedAtIso}`;
      if (finalizedStaleRef.current.has(dedupeKey)) return;
      finalizedStaleRef.current.add(dedupeKey);

      const ref = getRoomDocRef(target);
      runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const data = snap.data() as Record<string, unknown>;
        const txNow = Date.now();
        const txListeners = pruneStaleListeners(parseActiveListeners(data.activeListeners), txNow);
        if (!Boolean(data.isPlaying) || Object.keys(txListeners).length > 0) return;

        const cur = parseSharedTrack(data.currentTrack);
        const stoppedSec = computeStoppedPositionFromRaw(data, cur, txNow);
        tx.update(ref, {
          isPlaying: false,
          positionSec: stoppedSec,
          startedAt: deleteField(),
          activeListeners: {},
          updatedBy: u.uid,
          updatedByUsername: p.username,
          updatedAt: serverTimestamp(),
        });
      }).catch(() => undefined);
    },
    []
  );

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
            activeListeners: {},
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
          .map((d) => {
            const raw = d.data() as Record<string, unknown>;
            const room = parseGroupRoomDoc(raw, activeGroupId, d.id);
            finalizeStaleRoomIfNeeded(
              { kind: 'group', groupId: activeGroupId, roomId: room.id },
              raw,
              room.updatedAt
            );
            return room;
          })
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
  }, [authReady, uid, activeGroupId, ensureGroupRooms, finalizeStaleRoomIfNeeded]);

  // Remove presence and freeze empty room in Firestore cleanly
  const leaveRoomTransaction = useCallback(async (session: ActiveRoomSession) => {
    const { user: u, profile: p } = userProfileRef.current;
    if (!u || !p) return;
    const ref = getRoomDocRef(session);
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const data = snap.data() as Record<string, unknown>;
        const nowMs = Date.now();
        const cur = parseSharedTrack(data.currentTrack);
        const remainingMap = pruneStaleListeners(parseActiveListeners(data.activeListeners), nowMs);
        delete remainingMap[u.uid];

        const remainingList = Object.values(remainingMap);
        const updates: Record<string, unknown> = {
          activeListeners: remainingMap,
          updatedBy: u.uid,
          updatedByUsername: p.username,
          updatedAt: serverTimestamp(),
        };

        // Live Room: when the current admin leaves, pick a random listener remaining in the room as new admin
        if (session.kind === 'live' && data.hostId === u.uid && remainingList.length > 0) {
          const nextAdmin = remainingList[Math.floor(Math.random() * remainingList.length)];
          updates.hostId = nextAdmin.uid;
          updates.hostName = nextAdmin.displayName;
          updates.hostUsername = nextAdmin.username;
        }

        // Empty-room auto-pause: freeze at exact current playback second!
        if (remainingList.length === 0 && Boolean(data.isPlaying)) {
          const stoppedSec = computeStoppedPositionFromRaw(data, cur, nowMs);
          updates.isPlaying = false;
          updates.positionSec = stoppedSec;
          updates.startedAt = deleteField();
        }

        tx.update(ref, updates);
      });
    } catch {
      // Best-effort presence leave (handles network offline or deleted doc gracefully)
    }
  }, []);

  // Drop active group room session if user leaves/loses access to that group
  useEffect(() => {
    if (
      activeRoomSession?.kind === 'group' &&
      groups.length > 0 &&
      !groups.some((g) => g.id === activeRoomSession.groupId)
    ) {
      leaveRoomTransaction(activeRoomSession).catch(() => undefined);
      setActiveRoomSession(null);
      setActiveGroupRoomDoc(null);
      setBroadcastLock(false);
    }
  }, [groups, activeRoomSession, leaveRoomTransaction, setBroadcastLock]);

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
          .map((d) => {
            const raw = d.data() as Record<string, unknown>;
            const room = parseLiveRoomDoc(raw, d.id);
            finalizeStaleRoomIfNeeded({ kind: 'live', roomId: room.id }, raw, room.updatedAt);
            return room;
          })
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
  }, [authReady, finalizeStaleRoomIfNeeded]);

  // Live single-doc listener + synchronized audio reconciliation for activeRoomSession
  useEffect(() => {
    if (!activeRoomSession) {
      setBroadcastLock(false);
      setActiveGroupRoomDoc(null);
      setActiveLiveRoomDoc(null);
      setActiveLiveRoomMessages([]);
      activeRoomDocRef.current = null;
      syncSignatureRef.current = '';
      setExternalTrackEndHandler(null);
      return;
    }

    setBroadcastLock(true);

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
      activeRoomDocRef.current = room;
      const p = playerStateRef.current;

      if (!room.currentTrack) {
        if (p.isPlaying) p.pausePlayback(true);
        syncSignatureRef.current = 'empty';
        return;
      }

      const sig = `${room.currentTrack.id}|${room.isPlaying ? '1' : '0'}|${room.startedAtMs ?? 'n'}|${Math.round(room.positionSec)}`;
      if (sig === syncSignatureRef.current) return;
      const prevSig = syncSignatureRef.current;
      syncSignatureRef.current = sig;

      const trackObj = sharedTrackToTrack(room.currentTrack);
      p.rememberTrack(trackObj);
      const sameTrackLoaded = p.currentTrack?.id === trackObj.id;

      // Room is paused (e.g. empty room or waiting for next listener) -> pause local player too
      if (!room.isPlaying) {
        if (p.isPlaying) p.pausePlayback(true);
        return;
      }

      if (!sameTrackLoaded || !prevSig) {
        if (beforePlayRef.current) {
          await beforePlayRef.current();
        }
        const exactLivePos = computeTargetPosition(room);
        playerStateRef.current.playTrack(trackObj, [trackObj], {
          startAtSec: exactLivePos,
          fromRoom: true,
        });
        return;
      }

      const livePos = computeTargetPosition(room);
      if (!trackObj.isLive && Math.abs(p.positionSec - livePos) > 2.5) {
        p.syncSeek(livePos);
      }
      if (!p.isPlaying) {
        if (beforePlayRef.current) {
          await beforePlayRef.current();
        }
        playerStateRef.current.resumePlayback();
      }
    };

    const unsubRoom = onSnapshot(
      sessionRef,
      (snap) => {
        if (!snap.exists()) {
          setBroadcastLock(false);
          setActiveRoomSession(null);
          setActiveGroupRoomDoc(null);
          setActiveLiveRoomDoc(null);
          activeRoomDocRef.current = null;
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
  }, [activeRoomSession, setBroadcastLock, setExternalTrackEndHandler]);

  // Keep active listener heartbeat fresh + recover live room admin if previous host timed out
  useEffect(() => {
    if (!activeRoomSession || !user || !profile) return;

    const sendHeartbeat = () => {
      const ref = getRoomDocRef(activeRoomSession);
      const myDisplayName = (profile.displayName || user.displayName || 'Listener').slice(0, 60);

      runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const data = snap.data() as Record<string, unknown>;
        const nowMs = Date.now();
        const cleanListeners = pruneStaleListeners(parseActiveListeners(data.activeListeners), nowMs);
        cleanListeners[user.uid] = {
          uid: user.uid,
          username: profile.username,
          displayName: myDisplayName,
          lastSeenMs: nowMs,
        };

        const updates: Record<string, unknown> = {
          activeListeners: cleanListeners,
          updatedBy: user.uid,
          updatedByUsername: profile.username,
          updatedAt: serverTimestamp(),
        };

        // If Live Room admin timed out/left without transferring, promote self cleanly
        if (
          activeRoomSession.kind === 'live' &&
          data.hostId !== user.uid &&
          !cleanListeners[String(data.hostId ?? '')]
        ) {
          updates.hostId = user.uid;
          updates.hostName = myDisplayName;
          updates.hostUsername = profile.username;
        }

        // If the room had stopped earlier and still wasn't marked playing while we are listening, wake it up
        const cur = parseSharedTrack(data.currentTrack);
        const qList = Array.isArray(data.queue)
          ? data.queue.map(parseSharedTrack).filter((t): t is SharedTrackPayload => Boolean(t))
          : [];
        if (cur && !Boolean(data.isPlaying)) {
          updates.isPlaying = true;
          updates.startedAt = serverTimestamp();
        } else if (!cur && qList.length > 0) {
          const [next, ...rest] = qList;
          updates.currentTrack = next;
          updates.queue = rest;
          updates.positionSec = 0;
          updates.isPlaying = true;
          updates.startedAt = serverTimestamp();
        }

        tx.update(ref, updates);
      }).catch(() => undefined);
    };

    const intervalId = window.setInterval(sendHeartbeat, LISTENER_HEARTBEAT_MS);
    const handleUnload = () => {
      if (activeSessionRef.current) {
        leaveRoomTransaction(activeSessionRef.current).catch(() => undefined);
      }
    };
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, [activeRoomSession, user, profile, leaveRoomTransaction]);

  const advanceRoomOnEnd = useCallback(
    async (session: ActiveRoomSession, endedTrack: Track) => {
      if (!user || !profile) return;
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
          if (!cur || cur.id !== endedTrack.id) return;

          const nowMs = Date.now();
          const cleanListeners = pruneStaleListeners(parseActiveListeners(data.activeListeners), nowMs);
          // Continuous auto-advance ONLY proceeds if anyone is currently inside the room!
          const hasAnyoneInRoom = Object.keys(cleanListeners).length > 0;

          const qList = Array.isArray(data.queue)
            ? data.queue.map(parseSharedTrack).filter((t): t is SharedTrackPayload => Boolean(t))
            : [];

          if (!hasAnyoneInRoom) {
            tx.update(ref, {
              activeListeners: {},
              isPlaying: false,
              positionSec: cur.durationSec > 0 ? cur.durationSec : 0,
              startedAt: deleteField(),
              updatedBy: user.uid,
              updatedByUsername: profile.username,
              updatedAt: serverTimestamp(),
            });
            return;
          }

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
              currentTrack: deleteField(),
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

  // Periodic server-clock drift correction & continuous track-end monitor
  useEffect(() => {
    if (!activeRoomSession) return;
    const intervalId = window.setInterval(() => {
      const room = activeRoomDocRef.current;
      if (!room || !room.currentTrack || !room.isPlaying) return;

      const p = playerStateRef.current;
      if (p.currentTrack?.id !== room.currentTrack.id) return;

      const expectedPos = computeTargetPosition(room);
      const dur = room.currentTrack.durationSec > 0 ? room.currentTrack.durationSec : p.durationSec;

      if (dur > 0 && !room.currentTrack.isLive && expectedPos >= dur + 0.5) {
        if (user && profile) {
          advanceRoomOnEnd(activeRoomSession, sharedTrackToTrack(room.currentTrack)).catch(() => undefined);
        }
        return;
      }

      if (!p.isPlaying && !p.isBuffering) {
        if (!room.currentTrack.isLive && expectedPos > 1) {
          p.syncSeek(expectedPos);
        }
        p.resumePlayback();
        return;
      }

      if (!room.currentTrack.isLive && !p.isBuffering) {
        const drift = Math.abs(p.positionSec - expectedPos);
        if (drift > 3.5) {
          p.syncSeek(expectedPos);
        }
      }
    }, 2000);

    return () => window.clearInterval(intervalId);
  }, [activeRoomSession, advanceRoomOnEnd, user, profile]);

  // Wire track-end handler to synced room playback while tuned into a room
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

  // Shared transaction to enter a room, register presence, recover stale host, and auto-resume from exact paused timestamp
  const enterRoomTransaction = useCallback(
    async (target: RoomTarget) => {
      if (!user || !profile) return;
      const ref = getRoomDocRef(target);
      const myDisplayName = (profile.displayName || user.displayName || 'Listener').slice(0, 60);

      try {
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists()) return;
          const data = snap.data() as Record<string, unknown>;
          const nowMs = Date.now();
          const cleanListeners = pruneStaleListeners(parseActiveListeners(data.activeListeners), nowMs);
          const wasEmpty = Object.keys(cleanListeners).length === 0;
          const prevHostAlive = Boolean(typeof data.hostId === 'string' && cleanListeners[data.hostId]);

          cleanListeners[user.uid] = {
            uid: user.uid,
            username: profile.username,
            displayName: myDisplayName,
            lastSeenMs: nowMs,
          };

          const updates: Record<string, unknown> = {
            activeListeners: cleanListeners,
            updatedBy: user.uid,
            updatedByUsername: profile.username,
            updatedAt: serverTimestamp(),
          };

          if (target.kind === 'live' && data.hostId !== user.uid && (wasEmpty || !prevHostAlive)) {
            updates.hostId = user.uid;
            updates.hostName = myDisplayName;
            updates.hostUsername = profile.username;
          }

          const cur = parseSharedTrack(data.currentTrack);
          const qList = Array.isArray(data.queue)
            ? data.queue.map(parseSharedTrack).filter((t): t is SharedTrackPayload => Boolean(t))
            : [];

          if (cur) {
            if (!(Boolean(data.isPlaying) && !wasEmpty)) {
              const resumePos = computeStoppedPositionFromRaw(data, cur, nowMs);
              if (cur.durationSec > 0 && !cur.isLive && resumePos >= cur.durationSec - 1) {
                if (qList.length > 0) {
                  const [next, ...rest] = qList;
                  updates.currentTrack = next;
                  updates.queue = rest;
                  updates.positionSec = 0;
                  updates.isPlaying = true;
                  updates.startedAt = serverTimestamp();
                } else {
                  updates.currentTrack = deleteField();
                  updates.positionSec = 0;
                  updates.isPlaying = false;
                  updates.startedAt = deleteField();
                }
              } else {
                updates.positionSec = resumePos;
                updates.isPlaying = true;
                updates.startedAt = serverTimestamp();
              }
            }
          } else if (qList.length > 0) {
            const [next, ...rest] = qList;
            updates.currentTrack = next;
            updates.queue = rest;
            updates.positionSec = 0;
            updates.isPlaying = true;
            updates.startedAt = serverTimestamp();
          }

          tx.update(ref, updates);
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, ref.path);
      }
    },
    [user, profile]
  );

  const joinGroupRoom = useCallback(
    async (groupId: string, slot: 1 | 2, opts?: { beforePlay?: () => Promise<void> | void }) => {
      if (!user || !profile) throw new Error('Please sign in first to join a private music room.');
      if (opts?.beforePlay) beforePlayRef.current = opts.beforePlay;

      const roomId: 'room_1' | 'room_2' = slot === 2 ? 'room_2' : 'room_1';
      const prev = activeSessionRef.current;
      if (prev && !(prev.kind === 'group' && prev.groupId === groupId && prev.roomId === roomId)) {
        await leaveRoomTransaction(prev);
      }

      await ensureGroupRooms(groupId);
      await enterRoomTransaction({ kind: 'group', groupId, roomId });
      syncSignatureRef.current = '';
      setActiveRoomSession({ kind: 'group', groupId, roomId });
    },
    [user, profile, ensureGroupRooms, enterRoomTransaction, leaveRoomTransaction]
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

      const prev = activeSessionRef.current;
      if (prev) {
        await leaveRoomTransaction(prev);
      }

      const myDisplayName = (profile.displayName || user.displayName || 'Listener').slice(0, 60);
      const roomId = `live_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const payload: Record<string, unknown> = {
        id: roomId,
        title,
        description,
        visibility: 'public',
        hostId: user.uid,
        hostName: myDisplayName,
        hostUsername: profile.username,
        isPlaying: false,
        positionSec: 0,
        queue: [],
        activeListeners: {
          [user.uid]: {
            uid: user.uid,
            username: profile.username,
            displayName: myDisplayName,
            lastSeenMs: Date.now(),
          },
        },
        updatedBy: user.uid,
        updatedByUsername: profile.username,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      if (input.initialTrack && isShareableTrack(input.initialTrack)) {
        payload.currentTrack = toSharedTrackPayload(input.initialTrack, {
          uid: user.uid,
          username: profile.username,
        });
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
    [user, profile, leaveRoomTransaction]
  );

  const joinLiveRoom = useCallback(
    async (roomId: string, opts?: { beforePlay?: () => Promise<void> | void }) => {
      if (opts?.beforePlay) beforePlayRef.current = opts.beforePlay;
      const prev = activeSessionRef.current;
      if (prev && !(prev.kind === 'live' && prev.roomId === roomId)) {
        await leaveRoomTransaction(prev);
      }
      if (user && profile) {
        await enterRoomTransaction({ kind: 'live', roomId });
      }
      syncSignatureRef.current = '';
      setActiveRoomSession({ kind: 'live', roomId });
    },
    [user, profile, enterRoomTransaction, leaveRoomTransaction]
  );

  const leaveRoom = useCallback(
    (opts?: { skipPause?: boolean }) => {
      const leaving = activeSessionRef.current;
      if (leaving) {
        leaveRoomTransaction(leaving).catch(() => undefined);
      }
      setBroadcastLock(false);
      setActiveRoomSession(null);
      setActiveGroupRoomDoc(null);
      setActiveLiveRoomDoc(null);
      activeRoomDocRef.current = null;
      syncSignatureRef.current = '';
      setExternalTrackEndHandler(null);
      if (!opts?.skipPause) {
        playerStateRef.current.pausePlayback(true);
      }
    },
    [leaveRoomTransaction, setBroadcastLock, setExternalTrackEndHandler]
  );

  // Automatically disengage synced room mode cleanly if the user launches a personal song outside rooms
  useEffect(() => {
    if (!activeRoomSession) {
      setBeforePersonalPlayHandler(null);
      return;
    }
    setBeforePersonalPlayHandler(() => {
      leaveRoom({ skipPause: true });
    });
    return () => setBeforePersonalPlayHandler(null);
  }, [activeRoomSession, leaveRoom, setBeforePersonalPlayHandler]);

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
      const payload = toSharedTrackPayload(track, { uid: user.uid, username: profile.username });
      const ref = getRoomDocRef(target);
      let startedPlaying = false;

      try {
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists()) throw new Error('Listening room no longer exists.');
          const data = snap.data() as Record<string, unknown>;

          if (target.kind === 'live' && data.hostId !== user.uid) {
            throw new Error('Only the current Live Room admin can add songs here.');
          }

          const nowMs = Date.now();
          const cleanListeners = pruneStaleListeners(parseActiveListeners(data.activeListeners), nowMs);
          const hasAnyoneInRoom = Object.keys(cleanListeners).length > 0;

          const cur = parseSharedTrack(data.currentTrack);
          const qList = Array.isArray(data.queue)
            ? data.queue.map(parseSharedTrack).filter((t): t is SharedTrackPayload => Boolean(t))
            : [];

          // Only load straight into currentTrack when no song is loaded yet (never interrupt a running or paused track)
          if (!cur && opts?.autoPlayIfIdle !== false) {
            startedPlaying = hasAnyoneInRoom;
            tx.update(ref, {
              currentTrack: payload,
              isPlaying: hasAnyoneInRoom,
              positionSec: 0,
              ...(hasAnyoneInRoom ? { startedAt: serverTimestamp() } : {}),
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
        if (
          error instanceof Error &&
          (error.message.includes('limit') || error.message.includes('admin'))
        ) {
          throw error;
        }
        handleFirestoreError(error, OperationType.UPDATE, ref.path);
      }

      return { startedPlaying };
    },
    [user, profile, ensureGroupRooms, rememberTrack]
  );

  const playTrackInRoom = useCallback(
    async (target: RoomTarget, track: Track) => {
      if (!user || !profile) throw new Error('Please sign in first to change room playback.');
      if (!isShareableTrack(track)) {
        throw new Error('Only streamable tracks can be shared into a synced room.');
      }

      if (target.kind === 'group') {
        await ensureGroupRooms(target.groupId);
        const ref = getRoomDocRef(target);
        rememberTrack(track);
        const payload = toSharedTrackPayload(track, { uid: user.uid, username: profile.username });
        try {
          await runTransaction(db, async (tx) => {
            const snap = await tx.get(ref);
            if (!snap.exists()) throw new Error('Listening room no longer exists.');
            const data = snap.data() as Record<string, unknown>;
            const cur = parseSharedTrack(data.currentTrack);
            if (cur) {
              throw new Error('Group room members can add songs to the queue, but cannot stop or replace another playing song.');
            }
            const cleanListeners = pruneStaleListeners(parseActiveListeners(data.activeListeners), Date.now());
            const hasAnyoneInRoom = Object.keys(cleanListeners).length > 0;
            tx.update(ref, {
              currentTrack: payload,
              isPlaying: hasAnyoneInRoom,
              positionSec: 0,
              ...(hasAnyoneInRoom ? { startedAt: serverTimestamp() } : {}),
              updatedBy: user.uid,
              updatedByUsername: profile.username,
              updatedAt: serverTimestamp(),
            });
          });
        } catch (error) {
          if (error instanceof Error && error.message.includes('Group room members')) throw error;
          handleFirestoreError(error, OperationType.UPDATE, ref.path);
        }
        return;
      }

      rememberTrack(track);
      const ref = getRoomDocRef(target);
      const payload = toSharedTrackPayload(track, { uid: user.uid, username: profile.username });
      try {
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists()) throw new Error('Live room no longer exists.');
          const data = snap.data() as Record<string, unknown>;
          if (data.hostId !== user.uid) {
            throw new Error('Only the current Live Room admin can play or change songs.');
          }
          const cleanListeners = pruneStaleListeners(parseActiveListeners(data.activeListeners), Date.now());
          const hasAnyoneInRoom = Object.keys(cleanListeners).length > 0;
          tx.update(ref, {
            currentTrack: payload,
            isPlaying: hasAnyoneInRoom,
            positionSec: 0,
            ...(hasAnyoneInRoom ? { startedAt: serverTimestamp() } : { startedAt: deleteField() }),
            updatedBy: user.uid,
            updatedByUsername: profile.username,
            updatedAt: serverTimestamp(),
          });
        });
      } catch (error) {
        if (error instanceof Error && error.message.includes('admin')) throw error;
        handleFirestoreError(error, OperationType.UPDATE, ref.path);
      }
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

          if (target.kind === 'live') {
            if (data.hostId !== user.uid) {
              throw new Error('Only the current Live Room admin can remove songs.');
            }
          } else {
            if (qList[index].addedBy !== user.uid) {
              throw new Error('In group rooms, you cannot remove songs added by other members.');
            }
          }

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
        if (
          error instanceof Error &&
          (error.message.includes('admin') || error.message.includes('cannot remove'))
        ) {
          throw error;
        }
        handleFirestoreError(error, OperationType.UPDATE, ref.path);
      }
    },
    [user, profile]
  );

  const moveRoomQueueItem = useCallback(
    async (target: RoomTarget, fromIndex: number, toIndex: number) => {
      if (!user || !profile) throw new Error('Please sign in first.');
      if (target.kind === 'group') {
        throw new Error('Group members can add new songs, but cannot reorder other members’ tracks.');
      }
      const ref = getRoomDocRef(target);
      try {
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists()) return;
          const data = snap.data() as Record<string, unknown>;
          if (data.hostId !== user.uid) {
            throw new Error('Only the current Live Room admin can reorder the queue.');
          }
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
        if (error instanceof Error && error.message.includes('admin')) throw error;
        handleFirestoreError(error, OperationType.UPDATE, ref.path);
      }
    },
    [user, profile]
  );

  const clearRoomQueue = useCallback(
    async (target: RoomTarget) => {
      if (!user || !profile) throw new Error('Please sign in first.');
      if (target.kind === 'group') {
        throw new Error('Group room members cannot clear other members’ queued songs.');
      }
      const ref = getRoomDocRef(target);
      try {
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists()) return;
          const data = snap.data() as Record<string, unknown>;
          if (data.hostId !== user.uid) {
            throw new Error('Only the current Live Room admin can clear the queue.');
          }
          tx.update(ref, {
            queue: [],
            updatedBy: user.uid,
            updatedByUsername: profile.username,
            updatedAt: serverTimestamp(),
          });
        });
      } catch (error) {
        if (error instanceof Error && error.message.includes('admin')) throw error;
        handleFirestoreError(error, OperationType.UPDATE, ref.path);
      }
    },
    [user, profile]
  );

  const startRoomQueue = useCallback(
    async (target: RoomTarget) => {
      if (!user || !profile) throw new Error('Please sign in first.');
      const ref = getRoomDocRef(target);
      try {
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists()) return;
          const data = snap.data() as Record<string, unknown>;
          if (target.kind === 'live' && data.hostId !== user.uid) {
            throw new Error('Only the current Live Room admin can start playback.');
          }

          const nowMs = Date.now();
          const cleanListeners = pruneStaleListeners(parseActiveListeners(data.activeListeners), nowMs);
          if (Object.keys(cleanListeners).length === 0) {
            return;
          }

          const cur = parseSharedTrack(data.currentTrack);
          const qList = Array.isArray(data.queue)
            ? data.queue.map(parseSharedTrack).filter((t): t is SharedTrackPayload => Boolean(t))
            : [];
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
          if (cur && !currentlyPlaying) {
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
        if (error instanceof Error && error.message.includes('admin')) throw error;
        handleFirestoreError(error, OperationType.UPDATE, ref.path);
      }
    },
    [user, profile]
  );

  const skipRoomNext = useCallback(
    async (target: RoomTarget) => {
      if (!user || !profile) throw new Error('Please sign in first.');
      if (target.kind === 'group') {
        throw new Error('Group room members cannot stop or skip another running song.');
      }
      const ref = getRoomDocRef(target);
      try {
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists()) return;
          const data = snap.data() as Record<string, unknown>;
          if (data.hostId !== user.uid) {
            throw new Error('Only the current Live Room admin can skip songs.');
          }
          const cleanListeners = pruneStaleListeners(parseActiveListeners(data.activeListeners), Date.now());
          const hasAnyoneInRoom = Object.keys(cleanListeners).length > 0;
          const qList = Array.isArray(data.queue)
            ? data.queue.map(parseSharedTrack).filter((t): t is SharedTrackPayload => Boolean(t))
            : [];

          if (qList.length > 0) {
            const [next, ...rest] = qList;
            tx.update(ref, {
              currentTrack: next,
              queue: rest,
              isPlaying: hasAnyoneInRoom,
              positionSec: 0,
              ...(hasAnyoneInRoom ? { startedAt: serverTimestamp() } : { startedAt: deleteField() }),
              updatedBy: user.uid,
              updatedByUsername: profile.username,
              updatedAt: serverTimestamp(),
            });
          } else {
            tx.update(ref, {
              currentTrack: deleteField(),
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
        if (error instanceof Error && error.message.includes('admin')) throw error;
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
        payload.sharedTrack = toSharedTrackPayload(validTrack, {
          uid: user.uid,
          username: profile.username,
        });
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
          setBroadcastLock(false);
          setActiveRoomSession(null);
          setActiveGroupRoomDoc(null);
          setActiveLiveRoomDoc(null);
          activeRoomDocRef.current = null;
          syncSignatureRef.current = '';
          setExternalTrackEndHandler(null);
          playerStateRef.current.pausePlayback(true);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `liveRooms/${roomId}`);
      }
    },
    [user, activeRoomSession, setBroadcastLock, setExternalTrackEndHandler]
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
      startRoomQueue,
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
      startRoomQueue,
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
