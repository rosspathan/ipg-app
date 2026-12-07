import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { RefreshCw, Check, X } from "lucide-react";

type Row = Record<string, any>;
const db = supabase as any;
const fmt = (d?: string) => (d ? new Date(d).toLocaleString() : "—");
const short = (s?: string) => (s ? `${s.slice(0, 6)}…${s.slice(-4)}` : "—");

export default function AdminWithdrawalReviews() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [threshold, setThreshold] = useState("");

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
      const { data, error } = await db.from("account_status_audit").select("*").order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return (data || []) as Row[];
    },
  });
  useEffect(() => { if (settings.data) setThreshold(String(settings.data.multisig_threshold_usd)); }, [settings.data]);

  const review = async (id: string, decision: "approve" | "reject") => {
    let note: string | null = null;
    if (decision === "reject") { note = window.prompt("Reason for rejecting (the user is refunded):") ; if (note === null) return; }
    setBusy(id + decision);
    const { data, error } = await db.rpc("admin_review_withdrawal", { p_withdrawal_id: id, p_decision: decision, p_note: note });
    setBusy(null);
    if (error) return toast({ title: "Review failed", description: error.message, variant: "destructive" });
    toast({ title: data?.status === "released" ? "Released for sending" : data?.status === "rejected" ? "Rejected and refunded" : `Approval recorded (${data?.approvals}/${data?.required})` });
    qc.invalidateQueries({ queryKey: ["admin-withdrawal-review-queue"] });
  };

  const saveThreshold = async () => {
    const v = Number(threshold);
    if (!(v > 0)) return toast({ title: "Enter a valid amount", variant: "destructive" });
    const { data: u } = await supabase.auth.getUser();
    const { error } = await db.from("withdrawal_security_settings").update({ multisig_threshold_usd: v, updated_at: new Date().toISOString(), updated_by: u.user?.id }).eq("id", 1);
    if (error) return toast({ title: "Save failed", description: error.message, variant: "destructive" });
    toast({ title: "Limit saved" });
    settings.refetch();
  };

  const rows = queue.data || [];
  return (
    <div className="space-y-6 min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold">Withdrawal Reviews</h1>
          <p className="text-sm text-muted-foreground">Held withdrawals: large amounts need {settings.data?.multisig_required_approvals ?? 2} different admins; new devices or IPs need {settings.data?.new_device_required_approvals ?? 1}.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => { queue.refetch(); audit.refetch(); }} disabled={queue.isFetching}>
          <RefreshCw className={`h-4 w-4 mr-2 ${queue.isFetching ? "animate-spin" : ""}`} />Refresh
        </Button>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Multi-admin approval limit (USD)</CardTitle></CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <Input className="w-40 tabular-nums" type="number" min="1" value={threshold} onChange={e => setThreshold(e.target.value)} />
          <Button size="sm" onClick={saveThreshold}>Save</Button>
          <span className="text-xs text-muted-foreground">Cooldown: {settings.data?.cooldown_hours ?? 72}h for new or recently unbanned accounts.</span>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Awaiting review ({rows.length})</CardTitle></CardHeader>
        <CardContent>
          {queue.error ? <p className="text-sm text-destructive">{(queue.error as Error).message}</p> : !rows.length ? <p className="text-sm text-muted-foreground py-4">No withdrawals waiting.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-border text-muted-foreground">
                  <th className="px-2 py-2 text-left">Requested</th><th className="px-2 py-2 text-left">User</th><th className="px-2 py-2 text-right">Amount</th><th className="px-2 py-2 text-right">≈ USD</th><th className="px-2 py-2 text-left">To</th><th className="px-2 py-2 text-left">Flags</th><th className="px-2 py-2 text-left">Approvals</th><th className="px-2 py-2 text-right">Action</th>
                </tr></thead>
                <tbody>{rows.map(r => {
                  const approvals = (r.approvals || []).filter((a: Row) => a.decision === "approve");
                  return (
                    <tr key={r.id} className="border-b border-border/50 align-top">
                      <td className="px-2 py-2 whitespace-nowrap">{fmt(r.created_at)}</td>
                      <td className="px-2 py-2 whitespace-nowrap">{r.email || short(r.user_id)}<div className="text-xs text-muted-foreground">IP {r.client_ip || "—"}</div></td>
                      <td className="px-2 py-2 text-right tabular-nums whitespace-nowrap">{r.amount} {r.symbol}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{r.usd_value ?? "?"}</td>
                      <td className="px-2 py-2 font-mono text-xs">{short(r.to_address)}</td>
                      <td className="px-2 py-2"><div className="flex flex-wrap gap-1">{!r.screened && <Badge variant="outline">NOT_SCREENED</Badge>}{(r.review_reasons || []).map((x: string) => <Badge key={x} variant="destructive">{x}</Badge>)}</div></td>
                      <td className="px-2 py-2 whitespace-nowrap">{approvals.length}/{Math.max(r.required_approvals, 1)}<div className="text-xs text-muted-foreground">{approvals.map((a: Row) => a.email).join(", ")}</div></td>
                      <td className="px-2 py-2 text-right whitespace-nowrap">
                        <Button size="sm" className="mr-2" disabled={!!busy} onClick={() => review(r.id, "approve")}><Check className="h-4 w-4 mr-1" />Approve</Button>
                        <Button size="sm" variant="destructive" disabled={!!busy} onClick={() => review(r.id, "reject")}><X className="h-4 w-4 mr-1" />Reject</Button>
                      </td>
                    </tr>);
                })}</tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Account status history</CardTitle></CardHeader>
        <CardContent>
          {!(audit.data || []).length ? <p className="text-sm text-muted-foreground py-4">No changes recorded yet.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-border text-muted-foreground"><th className="px-2 py-2 text-left">When</th><th className="px-2 py-2 text-left">User</th><th className="px-2 py-2 text-left">Change</th><th className="px-2 py-2 text-left">Before → After</th><th className="px-2 py-2 text-left">By</th><th className="px-2 py-2 text-left">Reason</th></tr></thead>
                <tbody>{(audit.data || []).map(r => (
                  <tr key={r.id} className="border-b border-border/50">
                    <td className="px-2 py-2 whitespace-nowrap">{fmt(r.created_at)}</td>
                    <td className="px-2 py-2 font-mono text-xs">{short(r.user_id)}</td>
                    <td className="px-2 py-2">{r.field}</td>
                    <td className="px-2 py-2 whitespace-nowrap">{r.previous_status ?? "—"} → {r.new_status ?? "—"}</td>
                    <td className="px-2 py-2 whitespace-nowrap">{r.admin_id ? short(r.admin_id) : r.actor_role}</td>
                    <td className="px-2 py-2">{r.reason || "—"}</td>
                  </tr>))}</tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
