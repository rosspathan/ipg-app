import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { RefreshCw } from "lucide-react";

type Row = Record<string, any>;
interface Report {
  restricted_withdrawals: Row[];
  audit_flagged: Row[];
  block_events: Row[];
  self_approved_kyc: Row[];
  anomalies: Row[];
}

const fmt = (d?: string) => (d ? new Date(d).toLocaleString() : "—");
const short = (s?: string) => (s ? `${s.slice(0, 6)}…${s.slice(-4)}` : "—");

function Table({ cols, rows }: { cols: { key: string; label: string; render?: (r: Row) => React.ReactNode; num?: boolean }[]; rows: Row[] }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground py-4">Nothing found.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr className="border-b border-border">{cols.map(c => <th key={c.key} className={`px-2 py-2 font-medium text-muted-foreground whitespace-nowrap ${c.num ? "text-right" : "text-left"}`}>{c.label}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => (
          <tr key={r.id ?? i} className="border-b border-border/50">
            {cols.map(c => <td key={c.key} className={`px-2 py-2 whitespace-nowrap ${c.num ? "text-right tabular-nums" : ""}`}>{c.render ? c.render(r) : String(r[c.key] ?? "—")}</td>)}
          </tr>))}
        </tbody>
      </table>
    </div>
  );
}

export default function AdminSecurityEvents() {
  const [days, setDays] = useState(90);
  const { data, isLoading, refetch, isFetching, error } = useQuery({
    queryKey: ["admin-security-events", days],
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)("admin_security_events", { p_days: days });
      if (error) throw error;
      return data as Report;
    },
  });

  const stats = [
    { label: "Withdrawals by blocked accounts", v: data?.restricted_withdrawals.length },
    { label: "Refused attempts", v: data?.block_events.length },
    { label: "Unusual patterns", v: data?.anomalies.length },
    { label: "KYC not approved by an admin", v: data?.self_approved_kyc.length },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold">Security Events</h1>
          <p className="text-sm text-muted-foreground">Withdrawals by banned, suspended or non-KYC accounts, refused attempts and unusual patterns.</p>
        </div>
        <div className="flex items-center gap-2">
          {[7, 30, 90, 365].map(d => (
            <Button key={d} size="sm" variant={d === days ? "default" : "outline"} onClick={() => setDays(d)}>{d}d</Button>
          ))}
          <Button size="sm" variant="outline" onClick={() => refetch()} aria-label="Refresh"><RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} /></Button>
        </div>
      </div>

      {error && <p className="text-sm text-destructive">{(error as Error).message}</p>}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map(s => (
          <Card key={s.label} className="min-w-0"><CardContent className="p-4">
            <p className="text-xs text-muted-foreground">{s.label}</p>
            <p className="text-2xl font-semibold tabular-nums">{isLoading ? "…" : s.v ?? 0}</p>
          </CardContent></Card>
        ))}
      </div>

      <Card><CardHeader><CardTitle className="text-base">Withdrawals by blocked / self-approved accounts</CardTitle></CardHeader><CardContent>
        <Table rows={data?.restricted_withdrawals ?? []} cols={[
          { key: "created_at", label: "Requested", render: r => fmt(r.created_at) },
          { key: "email", label: "User" },
          { key: "amount", label: "Amount", num: true, render: r => `${Number(r.amount)} ${r.symbol ?? ""}` },
          { key: "to_address", label: "To", render: r => <span className="font-mono">{short(r.to_address)}</span> },
          { key: "status", label: "Status" },
          { key: "current_block", label: "Blocked because", render: r => <Badge variant="destructive">{r.current_block ?? (r.self_kyc ? "SELF_APPROVED_KYC" : "—")}</Badge> },
        ]} />
      </CardContent></Card>

      <Card><CardHeader><CardTitle className="text-base">Unusual withdrawal patterns</CardTitle></CardHeader><CardContent>
        <Table rows={data?.anomalies ?? []} cols={[
          { key: "at", label: "When", render: r => fmt(r.at) },
          { key: "email", label: "User" },
          { key: "type", label: "Pattern", render: r => <Badge variant="secondary">{r.type}</Badge> },
          { key: "detail", label: "Detail" },
        ]} />
      </CardContent></Card>

      <Card><CardHeader><CardTitle className="text-base">Refused attempts</CardTitle></CardHeader><CardContent>
        <Table rows={data?.block_events ?? []} cols={[
          { key: "created_at", label: "When", render: r => fmt(r.created_at) },
          { key: "email", label: "User" },
          { key: "action", label: "Action" },
          { key: "reason", label: "Reason", render: r => <Badge variant="destructive">{r.reason}</Badge> },
          { key: "endpoint", label: "Service" },
          { key: "ip_address", label: "IP" },
        ]} />
      </CardContent></Card>

      <Card><CardHeader><CardTitle className="text-base">Withdrawal audit — processed while account was blocked</CardTitle></CardHeader><CardContent>
        <Table rows={data?.audit_flagged ?? []} cols={[
          { key: "created_at", label: "When", render: r => fmt(r.created_at) },
          { key: "user_id", label: "User", render: r => <span className="font-mono">{short(r.user_id)}</span> },
          { key: "event", label: "Event", render: r => `${r.event} ${r.old_status ?? ""}→${r.new_status ?? ""}` },
          { key: "amount", label: "Amount", num: true },
          { key: "block_reason_at_time", label: "Status at the time" },
          { key: "endpoint", label: "Service", render: r => r.endpoint ?? r.jwt_role ?? r.db_role },
          { key: "session_id", label: "Session", render: r => <span className="font-mono">{short(r.session_id)}</span> },
          { key: "ip_address", label: "IP" },
        ]} />
      </CardContent></Card>

      <Card><CardHeader><CardTitle className="text-base">KYC approvals not made by an admin</CardTitle></CardHeader><CardContent>
        <Table rows={data?.self_approved_kyc ?? []} cols={[
          { key: "email", label: "User" },
          { key: "final_approved_at", label: "Approved at", render: r => fmt(r.final_approved_at) },
          { key: "approved_by", label: "Approved by", render: r => r.approved_by === r.user_id ? <Badge variant="destructive">Themselves</Badge> : (r.approved_by ? short(r.approved_by) : "Nobody recorded") },
        ]} />
      </CardContent></Card>
    </div>
  );
}
