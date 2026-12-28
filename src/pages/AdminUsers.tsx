import React, { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Search, Edit, Lock, UserX, UserCheck, RotateCcw, RefreshCw, Users, ShieldCheck, UserCog } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { AdminPageHeader, StatCard, SkeletonCard, EmptyState } from "@/components/admin/AdminKit";

interface UserProfile {
  user_id: string;
  email: string;
  phone: string | null;
  full_name: string | null;
  display_name: string | null;
  account_frozen: boolean;
  withdrawal_locked: boolean;
  created_at: string;
  updated_at: string;
  kyc_status: string;
  kyc_notes: string | null;
  has_2fa: boolean;
  role: string;
}

const AdminUsers = () => {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const { toast } = useToast();

  // ⚡ PERF FIX: was 2 queries PER user (~6,000 calls). Now 3 queries total, joined in memory.
  const loadUsers = async () => {
    setLoading(true);
    try {
      const [profilesRes, kycRes, secRes] = await Promise.all([
        supabase
          .from("profiles")
          .select("user_id, email, phone, full_name, withdrawal_locked, created_at, updated_at")
          .order("created_at", { ascending: false }),
        (supabase as any).from("kyc_profiles").select("user_id, status, notes"),
        (supabase as any).from("security").select("user_id, has_2fa, role"),
      ]);

      if (profilesRes.error) throw profilesRes.error;

      const kycMap = new Map<string, { status: string; notes: string | null }>(
        (kycRes.data || []).map((k: any) => [k.user_id, k]),
      );
      const secMap = new Map<string, { has_2fa: boolean; role: string }>(
        (secRes.data || []).map((s: any) => [s.user_id, s]),
      );

      const merged: UserProfile[] = (profilesRes.data || []).map((user: any) => {
        const k = kycMap.get(user.user_id);
        const s = secMap.get(user.user_id);
        return {
          user_id: user.user_id,
          email: user.email || "",
          phone: user.phone ?? null,
          full_name: user.full_name ?? null,
          display_name: user.full_name || "",
          account_frozen: false, // column not in schema yet
          withdrawal_locked: user.withdrawal_locked || false,
          created_at: user.created_at,
          updated_at: user.updated_at,
          kyc_status: k?.status || "unverified",
          kyc_notes: k?.notes ?? null,
          has_2fa: s?.has_2fa || false,
          role: s?.role || "user",
        };
      });

      setUsers(merged);
    } catch (error: any) {
      console.error("Error loading users:", error);
      toast({ title: "Error", description: "Failed to load users", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const auditAction = async (action: string, userId: string, before: any, after: any) => {
    await (supabase as any)
      .from("admin_audit")
      .insert({ actor: "admin", action, entity: "user", entity_id: userId, before, after });
  };

  const handleSaveUser = async () => {
    if (!editingUser) return;
    try {
      const before = users.find((u) => u.user_id === editingUser.user_id);

      await supabase
        .from("profiles")
        .update({ phone: editingUser.phone, withdrawal_locked: editingUser.withdrawal_locked })
        .eq("user_id", editingUser.user_id);

      await (supabase as any)
        .from("kyc_profiles")
        .upsert(
          {
            user_id: editingUser.user_id,
            status: editingUser.kyc_status,
            notes: editingUser.kyc_notes,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id" },
        );

      await (supabase as any)
        .from("security")
        .upsert(
          {
            user_id: editingUser.user_id,
            role: editingUser.role,
            has_2fa: editingUser.has_2fa,
            withdrawal_locked: editingUser.withdrawal_locked,
          },
          { onConflict: "user_id" },
        );

      await auditAction("user_updated", editingUser.user_id, before, editingUser);

      toast({ title: "Success", description: "User updated successfully" });
      setSheetOpen(false);
      setEditingUser(null);
      loadUsers();
    } catch (error: any) {
      console.error("Error updating user:", error);
      toast({ title: "Error", description: "Failed to update user", variant: "destructive" });
    }
  };

  const handleToggleAction = async (userId: string, field: keyof UserProfile, value: boolean, label: string) => {
    try {
      const before = users.find((u) => u.user_id === userId);

      if (field === "withdrawal_locked") {
        await supabase
          .from("profiles")
          .update({ [field]: value })
          .eq("user_id", userId);
      } else if (field === "has_2fa") {
        await (supabase as any).from("security").upsert({ user_id: userId, [field]: value }, { onConflict: "user_id" });
      } else if (field === "account_frozen") {
        toast({ title: "Info", description: "Account freeze available after schema update", variant: "default" });
        return;
      }

      await auditAction(`${field}_${value ? "enabled" : "disabled"}`, userId, before, { [field]: value });
      toast({ title: "Success", description: `${label} ${value ? "enabled" : "disabled"} successfully` });
      loadUsers();
    } catch (error: any) {
      console.error(`Error toggling ${field}:`, error);
      toast({ title: "Error", description: `Failed to toggle ${label}`, variant: "destructive" });
    }
  };

  // Trust pillar: at-a-glance colored status pills (consistent with dashboard tones)
  const StatusPill = ({ status }: { status: string }) => {
    const map: Record<string, string> = {
      unverified: "bg-slate-500/15 text-slate-300 border-slate-500/30",
      pending: "bg-amber-500/15 text-amber-300 border-amber-500/30",
      verified: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
      rejected: "bg-red-500/15 text-red-300 border-red-500/30",
      active: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
      frozen: "bg-red-500/15 text-red-300 border-red-500/30",
      locked: "bg-red-500/15 text-red-300 border-red-500/30",
      unlocked: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
      enabled: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
      disabled: "bg-slate-500/15 text-slate-300 border-slate-500/30",
      user: "bg-slate-500/15 text-slate-300 border-slate-500/30",
      admin: "bg-purple-500/15 text-purple-300 border-purple-500/30",
    };
    const cls = map[status] || "bg-slate-500/15 text-slate-300 border-slate-500/30";
    return (
      <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${cls}`}>
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </span>
    );
  };

  const filteredUsers = users.filter(
    (user) =>
      user.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      user.full_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      user.display_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      user.user_id.includes(searchTerm),
  );

  // Derived summary (zero extra queries)
  const verified = users.filter((u) => u.kyc_status === "verified").length;
  const pending = users.filter((u) => u.kyc_status === "pending").length;
  const locked = users.filter((u) => u.withdrawal_locked).length;

  return (
    <div className="min-w-0 space-y-6">
      <AdminPageHeader
        title="User Management"
        subtitle={loading ? "Loading accounts…" : `${users.length.toLocaleString()} accounts on the platform.`}
        actions={
          <Button
            variant="outline"
            onClick={loadUsers}
            disabled={loading}
            className="min-h-10 gap-2 border-white/15 bg-white/5 text-white hover:bg-white/10 hover:text-white"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        }
      />

      {/* Summary strip (reuses the kit) */}
      <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total users"
          value={loading ? "—" : users.length.toLocaleString()}
          icon={Users}
          loading={loading}
        />
        <StatCard
          label="Verified"
          value={loading ? "—" : verified.toLocaleString()}
          icon={ShieldCheck}
          tone="success"
          loading={loading}
        />
        <StatCard
          label="KYC pending"
          value={loading ? "—" : pending.toLocaleString()}
          icon={UserCog}
          tone={pending > 0 ? "warning" : "success"}
          alert={pending > 0}
          loading={loading}
        />
        <StatCard
          label="Withdrawal locked"
          value={loading ? "—" : locked.toLocaleString()}
          icon={Lock}
          tone={locked > 0 ? "danger" : "success"}
          loading={loading}
        />
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-white/40" />
        <Input
          placeholder="Search by email, name, or ID…"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="h-11 border-white/10 bg-white/5 pl-10 text-white placeholder:text-white/40 focus:border-purple-500/50 focus:ring-purple-500/20"
        />
      </div>

      {/* Table */}
      <div className="min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-[#11151f]">
        {loading ? (
          <div className="space-y-3 p-5">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <SkeletonCard key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="p-6">
            <EmptyState icon={Users} title="No users found" hint="Try a different search term." />
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <Table className="min-w-[900px]">
              <TableHeader>
                <TableRow className="border-white/10 hover:bg-transparent">
                  <TableHead className="text-white/55">User</TableHead>
                  <TableHead className="text-white/55">KYC</TableHead>
                  <TableHead className="text-white/55">Account</TableHead>
                  <TableHead className="text-white/55">2FA</TableHead>
                  <TableHead className="text-white/55">Withdrawals</TableHead>
                  <TableHead className="text-white/55">Role</TableHead>
                  <TableHead className="text-right text-white/55">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredUsers.map((user) => (
                  <TableRow key={user.user_id} className="border-white/5 hover:bg-white/[0.03]">
                    <TableCell>
                      <div className="space-y-0.5">
                        <div className="font-semibold text-white">
                          {user.display_name || user.full_name || user.email}
                        </div>
                        <div className="text-sm text-white/45">{user.email}</div>
                        {user.phone && <div className="text-sm text-white/45">{user.phone}</div>}
                      </div>
                    </TableCell>
                    <TableCell>
                      <StatusPill status={user.kyc_status} />
                    </TableCell>
                    <TableCell>
                      <StatusPill status={user.account_frozen ? "frozen" : "active"} />
                    </TableCell>
                    <TableCell>
                      <StatusPill status={user.has_2fa ? "enabled" : "disabled"} />
                    </TableCell>
                    <TableCell>
                      <StatusPill status={user.withdrawal_locked ? "locked" : "unlocked"} />
                    </TableCell>
                    <TableCell>
                      <StatusPill status={user.role} />
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-1">
                        <Sheet open={sheetOpen && editingUser?.user_id === user.user_id} onOpenChange={setSheetOpen}>
                          <SheetTrigger asChild>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-white/60 hover:text-white"
                              onClick={() => {
                                setEditingUser(user);
                                setSheetOpen(true);
                              }}
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                          </SheetTrigger>
                          <SheetContent className="border-white/10 bg-[#0f131c] text-white sm:max-w-md">
                            <SheetHeader>
                              <SheetTitle className="text-white">Edit User</SheetTitle>
                            </SheetHeader>
                            {editingUser && (
                              <div className="space-y-4 pt-4">
                                <div>
                                  <label className="text-sm font-medium text-white/70">Display Name</label>
                                  <Input
                                    value={editingUser.display_name || ""}
                                    onChange={(e) => setEditingUser({ ...editingUser, display_name: e.target.value })}
                                    className="border-white/10 bg-white/5 text-white"
                                  />
                                </div>
                                <div>
                                  <label className="text-sm font-medium text-white/70">Phone</label>
                                  <Input
                                    value={editingUser.phone || ""}
                                    onChange={(e) => setEditingUser({ ...editingUser, phone: e.target.value })}
                                    className="border-white/10 bg-white/5 text-white"
                                  />
                                </div>
                                <div>
                                  <label className="text-sm font-medium text-white/70">Role</label>
                                  <Select
                                    value={editingUser.role}
                                    onValueChange={(v) => setEditingUser({ ...editingUser, role: v })}
                                  >
                                    <SelectTrigger className="border-white/10 bg-white/5 text-white">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent className="border-white/10 bg-[#161b26] text-white">
                                      <SelectItem value="user">User</SelectItem>
                                      <SelectItem value="admin">Admin</SelectItem>
                                    </SelectContent>
                                  </Select>
                                </div>
                                <div>
                                  <label className="text-sm font-medium text-white/70">KYC Status</label>
                                  <Select
                                    value={editingUser.kyc_status}
                                    onValueChange={(v) => setEditingUser({ ...editingUser, kyc_status: v })}
                                  >
                                    <SelectTrigger className="border-white/10 bg-white/5 text-white">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent className="border-white/10 bg-[#161b26] text-white">
                                      <SelectItem value="unverified">Unverified</SelectItem>
                                      <SelectItem value="pending">Pending</SelectItem>
                                      <SelectItem value="verified">Verified</SelectItem>
                                      <SelectItem value="rejected">Rejected</SelectItem>
                                    </SelectContent>
                                  </Select>
                                </div>
                                <div>
                                  <label className="text-sm font-medium text-white/70">KYC Notes</label>
                                  <Textarea
                                    value={editingUser.kyc_notes || ""}
                                    onChange={(e) => setEditingUser({ ...editingUser, kyc_notes: e.target.value })}
                                    rows={3}
                                    className="border-white/10 bg-white/5 text-white"
                                  />
                                </div>
                                <div className="flex items-center justify-between">
                                  <label className="text-sm font-medium text-white/70">Account Frozen</label>
                                  <Switch
                                    checked={editingUser.account_frozen}
                                    onCheckedChange={(c) => setEditingUser({ ...editingUser, account_frozen: c })}
                                  />
                                </div>
                                <div className="flex items-center justify-between">
                                  <label className="text-sm font-medium text-white/70">Withdrawal Locked</label>
                                  <Switch
                                    checked={editingUser.withdrawal_locked}
                                    onCheckedChange={(c) => setEditingUser({ ...editingUser, withdrawal_locked: c })}
                                  />
                                </div>
                                <div className="flex gap-2 pt-4">
                                  <Button
                                    onClick={handleSaveUser}
                                    className="flex-1 bg-purple-600 text-white hover:bg-purple-500"
                                  >
                                    Save Changes
                                  </Button>
                                  <Button
                                    variant="outline"
                                    onClick={() => {
                                      setSheetOpen(false);
                                      setEditingUser(null);
                                    }}
                                    className="border-white/15 text-white hover:bg-white/10 hover:text-white"
                                  >
                                    Cancel
                                  </Button>
                                </div>
                              </div>
                            )}
                          </SheetContent>
                        </Sheet>

                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-white/60 hover:text-white"
                          onClick={() =>
                            handleToggleAction(
                              user.user_id,
                              "withdrawal_locked",
                              !user.withdrawal_locked,
                              "Withdrawal Lock",
                            )
                          }
                        >
                          <Lock className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-white/60 hover:text-white"
                          onClick={() => handleToggleAction(user.user_id, "has_2fa", false, "2FA Reset")}
                        >
                          <RotateCcw className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-white/60 hover:text-white"
                          onClick={() =>
                            handleToggleAction(user.user_id, "account_frozen", !user.account_frozen, "Account Status")
                          }
                        >
                          {user.account_frozen ? <UserCheck className="h-4 w-4" /> : <UserX className="h-4 w-4" />}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminUsers;
