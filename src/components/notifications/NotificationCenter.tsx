import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { motion, useDragControls } from "framer-motion";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { useNotifications } from "@/hooks/useNotifications";
import { useAdminCheck } from "@/hooks/useAdminCheck";
import { useAuthUser } from "@/hooks/useAuthUser";
import { supabase } from "@/integrations/supabase/client";
import {
  Bell,
  CheckCheck,
  Loader2,
  X,
  Megaphone,
  ShieldCheck,
  TrendingUp,
  ArrowDownToLine,
  ArrowUpFromLine,
  Info,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDistanceToNow } from "date-fns";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useToast } from "@/hooks/use-toast";

interface NotificationCenterProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type FilterType = "all" | "announcement" | "kyc" | "order_fill" | "deposit" | "withdrawal";

const filterTabs: { key: FilterType; label: string }[] = [
  { key: "all", label: "All" },
  { key: "announcement", label: "Announcements" },
  { key: "kyc", label: "KYC" },
  { key: "order_fill", label: "Orders" },
  { key: "deposit", label: "Deposits" },
  { key: "withdrawal", label: "Withdrawals" },
];

const getIcon = (type: string) => {
  switch (type) {
    case "announcement":
      return <Megaphone className="h-4 w-4 text-blue-400" />;
    case "kyc":
      return <ShieldCheck className="h-4 w-4 text-emerald-400" />;
    case "order_fill":
      return <TrendingUp className="h-4 w-4 text-purple-400" />;
    case "deposit":
      return <ArrowDownToLine className="h-4 w-4 text-green-400" />;
    case "withdrawal":
      return <ArrowUpFromLine className="h-4 w-4 text-orange-400" />;
    default:
      return <Info className="h-4 w-4 text-muted-foreground" />;
  }
};

const getAccent = (type: string) => {
  switch (type) {
    case "announcement":
      return "border-l-blue-400";
    case "kyc":
      return "border-l-emerald-400";
    case "order_fill":
      return "border-l-purple-400";
    case "deposit":
      return "border-l-green-400";
    case "withdrawal":
      return "border-l-orange-400";
    default:
      return "border-l-border";
  }
};

const getIconBg = (type: string) => {
  switch (type) {
    case "announcement":
      return "bg-blue-500/10";
    case "kyc":
      return "bg-emerald-500/10";
    case "order_fill":
      return "bg-purple-500/10";
    case "deposit":
      return "bg-green-500/10";
    case "withdrawal":
      return "bg-orange-500/10";
    default:
      return "bg-muted";
  }
};

export const NotificationCenter = ({ open, onOpenChange }: NotificationCenterProps) => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user } = useAuthUser();
  const { isAdmin } = useAdminCheck();
  const { notifications, unreadCount, loading, markAsRead, markAllAsRead, loadNotifications } = useNotifications();
  const [filter, setFilter] = useState<FilterType>("all");
  const dragControls = useDragControls();

  // Load when panel opens or filter changes (hooks stay at top — no crash)
  useEffect(() => {
    if (open) loadNotifications(filter === "all" ? undefined : filter);
  }, [open, filter, loadNotifications]);

  const filteredNotifications = filter === "all" ? notifications : notifications.filter((n) => n.type === filter);

  const handleNotificationClick = useCallback(
    (notification: any) => {
      if (!notification.is_read) markAsRead(notification.id);
      if (notification.link_url) {
        onOpenChange(false);
        navigate(notification.link_url);
      }
    },
    [markAsRead, navigate, onOpenChange],
  );

  // ADMIN-ONLY test notification so the pipeline is verifiable before SQL triggers run.
  // Safe to delete this whole function + its button if you don't want it.
  const sendTestNotification = async () => {
    if (!user?.id) return;
    const { error } = await supabase.from("notifications").insert({
      user_id: user.id,
      type: "announcement",
      title: "Test notification",
      body: "If you can see this, the notification pipeline works end-to-end.",
      link_url: "/app/home",
    });
    if (error) toast({ title: "Test failed", description: error.message, variant: "destructive" });
    else {
      toast({ title: "Test notification sent" });
      loadNotifications(filter === "all" ? undefined : filter);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-md p-0 bg-background flex flex-col">
        {/* Drag handle + header (drag starts here so the list still scrolls) */}
        <motion.div
          drag="y"
          dragControls={dragControls}
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={0.25}
          onDragEnd={(_, info) => {
            if (info.offset.y > 110) onOpenChange(false);
          }}
          className="shrink-0 select-none"
        >
          {/* Grab handle */}
          <div
            className="flex justify-center pt-3 pb-1 cursor-grab active:cursor-grabbing touch-none"
            onPointerDown={(e) => dragControls.start(e)}
          >
            <div className="h-1.5 w-12 rounded-full bg-muted-foreground/30" />
          </div>

          <SheetHeader className="px-5 pb-3 border-b border-border/40">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <SheetTitle className="text-lg leading-tight">Notifications</SheetTitle>
                <SheetDescription className="text-xs mt-0.5">
                  {unreadCount > 0 ? `${unreadCount} unread` : "All caught up"}
                </SheetDescription>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {unreadCount > 0 && (
                  <button
                    onClick={markAllAsRead}
                    className="flex items-center gap-1 h-8 px-2.5 rounded-full text-[11px] font-medium text-muted-foreground hover:bg-muted transition-colors"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    <span className="hidden xs:inline">All read</span>
                  </button>
                )}
                <button
                  onClick={() => onOpenChange(false)}
                  aria-label="Close notifications"
                  className="h-8 w-8 rounded-full flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          </SheetHeader>
        </motion.div>

        {/* Segmented filter bar — one container, soft-fill active, scrolls inside */}
        <div className="shrink-0 px-4 py-3 border-b border-border/40">
          <div className="flex gap-1 overflow-x-auto no-scrollbar rounded-full bg-muted/60 p-1">
            {filterTabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setFilter(tab.key)}
                className={cn(
                  "px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all",
                  filter === tab.key
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <ScrollArea className="flex-1 min-h-0">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-16">
              <Loader2 className="h-7 w-7 animate-spin text-muted-foreground mb-3" />
              <p className="text-sm text-muted-foreground">Loading…</p>
            </div>
          ) : filteredNotifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
              <div className="h-14 w-14 rounded-2xl bg-muted flex items-center justify-center mb-4">
                <Bell className="h-6 w-6 text-muted-foreground/50" />
              </div>
              <p className="text-sm font-medium text-foreground">
                {filter === "all" ? "No notifications yet" : `No ${filter} notifications`}
              </p>
              <p className="text-xs text-muted-foreground mt-1 max-w-[16rem]">
                {filter === "all" ? "You'll be notified when something important happens." : "Try a different filter."}
              </p>
              {/* ADMIN-ONLY — delete freely */}
              {isAdmin && filter === "all" && (
                <Button size="sm" variant="outline" onClick={sendTestNotification} className="mt-4 text-xs">
                  Send test notification
                </Button>
              )}
            </div>
          ) : (
            <div className="py-1">
              {filteredNotifications.map((n) => (
                <button
                  key={n.id}
                  onClick={() => handleNotificationClick(n)}
                  className={cn(
                    "w-full flex gap-3 px-4 py-3 text-left border-l-2 transition-colors",
                    "hover:bg-muted/40 active:bg-muted/60",
                    getAccent(n.type),
                    !n.is_read && "bg-primary/[0.04]",
                  )}
                >
                  <div
                    className={cn("shrink-0 h-9 w-9 rounded-xl flex items-center justify-center", getIconBg(n.type))}
                  >
                    {getIcon(n.type)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className={cn("text-sm leading-snug truncate", !n.is_read && "font-semibold")}>{n.title}</h4>
                      {!n.is_read && <span className="mt-1.5 h-2 w-2 rounded-full bg-primary shrink-0" />}
                    </div>
                    {n.body && <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{n.body}</p>}
                    <p className="text-[11px] text-muted-foreground/60 mt-1">
                      {formatDistanceToNow(new Date(n.created_at), { addSuffix: true })}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </ScrollArea>

        {/* Footer */}
        {notifications.length > 0 && (
          <div className="shrink-0 border-t border-border/40 p-3">
            <button
              onClick={() => {
                onOpenChange(false);
                navigate("/app/profile/notify");
              }}
              className="w-full text-center text-xs font-medium text-primary hover:underline"
            >
              View all notifications →
            </button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
};
