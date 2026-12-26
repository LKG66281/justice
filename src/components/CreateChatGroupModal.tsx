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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-group-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-white/[0.12] bg-[#121216] p-6 shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#e85d3f]/15 text-[#f07d63]">
              <Users className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="create-group-title" className="font-display text-base font-bold text-zinc-50">
                New Chat Group
              </h2>
              <p className="text-xs text-zinc-400">Private group chat · invite by @username</p>
            </div>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-zinc-100"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {!user ? (
          <div className="mt-5 space-y-4">
            <p className="text-sm leading-relaxed text-zinc-300">
              Sign in with Google to get your unique @username and create private chat groups with friends. You can keep listening as a guest anytime.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={resetAndClose}
                className="rounded-xl border border-white/12 px-4 py-2.5 text-xs font-medium text-zinc-300 hover:bg-white/[0.06]"
              >
                Maybe later
              </button>
              <button
                type="button"
                onClick={() => {
                  signInWithGoogle().catch(() => undefined);
                }}
                disabled={authBusy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#e85d3f] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#d85033] disabled:opacity-50"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                {authBusy ? 'Signing in…' : 'Log in / Sign up'}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-zinc-300">Group name</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={60}
                required
                placeholder="e.g. Late Night Vibes"
                className="h-11 w-full rounded-xl border border-white/12 bg-black/35 px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#e85d3f] focus:outline-none"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-zinc-300">Description (optional)</span>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={200}
                placeholder="Share tracks, playlists, and moods"
                className="h-11 w-full rounded-xl border border-white/12 bg-black/35 px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#e85d3f] focus:outline-none"
              />
            </label>

            <div className="space-y-1.5">
              <span className="text-xs font-medium text-zinc-300">Add people by @username (optional)</span>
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
                  className="h-10 min-w-0 flex-1 rounded-xl border border-white/12 bg-black/35 px-3.5 font-mono text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[#e85d3f] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={addHandleChip}
                  className="inline-flex h-10 shrink-0 items-center gap-1 rounded-xl border border-white/12 bg-white/[0.06] px-3 text-xs font-medium text-zinc-200 hover:bg-white/[0.12]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add
                </button>
              </div>
              {handles.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {handles.map((h) => (
                    <span
                      key={h}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.06] px-2.5 py-1 font-mono text-[11px] text-zinc-200"
                    >
                      @{h}
                      <button
                        type="button"
                        onClick={() => setHandles((prev) => prev.filter((item) => item !== h))}
                        aria-label={`Remove @${h}`}
                        className="text-zinc-400 hover:text-white"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {error && <p className="text-xs text-red-300">{error}</p>}
            {notice && <p className="text-xs text-amber-200">{notice}</p>}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={resetAndClose}
                className="rounded-xl border border-white/12 px-4 py-2.5 text-xs font-medium text-zinc-300 hover:bg-white/[0.06]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !name.trim()}
                className="rounded-xl bg-[#e85d3f] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#d85033] disabled:opacity-50"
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
