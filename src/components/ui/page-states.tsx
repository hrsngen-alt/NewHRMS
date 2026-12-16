import type { ReactNode } from "react";
import { Inbox } from "lucide-react";

/**
 * Reusable skeleton placeholder replacing plain "Loading..." text screens.
 */
export function PageSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-4 animate-in fade-in duration-300">
      <div className="h-16 w-full rounded-2xl bg-muted/40 animate-pulse" />
      <div className="rounded-2xl border bg-card p-4 space-y-3">
        {Array.from({ length: rows }).map((_, idx) => (
          <div key={idx} className="h-11 w-full rounded-xl bg-muted/35 animate-pulse" />
        ))}
      </div>
    </div>
  );
}

/**
 * Consistent empty state card with icon, message, and optional action button.
 */
export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
}: {
  icon?: any;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-6 rounded-2xl border border-dashed bg-slate-50/60 dark:bg-slate-900/40">
      <div className="size-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-3">
        <Icon className="size-6" />
      </div>
      <h3 className="text-sm font-bold text-slate-900 dark:text-white">{title}</h3>
      {description && (
        <p className="text-xs text-muted-foreground max-w-sm mt-1 leading-relaxed">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
