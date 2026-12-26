import { PlugZap } from 'lucide-react';

interface ProviderSetupNoticeProps {
  title?: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function ProviderSetupNotice({
  title = 'Music catalogue not connected yet',
  description,
  actionLabel,
  onAction,
}: ProviderSetupNoticeProps) {
  return (
    <div className="rounded-2xl border border-white/10 bg-[#121216]/85 p-5 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3.5">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#e85d3f]/15 text-[#f07d63]">
            <PlugZap className="h-4.5 w-4.5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-zinc-100">{title}</h3>
            <p className="max-w-2xl text-sm leading-relaxed text-zinc-400">{description}</p>
          </div>
        </div>
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={onAction}
            className="shrink-0 rounded-lg border border-white/15 bg-white/[0.06] px-4 py-2 text-xs font-medium text-zinc-100 transition-colors hover:bg-white/[0.12] whitespace-nowrap"
          >
            {actionLabel}
          </button>
        )}
      </div>
    </div>
  );
}
