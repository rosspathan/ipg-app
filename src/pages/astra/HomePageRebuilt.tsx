import * as React from "react";
import { useState } from "react";
import {
  Gift,
  ChevronRight,
  ArrowUpRight,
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
  Building2,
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

/**
 * HomePageRebuilt - World-Class Web3 Premium Home Screen
 * Apple × Coinbase × Binance inspired interface with full theme support
 */
export function HomePageRebuilt() {
  const { navigate } = useNavigation();
  const [showQuickSwitch, setShowQuickSwitch] = useState(false);
  const [balanceHidden, setBalanceHidden] = useState(false);
  const { programs: allPrograms } = useActivePrograms();
  const { data: tradingPairs } = useTradingPairs();
  const { data: walletBalances } = useWalletBalances();
  const { data: tradingBalances } = useTradingBalances();

  const { data, isLoading, refetch } = useHomePageData();

  const BSK_TO_INR = 1;

  if (isLoading) {
    return <HomePageSkeleton />;
  }

  const balance = data?.balance || {
    withdrawable: 0,
    total: 0,
    earnedWithdrawable: 0,
    todayEarned: 0,
  };
  const recentActivity = data?.recentActivity || [];
  const displayName = data?.displayName || "User";

  const handleRefresh = async () => {
    await refetch();
  };

  // Calculate true total: BSK + On-chain USD + Trading USD
  const onChainUsd = walletBalances?.total_usd || 0;
  const tradingUsd = tradingBalances?.reduce((sum: number, b: any) => sum + (b.usd_value || 0), 0) || 0;
  const bskUsd = (balance.total * BSK_TO_INR) / 83; // Convert INR to USD (approx)
  const trueTotalUsd = onChainUsd + tradingUsd + bskUsd;

  // Calculate allocation % for dots
  const allocation = [
    { symbol: "BSK", percent: (bskUsd / trueTotalUsd) * 100, color: "bg-success" },
    {
      symbol: "USDT",
      percent: ((tradingBalances?.find((b: any) => b.symbol === "USDT")?.usd_value || 0) / trueTotalUsd) * 100,
      color: "bg-primary",
    },
    {
      symbol: "IPG",
      percent: ((tradingBalances?.find((b: any) => b.symbol === "IPG")?.usd_value || 0) / trueTotalUsd) * 100,
      color: "bg-accent",
    },
  ].filter((a) => a.percent > 1); // Only show if > 1%

  const getActivityTitle = (txType: string, txSubtype: string) => {
    if (txSubtype?.includes("ad_mining")) return "Ad Mining Reward";
    if (txSubtype?.includes("spin")) return "Game Reward";
    if (txSubtype?.includes("lucky_draw")) return "Draw Prize";
    if (txSubtype?.includes("stake")) return "Staking Reward";
    if (txSubtype?.includes("referral")) return "Referral Bonus";
    return txSubtype || "Transaction";
  };

  const activities = (recentActivity || []).map((tx: any) => ({
    id: tx.id,
    type: tx.tx_type as string,
    title: getActivityTitle(tx.tx_type, tx.tx_subtype),
    subtitle: tx.notes || tx.tx_subtype,
    amount: Math.abs(tx.amount_bsk || 0),
    currency: "BSK" as const,
    timestamp: new Date(tx.created_at),
    status: "completed" as const,
    isCredit: tx.tx_type === "credit",
  }));

  // Per-action color identities for quick actions
  const quickActions = [
    {
      id: "team",
      label: "Team",
      icon: <Users className="h-4 w-4" />,
      route: "/app/programs/referral",
      iconColor: "text-success",
      iconBg: "bg-success/12 border-success/20",
    },
    {
      id: "staking",
      label: "Staking",
      icon: <Landmark className="h-4 w-4" />,
      route: "/app/staking",
      iconColor: "text-warning",
      iconBg: "bg-warning/12 border-warning/20",
    },
    {
      id: "trading",
      label: "Trading",
      icon: <TrendingUp className="h-4 w-4" />,
      route: "/app/trade",
      iconColor: "text-primary",
      iconBg: "bg-primary/12 border-primary/20",
    },
  ];

  // Hero action buttons with per-action color identity
  const heroActions = [
    {
      label: "Add Funds",
      icon: <ArrowUpRight className="h-[18px] w-[18px]" />,
      action: () => navigate("/app/wallet/deposit"),
      iconColor: "text-success",
      borderColor: "border-success/25",
      hoverBorder: "hover:border-success/40",
    },
    {
      label: "Transfer",
      icon: <ArrowRightLeft className="h-[18px] w-[18px]" />,
      action: () => navigate("/app/wallet/transfer"),
      iconColor: "text-accent",
      borderColor: "border-accent/25",
      hoverBorder: "hover:border-accent/40",
    },
    {
      label: "Send",
      icon: <Send className="h-[18px] w-[18px]" />,
      action: () => navigate("/app/programs/bsk-transfer"),
      iconColor: "text-primary",
      borderColor: "border-primary/25",
      hoverBorder: "hover:border-primary/40",
    },
    {
      label: "Swap",
      icon: <ArrowRightLeft className="h-[18px] w-[18px]" />,
      action: () => navigate("/app/swap"),
      iconColor: "text-warning",
      borderColor: "border-warning/25",
      hoverBorder: "hover:border-warning/40",
    },
  ];

  return (
    <div className="min-h-screen pb-20 bg-background relative" data-testid="page-home">
      <RefreshControl onRefresh={handleRefresh} className="min-h-screen">
        <div className="space-y-6">
          {/* ── HERO SECTION ── */}
          <div className="relative px-4 pt-6 pb-5 overflow-hidden">
            {/* Premium ambient orb glows */}
            <div className="absolute top-0 left-1/3 w-[300px] h-[300px] rounded-full opacity-[0.10] pointer-events-none bg-[radial-gradient(circle,hsl(var(--primary))_0%,transparent_70%)] blur-3xl" />
            <div className="absolute bottom-0 right-0 w-[200px] h-[200px] rounded-full opacity-[0.07] pointer-events-none bg-[radial-gradient(circle,hsl(var(--accent))_0%,transparent_70%)] blur-2xl" />
            <div className="absolute top-1/2 left-0 w-[150px] h-[150px] rounded-full opacity-[0.05] pointer-events-none bg-[radial-gradient(circle,hsl(var(--success))_0%,transparent_70%)] blur-2xl" />

            <div className="relative z-10 space-y-5">
              {/* Welcome label — refined */}
              <p className="text-[11px] font-bold tracking-widest text-primary/70 uppercase">Welcome back</p>

              {/* Portfolio Value */}
              <div className="space-y-2">
                <div className="flex items-center gap-3">
                  <h1
                    className={cn(
                      "text-[38px] font-extrabold tracking-tight tabular-nums font-heading transition-all duration-300",
                      "balance-gradient-text",
                    )}
                  >
                    {balanceHidden
                      ? "••••••"
                      : `$${trueTotalUsd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                  </h1>
                  <button
                    onClick={() => setBalanceHidden(!balanceHidden)}
                    className="p-2 rounded-xl transition-all duration-200 bg-card/60 backdrop-blur-xl border border-border/50 hover:border-primary/20 hover:shadow-button"
                  >
                    {balanceHidden ? (
                      <Eye className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <EyeOff className="h-4 w-4 text-muted-foreground" />
                    )}
                  </button>
                </div>

                {/* Subtle glow below balance */}
                <div className="h-px bg-gradient-to-r from-transparent via-primary/20 to-transparent" />

                {/* Allocation dots */}
                {allocation.length > 0 && (
                  <div className="flex items-center gap-3 flex-wrap">
                    {allocation.map((a) => (
                      <div key={a.symbol} className="flex items-center gap-1.5">
                        <div className={cn("h-2 w-2 rounded-full", a.color)} />
                        <span className="text-[11px] font-semibold text-muted-foreground">
                          {a.symbol} {a.percent.toFixed(0)}%
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Today's change — pill treatment */}
                <div className="flex items-center gap-2">
                  <div className="h-1.5 w-1.5 rounded-full bg-success shadow-[0_0_6px_hsl(var(--success)/0.5)]" />
                  <span className="text-[12px] font-semibold tabular-nums text-success px-2 py-0.5 rounded-full bg-success/8 border border-success/15">
                    {balanceHidden ? "••••" : `+$${(balance.todayEarned / 83).toFixed(2)} Today`}
                  </span>
                </div>
              </div>

              {/* Premium Glass Action Buttons — per-action color identity */}
              <div className="grid grid-cols-4 gap-2 sm:gap-3">
                {heroActions.map((btn) => (
                  <button
                    key={btn.label}
                    onClick={btn.action}
                    className={cn(
                      "flex flex-col items-center justify-center gap-1.5 h-[64px] rounded-2xl",
                      "text-[11px] sm:text-[12px] font-semibold",
                      "glass-card backdrop-blur-xl",
                      "border",
                      btn.borderColor,
                      "text-foreground/90",
                      "shadow-card",
                      "transition-all duration-200",
                      btn.hoverBorder,
                      "hover:shadow-elevated hover:-translate-y-0.5",
                      "active:scale-[0.97] active:translate-y-0",
                    )}
                  >
                    <span className={btn.iconColor}>{btn.icon}</span>
                    <span className="leading-none">{btn.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* ── FUND TRANSFER CTA — Onchain ↔ Trading ── */}
          <div className="px-4">
            <button
              onClick={() => navigate("/app/wallet/transfer")}
              className={cn(
                "group relative w-full overflow-hidden rounded-3xl glass-card backdrop-blur-xl",
                "border border-accent/25 shadow-card text-left",
                "transition-all duration-200 hover:-translate-y-0.5 hover:shadow-elevated hover:border-accent/40 active:scale-[0.99]",
              )}
              data-testid="home-fund-transfer-cta"
              aria-label="Move funds between On-chain Wallet and Trading Account"
            >
              <div
                className="pointer-events-none absolute -top-12 -right-10 h-40 w-40 rounded-full opacity-30"
                style={{ background: "radial-gradient(circle, hsl(var(--accent) / 0.35), transparent 70%)" }}
              />
              <div
                className="pointer-events-none absolute -bottom-16 -left-10 h-44 w-44 rounded-full opacity-20"
                style={{ background: "radial-gradient(circle, hsl(var(--primary) / 0.30), transparent 70%)" }}
              />

              <div className="relative p-4 sm:p-5 flex items-center gap-4">
                {/* Icon tile */}
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-accent/30 bg-accent/12">
                  <ArrowRightLeft className="h-5 w-5 text-accent" />
                </div>

                {/* Copy */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-accent">Fund Transfer</p>
                    <span className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground px-1.5 py-0.5 rounded-full border border-border/40 bg-background/40">
                      Instant
                    </span>
                  </div>
                  <p className="mt-1 text-[14px] font-semibold text-foreground leading-tight truncate">
                    Move funds between accounts
                  </p>
                  <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <Wallet className="h-3 w-3 text-success" />
                    <span className="font-medium">On-chain</span>
                    <ArrowRightLeft className="h-3 w-3 text-accent" />
                    <Building2 className="h-3 w-3 text-primary" />
                    <span className="font-medium">Trading</span>
                  </div>
                </div>

                <ChevronRight className="h-5 w-5 text-muted-foreground shrink-0 transition-transform group-hover:translate-x-0.5" />
              </div>
            </button>
          </div>

          {/* ── BSK WALLET HERO ── */}
          <div className="px-4 space-y-3">
            <div
              className="relative overflow-hidden rounded-[32px] glass-card backdrop-blur-xl border border-success/20 shadow-card"
              data-testid="wallet-bsk-hero-card"
            >
              <div
                className="absolute -top-16 -right-10 h-40 w-40 rounded-full opacity-30 pointer-events-none"
                style={{ background: "radial-gradient(circle, hsl(var(--success) / 0.28), transparent 70%)" }}
              />
              <div
                className="absolute -bottom-20 -left-12 h-48 w-48 rounded-full opacity-20 pointer-events-none"
                style={{ background: "radial-gradient(circle, hsl(var(--accent) / 0.24), transparent 70%)" }}
              />
              <div
                className="absolute inset-x-0 top-0 h-px pointer-events-none"
                style={{
                  background:
                    "linear-gradient(90deg, transparent, hsl(var(--success) / 0.65), hsl(var(--accent) / 0.35), transparent)",
                }}
              />

              <div className="relative p-5 space-y-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-2">
                    <div className="inline-flex items-center gap-2 rounded-full border border-success/20 bg-success/10 px-3 py-1">
                      <span className="h-2 w-2 rounded-full bg-success shadow-[0_0_10px_hsl(var(--success)/0.6)]" />
                      <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-success">
                        Tradable BSK
                      </span>
                    </div>
                    <p className="max-w-[240px] text-[12px] leading-relaxed text-muted-foreground">
                      Your primary BSK balance for withdraw, transfer, or on-chain migration.
                    </p>
                  </div>

                  <button
                    onClick={() => setBalanceHidden(!balanceHidden)}
                    className="h-10 w-10 rounded-2xl border border-border/40 bg-background/40 backdrop-blur-xl transition-all duration-200 hover:border-success/25 hover:shadow-button active:scale-[0.96]"
                    aria-label={balanceHidden ? "Show BSK balance" : "Hide BSK balance"}
                  >
                    {balanceHidden ? (
                      <Eye className="mx-auto h-4 w-4 text-muted-foreground" />
                    ) : (
                      <EyeOff className="mx-auto h-4 w-4 text-muted-foreground" />
                    )}
                  </button>
                </div>

                <div className="space-y-2">
                  <div className="flex items-end gap-3">
                    <p
                      className={cn(
                        "text-[42px] font-extrabold leading-none tracking-tight tabular-nums font-heading transition-all duration-300 sm:text-[46px]",
                        balanceHidden && "blur-md select-none",
                      )}
                      style={{
                        background: "linear-gradient(135deg, hsl(var(--success)), hsl(var(--accent)))",
                        WebkitBackgroundClip: "text",
                        WebkitTextFillColor: "transparent",
                        backgroundClip: "text",
                      }}
                    >
                      {balanceHidden
                        ? "••••••"
                        : balance.withdrawable.toLocaleString("en-IN", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                    </p>
                    <span className="pb-1 text-[16px] font-bold tracking-[0.24em] text-success/80">BSK</span>
                  </div>

                  <p
                    className={cn(
                      "text-[13px] font-mono tabular-nums text-muted-foreground transition-all duration-300",
                      balanceHidden && "blur-sm select-none",
                    )}
                  >
                    {balanceHidden
                      ? "••••••"
                      : `≈ ₹${(balance.withdrawable * BSK_TO_INR).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl border border-border/40 bg-background/30 px-4 py-3 backdrop-blur-sm">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                      Available Now
                    </p>
                    <p
                      className={cn(
                        "mt-2 text-[15px] font-bold tabular-nums text-foreground",
                        balanceHidden && "blur-sm select-none",
                      )}
                    >
                      {balanceHidden
                        ? "••••"
                        : `${balance.withdrawable.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} BSK`}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-border/40 bg-background/30 px-4 py-3 backdrop-blur-sm">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                      Lifetime Earned
                    </p>
                    <p
                      className={cn(
                        "mt-2 text-[15px] font-bold tabular-nums text-foreground",
                        balanceHidden && "blur-sm select-none",
                      )}
                    >
                      {balanceHidden
                        ? "••••"
                        : `${balance.earnedWithdrawable.toLocaleString("en-IN", { maximumFractionDigits: 0 })} BSK`}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  {[
                    {
                      label: "Withdraw",
                      icon: ArrowUpRight,
                      route: "/app/programs/bsk-withdraw",
                      tone: "text-success",
                      tile: "bg-success/12 border-success/25",
                      border: "border-success/20 hover:border-success/35",
                    },
                    {
                      label: "Transfer",
                      icon: Send,
                      route: "/app/programs/bsk-transfer",
                      tone: "text-primary",
                      tile: "bg-primary/12 border-primary/25",
                      border: "border-primary/20 hover:border-primary/35",
                    },
                    {
                      label: "Migrate",
                      icon: Zap,
                      route: "/app/programs/bsk-migrate",
                      tone: "text-accent",
                      tile: "bg-accent/12 border-accent/25",
                      border: "border-accent/20 hover:border-accent/35",
                    },
                  ].map((action) => {
                    const Icon = action.icon;
                    return (
                      <button
                        key={action.label}
                        onClick={() => navigate(action.route)}
                        className={cn(
                          "flex h-12 items-center justify-center gap-2 rounded-2xl border bg-background/35 px-3 text-[12px] font-semibold text-foreground/90 backdrop-blur-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-elevated active:scale-[0.97]",
                          action.border,
                        )}
                      >
                        <span className={cn("flex h-7 w-7 items-center justify-center rounded-xl border", action.tile)}>
                          <Icon className={cn("h-3.5 w-3.5", action.tone)} />
                        </span>
                        {action.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <button
              onClick={() => navigate("/app/wallet/history/bsk")}
              className="w-full flex items-center gap-3 h-12 px-4 rounded-2xl text-[13px] font-semibold glass-card backdrop-blur-xl border border-border/50 text-foreground/80 shadow-card transition-all hover:shadow-elevated hover:-translate-y-0.5 hover:border-success/20 active:scale-[0.97]"
              data-testid="wallet-bsk-history-cta"
            >
              <div className="h-7 w-7 rounded-xl flex items-center justify-center bg-success/10 border border-success/20">
                <History className="h-3.5 w-3.5 text-success" />
              </div>
              View Full History
              <ChevronRight className="h-4 w-4 ml-auto text-muted-foreground" />
            </button>
          </div>

          {/* ── IMAGE CAROUSEL ── */}
          <ImageCarousel />

          {/* ── MARKETS PREVIEW ── */}
          <div className="px-4 space-y-3">
            {/* Section header with Live badge */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <h2 className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">Markets</h2>
                <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-success/10 border border-success/20">
                  <span className="h-1.5 w-1.5 rounded-full bg-success animate-pulse shadow-[0_0_4px_hsl(var(--success)/0.6)]" />
                  <span className="text-[9px] font-bold uppercase tracking-wider text-success">Live</span>
                </div>
              </div>
              <button
                onClick={() => navigate("/app/trade")}
                className="text-[12px] font-semibold flex items-center gap-1 text-primary hover:text-primary/80 transition-colors"
              >
                View All <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Markets container with ambient glow */}
            <div className="relative">
              <div className="absolute -inset-2 rounded-3xl pointer-events-none opacity-30 bg-[radial-gradient(ellipse_at_80%_100%,hsl(245_80%_68%/0.12),transparent_70%)]" />
              <div className="relative rounded-3xl overflow-hidden glass-card backdrop-blur-xl border border-border/30 shadow-card">
                {(tradingPairs || []).slice(0, 5).map((pair, i) => {
                  const isPositive = pair.change24h >= 0;
                  return (
                    <div key={pair.id}>
                      <button
                        onClick={() => navigate(`/app/trade/${pair.symbol.replace("/", "_")}`)}
                        className="w-full flex items-center justify-between px-4 py-3.5 transition-all duration-150 hover:bg-primary/[0.05]"
                      >
                        <div className="text-left">
                          <p className="text-[13px] font-bold text-foreground">
                            {pair.baseAsset}
                            <span className="text-muted-foreground font-medium">/{pair.quoteAsset}</span>
                          </p>
                          <p className="text-[10px] font-mono text-muted-foreground mt-0.5">
                            Vol: {(pair.volume24h || 0).toLocaleString()}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <p className="text-[13px] font-mono font-bold tabular-nums text-foreground">
                            {pair.price >= 1 ? pair.price.toFixed(2) : pair.price.toFixed(6)}
                          </p>
                          <div
                            className={cn(
                              "flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-bold min-w-[68px] justify-center border",
                              isPositive
                                ? "bg-success/10 text-success border-success/25"
                                : "bg-danger/10 text-danger border-danger/25",
                            )}
                          >
                            {isPositive ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                            {isPositive ? "+" : ""}
                            {pair.change24h.toFixed(2)}%
                          </div>
                        </div>
                      </button>
                      {i < Math.min((tradingPairs || []).length, 5) - 1 && <div className="mx-4 h-px bg-border/25" />}
                    </div>
                  );
                })}
                {(!tradingPairs || tradingPairs.length === 0) && (
                  <div className="text-center py-8 text-[12px] text-muted-foreground">Loading markets...</div>
                )}
              </div>
            </div>
          </div>

          {/* ── SMART ACTION STRIP ── */}
          <div className="px-4 space-y-3">
            <h2 className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">Quick Actions</h2>
            <div className="flex gap-2.5 overflow-x-auto pb-1 scrollbar-hide">
              {quickActions.map((action) => (
                <button
                  key={action.id}
                  onClick={() => navigate(action.route)}
                  className={cn(
                    "flex items-center gap-2.5 px-4 py-3 rounded-2xl whitespace-nowrap",
                    "text-[12px] font-semibold flex-shrink-0",
                    "glass-card backdrop-blur-xl border border-border/40",
                    "text-foreground/85 shadow-card",
                    "transition-all duration-200",
                    "hover:shadow-elevated hover:-translate-y-0.5 hover:border-primary/25",
                    "active:scale-[0.96]",
                  )}
                >
                  {/* Colored icon container */}
                  <div className={cn("h-6 w-6 rounded-lg flex items-center justify-center border", action.iconBg)}>
                    <span className={action.iconColor}>{action.icon}</span>
                  </div>
                  {action.label}
                </button>
              ))}
            </div>
          </div>

          {/* ── FEATURE GRID ── */}
          <div className="px-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">Programs</h2>
              <button
                onClick={() => navigate("/app/programs")}
                className="text-[12px] font-semibold flex items-center gap-1 text-primary hover:text-primary/80 transition-colors"
              >
                View All <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {allPrograms.slice(0, 4).map((prog) => {
                const IconComponent = getLucideIcon(prog.icon);
                return (
                  <button
                    key={prog.id}
                    onClick={() => navigate(prog.route)}
                    className={cn(
                      "relative p-4 rounded-3xl text-left space-y-3",
                      "glass-card backdrop-blur-xl border border-primary/15 shadow-card",
                      "overflow-hidden",
                      "transition-all duration-200",
                      "hover:shadow-elevated hover:-translate-y-0.5 hover:border-primary/30",
                      "hover:shadow-[0_0_20px_hsl(var(--primary)/0.12)]",
                      "active:scale-[0.96]",
                    )}
                  >
                    {/* Corner accent */}
                    <div className="absolute top-0 right-0 w-16 h-16 bg-gradient-to-bl from-primary/8 to-transparent rounded-bl-full pointer-events-none" />

                    <div className="relative">
                      <div className="h-10 w-10 rounded-2xl flex items-center justify-center bg-gradient-to-br from-primary/15 to-primary/5 border border-primary/15 shadow-sm">
                        <IconComponent className="h-5 w-5 text-primary" />
                      </div>
                    </div>
                    <div className="relative">
                      <p className="text-[13px] font-bold text-foreground">{prog.name}</p>
                      <p className="text-[11px] mt-0.5 font-medium text-muted-foreground line-clamp-1">
                        {prog.description || "Tap to explore"}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ── LIVE ACTIVITY FEED ── */}
          <div className="px-4 space-y-3">
            <h2 className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">Recent Activity</h2>

            {activities.length === 0 ? (
              <div className="text-center py-10 text-[13px] text-muted-foreground">No recent activity</div>
            ) : (
              <div className="space-y-2">
                {activities.slice(0, 5).map((activity) => (
                  <div
                    key={activity.id}
                    className={cn(
                      "flex items-center gap-3 p-3.5 rounded-2xl glass-card backdrop-blur-xl shadow-card",
                      "transition-all duration-150 hover:shadow-elevated",
                      "border",
                      activity.isCredit ? "border-success/15" : "border-border/30",
                    )}
                  >
                    {/* Icon tile */}
                    <div
                      className={cn(
                        "h-9 w-9 rounded-xl flex items-center justify-center flex-shrink-0",
                        activity.isCredit
                          ? "bg-success/12 border border-success/20"
                          : "bg-muted/50 border border-border/40",
                      )}
                    >
                      <Gift className={cn("h-4 w-4", activity.isCredit ? "text-success" : "text-muted-foreground")} />
                    </div>

                    <div className="flex-1 min-w-0">
                      <p className="text-[13px] font-bold truncate text-foreground/90">{activity.title}</p>
                      <p className="text-[10px] truncate text-muted-foreground">{activity.subtitle}</p>
                    </div>

                    <div className="text-right flex-shrink-0">
                      <p
                        className={cn(
                          "text-[12px] font-bold tabular-nums",
                          activity.isCredit ? "text-success" : "text-danger",
                        )}
                      >
                        {activity.isCredit ? "+" : "-"}
                        {activity.amount.toFixed(2)}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {formatDistanceToNow(activity.timestamp, { addSuffix: true })}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </RefreshControl>

      {/* Quick Switch Radial Menu */}
      <QuickSwitch
        isOpen={showQuickSwitch}
        onClose={() => setShowQuickSwitch(false)}
        onAction={(action) => {
          switch (action) {
            case "deposit":
              navigate("/app/wallet/deposit");
              break;
            case "convert":
              navigate("/app/swap");
              break;
            case "trade":
              navigate("/app/trade");
              break;
            case "programs":
              navigate("/app/programs");
              break;
          }
        }}
      />
    </div>
  );
}
