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

export default function AdminLayoutUnified() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, signOut } = useAuthAdmin();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({ Overview: true, Trading: true });

  const toggle = (l: string) => setExpanded((p) => ({ ...p, [l]: !p[l] }));
  const go = (path: string) => {
    navigate(path);
    setSidebarOpen(false);
  };

  const handleSignOut = async () => {
    await signOut();
    navigate("/admin/login");
  };

  // Shared sidebar body (rendered once, reused for desktop + mobile)
  const SidebarBody = (
    <>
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
      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
        {NAV_SECTIONS.map((section) => {
          const isOpen = expanded[section.label];
          return (
            <div key={section.label} className="space-y-1">
              <button
                onClick={() => toggle(section.label)}
                className="flex items-center justify-between w-full px-3 py-2 text-xs font-semibold text-[#848e9c] uppercase tracking-wider hover:text-[#eaecef]"
              >
                <span>{section.label}</span>
                <span className="flex items-center gap-1">
                  <span className="text-[10px]">{section.items.length}</span>
                  {isOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                </span>
              </button>
              {isOpen &&
                section.items.map((item) => {
                  const active = location.pathname === item.path;
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.path}
                      onClick={() => go(item.path)}
                      className={cn(
                        "flex items-center gap-3 w-full px-3 py-2 rounded-lg text-sm transition-all",
                        active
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
          );
        })}
      </nav>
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
          className="flex items-center gap-2 w-full px-3 py-2 rounded-lg text-sm text-[#848e9c] hover:bg-[#1e2329] hover:text-[#eaecef]"
        >
          <LogOut className="h-4 w-4" /> Sign Out
        </button>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen bg-[#0a0e17] text-[#eaecef]">
      {/* Desktop sidebar: in-flow flex column (no fixed, no margin math) */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 flex-col bg-[#0a0e17] border-r border-[#1e2329]">
        {SidebarBody}
      </aside>

      {/* Mobile sidebar: fixed overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 bg-black/60 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 w-64 flex flex-col bg-[#0a0e17] border-r border-[#1e2329] transition-transform duration-300 lg:hidden",
          sidebarOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        {SidebarBody}
      </aside>

      {/* Main column: flex-1 + min-w-0 so inner grids can't blow out width */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile header */}
        <header className="sticky top-0 z-30 lg:hidden bg-[#0a0e17]/95 backdrop-blur-xl border-b border-[#1e2329]">
          <div className="flex items-center justify-between px-4 py-3">
            <button onClick={() => setSidebarOpen(true)} className="p-2 rounded-lg hover:bg-[#1e2329]">
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-lg font-bold">Admin</h1>
            <button className="p-2 rounded-lg hover:bg-[#1e2329]">
              <Search className="h-5 w-5" />
            </button>
          </div>
        </header>

        {/* Desktop header */}
        <header className="hidden lg:flex sticky top-0 z-20 bg-[#0a0e17]/95 backdrop-blur-xl border-b border-[#1e2329]">
          <div className="flex items-center justify-between px-6 py-4 w-full">
            <div>
              <h1 className="text-xl font-bold">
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
              <button className="p-2 rounded-lg hover:bg-[#1e2329]">
                <Search className="h-5 w-5 text-[#848e9c]" />
              </button>
              <button className="relative p-2 rounded-lg hover:bg-[#1e2329]">
                <Bell className="h-5 w-5 text-[#848e9c]" />
                <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-[#f6465d]" />
              </button>
              <div className="h-9 w-9 rounded-full bg-gradient-to-br from-purple-500 to-blue-500 flex items-center justify-center">
                <span className="text-xs font-bold text-white">{user?.email?.[0]?.toUpperCase() || "A"}</span>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
