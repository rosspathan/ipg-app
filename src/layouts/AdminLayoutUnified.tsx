import * as React from "react";
import { useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Users,
  Shield,
  Megaphone,
  Image,
  Bell,
  TrendingUp,
  Coins,
  BarChart3,
  Activity,
  FileText,
  Search,
  AlertTriangle,
  Percent,
  Wallet,
  Settings,
  Menu,
  X,
  ChevronDown,
  ChevronRight,
  LogOut,
  User,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuthAdmin } from "@/hooks/useAuthAdmin";

// ── Navigation structure
const NAV_SECTIONS = [
  {
    label: "Overview",
    items: [
      { icon: LayoutDashboard, label: "Dashboard", path: "/admin" },
      { icon: BarChart3, label: "Analytics", path: "/admin/analytics" },
      { icon: Activity, label: "System Health", path: "/admin/system/health" },
      { icon: Megaphone, label: "Announcements", path: "/admin/announcements" },
      { icon: Image, label: "Carousel", path: "/admin/carousel" },
      { icon: Bell, label: "Ads", path: "/admin/ads" },
    ],
  },
  {
    label: "Trading",
    items: [
      { icon: Coins, label: "Token Management", path: "/admin/tokens" },
      { icon: TrendingUp, label: "Markets", path: "/admin/markets" },
      { icon: Activity, label: "Trading Engine", path: "/admin/trading-engine" },
      { icon: FileText, label: "Trading Orders", path: "/admin/trading-orders" },
      { icon: FileText, label: "Reconciliation", path: "/admin/trading-reconciliation" },
      { icon: Search, label: "Forensic Audit", path: "/admin/trading-forensic" },
      { icon: Percent, label: "Fee Dashboard", path: "/admin/fees" },
      { icon: Wallet, label: "Fee Collections", path: "/admin/fee-collections" },
    ],
  },
  {
    label: "Users",
    items: [
      { icon: Users, label: "User Management", path: "/admin/users" },
      { icon: Shield, label: "KYC Review", path: "/admin/kyc" },
      { icon: User, label: "Verified Users", path: "/admin/kyc/verified" },
    ],
  },
  {
    label: "BSK Management",
    items: [
      { icon: Coins, label: "BSK Overview", path: "/admin/bsk" },
      { icon: Wallet, label: "BSK Ledger", path: "/admin/bsk-ledger" },
      { icon: FileText, label: "BSK Loans", path: "/admin/bsk-loans" },
      { icon: TrendingUp, label: "BSK Transfers", path: "/admin/bsk-send" },
    ],
  },
  {
    label: "Programs",
    items: [
      { icon: LayoutDashboard, label: "Programs", path: "/admin/programs" },
      { icon: BarChart3, label: "Program Analytics", path: "/admin/programs/analytics" },
      { icon: Settings, label: "Control Center", path: "/admin/programs/control-center" },
    ],
  },
  {
    label: "Security",
    items: [
      { icon: Shield, label: "Security Events", path: "/admin/security-events" },
      { icon: AlertTriangle, label: "Withdrawal Reviews", path: "/admin/withdrawal-reviews" },
      { icon: FileText, label: "Audit Logs", path: "/admin/audit-logs" },
    ],
  },
];

const SIDEBAR_WIDTH = "w-64"; // 256px

export default function AdminLayoutUnified() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, signOut } = useAuthAdmin();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    Overview: true,
    Trading: true,
  });

  const toggleSection = (label: string) => {
    setExpandedSections((prev) => ({ ...prev, [label]: !prev[label] }));
  };

  const handleSignOut = async () => {
    await signOut();
    navigate("/admin/login");
  };

  return (
    <div className="min-h-screen bg-[#0a0e17] text-[#eaecef]">
      {/* ── Mobile Header ── */}
      <header className="sticky top-0 z-30 lg:hidden bg-[#0a0e17]/95 backdrop-blur-xl border-b border-[#1e2329]">
        <div className="flex items-center justify-between px-4 py-3">
          <button onClick={() => setSidebarOpen(true)} className="p-2 rounded-lg hover:bg-[#1e2329] transition-colors">
            <Menu className="h-5 w-5 text-[#eaecef]" />
          </button>
          <h1 className="text-lg font-bold">Admin</h1>
          <button className="p-2 rounded-lg hover:bg-[#1e2329] transition-colors">
            <Search className="h-5 w-5 text-[#eaecef]" />
          </button>
        </div>
      </header>

      {/* ── Sidebar Overlay (Mobile) ── */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* ── Sidebar (Fixed on all screens) ── */}
      <aside
        className={cn(
          "fixed top-0 left-0 z-50 h-full bg-[#0a0e17] border-r border-[#1e2329] transition-transform duration-300",
          SIDEBAR_WIDTH,
          "lg:translate-x-0", // Always visible on desktop
          sidebarOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        {/* Sidebar Header */}
        <div className="flex items-center justify-between px-4 py-4 border-b border-[#1e2329]">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-purple-500 to-blue-500 flex items-center justify-center">
              <span className="text-xs font-bold text-white">IPG</span>
            </div>
            <span className="text-sm font-bold text-[#eaecef]">Admin Console</span>
          </div>
          <button onClick={() => setSidebarOpen(false)} className="lg:hidden p-1 rounded hover:bg-[#1e2329]">
            <X className="h-4 w-4 text-[#848e9c]" />
          </button>
        </div>

        {/* Search */}
        <div className="px-4 py-3 border-b border-[#1e2329]">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#848e9c]" />
            <input
              type="text"
              placeholder="Search pages..."
              className="w-full h-9 pl-9 pr-3 bg-[#1e2329] border border-[#2a2e35] rounded-lg text-sm text-[#eaecef] placeholder:text-[#848e9c] focus:outline-none focus:border-[#f0b90b]"
            />
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1" style={{ maxHeight: "calc(100vh - 200px)" }}>
          {NAV_SECTIONS.map((section) => {
            const isExpanded = expandedSections[section.label];
            return (
              <div key={section.label} className="space-y-1">
                <button
                  onClick={() => toggleSection(section.label)}
                  className="flex items-center justify-between w-full px-3 py-2 text-xs font-semibold text-[#848e9c] uppercase tracking-wider hover:text-[#eaecef] transition-colors"
                >
                  <span>{section.label}</span>
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-[#848e9c]">{section.items.length}</span>
                    {isExpanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                  </div>
                </button>

                {isExpanded && (
                  <div className="space-y-0.5">
                    {section.items.map((item) => {
                      const isActive = location.pathname === item.path;
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.path}
                          onClick={() => {
                            navigate(item.path);
                            setSidebarOpen(false);
                          }}
                          className={cn(
                            "flex items-center gap-3 w-full px-3 py-2 rounded-lg text-sm transition-all",
                            isActive
                              ? "bg-[#f0b90b]/10 text-[#f0b90b] border border-[#f0b90b]/20"
                              : "text-[#848e9c] hover:bg-[#1e2329] hover:text-[#eaecef]",
                          )}
                        >
                          <Icon className="h-4 w-4 flex-shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* User Profile */}
        <div className="border-t border-[#1e2329] p-4">
          <div className="flex items-center gap-3 mb-3">
            <div className="h-9 w-9 rounded-full bg-gradient-to-br from-purple-500 to-blue-500 flex items-center justify-center">
              <span className="text-xs font-bold text-white">{user?.email?.[0]?.toUpperCase() || "A"}</span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-[#eaecef] truncate">Admin</p>
              <p className="text-xs text-[#848e9c] truncate">{user?.email || "admin@ipg.com"}</p>
            </div>
          </div>
          <button
            onClick={handleSignOut}
            className="flex items-center gap-2 w-full px-3 py-2 rounded-lg text-sm text-[#848e9c] hover:bg-[#1e2329] hover:text-[#eaecef] transition-colors"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* ── Main Content (Pushed right on desktop) ── */}
      <div className={cn("min-h-screen", "lg:ml-64")}>
        {/* Desktop Header */}
        <header className="hidden lg:flex sticky top-0 z-20 bg-[#0a0e17]/95 backdrop-blur-xl border-b border-[#1e2329]">
          <div className="flex items-center justify-between px-6 py-4 flex-1">
            <div>
              <h1 className="text-xl font-bold text-[#eaecef]">
                {NAV_SECTIONS.flatMap((s) => s.items).find((i) => i.path === location.pathname)?.label || "Dashboard"}
              </h1>
              <p className="text-xs text-[#848e9c] mt-0.5">
                {new Date().toLocaleDateString("en-US", {
                  weekday: "long",
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                })}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button className="p-2 rounded-lg hover:bg-[#1e2329] transition-colors">
                <Search className="h-5 w-5 text-[#848e9c]" />
              </button>
              <button className="relative p-2 rounded-lg hover:bg-[#1e2329] transition-colors">
                <Bell className="h-5 w-5 text-[#848e9c]" />
                <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-[#f6465d]" />
              </button>
              <div className="h-9 w-9 rounded-full bg-gradient-to-br from-purple-500 to-blue-500 flex items-center justify-center">
                <span className="text-xs font-bold text-white">{user?.email?.[0]?.toUpperCase() || "A"}</span>
              </div>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
