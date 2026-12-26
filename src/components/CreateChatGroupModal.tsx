import { LogIn, Plus, Users, X } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { normalizeUsernameHandle, useChat } from '../context/ChatContext';
import { usePlayer } from '../context/PlayerContext';

export function CreateChatGroupModal() {
  const { user, signInWithGoogle, authBusy } = useAuth();
  const { isCreateModalOpen, closeCreateModal, createGroup } = useChat();
  const { setActiveScreen } = usePlayer();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [handleInput, setHandleInput] = useState('');
  const [handles, setHandles] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!isCreateModalOpen) return null;

  const resetAndClose = () => {
    setError(null);
    setNotice(null);
    setName('');
    setDescription('');
    setHandleInput('');
    setHandles([]);
    closeCreateModal();
  };

  const addHandleChip = () => {
    const cleaned = normalizeUsernameHandle(handleInput);
    if (!cleaned) return;
    if (!/^[a-z0-9_]{3,30}$/.test(cleaned)) {
      setError('Usernames must be 3–30 lowercase letters, numbers, or underscores.');
      return;
    }
    setError(null);
    setHandles((prev) => (prev.includes(cleaned) ? prev : [...prev, cleaned].slice(0, 20)));
    setHandleInput('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || submitting) return;

    const pending = normalizeUsernameHandle(handleInput);
    const finalHandles = pending && /^[a-z0-9_]{3,30}$/.test(pending) && !handles.includes(pending)
      ? [...handles, pending]
      : handles;

    setSubmitting(true);
    setError(null);
    setNotice(null);

    try {
      const result = await createGroup(name, description, finalHandles);
      setActiveScreen('social');
      if (result.missingHandles.length > 0) {
        setNotice(
          `Group created. Could not find: ${result.missingHandles.map((h) => `@${h}`).join(', ')}.`
        );
        window.setTimeout(resetAndClose, 1800);
      } else {
        resetAndClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create chat group.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-group-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-white/[0.08] bg-[#121217] p-6 shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E34855]/30 bg-[#761B2B]/25 text-[#E34855]">
              <Users className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="create-group-title" className="font-display text-base font-bold text-[#F4F1F2]">
                New Chat Group
              </h2>
              <p className="text-xs text-[#A1A1AA]">Private group chat · invite by @username</p>
            </div>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Close modal"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#A1A1AA] transition-colors hover:bg-[#19191F] hover:text-[#F4F1F2]"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {!user ? (
          <div className="mt-5 space-y-4">
            <p className="text-sm leading-relaxed text-[#A1A1AA]">
              Sign in with Google to get your unique @username and create private chat groups with friends. You can keep listening as a guest anytime.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={resetAndClose}
                className="min-h-[44px] rounded-xl border border-white/[0.08] bg-[#19191F] px-4 py-2.5 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F1F2]"
              >
                Maybe later
              </button>
              <button
                type="button"
                onClick={() => {
                  signInWithGoogle().catch(() => undefined);
                }}
                disabled={authBusy}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#E34855] px-4 py-2.5 text-xs font-semibold text-[#09090C] hover:bg-[#E34855]/90 disabled:opacity-50"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                {authBusy ? 'Signing in…' : 'Log in / Sign up'}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#F4F1F2]">Group name</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={60}
                required
                placeholder="e.g. Late Night Vibes"
                className="h-11 w-full rounded-xl border border-white/[0.08] bg-[#09090C] px-3.5 text-sm text-[#F4F1F2] placeholder:text-[#71717A] focus:border-[#E34855] focus:outline-none"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#F4F1F2]">Description (optional)</span>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={200}
                placeholder="Share tracks, playlists, and moods"
                className="h-11 w-full rounded-xl border border-white/[0.08] bg-[#09090C] px-3.5 text-sm text-[#F4F1F2] placeholder:text-[#71717A] focus:border-[#E34855] focus:outline-none"
              />
            </label>

            <div className="space-y-1.5">
              <span className="text-xs font-medium text-[#F4F1F2]">Add people by @username (optional)</span>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={handleInput}
                  onChange={(e) => setHandleInput(e.target.value.toLowerCase())}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addHandleChip();
                    }
                  }}
                  placeholder="@friend_username"
                  className="h-11 min-w-0 flex-1 rounded-xl border border-white/[0.08] bg-[#09090C] px-3.5 font-mono text-xs text-[#F4F1F2] placeholder:text-[#71717A] focus:border-[#E34855] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={addHandleChip}
                  className="inline-flex h-11 shrink-0 items-center gap-1 rounded-xl border border-white/[0.08] bg-[#19191F] px-3.5 text-xs font-medium text-[#F4F1F2] hover:border-[#E34855]/45"
                >
                  <Plus className="h-3.5 w-3.5 text-[#E34855]" aria-hidden="true" />
                  Add
                </button>
              </div>
              {handles.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {handles.map((h) => (
                    <span
                      key={h}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E34855]/30 bg-[#761B2B]/25 px-2.5 py-1 font-mono text-[11px] text-[#F4F1F2]"
                    >
                      @{h}
                      <button
                        type="button"
                        onClick={() => setHandles((prev) => prev.filter((item) => item !== h))}
                        aria-label={`Remove @${h}`}
                        className="text-[#A1A1AA] hover:text-[#F4F1F2]"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {error && <p className="text-xs text-[#E34855]">{error}</p>}
            {notice && <p className="text-xs text-[#F18A48]">{notice}</p>}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={resetAndClose}
                className="min-h-[44px] rounded-xl border border-white/[0.08] bg-[#19191F] px-4 py-2.5 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F1F2]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !name.trim()}
                className="min-h-[44px] rounded-xl bg-[#E34855] px-4 py-2.5 text-xs font-semibold text-[#09090C] transition-colors hover:bg-[#E34855]/90 disabled:opacity-50"
              >
                {submitting ? 'Creating…' : 'Create Group'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
