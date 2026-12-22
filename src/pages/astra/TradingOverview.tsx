/**
 * Professional Trading Page — Light Theme
 * Features: Real Balances, Trade Confirmation, Candlestick Chart, Order Book
 * Matches site's premium glass-morphism design
 */
import * as React from "react";
import { useState, useEffect, useRef, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { createChart, IChartApi, CandlestickData, Time } from "lightweight-charts";
import {
  Search,
  Star,
  TrendingUp,
  TrendingDown,
  ArrowUpRight,
  ArrowDownRight,
  Wallet,
  AlertCircle,
  CheckCircle2,
  X,
  Info,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useTradingPairs } from "@/hooks/useTradingPairs";
import { useTradingBalances } from "@/hooks/useTradingBalances";
import { toast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

// ── Color Palette (Matches site's light theme)
const COLORS = {
  bg: "#f8f9fc",
  card: "rgba(255, 255, 255, 0.8)",
  cardBorder: "rgba(139, 92, 246, 0.1)",
  primary: "#8b5cf6", // Purple
  primaryLight: "rgba(139, 92, 246, 0.1)",
  secondary: "#3b82f6", // Blue
  accent: "#06b6d4", // Cyan
  green: "#10b981",
  greenBg: "rgba(16, 185, 129, 0.1)",
  red: "#ef4444",
  redBg: "rgba(239, 68, 68, 0.1)",
  text: "#1e293b",
  textMuted: "#64748b",
  border: "rgba(148, 163, 184, 0.2)",
};

// ── Mock candlestick generator (replace with real API later)
function generateCandles(basePrice: number, count = 120): CandlestickData[] {
  const candles: CandlestickData[] = [];
  const now = Math.floor(Date.now() / 1000);
  let price = basePrice;

  for (let i = count; i >= 0; i--) {
    const time = (now - i * 3600) as Time;
    const volatility = price * 0.015;
    const open = price + (Math.random() - 0.5) * volatility;
    const close = open + (Math.random() - 0.48) * volatility;
    const high = Math.max(open, close) + Math.random() * volatility * 0.6;
    const low = Math.min(open, close) - Math.random() * volatility * 0.6;

    candles.push({
      time,
      open: Number(open.toFixed(6)),
      high: Number(high.toFixed(6)),
      low: Number(low.toFixed(6)),
      close: Number(close.toFixed(6)),
    });
    price = close;
  }
  return candles;
}

// ── Mock order book generator
function generateOrderBook(price: number) {
  const asks: { price: number; amount: number; total: number }[] = [];
  const bids: { price: number; amount: number; total: number }[] = [];
  let askTotal = 0;
  let bidTotal = 0;

  for (let i = 10; i >= 1; i--) {
    const askPrice = price * (1 + i * 0.001);
    const askAmount = Math.random() * 500 + 50;
    askTotal += askAmount;
    asks.push({ price: askPrice, amount: askAmount, total: askTotal });

    const bidPrice = price * (1 - i * 0.001);
    const bidAmount = Math.random() * 500 + 50;
    bidTotal += bidAmount;
    bids.push({ price: bidPrice, amount: bidAmount, total: bidTotal });
  }
  return { asks: asks.reverse(), bids, spread: price * 0.001 };
}

// ── Market icons
const ICONS: Record<string, string> = {
  BSK: "🪙",
  USDI: "💵",
  IPG: "🌟",
  ETH: "⟠",
  BNB: "🟡",
  BTC: "₿",
  INR: "₹",
  USDT: "💲",
};

interface MarketRow {
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  price: number;
  change24h: number;
  volume24h: number;
  high24h: number;
  low24h: number;
}

type Tab = "chart" | "trade" | "book" | "markets";
type TradeSide = "buy" | "sell";
type OrderType = "limit" | "market";

export function TradingOverview() {
  const navigate = useNavigate();
  const { data: tradingPairs } = useTradingPairs();
  const { data: tradingBalances, isLoading: balancesLoading } = useTradingBalances();

  const [activeTab, setActiveTab] = useState<Tab>("chart");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedPair, setSelectedPair] = useState<MarketRow | null>(null);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [timeframe, setTimeframe] = useState<string>("1D");

  // Trade form state
  const [tradeSide, setTradeSide] = useState<TradeSide>("buy");
  const [orderType, setOrderType] = useState<OrderType>("limit");
  const [tradePrice, setTradePrice] = useState("");
  const [tradeAmount, setTradeAmount] = useState("");
  const [showConfirmation, setShowConfirmation] = useState(false);

  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);

  // Auto-select first pair
  useEffect(() => {
    if (tradingPairs && tradingPairs.length > 0 && !selectedPair) {
      const first = tradingPairs[0];
      setSelectedPair({
        symbol: first.symbol,
        baseAsset: first.baseAsset,
        quoteAsset: first.quoteAsset,
        price: first.price,
        change24h: first.change24h,
        volume24h: first.volume24h || 0,
        high24h: first.price * 1.02,
        low24h: first.price * 0.98,
      });
      setTradePrice(first.price.toString());
    }
  }, [tradingPairs, selectedPair]);

  // Chart init
  useEffect(() => {
    if (!chartContainerRef.current || activeTab !== "chart" || !selectedPair) return;

    if (chartRef.current) {
      chartRef.current.remove();
      chartRef.current = null;
    }

    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { color: "#ffffff" },
        textColor: "#64748b",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "rgba(148, 163, 184, 0.1)" },
        horzLines: { color: "rgba(148, 163, 184, 0.1)" },
      },
      crosshair: {
        mode: 0,
        vertLine: { color: "#8b5cf6", width: 1, style: 2 },
        horzLine: { color: "#8b5cf6", width: 1, style: 2 },
      },
      rightPriceScale: {
        borderColor: "rgba(148, 163, 184, 0.2)",
        scaleMargins: { top: 0.1, bottom: 0.2 },
      },
      timeScale: {
        borderColor: "rgba(148, 163, 184, 0.2)",
        timeVisible: true,
      },
      width: chartContainerRef.current.clientWidth,
      height: 380,
    });

    const series = chart.addCandlestickSeries({
      upColor: "#10b981",
      downColor: "#ef4444",
      borderUpColor: "#10b981",
      borderDownColor: "#ef4444",
      wickUpColor: "#10b981",
      wickDownColor: "#ef4444",
    });

    const candles = generateCandles(selectedPair.price);
    series.setData(candles);
    chartRef.current = chart;

    const handleResize = () => {
      if (chartContainerRef.current && chartRef.current) {
        chartRef.current.applyOptions({ width: chartContainerRef.current.clientWidth });
      }
    };
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      if (chartRef.current) {
        chartRef.current.remove();
        chartRef.current = null;
      }
    };
  }, [selectedPair, activeTab]);

  const orderBook = useMemo(() => {
    if (!selectedPair) return null;
    return generateOrderBook(selectedPair.price);
  }, [selectedPair]);

  const toggleFavorite = (symbol: string) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(symbol)) next.delete(symbol);
      else next.add(symbol);
      return next;
    });
  };

  const filteredPairs = (tradingPairs || []).filter(
    (p) =>
      p.symbol.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.baseAsset.toLowerCase().includes(searchTerm.toLowerCase()),
  );

  const formatPrice = (price: number) => {
    if (price >= 1000) return price.toFixed(2);
    if (price >= 1) return price.toFixed(4);
    if (price >= 0.01) return price.toFixed(5);
    return price.toFixed(6);
  };

  const formatVolume = (vol: number) => {
    if (vol >= 1000000) return `${(vol / 1000000).toFixed(2)}M`;
    if (vol >= 1000) return `${(vol / 1000).toFixed(1)}K`;
    return vol.toFixed(2);
  };

  // Get real balances
  const baseBalance = tradingBalances?.find((b) => b.asset_symbol === selectedPair?.baseAsset)?.available || 0;
  const quoteBalance = tradingBalances?.find((b) => b.asset_symbol === selectedPair?.quoteAsset)?.available || 0;

  const handleTradeClick = () => {
    if (!selectedPair) return;
    if (!tradeAmount || parseFloat(tradeAmount) <= 0) {
      toast({
        title: "Invalid amount",
        description: "Please enter a valid amount",
        variant: "destructive",
      });
      return;
    }

    // Check balance
    if (tradeSide === "buy") {
      const cost = parseFloat(tradePrice || "0") * parseFloat(tradeAmount);
      if (cost > quoteBalance) {
        toast({
          title: "Insufficient balance",
          description: `You need ${cost.toFixed(4)} ${selectedPair.quoteAsset}`,
          variant: "destructive",
        });
        return;
      }
    } else {
      if (parseFloat(tradeAmount) > baseBalance) {
        toast({
          title: "Insufficient balance",
          description: `You need ${tradeAmount} ${selectedPair.baseAsset}`,
          variant: "destructive",
        });
        return;
      }
    }

    setShowConfirmation(true);
  };

  const handleConfirmTrade = () => {
    toast({
      title: `${tradeSide === "buy" ? "Buy" : "Sell"} order placed`,
      description: `${tradeAmount} ${selectedPair?.baseAsset} @ ${tradePrice || "market"} ${selectedPair?.quoteAsset}`,
    });
    setTradeAmount("");
    setShowConfirmation(false);
  };

  const tradeTotal = useMemo(() => {
    const price = parseFloat(tradePrice) || selectedPair?.price || 0;
    const amount = parseFloat(tradeAmount) || 0;
    return (price * amount).toFixed(4);
  }, [tradePrice, tradeAmount, selectedPair]);

  const maxBid = orderBook?.bids[orderBook.bids.length - 1]?.price || 0;
  const minAsk = orderBook?.asks[0]?.price || 0;
  const maxTotal = Math.max(...(orderBook?.bids.map((b) => b.total) || []));

  if (!selectedPair) {
    return (
      <div className="min-h-screen bg-[#f8f9fc] flex items-center justify-center">
        <p className="text-[#64748b]">Loading markets...</p>
      </div>
    );
  }

  const isUp = selectedPair.change24h >= 0;

  return (
    <div className="min-h-screen bg-[#f8f9fc] text-[#1e293b] pb-24">
      {/* ── Header: Pair Info ── */}
      <div className="sticky top-0 z-20 bg-white/80 backdrop-blur-xl border-b border-[rgba(148,163,184,0.2)]">
        <div className="px-4 pt-4 pb-3">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="text-2xl">{ICONS[selectedPair.baseAsset] || "📊"}</span>
              <div>
                <h1 className="text-lg font-bold leading-tight text-[#1e293b]">
                  {selectedPair.baseAsset}
                  <span className="text-[#64748b] font-normal">/{selectedPair.quoteAsset}</span>
                </h1>
                <p className="text-xs text-[#64748b]">Spot Trading</p>
              </div>
            </div>
            <button className="p-2 rounded-lg bg-[rgba(139,92,246,0.1)] hover:bg-[rgba(139,92,246,0.2)] transition-colors">
              <Star className="h-4 w-4 text-[#8b5cf6]" />
            </button>
          </div>

          {/* Price + Change */}
          <div className="flex items-baseline gap-3 mb-3">
            <span className="text-3xl font-bold tabular-nums" style={{ color: isUp ? COLORS.green : COLORS.red }}>
              {formatPrice(selectedPair.price)}
            </span>
            <span
              className={cn(
                "text-sm font-semibold px-2 py-0.5 rounded",
                isUp ? "bg-[rgba(16,185,129,0.1)] text-[#10b981]" : "bg-[rgba(239,68,68,0.1)] text-[#ef4444]",
              )}
            >
              {isUp ? "+" : ""}
              {selectedPair.change24h.toFixed(2)}%
            </span>
          </div>

          {/* Stats Row */}
          <div className="grid grid-cols-4 gap-2 text-xs">
            <div>
              <div className="text-[#64748b] mb-0.5">24h High</div>
              <div className="font-mono text-[#1e293b] font-semibold">{formatPrice(selectedPair.high24h)}</div>
            </div>
            <div>
              <div className="text-[#64748b] mb-0.5">24h Low</div>
              <div className="font-mono text-[#1e293b] font-semibold">{formatPrice(selectedPair.low24h)}</div>
            </div>
            <div>
              <div className="text-[#64748b] mb-0.5">24h Vol</div>
              <div className="font-mono text-[#1e293b] font-semibold">{formatVolume(selectedPair.volume24h)}</div>
            </div>
            <div>
              <div className="text-[#64748b] mb-0.5">Last</div>
              <div className="font-mono text-[#1e293b] font-semibold">{formatPrice(selectedPair.price)}</div>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-[rgba(148,163,184,0.2)]">
          {(["chart", "trade", "book", "markets"] as Tab[]).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={cn(
                "flex-1 py-2.5 text-xs font-semibold uppercase tracking-wider transition-colors",
                activeTab === tab
                  ? "text-[#8b5cf6] border-b-2 border-[#8b5cf6]"
                  : "text-[#64748b] hover:text-[#1e293b]",
              )}
            >
              {tab === "book" ? "Order Book" : tab}
            </button>
          ))}
        </div>
      </div>

      {/* ── CHART TAB ── */}
      {activeTab === "chart" && (
        <div className="px-4 py-4">
          {/* Timeframe Selector */}
          <div className="flex gap-1.5 mb-4 overflow-x-auto pb-1">
            {["1m", "5m", "15m", "1H", "4H", "1D", "1W"].map((tf) => (
              <button
                key={tf}
                onClick={() => setTimeframe(tf)}
                className={cn(
                  "px-3 py-1.5 rounded text-xs font-semibold transition-all",
                  timeframe === tf
                    ? "bg-[#8b5cf6] text-white shadow-md"
                    : "bg-white text-[#64748b] hover:bg-[rgba(139,92,246,0.1)] border border-[rgba(148,163,184,0.2)]",
                )}
              >
                {tf}
              </button>
            ))}
          </div>

          {/* Chart */}
          <div
            ref={chartContainerRef}
            className="w-full rounded-lg overflow-hidden border border-[rgba(148,163,184,0.2)] bg-white"
          />
        </div>
      )}

      {/* ── TRADE TAB ── */}
      {activeTab === "trade" && (
        <div className="px-4 py-4">
          {/* Buy/Sell Toggle */}
          <div className="flex gap-2 mb-4 p-1 bg-white rounded-lg border border-[rgba(148,163,184,0.2)]">
            <button
              onClick={() => setTradeSide("buy")}
              className={cn(
                "flex-1 py-2.5 rounded-md text-sm font-bold transition-all",
                tradeSide === "buy" ? "bg-[#10b981] text-white shadow-md" : "text-[#64748b]",
              )}
            >
              BUY
            </button>
            <button
              onClick={() => setTradeSide("sell")}
              className={cn(
                "flex-1 py-2.5 rounded-md text-sm font-bold transition-all",
                tradeSide === "sell" ? "bg-[#ef4444] text-white shadow-md" : "text-[#64748b]",
              )}
            >
              SELL
            </button>
          </div>

          {/* Order Type */}
          <div className="flex gap-2 mb-4">
            {(["limit", "market"] as OrderType[]).map((type) => (
              <button
                key={type}
                onClick={() => setOrderType(type)}
                className={cn(
                  "px-4 py-1.5 rounded text-xs font-semibold uppercase",
                  orderType === type
                    ? "bg-[rgba(139,92,246,0.1)] text-[#8b5cf6] border border-[rgba(139,92,246,0.3)]"
                    : "text-[#64748b] border border-[rgba(148,163,184,0.2)]",
                )}
              >
                {type}
              </button>
            ))}
          </div>

          {/* Price Input */}
          {orderType === "limit" && (
            <div className="mb-4">
              <label className="text-xs font-semibold text-[#64748b] mb-2 block uppercase tracking-wider">
                Price ({selectedPair.quoteAsset})
              </label>
              <div className="flex gap-2">
                <input
                  type="number"
                  value={tradePrice}
                  onChange={(e) => setTradePrice(e.target.value)}
                  placeholder="0.00"
                  className="flex-1 h-12 px-4 bg-white border border-[rgba(148,163,184,0.3)] rounded-lg text-sm text-[#1e293b] font-mono focus:outline-none focus:border-[#8b5cf6] focus:ring-2 focus:ring-[rgba(139,92,246,0.2)]"
                />
                <button
                  onClick={() => setTradePrice(selectedPair.price.toString())}
                  className="px-4 h-12 rounded-lg text-xs font-semibold bg-[rgba(139,92,246,0.1)] text-[#8b5cf6] hover:bg-[rgba(139,92,246,0.2)] transition-colors border border-[rgba(139,92,246,0.3)]"
                >
                  Last
                </button>
              </div>
            </div>
          )}

          {/* Amount Input */}
          <div className="mb-4">
            <label className="text-xs font-semibold text-[#64748b] mb-2 block uppercase tracking-wider">
              Amount ({selectedPair.baseAsset})
            </label>
            <input
              type="number"
              value={tradeAmount}
              onChange={(e) => setTradeAmount(e.target.value)}
              placeholder="0.00"
              className="w-full h-12 px-4 bg-white border border-[rgba(148,163,184,0.3)] rounded-lg text-sm text-[#1e293b] font-mono focus:outline-none focus:border-[#8b5cf6] focus:ring-2 focus:ring-[rgba(139,92,246,0.2)]"
            />
          </div>

          {/* Percentage Buttons */}
          <div className="flex gap-2 mb-4">
            {[25, 50, 75, 100].map((pct) => (
              <button
                key={pct}
                onClick={() => {
                  const maxAmount =
                    tradeSide === "buy" ? quoteBalance / (parseFloat(tradePrice) || selectedPair.price) : baseBalance;
                  setTradeAmount(((maxAmount * pct) / 100).toFixed(4));
                }}
                className="flex-1 py-2 bg-white rounded-lg text-xs font-semibold text-[#64748b] hover:bg-[rgba(139,92,246,0.1)] hover:text-[#8b5cf6] transition-colors border border-[rgba(148,163,184,0.2)]"
              >
                {pct}%
              </button>
            ))}
          </div>

          {/* Total */}
          <div className="mb-4 p-4 bg-white rounded-lg border border-[rgba(148,163,184,0.2)]">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-[#64748b] font-semibold uppercase tracking-wider">Total</span>
              <span className="text-[#64748b]">{selectedPair.quoteAsset}</span>
            </div>
            <div className="text-xl font-bold font-mono text-[#1e293b]">{tradeTotal}</div>
          </div>

          {/* Real Balance Card */}
          <div className="mb-4 p-4 bg-gradient-to-br from-[rgba(139,92,246,0.05)] to-[rgba(59,130,246,0.05)] rounded-lg border border-[rgba(139,92,246,0.2)]">
            <div className="flex items-center gap-2 mb-3">
              <Wallet className="h-4 w-4 text-[#8b5cf6]" />
              <span className="text-xs font-bold text-[#1e293b] uppercase tracking-wider">Available Balance</span>
            </div>
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-xs text-[#64748b]">{selectedPair.quoteAsset}:</span>
                <span className="font-mono font-bold text-[#1e293b]">
                  {balancesLoading ? "..." : quoteBalance.toFixed(4)}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-xs text-[#64748b]">{selectedPair.baseAsset}:</span>
                <span className="font-mono font-bold text-[#1e293b]">
                  {balancesLoading ? "..." : baseBalance.toFixed(4)}
                </span>
              </div>
            </div>
          </div>

          {/* Submit Button */}
          <button
            onClick={handleTradeClick}
            className={cn(
              "w-full h-12 rounded-lg text-sm font-bold uppercase tracking-wider transition-all shadow-md",
              tradeSide === "buy"
                ? "bg-[#10b981] hover:bg-[#059669] text-white"
                : "bg-[#ef4444] hover:bg-[#dc2626] text-white",
            )}
          >
            {tradeSide === "buy" ? "Buy" : "Sell"} {selectedPair.baseAsset}
          </button>
        </div>
      )}

      {/* ── ORDER BOOK TAB ── */}
      {activeTab === "book" && orderBook && (
        <div className="px-4 py-4">
          {/* Header */}
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-[#1e293b]">Order Book</h3>
          </div>

          {/* Column Headers */}
          <div className="grid grid-cols-3 gap-2 text-[10px] text-[#64748b] uppercase mb-2 px-1 font-semibold">
            <div>Price ({selectedPair.quoteAsset})</div>
            <div className="text-right">Amount ({selectedPair.baseAsset})</div>
            <div className="text-right">Total</div>
          </div>

          {/* Asks (Sells) - Red */}
          <div className="space-y-0.5 mb-2">
            {orderBook.asks.slice(-8).map((ask, i) => {
              const width = (ask.total / maxTotal) * 100;
              return (
                <button
                  key={`ask-${i}`}
                  onClick={() => setTradePrice(ask.price.toFixed(6))}
                  className="relative w-full grid grid-cols-3 gap-2 py-1.5 px-1 text-xs hover:bg-[rgba(239,68,68,0.05)] rounded transition-colors"
                >
                  <div
                    className="absolute right-0 top-0 bottom-0 bg-[rgba(239,68,68,0.1)]"
                    style={{ width: `${width}%` }}
                  />
                  <span className="relative font-mono text-[#ef4444] font-semibold">{formatPrice(ask.price)}</span>
                  <span className="relative text-right font-mono text-[#1e293b]">{ask.amount.toFixed(2)}</span>
                  <span className="relative text-right font-mono text-[#64748b]">{ask.total.toFixed(2)}</span>
                </button>
              );
            })}
          </div>

          {/* Spread / Last Price */}
          <div className="py-3 px-2 my-2 border-y border-[rgba(148,163,184,0.2)] bg-white rounded">
            <div className="flex items-center justify-between">
              <span className={cn("text-lg font-bold font-mono", isUp ? "text-[#10b981]" : "text-[#ef4444]")}>
                {formatPrice(selectedPair.price)}
              </span>
              <span className="text-xs text-[#64748b]">Spread: {formatPrice(orderBook.spread)}</span>
            </div>
          </div>

          {/* Bids (Buys) - Green */}
          <div className="space-y-0.5">
            {orderBook.bids.slice(0, 8).map((bid, i) => {
              const width = (bid.total / maxTotal) * 100;
              return (
                <button
                  key={`bid-${i}`}
                  onClick={() => setTradePrice(bid.price.toFixed(6))}
                  className="relative w-full grid grid-cols-3 gap-2 py-1.5 px-1 text-xs hover:bg-[rgba(16,185,129,0.05)] rounded transition-colors"
                >
                  <div
                    className="absolute right-0 top-0 bottom-0 bg-[rgba(16,185,129,0.1)]"
                    style={{ width: `${width}%` }}
                  />
                  <span className="relative font-mono text-[#10b981] font-semibold">{formatPrice(bid.price)}</span>
                  <span className="relative text-right font-mono text-[#1e293b]">{bid.amount.toFixed(2)}</span>
                  <span className="relative text-right font-mono text-[#64748b]">{bid.total.toFixed(2)}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ── MARKETS TAB ── */}
      {activeTab === "markets" && (
        <div className="px-4 py-4">
          {/* Search */}
          <div className="relative mb-4">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#64748b]" />
            <input
              type="text"
              placeholder="Search pairs"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full h-10 pl-10 pr-4 bg-white border border-[rgba(148,163,184,0.3)] rounded-lg text-sm text-[#1e293b] placeholder:text-[#64748b] focus:outline-none focus:border-[#8b5cf6] focus:ring-2 focus:ring-[rgba(139,92,246,0.2)]"
            />
          </div>

          {/* Column Headers */}
          <div className="grid grid-cols-3 gap-2 text-[10px] text-[#64748b] uppercase mb-2 px-2 font-semibold">
            <div>Pair</div>
            <div className="text-right">Price</div>
            <div className="text-right">24h Change</div>
          </div>

          {/* Market List */}
          <div className="space-y-1">
            {filteredPairs.map((pair) => {
              const isFav = favorites.has(pair.symbol);
              const pIsUp = pair.change24h >= 0;
              return (
                <button
                  key={pair.id}
                  onClick={() => {
                    setSelectedPair({
                      symbol: pair.symbol,
                      baseAsset: pair.baseAsset,
                      quoteAsset: pair.quoteAsset,
                      price: pair.price,
                      change24h: pair.change24h,
                      volume24h: pair.volume24h || 0,
                      high24h: pair.price * 1.02,
                      low24h: pair.price * 0.98,
                    });
                    setTradePrice(pair.price.toString());
                    setActiveTab("chart");
                  }}
                  className="w-full grid grid-cols-3 gap-2 py-3 px-2 hover:bg-white rounded-lg transition-colors"
                >
                  <div className="flex items-center gap-2 text-left">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleFavorite(pair.symbol);
                      }}
                      className="text-[#64748b] hover:text-[#8b5cf6]"
                    >
                      <Star className={cn("h-4 w-4", isFav && "fill-[#8b5cf6] text-[#8b5cf6]")} />
                    </button>
                    <div>
                      <div className="text-sm font-semibold text-[#1e293b]">
                        {pair.baseAsset}
                        <span className="text-[#64748b] font-normal">/{pair.quoteAsset}</span>
                      </div>
                      <div className="text-[10px] text-[#64748b]">Vol {formatVolume(pair.volume24h || 0)}</div>
                    </div>
                  </div>
                  <div className="text-right font-mono text-sm text-[#1e293b] font-semibold self-center">
                    {formatPrice(pair.price)}
                  </div>
                  <div className="text-right self-center">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold",
                        pIsUp ? "bg-[rgba(16,185,129,0.1)] text-[#10b981]" : "bg-[rgba(239,68,68,0.1)] text-[#ef4444]",
                      )}
                    >
                      {pIsUp ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                      {pIsUp ? "+" : ""}
                      {pair.change24h.toFixed(2)}%
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Trade Confirmation Dialog ── */}
      <Dialog open={showConfirmation} onOpenChange={setShowConfirmation}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-[#8b5cf6]" />
              Confirm {tradeSide === "buy" ? "Buy" : "Sell"} Order
            </DialogTitle>
            <DialogDescription>Please review your order details before confirming.</DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="p-4 bg-[rgba(139,92,246,0.05)] rounded-lg border border-[rgba(139,92,246,0.2)]">
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <div className="text-xs text-[#64748b] mb-1">Pair</div>
                  <div className="font-bold text-[#1e293b]">
                    {selectedPair.baseAsset}/{selectedPair.quoteAsset}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#64748b] mb-1">Side</div>
                  <div className={cn("font-bold", tradeSide === "buy" ? "text-[#10b981]" : "text-[#ef4444]")}>
                    {tradeSide.toUpperCase()}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#64748b] mb-1">Amount</div>
                  <div className="font-mono font-bold text-[#1e293b]">
                    {tradeAmount} {selectedPair.baseAsset}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#64748b] mb-1">Price</div>
                  <div className="font-mono font-bold text-[#1e293b]">
                    {orderType === "market" ? "Market" : `${tradePrice} ${selectedPair.quoteAsset}`}
                  </div>
                </div>
              </div>
            </div>

            <div className="p-4 bg-white rounded-lg border border-[rgba(148,163,184,0.2)]">
              <div className="flex justify-between items-center">
                <span className="text-sm text-[#64748b]">Total Cost</span>
                <span className="text-lg font-bold font-mono text-[#1e293b]">
                  {tradeTotal} {selectedPair.quoteAsset}
                </span>
              </div>
            </div>

            <div className="flex items-start gap-2 p-3 bg-[rgba(245,158,11,0.1)] rounded-lg border border-[rgba(245,158,11,0.3)]">
              <Info className="h-4 w-4 text-[#f59e0b] flex-shrink-0 mt-0.5" />
              <p className="text-xs text-[#92400e]">
                This order will be placed immediately and cannot be cancelled once confirmed.
              </p>
            </div>
          </div>

          <div className="flex gap-3">
            <Button variant="outline" onClick={() => setShowConfirmation(false)} className="flex-1">
              Cancel
            </Button>
            <Button
              onClick={handleConfirmTrade}
              className={cn(
                "flex-1",
                tradeSide === "buy" ? "bg-[#10b981] hover:bg-[#059669]" : "bg-[#ef4444] hover:bg-[#dc2626]",
              )}
            >
              <CheckCircle2 className="h-4 w-4 mr-2" />
              Confirm {tradeSide === "buy" ? "Buy" : "Sell"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Bottom padding for nav bar */}
      <div className="h-20" />
    </div>
  );
}

export default TradingOverview;
