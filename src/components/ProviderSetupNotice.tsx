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
    <div className="rounded-xl border border-[#312B3E] bg-[#191620] p-5 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3.5">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#312B3E] bg-[#221E2B] text-[#E06C88]">
            <PlugZap className="h-4.5 w-4.5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h3 className="font-display text-sm font-semibold text-[#EDE7EC]">{title}</h3>
            <p className="max-w-2xl text-sm leading-relaxed text-[#B5ACBE]">{description}</p>
          </div>
        </div>
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={onAction}
            className="min-h-[44px] shrink-0 rounded-lg border border-[#312B3E] bg-[#221E2B] px-4 py-2 text-xs font-medium text-[#EDE7EC] transition-colors hover:border-[#E06C88]/40 hover:bg-[#221E2B] whitespace-nowrap"
          >
            {actionLabel}
          </button>
        )}
      </div>
    </div>
  );
}
