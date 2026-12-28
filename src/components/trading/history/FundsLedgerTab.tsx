import React, { useState } from "react";
import { format } from "date-fns";
import { useNavigate } from "react-router-dom";
import { ArrowUpRight, ArrowDownRight, Filter, ArrowLeftRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import BigNumber from "bignumber.js";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { FundsMovement } from "@/hooks/useTradeHistory";
import { PaginationControls } from "../PaginationControls";

interface FundsLedgerTabProps {
  movements: FundsMovement[];
  page: number;
  totalPages: number;
  totalItems: number;
  onPageChange: (page: number) => void;
}

export function FundsLedgerTab({ movements, page, totalPages, totalItems, onPageChange }: FundsLedgerTabProps) {
  const navigate = useNavigate();
  const [filterType, setFilterType] = useState<string>("all");
  const [filterAsset, setFilterAsset] = useState<string>("all");

  const uniqueTypes = [...new Set(movements.map((m) => m.entry_type))];
  const uniqueAssets = [...new Set(movements.map((m) => m.asset_symbol))];

  const filteredMovements = movements.filter((m) => {
    if (filterType !== "all" && m.entry_type !== filterType) return false;
    if (filterAsset !== "all" && m.asset_symbol !== filterAsset) return false;
    return true;
  });

  const formatEntryType = (type: string) => {
    return type.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase());
  };

  const getTypeIcon = (delta: number) => {
    if (delta > 0) {
      return <ArrowDownRight className="h-4 w-4 text-emerald-400" />;
    }
    return <ArrowUpRight className="h-4 w-4 text-rose-400" />;
  };

  if (movements.length === 0) {
    return (
      <div className="flex items-center justify-center h-[32px] gap-2 text-[11px] text-muted-foreground">
        <span>No fund movements</span>
        <button onClick={() => navigate("/app/wallet/transfer")} className="text-warning font-medium hover:underline">
          Deposit
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {/* Premium Transfer Button */}
      <Button
        className="w-full h-[50px] rounded-xl font-semibold text-sm bg-gradient-to-r from-[hsl(220,90%,50%)] to-[hsl(260,70%,55%)] text-white shadow-[0_4px_20px_rgba(99,102,241,0.35)] hover:shadow-[0_6px_28px_rgba(99,102,241,0.5)] hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200 px-4"
        onClick={() => navigate("/app/wallet/transfer")}
      >
        <ArrowLeftRight className="h-4 w-4 mr-2" />
        Transfer Funds
      </Button>

      {/* Filters — FIXED: dark border + bg + visible text so the pills aren't empty */}
      <div className="flex items-center gap-2 pb-2 border-b border-[hsl(230,20%,18%)]/50 overflow-x-auto">
        <Filter className="h-3.5 w-3.5 text-[#94A3B8] flex-shrink-0" />
        {uniqueTypes.length > 1 && (
          <Select value={filterType} onValueChange={setFilterType}>
            <SelectTrigger className="w-[110px] h-7 text-xs border-[hsl(230,20%,22%)]/60 bg-[#060D18] text-[#C7D2E0]">
              <SelectValue placeholder="Type" className="text-[#C7D2E0]" />
            </SelectTrigger>
            <SelectContent className="bg-[#0B1220] border-[hsl(230,20%,22%)]/60 text-[#C7D2E0]">
              <SelectItem value="all" className="text-xs">
                All Types
              </SelectItem>
              {uniqueTypes.map((type) => (
                <SelectItem key={type} value={type} className="text-xs">
                  {formatEntryType(type)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {uniqueAssets.length > 1 && (
          <Select value={filterAsset} onValueChange={setFilterAsset}>
            <SelectTrigger className="w-[90px] h-7 text-xs border-[hsl(230,20%,22%)]/60 bg-[#060D18] text-[#C7D2E0]">
              <SelectValue placeholder="Asset" className="text-[#C7D2E0]" />
            </SelectTrigger>
            <SelectContent className="bg-[#0B1220] border-[hsl(230,20%,22%)]/60 text-[#C7D2E0]">
              <SelectItem value="all">All</SelectItem>
              {uniqueAssets.map((asset) => (
                <SelectItem key={asset} value={asset}>
                  {asset}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {/* Movements list */}
      <div className="space-y-1.5">
        {filteredMovements.map((movement) => {
          const netChange = new BigNumber(movement.delta_available).plus(movement.delta_locked).toNumber();
          const isPositive = netChange > 0;

          return (
            <div key={movement.id} className="bg-[#0B1220]/60 rounded-lg border border-[hsl(230,20%,18%)]/50 p-3">
              {/* Header */}
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <div className={cn("p-1.5 rounded-full", isPositive ? "bg-emerald-500/20" : "bg-rose-500/20")}>
                    {getTypeIcon(netChange)}
                  </div>
                  <div>
                    <div className="text-xs font-medium text-[#E2E8F0]">{formatEntryType(movement.entry_type)}</div>
                    <div className="text-[10px] text-[#94A3B8]">{movement.reference_type}</div>
                  </div>
                </div>
                <div className="text-right">
                  <div
                    className={cn("font-mono text-sm font-medium", isPositive ? "text-emerald-400" : "text-rose-400")}
                  >
                    {isPositive ? "+" : ""}
                    {netChange.toFixed(6)} {movement.asset_symbol}
                  </div>
                </div>
              </div>

              {/* Details */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <div className="text-[#94A3B8] text-[10px]">Available Δ</div>
                  <div
                    className={cn(
                      "font-mono",
                      Number(movement.delta_available) > 0
                        ? "text-emerald-400"
                        : Number(movement.delta_available) < 0
                          ? "text-rose-400"
                          : "text-[#94A3B8]",
                    )}
                  >
                    {Number(movement.delta_available) > 0 ? "+" : ""}
                    {Number(movement.delta_available).toFixed(6)}
                  </div>
                </div>
                <div>
                  <div className="text-[#94A3B8] text-[10px]">Locked Δ</div>
                  <div
                    className={cn(
                      "font-mono",
                      Number(movement.delta_locked) > 0
                        ? "text-amber-400"
                        : Number(movement.delta_locked) < 0
                          ? "text-blue-400"
                          : "text-[#94A3B8]",
                    )}
                  >
                    {Number(movement.delta_locked) > 0 ? "+" : ""}
                    {Number(movement.delta_locked).toFixed(6)}
                  </div>
                </div>
              </div>

              {/* Notes */}
              {movement.notes && (
                <div className="mt-2 text-[10px] text-[#94A3B8] bg-[#060D18]/60 rounded px-2 py-1">
                  {movement.notes}
                </div>
              )}

              {/* Footer */}
              <div className="mt-2 flex items-center justify-between text-[10px] text-[#94A3B8]">
                <span>{format(new Date(movement.created_at), "MMM d, HH:mm:ss")}</span>
                {movement.reference_id && <span className="font-mono">{movement.reference_id.slice(0, 8)}...</span>}
              </div>
            </div>
          );
        })}
      </div>

      <PaginationControls
        page={page}
        totalPages={totalPages}
        totalItems={totalItems}
        pageSize={20}
        onPageChange={onPageChange}
      />
    </div>
  );
}
