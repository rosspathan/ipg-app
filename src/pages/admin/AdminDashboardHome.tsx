import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  Users,
  ArrowUpFromLine,
  UserCheck,
  Coins,
  TrendingUp,
  Wallet,
  Shield,
  ClipboardList,
  Activity,
  ArrowRight,
  RefreshCw,
  Plus,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AdminPageHeader, StatCard, SkeletonCard, EmptyState } from "@/components/admin/AdminKit";

const PENDING_WITHDRAWAL_STATES = ["pending", "processing", "queued", "requested", "approved"];

async function countRows(table: string, apply: (q: any) => any) {
  const base = (supabase as any).from(table).select("*", { count: "exact", head: true });
  const { count, error } = await apply(base);
  if (error) return 0;
  return count ?? 0;
}

function useDashboardStats() {
  return useQuery({
    queryKey: ["admin-dashboard-home"],
    queryFn: async () => {
      const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const [
        cryptoWithdrawals,
        bskWithdrawals,
        totalUsers,
        newUsers24h,
        kycPending,
        activeTokens,
        activeMarkets,
        openOrders,
      ] = await Promise.all([
        countRows("custodial_withdrawals", (q) => q.in("status", PENDING_WITHDRAWAL_STATES)),
        countRows("bsk_withdrawal_requests", (q) => q.in("status", PENDING_WITHDRAWAL_STATES)),
        countRows("profiles", (q) => q),
        countRows("profiles", (q) => q.gte("created_at", since24h)),
        countRows("kyc_submissions", (q) => q.in("status", ["submitted", "under_review", "documents_under_review"])),
        countRows("assets", (q) => q.eq("is_active", true)),
        countRows("markets", (q) => q.eq("is_active", true)),
        countRows("orders", (q) => q.in("status", ["open", "partially_filled"])),
      ]);
      return {
        pendingWithdrawals: cryptoWithdrawals + bskWithdrawals,
        cryptoWithdrawals,
        bskWithdrawals,
        totalUsers,
        newUsers24h,
        kycPending,
        activeTokens,
        activeMarkets,
        openOrders,
      };
    },
    refetchInterval: 30000,
  });
}

const quickLinks = [
  { title: "Token Management", desc: "Add or edit listed tokens", url: "/admin/tokens", icon: Coins },
  {
    title: "Crypto Withdrawals",
    desc: "Review pending payouts",
    url: "/admin/crypto-withdrawals",
    icon: ArrowUpFromLine,
  },
  { title: "KYC Review", desc: "Approve identity submissions", url: "/admin/kyc-review", icon: UserCheck },
  { title: "Users", desc: "Search and manage accounts", url: "/admin/users", icon: Users },
  { title: "Markets", desc: "Pairs and IPG price floor", url: "/admin/markets", icon: TrendingUp },
  { title: "Hot Wallet Live", desc: "Solvency and balances", url: "/admin/hot-wallet-live", icon: Wallet },
  { title: "Trading Orders", desc: "Open order book control", url: "/admin/trading-orders", icon: ClipboardList },
  { title: "System Health", desc: "Cron jobs and services", url: "/admin/system/health", icon: Activity },
];

export default function AdminDashboardHome() {
  const navigate = useNavigate();
  const { data, isLoading, isFetching, refetch } = useDashboardStats();

  const fmt = (n?: number) => (isLoading ? "—" : (n ?? 0).toLocaleString());

  return (
    <div className="min-w-0 space-y-6">
      <AdminPageHeader
        title="Admin dashboard"
        subtitle="Operational snapshot of the exchange, refreshed every 30 seconds."
        actions={
          <>
            <Button
              variant="outline"
              onClick={() => refetch()}
              disabled={isFetching}
              className="min-h-10 gap-2 border-white/15 bg-white/5 text-white hover:bg-white/10 hover:text-white"
            >
              <RefreshCw className={cn("h-4 w-4", isFetching && "animate-spin")} />
              Refresh
            </Button>
            <Button
              onClick={() => navigate("/admin/tokens?new=1")}
              className="min-h-10 gap-2 bg-purple-600 text-white hover:bg-purple-500"
            >
              <Plus className="h-4 w-4" />
              Add Token
            </Button>
          </>
        }
      />

      {/* KPI grid: 1 → 2 → 4 columns */}
      <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Pending withdrawals"
          value={fmt(data?.pendingWithdrawals)}
          icon={ArrowUpFromLine}
          loading={isLoading}
          tone={(data?.pendingWithdrawals ?? 0) > 0 ? "warning" : "success"}
          alert={(data?.pendingWithdrawals ?? 0) > 0}
          sublabel={(data?.pendingWithdrawals ?? 0) > 0 ? "Needs review" : "All clear"}
          onClick={() => navigate("/admin/crypto-withdrawals")}
        />
        <StatCard
          label="Total users"
          value={fmt(data?.totalUsers)}
          icon={Users}
          loading={isLoading}
          sublabel={`+${fmt(data?.newUsers24h)} in 24h`}
          onClick={() => navigate("/admin/users")}
        />
        <StatCard
          label="KYC pending"
          value={fmt(data?.kycPending)}
          icon={UserCheck}
          loading={isLoading}
          tone={(data?.kycPending ?? 0) > 0 ? "warning" : "success"}
          alert={(data?.kycPending ?? 0) > 0}
          sublabel={(data?.kycPending ?? 0) > 0 ? "Awaiting approval" : "Queue empty"}
          onClick={() => navigate("/admin/kyc-review")}
        />
        <StatCard
          label="Active tokens"
          value={fmt(data?.activeTokens)}
          icon={Coins}
          loading={isLoading}
          sublabel={`${fmt(data?.activeMarkets)} markets live`}
          onClick={() => navigate("/admin/tokens")}
        />
      </div>

      {/* Bottom: 1 → 2 columns */}
      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-white/10 bg-[#11151f] p-5">
          <h3 className="mb-4 text-sm font-bold text-white">Withdrawal queue</h3>
          {isLoading ? (
            <div className="space-y-3">
              {[0, 1, 2, 3, 4].map((i) => (
                <SkeletonCard key={i} className="h-9 w-full" />
              ))}
            </div>
          ) : (
            <div className="space-y-1">
              <Row
                label="Crypto withdrawals"
                value={fmt(data?.cryptoWithdrawals)}
                onClick={() => navigate("/admin/crypto-withdrawals")}
              />
              <Row
                label="BSK withdrawals"
                value={fmt(data?.bskWithdrawals)}
                onClick={() => navigate("/admin/bsk-withdrawals")}
              />
              <Row
                label="Open orders"
                value={fmt(data?.openOrders)}
                onClick={() => navigate("/admin/trading-orders")}
              />
              <Row label="Active markets" value={fmt(data?.activeMarkets)} onClick={() => navigate("/admin/markets")} />
              <Row label="New users (24h)" value={fmt(data?.newUsers24h)} onClick={() => navigate("/admin/users")} />
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-white/10 bg-[#11151f] p-5">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">Quick links</h3>
            <Shield className="h-4 w-4 text-white/40" />
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {quickLinks.map((l) => (
              <button
                key={l.url}
                type="button"
                onClick={() => navigate(l.url)}
                className="group flex min-h-14 min-w-0 items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition-all hover:-translate-y-0.5 hover:border-purple-500/40 hover:bg-white/[0.06]"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-purple-500/12">
                  <l.icon className="h-4 w-4 text-purple-300" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-white">{l.title}</p>
                  <p className="truncate text-xs text-white/45">{l.desc}</p>
                </div>
                <ArrowRight className="h-4 w-4 text-white/30 transition-all group-hover:translate-x-0.5 group-hover:text-purple-300" />
              </button>
            ))}
          </div>
        </section>
      </div>

      {data && data.totalUsers === 0 && !isLoading && (
        <EmptyState icon={Users} title="No users yet" hint="Once people sign up, your metrics will appear here." />
      )}
    </div>
  );
}

function Row({ label, value, onClick }: { label: string; value: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center justify-between rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-white/5"
    >
      <span className="text-sm text-white/65">{label}</span>
      <span className="text-sm font-bold tabular-nums text-white">{value}</span>
    </button>
  );
}
