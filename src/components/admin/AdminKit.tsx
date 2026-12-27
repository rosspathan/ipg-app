import * as React from "react";
import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";

export type StatTone = "default" | "success" | "warning" | "danger";

const TONE = {
  default: {
    border: "border-white/10",
    hoverBorder: "hover:border-purple-500/40",
    iconBg: "bg-purple-500/12",
    iconColor: "text-purple-300",
    accentBar: "border-l-transparent",
  },
  success: {
    border: "border-emerald-500/20",
    hoverBorder: "hover:border-emerald-400/40",
    iconBg: "bg-emerald-500/12",
    iconColor: "text-emerald-300",
    accentBar: "border-l-emerald-400",
  },
  warning: {
    border: "border-amber-500/25",
    hoverBorder: "hover:border-amber-400/45",
    iconBg: "bg-amber-500/12",
    iconColor: "text-amber-300",
    accentBar: "border-l-amber-400",
  },
  danger: {
    border: "border-red-500/25",
    hoverBorder: "hover:border-red-400/45",
    iconBg: "bg-red-500/12",
    iconColor: "text-red-300",
    accentBar: "border-l-red-400",
  },
} as const;

export function AdminPageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-start justify-between gap-4">
      <div className="min-w-0 flex-1">
        <h2 className="text-2xl font-bold tracking-tight text-white">{title}</h2>
        {subtitle && <p className="mt-1 max-w-xl text-sm leading-relaxed text-white/55">{subtitle}</p>}
      </div>
      {actions && <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  icon: Icon,
  onClick,
  tone = "default",
  sublabel,
  alert = false,
  loading = false,
}: {
  label: string;
  value: string;
  icon: LucideIcon;
  onClick?: () => void;
  tone?: StatTone;
  sublabel?: string;
  alert?: boolean;
  loading?: boolean;
}) {
  const t = TONE[tone];
  const Comp = onClick ? "button" : "div";
  return (
    <Comp
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={cn(
        "group relative w-full overflow-hidden rounded-2xl border bg-[#11151f] p-5 text-left",
        "transition-all duration-200 border-l-4",
        t.border,
        t.accentBar,
        onClick && "cursor-pointer hover:-translate-y-0.5 hover:shadow-[0_12px_32px_rgba(0,0,0,0.35)]",
        onClick && t.hoverBorder,
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/60",
      )}
    >
      <div className="flex min-w-0 items-start justify-between gap-3">
        <p className="min-w-0 text-xs font-bold uppercase leading-5 tracking-wider text-white/55">{label}</p>
        <span className={cn("relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", t.iconBg)}>
          <Icon className={cn("h-5 w-5", t.iconColor)} />
          {alert && (
            <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-amber-400 ring-4 ring-[#11151f] animate-pulse" />
          )}
        </span>
      </div>

      <p className={cn("mt-4 break-words text-3xl font-bold tabular-nums text-white", loading && "text-transparent")}>
        {loading ? "0" : value}
      </p>

      {sublabel && !loading && <p className="mt-1 text-xs font-medium text-white/45">{sublabel}</p>}

      {loading && <span className="skeleton-premium absolute bottom-5 left-5 h-8 w-20 rounded-md" />}
    </Comp>
  );
}

export function SkeletonCard({ className }: { className?: string }) {
  return <div className={cn("skeleton-premium rounded-2xl", className)} />;
}

export function EmptyState({ icon: Icon, title, hint }: { icon: LucideIcon; title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-[#11151f]/60 px-6 py-12 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/5">
        <Icon className="h-6 w-6 text-white/40" />
      </div>
      <p className="text-sm font-semibold text-white/80">{title}</p>
      {hint && <p className="mt-1 max-w-xs text-xs text-white/45">{hint}</p>}
    </div>
  );
}
