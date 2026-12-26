import {
  AlertCircle,
  LogIn,
  LogOut,
  MessageSquare,
  Music2,
  Play,
  Plus,
  Radio,
  Send,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { useAuth } from '../../context/AuthContext';
import {
  type ChatGroupMessage,
  type SharedTrackPayload,
  useChat,
} from '../../context/ChatContext';
import { usePlayer } from '../../context/PlayerContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import type { Track } from '../../types/music';
import { SafeImage } from '../SafeImage';

type SocialTab = 'groups' | 'rooms' | 'activity';

function payloadToTrack(p: SharedTrackPayload): Track {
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
    accentColor: '#e85d3f',
    isDemoSynth: false,
  };
}

export function SocialScreen() {
  const { user, signInWithGoogle, authBusy } = useAuth();
  const {
    groups,
    activeGroupId,
    setActiveGroupId,
    chatLoading,
    chatError,
    clearChatError,
    openCreateModal,
    addMemberByUsername,
    sendMessage,
    leaveGroup,
    deleteGroup,
  } = useChat();
  const { currentTrack, playTrack } = usePlayer();

  const [tab, setTab] = useState<SocialTab>('groups');
  const [messages, setMessages] = useState<ChatGroupMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messageInput, setMessageInput] = useState('');
  const [sending, setSending] = useState(false);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteHandle, setInviteHandle] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const activeGroup = groups.find((g) => g.id === activeGroupId) ?? null;

  useEffect(() => {
    setFeedback(null);
    setInviteOpen(false);
    setConfirmDelete(false);
  }, [activeGroupId]);

  useEffect(() => {
    if (!user || !activeGroupId) {
      setMessages([]);
      return;
    }

    setMessagesLoading(true);
    const q = query(
      collection(db, 'chatGroups', activeGroupId, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(50)
    );

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const list: ChatGroupMessage[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: String(data.id ?? d.id),
              groupId: String(data.groupId ?? activeGroupId),
              senderId: String(data.senderId ?? ''),
              senderName: String(data.senderName ?? 'Listener'),
              senderUsername: String(data.senderUsername ?? ''),
              text: String(data.text ?? ''),
              sharedTrack: data.sharedTrack as SharedTrackPayload | undefined,
              createdAt: data.createdAt?.toDate?.()?.toISOString?.() ?? new Date().toISOString(),
            };
          })
          .reverse();
        setMessages(list);
        setMessagesLoading(false);
        window.requestAnimationFrame(() => {
          scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        });
      },
      (error) => {
        setMessagesLoading(false);
        try {
          handleFirestoreError(error, OperationType.LIST, `chatGroups/${activeGroupId}/messages`);
        } catch {
          // Already logged
        }
      }
    );

    return () => unsubscribe();
  }, [user, activeGroupId]);

  const handleSend = async (e?: React.FormEvent, attachTrack?: Track | null) => {
    if (e) e.preventDefault();
    if (!activeGroup || sending) return;
    const text = attachTrack ? '' : messageInput.trim();
    if (!text && !attachTrack) return;

    setSending(true);
    setFeedback(null);
    try {
      await sendMessage(activeGroup.id, text, attachTrack);
      if (!attachTrack) setMessageInput('');
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Unable to send message.' });
    } finally {
      setSending(false);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !inviteHandle.trim() || inviteBusy) return;
    setInviteBusy(true);
    setFeedback(null);
    try {
      const res = await addMemberByUsername(activeGroup.id, inviteHandle);
      setInviteHandle('');
      setInviteOpen(false);
      setFeedback({ type: 'ok', text: `Added @${res.username} to the group.` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Unable to add member.' });
    } finally {
      setInviteBusy(false);
    }
  };

  const handleLeaveOrDelete = async () => {
    if (!activeGroup || !user) return;
    try {
      if (activeGroup.ownerId === user.uid) {
        await deleteGroup(activeGroup.id);
        setConfirmDelete(false);
      } else {
        await leaveGroup(activeGroup.id);
      }
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Action failed.' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#F4F1F2]">Social & Groups</h1>
          <p className="mt-1 max-w-2xl text-sm text-[#A1A1AA]">
            Private chat groups where you can invite friends by their unique @username and share playable tracks in real time.
          </p>
        </div>
        {user && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#E34855] px-4 py-2.5 text-xs font-semibold text-[#09090C] transition-colors hover:bg-[#E34855]/90 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Group
          </button>
        )}
      </div>

      {chatError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-[#E34855]/30 bg-[#761B2B]/25 px-4 py-3 text-xs text-[#F4F1F2]"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-[#E34855]" />
            <span>{chatError}</span>
          </div>
          <button type="button" onClick={clearChatError} className="font-medium text-[#A1A1AA] hover:text-[#F4F1F2]">
            Dismiss
          </button>
        </div>
      )}

      <div className="flex w-fit items-center gap-1 rounded-xl border border-white/[0.08] bg-[#121217] p-1">
        {(
          [
            { id: 'groups', label: 'Chat Groups' },
            { id: 'rooms', label: 'Listening Rooms' },
            { id: 'activity', label: 'Live Activity' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`min-h-[38px] rounded-lg px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === item.id
                ? 'border border-[#E34855]/40 bg-[#761B2B]/30 text-[#F4F1F2]'
                : 'border border-transparent text-[#A1A1AA] hover:text-[#F4F1F2]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'groups' && (
        !user ? (
          <section className="flex flex-col gap-5 rounded-2xl border border-white/[0.08] bg-[#121217] p-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-[#E34855]">
                <Users className="h-4.5 w-4.5" aria-hidden="true" />
                <span className="text-xs font-semibold uppercase tracking-wider">Private Chat Groups</span>
              </div>
              <h2 className="text-base font-semibold text-[#F4F1F2]">Log in to chat with friends</h2>
              <p className="max-w-xl text-sm leading-relaxed text-[#A1A1AA]">
                Guest listening always stays open without logging in. Sign in with Google when you want a unique @username to create groups and message friends.
              </p>
            </div>
            <button
              type="button"
              onClick={() => signInWithGoogle().catch(() => undefined)}
              disabled={authBusy}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#E34855] px-5 py-3 text-sm font-semibold text-[#09090C] transition-colors hover:bg-[#E34855]/90 disabled:opacity-50 whitespace-nowrap"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              {authBusy ? 'Signing in…' : 'Log in / Sign up'}
            </button>
          </section>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
            {/* Group List Column */}
            <aside className="flex flex-col rounded-2xl border border-white/[0.08] bg-[#121217] p-3">
              <div className="mb-2 flex items-center justify-between px-2 py-1">
                <span className="text-xs font-semibold text-[#F4F1F2]">Your Groups ({groups.length})</span>
                <button
                  type="button"
                  onClick={openCreateModal}
                  aria-label="Create new group"
                  className="flex h-8 w-8 items-center justify-center rounded-md text-[#A1A1AA] hover:bg-[#19191F] hover:text-[#F4F1F2]"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>

              {chatLoading ? (
                <p className="px-2 py-6 text-center text-xs text-[#A1A1AA]">Loading groups…</p>
              ) : groups.length === 0 ? (
                <div className="space-y-3 px-2 py-8 text-center">
                  <MessageSquare className="mx-auto h-6 w-6 text-[#71717A]" aria-hidden="true" />
                  <p className="text-xs text-[#A1A1AA]">No chat groups yet.</p>
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-white/[0.08] bg-[#19191F] px-3 py-1.5 text-xs font-medium text-[#F4F1F2] hover:border-[#E34855]/45"
                  >
                    <Plus className="h-3.5 w-3.5 text-[#E34855]" />
                    Create group
                  </button>
                </div>
              ) : (
                <div className="space-y-1">
                  {groups.map((grp) => {
                    const selected = grp.id === activeGroup?.id;
                    return (
                      <button
                        key={grp.id}
                        type="button"
                        onClick={() => setActiveGroupId(grp.id)}
                        className={`w-full rounded-xl px-3 py-2.5 text-left transition-colors ${
                          selected
                            ? 'border-l-2 border-[#E34855] bg-[#19191F] text-[#F4F1F2]'
                            : 'border-l-2 border-transparent text-[#A1A1AA] hover:bg-[#19191F]/60 hover:text-[#F4F1F2]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-sm font-medium">{grp.name}</p>
                          <span className="shrink-0 font-mono text-[10px] text-[#A1A1AA] tabular-nums">
                            {grp.memberIds.length}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-[#71717A]">
                          {grp.lastMessageText || grp.description || 'No messages yet'}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </aside>

            {/* Active Group Chat Column */}
            <section className="flex min-h-[460px] max-h-[68vh] flex-col rounded-2xl border border-white/[0.08] bg-[#121217]">
              {!activeGroup ? (
                <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                  <Users className="h-8 w-8 text-[#71717A]" aria-hidden="true" />
                  <p className="mt-3 text-sm font-medium text-[#F4F1F2]">Select or create a chat group</p>
                  <p className="mt-1 max-w-sm text-xs text-[#A1A1AA]">
                    Use the + button to start a group and invite friends by their unique @username.
                  </p>
                </div>
              ) : (
                <>
                  {/* Chat Header */}
                  <div className="space-y-3 border-b border-white/[0.08] p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="truncate font-display text-lg font-bold text-[#F4F1F2]">
                          {activeGroup.name}
                        </h2>
                        <p className="mt-0.5 truncate text-xs text-[#A1A1AA]">
                          {activeGroup.memberIds.length} {activeGroup.memberIds.length === 1 ? 'member' : 'members'} ·{' '}
                          {Object.values(activeGroup.memberUsernames)
                            .map((u) => `@${u}`)
                            .join(', ')}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setInviteOpen((prev) => !prev)}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#19191F] px-3 py-1.5 text-xs font-medium text-[#F4F1F2] hover:border-[#E34855]/45 whitespace-nowrap"
                        >
                          <UserPlus className="h-3.5 w-3.5 text-[#E34855]" aria-hidden="true" />
                          Add @username
                        </button>

                        {activeGroup.ownerId === user.uid ? (
                          !confirmDelete ? (
                            <button
                              type="button"
                              onClick={() => setConfirmDelete(true)}
                              aria-label="Delete group"
                              title="Delete group"
                              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] text-[#A1A1AA] hover:border-[#E34855]/45 hover:bg-[#761B2B]/25 hover:text-[#F4F1F2]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={handleLeaveOrDelete}
                              className="min-h-[36px] rounded-lg bg-[#E34855] px-2.5 py-1.5 text-xs font-semibold text-[#09090C] hover:bg-[#E34855]/90"
                            >
                              Confirm
                            </button>
                          )
                        ) : (
                          <button
                            type="button"
                            onClick={handleLeaveOrDelete}
                            aria-label="Leave group"
                            title="Leave group"
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-white/[0.08] px-2.5 py-1.5 text-xs text-[#A1A1AA] hover:bg-[#19191F] hover:text-[#F4F1F2]"
                          >
                            <LogOut className="h-3.5 w-3.5" />
                            Leave
                          </button>
                        )}
                      </div>
                    </div>

                    {inviteOpen && (
                      <form onSubmit={handleInvite} className="flex gap-2">
                        <input
                          type="text"
                          value={inviteHandle}
                          onChange={(e) => setInviteHandle(e.target.value.toLowerCase())}
                          placeholder="Enter friend's exact @username"
                          className="h-10 min-w-0 flex-1 rounded-lg border border-white/[0.08] bg-[#09090C] px-3 font-mono text-xs text-[#F4F1F2] placeholder:text-[#71717A] focus:border-[#E34855] focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={inviteBusy || !inviteHandle.trim()}
                          className="h-10 rounded-lg bg-[#E34855] px-4 text-xs font-semibold text-[#09090C] hover:bg-[#E34855]/90 disabled:opacity-50 whitespace-nowrap"
                        >
                          {inviteBusy ? 'Adding…' : 'Add'}
                        </button>
                      </form>
                    )}

                    {feedback && (
                      <p
                        className={`text-xs ${
                          feedback.type === 'ok' ? 'text-emerald-300' : 'text-[#E34855]'
                        }`}
                      >
                        {feedback.text}
                      </p>
                    )}
                  </div>

                  {/* Messages Stream */}
                  <div className="flex-1 space-y-3 overflow-y-auto p-4">
                    {messagesLoading ? (
                      <p className="py-8 text-center text-xs text-[#A1A1AA]">Loading messages…</p>
                    ) : messages.length === 0 ? (
                      <p className="py-10 text-center text-xs text-[#A1A1AA]">
                        No messages yet. Say hello or share the song you are playing!
                      </p>
                    ) : (
                      messages.map((msg) => {
                        const mine = msg.senderId === user.uid;
                        return (
                          <div
                            key={msg.id}
                            className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                          >
                            <p className="mb-1 px-1 text-[10px] text-[#A1A1AA]">
                              {mine ? 'You' : `${msg.senderName} (@${msg.senderUsername})`}
                            </p>
                            <div
                              className={`max-w-[82%] space-y-2 rounded-2xl px-3.5 py-2.5 text-sm ${
                                mine
                                  ? 'border border-[#E34855]/35 bg-[#761B2B]/35 text-[#F4F1F2]'
                                  : 'border border-white/[0.08] bg-[#19191F] text-[#F4F1F2]'
                              }`}
                            >
                              {msg.text && <p className="leading-relaxed break-words">{msg.text}</p>}

                              {msg.sharedTrack && (
                                <button
                                  type="button"
                                  onClick={() => playTrack(payloadToTrack(msg.sharedTrack!))}
                                  className={`flex w-full items-center gap-3 rounded-xl border border-white/[0.08] p-2 text-left transition-colors ${
                                    mine
                                      ? 'bg-[#09090C]/60 hover:bg-[#09090C]/85'
                                      : 'bg-[#121217] hover:bg-[#09090C]'
                                  }`}
                                >
                                  {msg.sharedTrack.artworkUrl ? (
                                    <SafeImage
                                      src={msg.sharedTrack.artworkUrl}
                                      alt={msg.sharedTrack.title}
                                      className="h-10 w-10 shrink-0 rounded-lg"
                                    />
                                  ) : (
                                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#19191F] text-[#E34855]">
                                      <Music2 className="h-4 w-4" />
                                    </div>
                                  )}
                                  <div className="min-w-0 flex-1">
                                    <p className="truncate text-xs font-semibold text-[#F4F1F2]">
                                      {msg.sharedTrack.title}
                                    </p>
                                    <p className="truncate text-[11px] text-[#A1A1AA]">
                                      {msg.sharedTrack.artist}
                                    </p>
                                  </div>
                                  <Play className="h-4 w-4 shrink-0 text-[#E34855]" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                    <div ref={scrollEndRef} />
                  </div>

                  {/* Composer */}
                  <form
                    onSubmit={(e) => handleSend(e)}
                    className="flex items-center gap-2 border-t border-white/[0.08] bg-[#09090C] p-3"
                  >
                    {currentTrack &&
                      currentTrack.providerId !== 'local' &&
                      !currentTrack.streamUrl?.startsWith('blob:') &&
                      !currentTrack.isDemoSynth && (
                      <button
                        type="button"
                        onClick={() => handleSend(undefined, currentTrack)}
                        disabled={sending}
                        title={`Share "${currentTrack.title}"`}
                        aria-label={`Share ${currentTrack.title}`}
                        className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#121217] px-3 text-xs font-medium text-[#F4F1F2] transition-colors hover:border-[#E34855]/45 hover:bg-[#19191F] disabled:opacity-40 whitespace-nowrap"
                      >
                        <Music2 className="h-3.5 w-3.5 text-[#E34855]" aria-hidden="true" />
                        <span className="hidden sm:inline">Share song</span>
                      </button>
                    )}

                    <input
                      type="text"
                      value={messageInput}
                      onChange={(e) => setMessageInput(e.target.value)}
                      maxLength={1000}
                      placeholder="Write a message…"
                      className="h-11 min-w-0 flex-1 rounded-xl border border-white/[0.08] bg-[#121217] px-3.5 text-sm text-[#F4F1F2] placeholder:text-[#71717A] focus:border-[#E34855] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={sending || !messageInput.trim()}
                      aria-label="Send message"
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#E34855] text-[#09090C] transition-colors hover:bg-[#E34855]/90 disabled:opacity-40"
                    >
                      <Send className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </form>
                </>
              )}
            </section>
          </div>
        )
      )}

      {tab === 'rooms' && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#121217] p-6">
          <Radio className="h-5 w-5 text-[#E34855]" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-[#F4F1F2]">Synchronized listening rooms</h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#A1A1AA]">
            Rooms maintain shared-queue sessions respecting each music provider&apos;s playback license. In the meantime, you can share any playable song straight into a private Chat Group so everyone can listen with one tap.
          </p>
        </div>
      )}

      {tab === 'activity' && (
        <div className="rounded-2xl border border-dashed border-white/[0.12] bg-[#121217] px-6 py-12 text-center">
          <p className="text-sm font-medium text-[#F4F1F2]">No active presence sessions</p>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[#A1A1AA]">
            Live activity stays off by default for privacy. Enable sharing in Profile when you want friends in your groups to see what you&apos;re listening to.
          </p>
        </div>
      )}
    </div>
  );
}
