/**
 * Professional Trading Page — Dark Theme, Chart + Markets
 * Inspired by Binance/TradingView interface
 */
import * as React from "react";
import { useState, useEffect, useRef } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { createChart, IChartApi, ISeriesApi, CandlestickData, Time } from "lightweight-charts";
import {
  Search,
  Star,
  TrendingUp,
  TrendingDown,
  BarChart3,
  Activity,
  Clock,
  ArrowUpRight,
  ArrowDownRight,
  MoreHorizontal,
  Settings,
  Filter,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useTradingPairs } from "@/hooks/useTradingPairs";
import { useNavigation } from "@/hooks/useNavigation";

// ── Mock candlestick data generator (replace with real API later)
function generateMockCandles(symbol: string): CandlestickData[] {
  const candles: CandlestickData[] = [];
  let basePrice = symbol.includes("BTC") ? 43000 : symbol.includes("ETH") ? 2300 : symbol.includes("BNB") ? 300 : 1;
  const now = Math.floor(Date.now() / 1000);

  for (let i = 100; i >= 0; i--) {
    const time = (now - i * 86400) as Time;
    const volatility = basePrice * 0.02;
    const open = basePrice + (Math.random() - 0.5) * volatility;
    const close = open + (Math.random() - 0.5) * volatility;
    const high = Math.max(open, close) + Math.random() * volatility * 0.5;
    const low = Math.min(open, close) - Math.random() * volatility * 0.5;

    candles.push({
      time,
      open: Number(open.toFixed(4)),
      high: Number(high.toFixed(4)),
      low: Number(low.toFixed(4)),
      close: Number(close.toFixed(4)),
    });
    basePrice = close;
  }
  return candles;
}

// ── Market icons (emoji for now, replace with proper icons later)
const MARKET_ICONS: Record<string, string> = {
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

export function TradingOverview() {
  const navigate = useNavigate();
  const location = useLocation();
  const { data: tradingPairs } = useTradingPairs();
  const [searchTerm, setSearchTerm] = useState("");
  const [activeTab, setActiveTab] = useState<"chart" | "overview" | "trade">("chart");
  const [selectedPair, setSelectedPair] = useState<MarketRow | null>(null);
  const [timeframe, setTimeframe] = useState<"15m" | "1H" | "4H" | "1D" | "1W">("1D");
  const [favorites, setFavorites] = useState<Set<string>>(new Set());

  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);

  // Initialize chart when selected pair changes
  useEffect(() => {
    if (!chartContainerRef.current || activeTab !== "chart") return;

    // Cleanup previous chart
    if (chartRef.current) {
      chartRef.current.remove();
      chartRef.current = null;
    }

    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { color: "#0a0e17" },
        textColor: "#8a919e",
        fontSize: 12,
      },
      grid: {
        vertLines: { color: "#1a1f2e" },
        horzLines: { color: "#1a1f2e" },
      },
      crosshair: {
        mode: 0,
        vertLine: { color: "#3b82f6", width: 1, style: 2 },
        horzLine: { color: "#3b82f6", width: 1, style: 2 },
      },
      rightPriceScale: {
        borderColor: "#1a1f2e",
        scaleMargins: { top: 0.1, bottom: 0.2 },
      },
      timeScale: {
        borderColor: "#1a1f2e",
        timeVisible: true,
        secondsVisible: false,
      },
      width: chartContainerRef.current.clientWidth,
      height: 400,
    });

    const candlestickSeries = chart.addCandlestickSeries({
      upColor: "#10b981",
      downColor: "#ef4444",
      borderUpColor: "#10b981",
      borderDownColor: "#ef4444",
      wickUpColor: "#10b981",
      wickDownColor: "#ef4444",
    });

    const candles = generateMockCandles(selectedPair?.symbol || "BTC/USDT");
    candlestickSeries.setData(candles);

    chartRef.current = chart;
    seriesRef.current = candlestickSeries;

    // Handle resize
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
    }
  }, [tradingPairs, selectedPair]);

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
    return price.toFixed(6);
  };

  const formatVolume = (vol: number) => {
    if (vol >= 1000000) return `${(vol / 1000000).toFixed(2)}M`;
    if (vol >= 1000) return `${(vol / 1000).toFixed(1)}K`;
    return vol.toFixed(2);
  };

  return (
    <div className="min-h-screen bg-[#0a0e17] text-white">
      {/* Header */}
      <div className="sticky top-0 z-20 bg-[#0a0e17]/95 backdrop-blur-xl border-b border-[#1a1f2e]">
        <div className="px-4 py-3">
          <h1 className="text-xl font-bold">Markets</h1>
        </div>

        {/* Search */}
        <div className="px-4 pb-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
            <input
              type="text"
              placeholder="Search pairs"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full h-10 pl-10 pr-4 bg-[#1a1f2e] border border-[#2a2f3e] rounded-lg text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>

        {/* Tabs */}
        <div className="px-4 pb-3 flex gap-4 border-b border-[#1a1f2e]">
          <button
            onClick={() => setActiveTab("chart")}
            className={cn(
              "pb-2 text-sm font-medium transition-colors",
              activeTab === "chart" ? "text-white border-b-2 border-blue-500" : "text-gray-500 hover:text-gray-300",
            )}
          >
            Chart
          </button>
          <button
            onClick={() => setActiveTab("overview")}
            className={cn(
              "pb-2 text-sm font-medium transition-colors",
              activeTab === "overview" ? "text-white border-b-2 border-blue-500" : "text-gray-500 hover:text-gray-300",
            )}
          >
            Overview
          </button>
          <button
            onClick={() => setActiveTab("trade")}
            className={cn(
              "pb-2 text-sm font-medium transition-colors",
              activeTab === "trade" ? "text-white border-b-2 border-blue-500" : "text-gray-500 hover:text-gray-300",
            )}
          >
            Trade
          </button>
        </div>
      </div>

      {/* Chart Tab */}
      {activeTab === "chart" && selectedPair && (
        <div className="px-4 py-4">
          {/* Price Header */}
          <div className="mb-4">
            <div className="flex items-baseline gap-3 mb-2">
              <span className="text-3xl font-bold text-white">{formatPrice(selectedPair.price)}</span>
              <span
                className={cn("text-sm font-semibold", selectedPair.change24h >= 0 ? "text-green-500" : "text-red-500")}
              >
                {selectedPair.change24h >= 0 ? "+" : ""}
                {selectedPair.change24h.toFixed(2)}%
              </span>
            </div>

            <div className="grid grid-cols-3 gap-4 text-xs">
              <div>
                <div className="text-gray-500 mb-1">High</div>
                <div className="text-white font-mono">{formatPrice(selectedPair.high24h)}</div>
              </div>
              <div>
                <div className="text-gray-500 mb-1">Low</div>
                <div className="text-white font-mono">{formatPrice(selectedPair.low24h)}</div>
              </div>
              <div>
                <div className="text-gray-500 mb-1">Vol</div>
                <div className="text-white font-mono">{formatVolume(selectedPair.volume24h)}</div>
              </div>
            </div>
          </div>

          {/* Timeframe Selector */}
          <div className="flex gap-2 mb-4 overflow-x-auto">
            {(["15m", "1H", "4H", "1D", "1W"] as const).map((tf) => (
              <button
                key={tf}
                onClick={() => setTimeframe(tf)}
                className={cn(
                  "px-3 py-1.5 rounded text-xs font-medium transition-colors",
                  timeframe === tf ? "bg-blue-500 text-white" : "bg-[#1a1f2e] text-gray-400 hover:bg-[#2a2f3e]",
                )}
              >
                {tf}
              </button>
            ))}
            <button className="px-3 py-1.5 rounded text-xs font-medium bg-[#1a1f2e] text-gray-400 hover:bg-[#2a2f3e]">
              More
            </button>
          </div>

          {/* Chart Container */}
          <div ref={chartContainerRef} className="w-full rounded-lg overflow-hidden border border-[#1a1f2e]" />
        </div>
      )}

      {/* Overview Tab */}
      {activeTab === "overview" && (
        <div className="px-4 py-4">
          <h2 className="text-lg font-bold mb-4">Market Overview</h2>
          <div className="space-y-2">
            {filteredPairs.map((pair) => (
              <div
                key={pair.id}
                className="flex items-center justify-between p-3 bg-[#1a1f2e] rounded-lg border border-[#2a2f3e] hover:border-[#3a3f4e] transition-colors"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-lg">
                    {MARKET_ICONS[pair.baseAsset] || "📊"}
                  </div>
                  <div>
                    <div className="font-semibold text-white">
                      {pair.baseAsset}/{pair.quoteAsset}
                    </div>
                    <div className="text-xs text-gray-500">Vol {formatVolume(pair.volume24h || 0)}</div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono text-white">{formatPrice(pair.price)}</div>
                  <div className={cn("text-xs font-semibold", pair.change24h >= 0 ? "text-green-500" : "text-red-500")}>
                    {pair.change24h >= 0 ? "+" : ""}
                    {pair.change24h.toFixed(2)}%
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Trade Tab */}
      {activeTab === "trade" && (
        <div className="px-4 py-4">
          <h2 className="text-lg font-bold mb-4">Quick Trade</h2>
          <div className="space-y-3">
            {filteredPairs.slice(0, 10).map((pair) => (
              <button
                key={pair.id}
                onClick={() => navigate(`/app/trade/${pair.symbol.replace("/", "_")}`)}
                className="w-full flex items-center justify-between p-4 bg-[#1a1f2e] rounded-lg border border-[#2a2f3e] hover:border-blue-500 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-xl">
                    {MARKET_ICONS[pair.baseAsset] || "📊"}
                  </div>
                  <div className="text-left">
                    <div className="font-bold text-white">
                      {pair.baseAsset}/{pair.quoteAsset}
                    </div>
                    <div className="text-xs text-gray-500">Vol {formatVolume(pair.volume24h || 0)}</div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono font-bold text-white">{formatPrice(pair.price)}</div>
                  <div
                    className={cn(
                      "text-xs font-semibold flex items-center gap-1 justify-end",
                      pair.change24h >= 0 ? "text-green-500" : "text-red-500",
                    )}
                  >
                    {pair.change24h >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                    {pair.change24h >= 0 ? "+" : ""}
                    {pair.change24h.toFixed(2)}%
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Markets List (always visible at bottom) */}
      <div className="px-4 py-4 border-t border-[#1a1f2e]">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-gray-400 uppercase tracking-wider">All Markets</h3>
          <button className="text-xs text-blue-500 hover:text-blue-400">View All</button>
        </div>

        <div className="space-y-1">
          {filteredPairs.map((pair) => {
            const isFav = favorites.has(pair.symbol);
            return (
              <button
                key={pair.id}
                onClick={() =>
                  setSelectedPair({
                    symbol: pair.symbol,
                    baseAsset: pair.baseAsset,
                    quoteAsset: pair.quoteAsset,
                    price: pair.price,
                    change24h: pair.change24h,
                    volume24h: pair.volume24h || 0,
                    high24h: pair.price * 1.02,
                    low24h: pair.price * 0.98,
                  })
                }
                className="w-full flex items-center justify-between py-3 px-2 hover:bg-[#1a1f2e] rounded transition-colors"
              >
                <div className="flex items-center gap-3">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFavorite(pair.symbol);
                    }}
                    className="text-gray-600 hover:text-yellow-500 transition-colors"
                  >
                    <Star className={cn("h-4 w-4", isFav && "fill-yellow-500 text-yellow-500")} />
                  </button>
                  <div className="text-left">
                    <div className="text-sm font-semibold text-white">
                      {pair.baseAsset}
                      <span className="text-gray-500 font-normal">/{pair.quoteAsset}</span>
                    </div>
                    <div className="text-xs text-gray-500">Vol {formatVolume(pair.volume24h || 0)}</div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-mono font-bold text-white">{formatPrice(pair.price)}</div>
                  <div
                    className={cn(
                      "text-xs font-semibold px-2 py-0.5 rounded",
                      pair.change24h >= 0 ? "bg-green-500/10 text-green-500" : "bg-red-500/10 text-red-500",
                    )}
                  >
                    {pair.change24h >= 0 ? "+" : ""}
                    {pair.change24h.toFixed(2)}%
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default TradingOverview;
