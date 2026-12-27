import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useCatalog } from "@/hooks/useCatalog";
import AssetLogo from "@/components/AssetLogo";
import { AdminPageHeader, StatCard, SkeletonCard, EmptyState } from "@/components/admin/AdminKit";
import { Plus, Edit2, Trash2, Eye, EyeOff, RefreshCw, Layers, CheckCircle2, XCircle } from "lucide-react";

interface Market {
  id: string;
  base_asset_id: string;
  quote_asset_id: string;
  tick_size: number;
  lot_size: number;
  min_notional: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  base_asset?: any;
  quote_asset?: any;
}

const StatusPill = ({ active }: { active: boolean }) => (
  <span
    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
      active
        ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
        : "bg-slate-500/15 text-slate-300 border-slate-500/30"
    }`}
  >
    {active ? "Active" : "Inactive"}
  </span>
);

const AdminMarkets = () => {
  const [markets, setMarkets] = useState<Market[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingMarket, setEditingMarket] = useState<Market | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Market | null>(null);
  const { toast } = useToast();
  const { assetsList } = useCatalog();

  const [formData, setFormData] = useState({
    base_asset_id: "",
    quote_asset_id: "",
    tick_size: 0.01,
    lot_size: 0.001,
    min_notional: 10,
    is_active: true,
  });

  useEffect(() => {
    loadMarkets();
  }, []);

  const loadMarkets = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from("markets")
        .select(
          `
          *,
          base_asset:assets!markets_base_asset_id_fkey(*),
          quote_asset:assets!markets_quote_asset_id_fkey(*)
        `,
        )
        .order("created_at", { ascending: false });

      if (error) throw error;
      setMarkets(data || []);
    } catch (error: any) {
      console.error("Error loading markets:", error);
      toast({ title: "Error Loading Markets", description: error.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.base_asset_id || !formData.quote_asset_id) {
      toast({
        title: "Validation Error",
        description: "Please select both base and quote assets",
        variant: "destructive",
      });
      return;
    }
    if (formData.base_asset_id === formData.quote_asset_id) {
      toast({
        title: "Validation Error",
        description: "Base and quote assets must be different",
        variant: "destructive",
      });
      return;
    }

    try {
      if (editingMarket) {
        const { error } = await supabase.from("markets").update(formData).eq("id", editingMarket.id);
        if (error) throw error;
        toast({ title: "Success", description: "Market updated successfully" });
      } else {
        const { error } = await supabase.from("markets").insert([formData]);
        if (error) throw error;
        toast({ title: "Success", description: "Market created successfully" });
      }
      setIsDialogOpen(false);
      setEditingMarket(null);
      resetForm();
      loadMarkets();
    } catch (error: any) {
      console.error("Error saving market:", error);
      toast({ title: "Error Saving Market", description: error.message, variant: "destructive" });
    }
  };

  const resetForm = () => {
    setFormData({
      base_asset_id: "",
      quote_asset_id: "",
      tick_size: 0.01,
      lot_size: 0.001,
      min_notional: 10,
      is_active: true,
    });
  };

  const openEditDialog = (market: Market) => {
    setEditingMarket(market);
    setFormData({
      base_asset_id: market.base_asset_id,
      quote_asset_id: market.quote_asset_id,
      tick_size: market.tick_size,
      lot_size: market.lot_size,
      min_notional: market.min_notional,
      is_active: market.is_active,
    });
    setIsDialogOpen(true);
  };

  const toggleMarketStatus = async (marketId: string, currentStatus: boolean) => {
    try {
      const { error } = await supabase.from("markets").update({ is_active: !currentStatus }).eq("id", marketId);
      if (error) throw error;
      toast({ title: "Success", description: `Market ${!currentStatus ? "activated" : "deactivated"} successfully` });
      loadMarkets();
    } catch (error: any) {
      console.error("Error updating market status:", error);
      toast({ title: "Error", description: error.message, variant: "destructive" });
    }
  };

  const performDelete = async (marketId: string) => {
    try {
      const { error } = await supabase.from("markets").delete().eq("id", marketId);
      if (error) throw error;
      toast({ title: "Success", description: "Market deleted successfully" });
      loadMarkets();
    } catch (error: any) {
      console.error("Error deleting market:", error);
      toast({ title: "Error", description: error.message, variant: "destructive" });
    } finally {
      setDeleteTarget(null);
    }
  };

  const total = markets.length;
  const active = markets.filter((m) => m.is_active).length;
  const inactive = total - active;

  return (
    <div className="min-w-0 space-y-6">
      <AdminPageHeader
        title="Manage Markets"
        subtitle={loading ? "Loading trading pairs…" : "Configure trading pairs and market settings."}
        actions={
          <>
            <Button
              variant="outline"
              onClick={loadMarkets}
              disabled={loading}
              className="min-h-10 gap-2 border-white/15 bg-white/5 text-white hover:bg-white/10 hover:text-white"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </Button>

            <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
              <DialogTrigger asChild>
                <Button
                  className="min-h-10 gap-2 bg-purple-600 text-white hover:bg-purple-500"
                  onClick={() => {
                    setEditingMarket(null);
                    resetForm();
                  }}
                >
                  <Plus className="h-4 w-4" />
                  Add Market
                </Button>
              </DialogTrigger>
              <DialogContent className="border-white/10 bg-[#0f131c] text-white sm:max-w-md">
                <DialogHeader>
                  <DialogTitle className="text-white">{editingMarket ? "Edit Market" : "Add New Market"}</DialogTitle>
                </DialogHeader>
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="space-y-2">
                      <Label className="text-white/70">Base Asset</Label>
                      <Select
                        value={formData.base_asset_id}
                        onValueChange={(v) => setFormData((p) => ({ ...p, base_asset_id: v }))}
                      >
                        <SelectTrigger className="border-white/10 bg-white/5 text-white">
                          <SelectValue placeholder="Select base asset" />
                        </SelectTrigger>
                        <SelectContent className="border-white/10 bg-[#161b26] text-white">
                          {assetsList.map((asset) => (
                            <SelectItem key={asset.id} value={asset.id}>
                              <div className="flex items-center gap-2">
                                <AssetLogo symbol={asset.symbol} logoUrl={asset.logo_url} size="sm" />
                                {asset.symbol} - {asset.name}
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label className="text-white/70">Quote Asset</Label>
                      <Select
                        value={formData.quote_asset_id}
                        onValueChange={(v) => setFormData((p) => ({ ...p, quote_asset_id: v }))}
                      >
                        <SelectTrigger className="border-white/10 bg-white/5 text-white">
                          <SelectValue placeholder="Select quote asset" />
                        </SelectTrigger>
                        <SelectContent className="border-white/10 bg-[#161b26] text-white">
                          {assetsList.map((asset) => (
                            <SelectItem key={asset.id} value={asset.id}>
                              <div className="flex items-center gap-2">
                                <AssetLogo symbol={asset.symbol} logoUrl={asset.logo_url} size="sm" />
                                {asset.symbol} - {asset.name}
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div className="space-y-2">
                      <Label className="text-white/70">Tick Size</Label>
                      <Input
                        type="number"
                        step="0.001"
                        min="0.001"
                        value={formData.tick_size}
                        onChange={(e) => setFormData((p) => ({ ...p, tick_size: parseFloat(e.target.value) || 0.01 }))}
                        className="border-white/10 bg-white/5 text-white"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-white/70">Lot Size</Label>
                      <Input
                        type="number"
                        step="0.001"
                        min="0.001"
                        value={formData.lot_size}
                        onChange={(e) => setFormData((p) => ({ ...p, lot_size: parseFloat(e.target.value) || 0.001 }))}
                        className="border-white/10 bg-white/5 text-white"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-white/70">Min Notional</Label>
                      <Input
                        type="number"
                        step="1"
                        min="1"
                        value={formData.min_notional}
                        onChange={(e) => setFormData((p) => ({ ...p, min_notional: parseFloat(e.target.value) || 10 }))}
                        className="border-white/10 bg-white/5 text-white"
                      />
                    </div>
                  </div>

                  <div className="flex items-center space-x-2">
                    <Switch
                      checked={formData.is_active}
                      onCheckedChange={(c) => setFormData((p) => ({ ...p, is_active: c }))}
                    />
                    <Label className="text-white/70">Active</Label>
                  </div>

                  <div className="flex gap-2">
                    <Button type="submit" className="flex-1 bg-purple-600 text-white hover:bg-purple-500">
                      {editingMarket ? "Update Market" : "Create Market"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setIsDialogOpen(false)}
                      className="border-white/15 text-white hover:bg-white/10 hover:text-white"
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              </DialogContent>
            </Dialog>
          </>
        }
      />

      {/* Summary strip */}
      <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Total pairs" value={loading ? "—" : total.toLocaleString()} icon={Layers} loading={loading} />
        <StatCard
          label="Active"
          value={loading ? "—" : active.toLocaleString()}
          icon={CheckCircle2}
          tone="success"
          loading={loading}
        />
        <StatCard
          label="Inactive"
          value={loading ? "—" : inactive.toLocaleString()}
          icon={XCircle}
          tone={inactive > 0 ? "warning" : "default"}
          loading={loading}
        />
      </div>

      {/* Market list */}
      {loading ? (
        <div className="grid gap-4">
          {[0, 1, 2, 3].map((i) => (
            <SkeletonCard key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : markets.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="No markets configured yet"
          hint="Tap “Add Market” to create your first trading pair."
        />
      ) : (
        <div className="grid gap-4">
          {markets.map((market) => (
            <div
              key={market.id}
              className="rounded-2xl border border-white/10 bg-[#11151f] p-4 transition-colors hover:border-white/20 md:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center space-x-4">
                  {market.base_asset && market.quote_asset && (
                    <div className="flex -space-x-2">
                      <AssetLogo symbol={market.base_asset.symbol} logoUrl={market.base_asset.logo_url} />
                      <AssetLogo symbol={market.quote_asset.symbol} logoUrl={market.quote_asset.logo_url} />
                    </div>
                  )}
                  <div>
                    <h3 className="font-semibold text-white">
                      {market.base_asset?.symbol || "Unknown"}/{market.quote_asset?.symbol || "Unknown"}
                    </h3>
                    <p className="text-sm text-white/45">
                      Tick: {market.tick_size} · Lot: {market.lot_size} · Min: {market.min_notional}
                    </p>
                  </div>
                </div>

                <div className="flex items-center space-x-2">
                  <StatusPill active={market.is_active} />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-white/60 hover:text-white"
                    onClick={() => toggleMarketStatus(market.id, market.is_active)}
                  >
                    {market.is_active ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-white/60 hover:text-white"
                    onClick={() => openEditDialog(market)}
                  >
                    <Edit2 className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-red-300 hover:text-red-200"
                    onClick={() => setDeleteTarget(market)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Styled delete confirmation (replaces native confirm(); delete query unchanged) */}
      <Dialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent className="border-white/10 bg-[#0f131c] text-white sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-white">Delete market?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-white/60">
            This will permanently remove{" "}
            <span className="font-semibold text-white">
              {deleteTarget?.base_asset?.symbol}/{deleteTarget?.quote_asset?.symbol}
            </span>
            . This action cannot be undone.
          </p>
          <div className="flex gap-2 pt-2">
            <Button
              variant="outline"
              className="flex-1 border-white/15 text-white hover:bg-white/10 hover:text-white"
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              className="flex-1 bg-red-600 text-white hover:bg-red-500"
              onClick={() => deleteTarget && performDelete(deleteTarget.id)}
            >
              Delete Market
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AdminMarkets;
