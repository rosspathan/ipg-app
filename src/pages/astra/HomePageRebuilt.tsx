import * as React from "react";
import { useState } from "react";
import {
  ChevronRight,
  ArrowUpRight,
  ArrowDownLeft,
  Send,
  ArrowRightLeft,
  Users,
  Landmark,
  TrendingUp,
  TrendingDown,
  Eye,
  EyeOff,
  History,
  Zap,
  Wallet,
  BarChart3,
  Layers,
  Coins,
  Sparkles,
} from "lucide-react";
import { useNavigation } from "@/hooks/useNavigation";
import { QuickSwitch } from "@/components/astra/QuickSwitch";
import { ImageCarousel } from "@/components/home/ImageCarousel";
import { RefreshControl } from "@/components/ui/refresh-control";
import { useActivePrograms, getLucideIcon } from "@/hooks/useActivePrograms";
import { useHomePageData } from "@/hooks/useHomePageData";
import { HomePageSkeleton } from "@/components/home/HomePageSkeleton";
import { useTradingPairs } from "@/hooks/useTradingPairs";
import { useWalletBalances } from "@/hooks/useWalletBalances";
import { useTradingBalances } from "@/hooks/useTradingBalances";
import { cn } from "@/lib/utils";
import { formatDistanceToNow } from "date-fns";

/* ── palette (self-contained dark, independent of app theme) ── */
const C = {
  bg: "#06101a",
  panel: "#0c1a27",
  panel2: "#0f2230",
  line: "#16303f",
  text: "#e8f3f7",
  dim: "#7d97a6",
  teal: "#2dd4bf",
  green: "#34d399",
  red: "#fb7185",
  amber: "#fbbf24",
  violet: "#a78bfa",
};

/* humanize raw db keys for non-technical users */
const HUMAN: Record<string, string> = {
  global_sunset_unlock: "BSK Unlocked",
  initial_sync: "Account Synced",
  ad_mining: "Ad Mining Reward",
  spin: "Game Reward",
  lucky_draw: "Draw Prize",
  stake: "Staking Reward",
  referral: "Referral Bonus",
};
const humanize = (s: string) => {
  const k = (s || "").toLowerCase();
  for (const key of Object.keys(HUMAN)) if (k.includes(key)) return HUMAN[key];
  return (s || "Transaction").replace(/_/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
};

/* real asset-mix area curve (NOT a fake time series) */
function MixCurve({ weights }: { weights: number[] }) {
  const w = weights.length ? weights : [1];
  const n = w.length,
    max = Math.max(...w, 1);
  const pts = w.map((v, i) => [(i / Math.max(n - 1, 1)) * 100, 100 - (v / max) * 80]);
  const d = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");
  const area = d + ` L100 100 L0 100 Z`;
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-16 w-full">
      <defs>
        <linearGradient id="mixfill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={C.teal} stopOpacity="0.45" />
          <stop offset="100%" stopColor={C.teal} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#mixfill)" />
      <path d={d} fill="none" stroke={C.teal} strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function HomePageRebuilt() {
  const { navigate } = useNavigation();
  const [showQuickSwitch, setShowQuickSwitch] = useState(false);
  const [hidden, setHidden] = useState(false);
  const { programs } = useActivePrograms();
  const { data: pairs } = useTradingPairs();
  const { data: wallet } = useWalletBalances();
  const { data: trading } = useTradingBalances();
  const { data, isLoading, refetch } = useHomePageData();

  if (isLoading) return <HomePageSkeleton />;

  const bal = data?.balance || { withdrawable: 0, total: 0, earnedWithdrawable: 0, todayEarned: 0 };
  const onChain = wallet?.total_usd || 0;
  const trad = (trading || []).reduce((s: number, b: any) => s + (b.usd_value ?? b.balance_usd ?? 0), 0);
  const bskUsd = bal.total; // home data already USD-ish; keep simple
  const total = onChain + trad + bskUsd;
  const today = bal.todayEarned;

  const mix = [
    { s: "On-chain", v: onChain, c: C.green },
    { s: "Trading", v: trad, c: C.teal },
    { s: "BSK", v: bskUsd, c: C.violet },
  ].filter((m) => m.v > 0);
  const weights = mix.map((m) => m.v);

  const rail = [
    { l: "Deposit", i: ArrowDownLeft, r: "/app/wallet/deposit", c: C.green },
    { l: "Withdraw", i: ArrowUpRight, r: "/app/wallet/withdraw", c: C.red },
    { l: "Transfer", i: ArrowRightLeft, r: "/app/wallet/transfer", c: C.teal },
    { l: "Swap", i: Layers, r: "/app/swap", c: C.amber },
    { l: "Send", i: Send, r: "/app/programs/bsk-transfer", c: C.violet },
    { l: "Staking", i: Landmark, r: "/app/staking", c: C.green },
    { l: "Team", i: Users, r: "/app/programs/referral", c: C.teal },
    { l: "Trade", i: BarChart3, r: "/app/trade", c: C.amber },
  ];

  const acts = (data?.recentActivity || []).slice(0, 4).map((tx: any) => ({
    id: tx.id,
    title: humanize(tx.tx_subtype || tx.tx_type),
    amt: Math.abs(tx.amount_bsk || 0),
    credit: tx.tx_type === "credit",
    when: new Date(tx.created_at),
  }));

  const tabs = ["Hot", "Gainers", "Losers", "New"] as const;
  const [tab, setTab] = useState<(typeof tabs)[number]>("Hot");
  const sorted = [...(pairs || [])]
    .sort((a, b) => {
      if (tab === "Gainers") return b.change24h - a.change24h;
      if (tab === "Losers") return a.change24h - b.change24h;
      if (tab === "New") return b.id > a.id ? 1 : -1;
      return (b.volume24h || 0) - (a.volume24h || 0);
    })
    .slice(0, 6);

  return (
    <div className="min-h-screen pb-24" style={{ background: C.bg, color: C.text }}>
      <RefreshControl onRefresh={refetch} className="min-h-screen">
        <div className="space-y-5">
          {/* HERO */}
          <div className="px-4 pt-5">
            <div
              className="rounded-[28px] p-5"
              style={{ background: `linear-gradient(160deg, ${C.panel}, ${C.panel2})`, border: `1px solid ${C.line}` }}
            >
              <p className="text-[11px] font-bold uppercase tracking-widest" style={{ color: C.dim }}>
                Total Balance
              </p>
              <div className="mt-1 flex items-end gap-3">
                <h1 className="text-[34px] font-extrabold tabular-nums leading-none">
                  {hidden
                    ? "••••••"
                    : `$${total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                </h1>
                <button
                  onClick={() => setHidden(!hidden)}
                  className="p-1.5 rounded-lg mb-1"
                  style={{ background: C.line }}
                >
                  {hidden ? (
                    <Eye className="h-4 w-4" style={{ color: C.dim }} />
                  ) : (
                    <EyeOff className="h-4 w-4" style={{ color: C.dim }} />
                  )}
                </button>
              </div>
              <span
                className="mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold"
                style={{ background: "rgba(45,212,191,.12)", color: C.teal }}
              >
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: C.teal }} />
                {hidden ? "••••" : `+$${today.toFixed(2)} today`}
              </span>

              <div className="mt-3">
                <MixCurve weights={weights} />
              </div>

              <div className="mt-2 flex flex-wrap gap-3">
                {mix.map((m) => (
                  <div key={m.s} className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full" style={{ background: m.c }} />
                    <span className="text-[11px]" style={{ color: C.dim }}>
                      {m.s} {total ? Math.round((m.v / total) * 100) : 0}%
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2">
                {[
                  { l: "Deposit", i: ArrowDownLeft, r: "/app/wallet/deposit" },
                  { l: "Withdraw", i: ArrowUpRight, r: "/app/wallet/withdraw" },
                  { l: "Transfer", i: ArrowRightLeft, r: "/app/wallet/transfer" },
                ].map((b) => (
                  <button
                    key={b.l}
                    onClick={() => navigate(b.r)}
                    className="flex items-center justify-center gap-1.5 h-11 rounded-2xl text-[13px] font-semibold transition active:scale-95"
                    style={{ background: C.line, color: C.text }}
                  >
                    <b.i className="h-4 w-4" style={{ color: C.teal }} />
                    {b.l}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* RAIL */}
          <div className="px-4 grid grid-cols-4 gap-2">
            {rail.map((a) => (
              <button
                key={a.l}
                onClick={() => navigate(a.r)}
                className="flex flex-col items-center gap-1.5 rounded-2xl py-3 transition active:scale-95"
                style={{ background: C.panel, border: `1px solid ${C.line}` }}
              >
                <span
                  className="h-9 w-9 rounded-xl flex items-center justify-center"
                  style={{ background: `${a.c}1a` }}
                >
                  <a.i className="h-4 w-4" style={{ color: a.c }} />
                </span>
                <span className="text-[11px] font-semibold" style={{ color: C.dim }}>
                  {a.l}
                </span>
              </button>
            ))}
          </div>

          {/* PROMO (real carousel) */}
          <div className="px-4">
            <ImageCarousel />
          </div>

          {/* LIVE PRICES */}
          <div className="space-y-3">
            <div className="px-4 flex items-center justify-between">
              <h2 className="text-[13px] font-bold">Live Prices</h2>
              <button
                onClick={() => navigate("/app/trade")}
                className="text-[12px] font-semibold"
                style={{ color: C.teal }}
              >
                See All
              </button>
            </div>
            <div className="flex gap-3 overflow-x-auto px-4 pb-1 scrollbar-hide">
              {(pairs || []).slice(0, 6).map((p) => {
                const up = p.change24h >= 0;
                const zero = Math.abs(p.change24h) < 0.005;
                return (
                  <div
                    key={p.id}
                    className="min-w-[120px] rounded-2xl p-3"
                    style={{ background: C.panel, border: `1px solid ${C.line}` }}
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className="h-5 w-5 rounded-full flex items-center justify-center text-[9px] font-bold"
                        style={{ background: C.line, color: C.teal }}
                      >
                        {p.baseAsset.slice(0, 2)}
                      </span>
                      <span className="text-[12px] font-bold">{p.baseAsset}</span>
                    </div>
                    <p className="mt-1.5 text-[14px] font-extrabold tabular-nums">
                      {p.price >= 1 ? p.price.toFixed(2) : p.price.toFixed(4)}
                    </p>
                    <p className="text-[10px]" style={{ color: C.dim }}>
                      Vol {(p.volume24h || 0).toLocaleString()}
                    </p>
                    <span
                      className="mt-1 inline-block text-[11px] font-bold tabular-nums"
                      style={{ color: zero ? C.dim : up ? C.green : C.red }}
                    >
                      {zero ? "—" : `${up ? "+" : ""}${p.change24h.toFixed(2)}%`}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* MARKETS */}
          <div className="px-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[13px] font-bold">Markets</h2>
              <div className="flex gap-1">
                {tabs.map((t) => (
                  <button
                    key={t}
                    onClick={() => setTab(t)}
                    className="px-2.5 py-1 rounded-full text-[11px] font-semibold transition"
                    style={tab === t ? { background: C.teal, color: C.bg } : { color: C.dim }}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div className="rounded-2xl overflow-hidden" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
              {sorted.map((p, i) => {
                const up = p.change24h >= 0,
                  zero = Math.abs(p.change24h) < 0.005;
                return (
                  <div
                    key={p.id}
                    className={cn("flex items-center justify-between px-4 py-3", i && "border-t")}
                    style={{ borderColor: C.line }}
                  >
                    <div>
                      <p className="text-[13px] font-bold">
                        {p.baseAsset}
                        <span style={{ color: C.dim }}>/{p.quoteAsset}</span>
                      </p>
                      <p className="text-[10px]" style={{ color: C.dim }}>
                        Vol {(p.volume24h || 0).toLocaleString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <p className="text-[13px] font-bold tabular-nums">
                        {p.price >= 1 ? p.price.toFixed(2) : p.price.toFixed(4)}
                      </p>
                      <span
                        className="text-[11px] font-bold tabular-nums w-14 text-right"
                        style={{ color: zero ? C.dim : up ? C.green : C.red }}
                      >
                        {zero ? "0.00%" : `${up ? "+" : ""}${p.change24h.toFixed(2)}%`}
                      </span>
                      <button
                        onClick={() => navigate(`/app/trade/${p.symbol.replace("/", "_")}`)}
                        className="px-3 py-1.5 rounded-lg text-[11px] font-bold"
                        style={{ background: C.teal, color: C.bg }}
                      >
                        Trade
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* PROGRAMS */}
          <div className="px-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[13px] font-bold">Programs</h2>
              <button
                onClick={() => navigate("/app/programs")}
                className="text-[12px] font-semibold"
                style={{ color: C.teal }}
              >
                View All
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {programs.slice(0, 4).map((pr) => {
                const I = getLucideIcon(pr.icon);
                return (
                  <button
                    key={pr.id}
                    onClick={() => navigate(pr.route)}
                    className="rounded-2xl p-4 text-left transition active:scale-95"
                    style={{ background: C.panel, border: `1px solid ${C.line}` }}
                  >
                    <span
                      className="h-9 w-9 rounded-xl flex items-center justify-center"
                      style={{ background: `${C.teal}1a` }}
                    >
                      <I className="h-4 w-4" style={{ color: C.teal }} />
                    </span>
                    <p className="mt-2 text-[13px] font-bold">{pr.name}</p>
                    <p className="text-[11px] line-clamp-1" style={{ color: C.dim }}>
                      {pr.description || "Tap to explore"}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ACTIVITY */}
          <div className="px-4 space-y-3">
            <h2 className="text-[13px] font-bold">Recent Activity</h2>
            <div className="rounded-2xl overflow-hidden" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
              {acts.length === 0 ? (
                <p className="py-8 text-center text-[12px]" style={{ color: C.dim }}>
                  No activity yet
                </p>
              ) : (
                acts.map((a, i) => (
                  <div
                    key={a.id}
                    className={cn("flex items-center gap-3 px-4 py-3", i && "border-t")}
                    style={{ borderColor: C.line }}
                  >
                    <span
                      className="h-8 w-8 rounded-xl flex items-center justify-center"
                      style={{ background: `${a.credit ? C.green : C.red}1a` }}
                    >
                      {a.credit ? (
                        <ArrowDownLeft className="h-4 w-4" style={{ color: C.green }} />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" style={{ color: C.red }} />
                      )}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-[13px] font-semibold truncate">{a.title}</p>
                      <p className="text-[10px]" style={{ color: C.dim }}>
                        {formatDistanceToNow(a.when, { addSuffix: true })}
                      </p>
                    </div>
                    <p className="text-[13px] font-bold tabular-nums" style={{ color: a.credit ? C.green : C.red }}>
                      {a.credit ? "+" : "-"}
                      {a.amt.toFixed(2)}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </RefreshControl>

      <QuickSwitch
        isOpen={showQuickSwitch}
        onClose={() => setShowQuickSwitch(false)}
        onAction={(a) =>
          (
            ({
              deposit: "/app/wallet/deposit",
              convert: "/app/swap",
              trade: "/app/trade",
              programs: "/app/programs",
            }) as any
          )[a] &&
          navigate(
            (
              {
                deposit: "/app/wallet/deposit",
                convert: "/app/swap",
                trade: "/app/trade",
                programs: "/app/programs",
              } as any
            )[a],
          )
        }
      />
    </div>
  );
}
