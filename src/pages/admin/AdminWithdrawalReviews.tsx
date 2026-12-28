import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { AdminPageHeader, StatCard, SkeletonCard, EmptyState } from "@/components/admin/AdminKit";
import { RefreshCw, Check, X, ShieldAlert, Clock, AlertTriangle, DollarSign } from "lucide-react";

type Row = Record<string, any>;
const db = supabase as any;
const fmt = (d?: string) => (d ? new Date(d).toLocaleString() : "—");
const short = (s?: string) => (s ? `${s.slice(0, 6)}…${s.slice(-4)}` : "—");

/* Trust pillar: colored status pills (Pending/amber, reason/red, screened/neutral) */
const Pill = ({ children, tone }: { children: React.ReactNode; tone: "amber" | "red" | "green" | "slate" }) => {
  const map = {
    amber: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    red: "bg-red-500/15 text-red-300 border-red-500/30",
    green: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    slate: "bg-slate-500/15 text-slate-300 border-slate-500/30",
  };
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${map[tone]}`}>
      {children}
    </span>
  );
};

export default function AdminWithdrawalReviews() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [threshold, setThreshold] = useState("");
  const [confirmApprove, setConfirmApprove] = useState<Row | null>(null);

  const queue = useQuery({
    queryKey: ["admin-withdrawal-review-queue"],
    queryFn: async () => {
      const { data, error } = await db.rpc("admin_withdrawal_review_queue");
      if (error) throw error;
      return (data || []) as Row[];
    },
    refetchInterval: 30000,
  });
  const settings = useQuery({
    queryKey: ["withdrawal-security-settings"],
    queryFn: async () => {
      const { data, error } = await db.from("withdrawal_security_settings").select("*").eq("id", 1).maybeSingle();
      if (error) throw error;
      return data as Row | null;
    },
  });
  const audit = useQuery({
    queryKey: ["account-status-audit"],
    queryFn: async () => {
      const { data, error } = await db
        .from("account_status_audit")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data || []) as Row[];
    },
  });
  useEffect(() => {
    if (settings.data) setThreshold(String(settings.data.multisig_threshold_usd));
  }, [settings.data]);

  // ⚠️ LOGIC UNCHANGED — identical RPC call + params
  const review = async (id: string, decision: "approve" | "reject") => {
    let note: string | null = null;
    if (decision === "reject") {
      note = window.prompt("Reason for rejecting (the user is refunded):");
      if (note === null) return;
    }
    setBusy(id + decision);
    const { data, error } = await db.rpc("admin_review_withdrawal", {
      p_withdrawal_id: id,
      p_decision: decision,
      p_note: note,
    });
    setBusy(null);
    if (error) return toast({ title: "Review failed", description: error.message, variant: "destructive" });
    toast({
      title:
        data?.status === "released"
          ? "Released for sending"
          : data?.status === "rejected"
            ? "Rejected and refunded"
            : `Approval recorded (${data?.approvals}/${data?.required})`,
    });
    qc.invalidateQueries({ queryKey: ["admin-withdrawal-review-queue"] });
  };

  // ⚠️ LOGIC UNCHANGED — identical update
  const saveThreshold = async () => {
    const v = Number(threshold);
    if (!(v > 0)) return toast({ title: "Enter a valid amount", variant: "destructive" });
    const { data: u } = await supabase.auth.getUser();
    const { error } = await db
      .from("withdrawal_security_settings")
      .update({ multisig_threshold_usd: v, updated_at: new Date().toISOString(), updated_by: u.user?.id })
      .eq("id", 1);
    if (error) return toast({ title: "Save failed", description: error.message, variant: "destructive" });
    toast({ title: "Limit saved" });
    settings.refetch();
  };

  const rows = queue.data || [];
  const notScreened = rows.filter((r) => !r.screened).length;
  const heldUsd = rows.reduce((s, r) => s + (Number(r.usd_value) || 0), 0);

  return (
    <div className="min-w-0 space-y-6">
      <AdminPageHeader
        title="Withdrawal Reviews"
        subtitle={`Held withdrawals: large amounts need ${settings.data?.multisig_required_approvals ?? 2} different admins; new devices or IPs need ${settings.data?.new_device_required_approvals ?? 1}.`}
        actions={
          <Button
            variant="outline"
            onClick={() => {
              queue.refetch();
              audit.refetch();
            }}
            disabled={queue.isFetching}
            className="min-h-10 gap-2 border-white/15 bg-white/5 text-white hover:bg-white/10 hover:text-white"
          >
            <RefreshCw className={`h-4 w-4 ${queue.isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        }
      />

      {/* Summary strip */}
      <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Awaiting review"
          value={queue.isLoading ? "—" : String(rows.length)}
          icon={Clock}
          tone={rows.length > 0 ? "warning" : "success"}
          alert={rows.length > 0}
          loading={queue.isLoading}
        />
        <StatCard
          label="Not screened"
          value={queue.isLoading ? "—" : String(notScreened)}
          icon={ShieldAlert}
          tone={notScreened > 0 ? "danger" : "success"}
          loading={queue.isLoading}
        />
        <StatCard
          label="Held (≈ USD)"
          value={queue.isLoading ? "—" : heldUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })}
          icon={DollarSign}
          loading={queue.isLoading}
        />
      </div>

      {/* Threshold card */}
      <section className="rounded-2xl border border-white/10 bg-[#11151f] p-5">
        <h3 className="mb-3 text-sm font-bold text-white">Multi-admin approval limit (USD)</h3>
        <div className="flex flex-wrap items-center gap-3">
          <Input
            className="w-40 border-white/10 bg-white/5 tabular-nums text-white"
            type="number"
            min="1"
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
          />
          <Button size="sm" onClick={saveThreshold} className="bg-purple-600 text-white hover:bg-purple-500">
            Save
          </Button>
          <span className="text-xs text-white/45">
            Cooldown: {settings.data?.cooldown_hours ?? 72}h for new or recently unbanned accounts.
          </span>
        </div>
      </section>

      {/* Queue table */}
      <section className="rounded-2xl border border-white/10 bg-[#11151f] p-5">
        <h3 className="mb-4 text-sm font-bold text-white">Awaiting review ({rows.length})</h3>
        {queue.isLoading ? (
          <div className="space-y-3">
            {[0, 1, 2, 3].map((i) => (
              <SkeletonCard key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : queue.error ? (
          <p className="text-sm text-red-300">{(queue.error as Error).message}</p>
        ) : !rows.length ? (
          <EmptyState
            icon={Check}
            title="No withdrawals waiting"
            hint="New held requests will appear here for review."
          />
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-white/10 text-white/55">
                  <th className="px-2 py-2 text-left">Requested</th>
                  <th className="px-2 py-2 text-left">User</th>
                  <th className="px-2 py-2 text-right">Amount</th>
                  <th className="px-2 py-2 text-right">≈ USD</th>
                  <th className="px-2 py-2 text-left">To</th>
                  <th className="px-2 py-2 text-left">Flags</th>
                  <th className="px-2 py-2 text-left">Approvals</th>
                  <th className="px-2 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const approvals = (r.approvals || []).filter((a: Row) => a.decision === "approve");
                  const req = Math.max(r.required_approvals, 1);
                  const done = approvals.length >= req;
                  return (
                    <tr key={r.id} className="border-b border-white/5 align-top hover:bg-white/[0.02]">
                      <td className="px-2 py-2 whitespace-nowrap text-white/80">{fmt(r.created_at)}</td>
                      <td className="px-2 py-2 whitespace-nowrap text-white">
                        {r.email || short(r.user_id)}
                        <div className="text-xs text-white/45">IP {r.client_ip || "—"}</div>
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums whitespace-nowrap text-white">
                        {r.amount} {r.symbol}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums text-white/80">{r.usd_value ?? "?"}</td>
                      <td className="px-2 py-2 font-mono text-xs text-white/70">{short(r.to_address)}</td>
                      <td className="px-2 py-2">
                        <div className="flex flex-wrap gap-1">
                          {!r.screened && <Pill tone="amber">NOT_SCREENED</Pill>}
                          {(r.review_reasons || []).map((x: string) => (
                            <Pill key={x} tone="red">
                              {x}
                            </Pill>
                          ))}
                        </div>
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap">
                        <span className={done ? "text-emerald-300 font-semibold" : "text-white/80"}>
                          {approvals.length}/{req}
                        </span>
                        <div className="text-xs text-white/45">{approvals.map((a: Row) => a.email).join(", ")}</div>
                      </td>
                      <td className="px-2 py-2 text-right whitespace-nowrap">
                        <Button
                          size="sm"
                          className="mr-2 bg-emerald-600 text-white hover:bg-emerald-500"
                          disabled={!!busy}
                          onClick={() => setConfirmApprove(r)}
                        >
                          <Check className="h-4 w-4 mr-1" />
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={!!busy}
                          onClick={() => review(r.id, "reject")}
                        >
                          <X className="h-4 w-4 mr-1" />
                          Reject
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Audit history */}
      <section className="rounded-2xl border border-white/10 bg-[#11151f] p-5">
        <h3 className="mb-4 text-sm font-bold text-white">Account status history</h3>
        {audit.isLoading ? (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <SkeletonCard key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : !(audit.data || []).length ? (
          <p className="py-4 text-sm text-white/45">No changes recorded yet.</p>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-white/10 text-white/55">
                  <th className="px-2 py-2 text-left">When</th>
                  <th className="px-2 py-2 text-left">User</th>
                  <th className="px-2 py-2 text-left">Change</th>
                  <th className="px-2 py-2 text-left">Before → After</th>
                  <th className="px-2 py-2 text-left">By</th>
                  <th className="px-2 py-2 text-left">Reason</th>
                </tr>
              </thead>
              <tbody>
                {(audit.data || []).map((r) => (
                  <tr key={r.id} className="border-b border-white/5 hover:bg-white/[0.02]">
                    <td className="px-2 py-2 whitespace-nowrap text-white/80">{fmt(r.created_at)}</td>
                    <td className="px-2 py-2 font-mono text-xs text-white/70">{short(r.user_id)}</td>
                    <td className="px-2 py-2 text-white">{r.field}</td>
                    <td className="px-2 py-2 whitespace-nowrap text-white/80">
                      {r.previous_status ?? "—"} → {r.new_status ?? "—"}
                    </td>
                    <td className="px-2 py-2 whitespace-nowrap text-white/70">
                      {r.admin_id ? short(r.admin_id) : r.actor_role}
                    </td>
                    <td className="px-2 py-2 text-white/70">{r.reason || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Confirm gate for Approve — calls the SAME review() on confirm */}
      <Dialog open={!!confirmApprove} onOpenChange={(o) => !o && setConfirmApprove(null)}>
        <DialogContent className="border-white/10 bg-[#0f131c] text-white sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-white">
              <AlertTriangle className="h-5 w-5 text-amber-400" />
              Release this withdrawal?
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-white/60">
            This records your approval for{" "}
            <span className="font-semibold text-white">
              {confirmApprove?.amount} {confirmApprove?.symbol}
            </span>{" "}
            (≈ ${confirmApprove?.usd_value ?? "?"}) to{" "}
            <span className="font-mono text-white">{short(confirmApprove?.to_address)}</span>.
            {confirmApprove &&
            (confirmApprove.approvals || []).filter((a: Row) => a.decision === "approve").length + 1 >=
              Math.max(confirmApprove.required_approvals, 1)
              ? " This approval meets the threshold and will trigger the on-chain send."
              : " More admin approvals are still required before release."}
          </p>
          <div className="flex gap-2 pt-2">
            <Button
              variant="outline"
              className="flex-1 border-white/15 text-white hover:bg-white/10 hover:text-white"
              onClick={() => setConfirmApprove(null)}
            >
              Cancel
            </Button>
            <Button
              className="flex-1 bg-emerald-600 text-white hover:bg-emerald-500"
              disabled={!!busy}
              onClick={() => {
                const id = confirmApprove?.id;
                setConfirmApprove(null);
                if (id) review(id, "approve");
              }}
            >
              Confirm Approve
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
