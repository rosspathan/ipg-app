import { useNavigate } from "react-router-dom";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { useNotifications } from "@/hooks/useNotifications";
import {
  Bell,
  CheckCheck,
  Loader2,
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
import { useState } from "react";

interface NotificationCenterProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type FilterType = "all" | "announcement" | "kyc" | "order_fill" | "deposit" | "withdrawal";

const getNotificationIcon = (type: string) => {
  switch (type) {
    case "announcement":
      return <Megaphone className="h-5 w-5 text-blue-400" />;
    case "kyc":
      return <ShieldCheck className="h-5 w-5 text-emerald-400" />;
    case "order_fill":
      return <TrendingUp className="h-5 w-5 text-purple-400" />;
    case "deposit":
      return <ArrowDownToLine className="h-5 w-5 text-green-400" />;
    case "withdrawal":
      return <ArrowUpFromLine className="h-5 w-5 text-orange-400" />;
    default:
      return <Info className="h-5 w-5 text-muted-foreground" />;
  }
};

const filterTabs: { key: FilterType; label: string }[] = [
  { key: "all", label: "All" },
  { key: "announcement", label: "Announcements" },
  { key: "kyc", label: "KYC" },
  { key: "order_fill", label: "Orders" },
  { key: "deposit", label: "Deposits" },
  { key: "withdrawal", label: "Withdrawals" },
];

export const NotificationCenter = ({ open, onOpenChange }: NotificationCenterProps) => {
  const navigate = useNavigate();
  const { notifications, unreadCount, loading, markAsRead, markAllAsRead, loadNotifications } = useNotifications();
  const [filter, setFilter] = useState<FilterType>("all");

  // Load notifications when panel opens
  useState(() => {
    if (open) loadNotifications(filter === "all" ? undefined : filter);
  });

  const filteredNotifications = filter === "all" ? notifications : notifications.filter((n) => n.type === filter);

  const handleNotificationClick = (notification: any) => {
    // Mark as read
    if (!notification.is_read) {
      markAsRead(notification.id);
    }
    // Navigate if link exists
    if (notification.link_url) {
      onOpenChange(false); // Close panel
      navigate(notification.link_url);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-md p-0 bg-background">
        <SheetHeader className="px-6 py-4 border-b border-border/40">
          <div className="flex items-center justify-between">
            <div>
              <SheetTitle className="text-xl">Notifications</SheetTitle>
              <SheetDescription>
                {unreadCount > 0 ? `${unreadCount} unread notification${unreadCount > 1 ? "s" : ""}` : "All caught up!"}
              </SheetDescription>
            </div>
            {unreadCount > 0 && (
              <Button variant="ghost" size="sm" onClick={markAllAsRead} className="text-xs">
                <CheckCheck className="h-4 w-4 mr-1" />
                Mark all read
              </Button>
            )}
          </div>
        </SheetHeader>

        {/* Filter tabs */}
        <div className="px-6 py-3 border-b border-border/40 overflow-x-auto">
          <div className="flex gap-2">
            {filterTabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => {
                  setFilter(tab.key);
                  loadNotifications(tab.key === "all" ? undefined : tab.key);
                }}
                className={cn(
                  "px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors",
                  filter === tab.key
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:bg-muted/80",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <ScrollArea className="h-[calc(100vh-180px)]">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground mb-3" />
              <p className="text-sm text-muted-foreground">Loading notifications...</p>
            </div>
          ) : filteredNotifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 px-6 text-center">
              <Bell className="h-12 w-12 text-muted-foreground/30 mb-4" />
              <p className="text-sm text-muted-foreground">
                {filter === "all" ? "No notifications yet" : `No ${filter} notifications`}
              </p>
              <p className="text-xs text-muted-foreground/60 mt-1">
                {filter === "all" ? "We'll notify you when something important happens" : "Try a different filter"}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border/40">
              {filteredNotifications.map((notification) => (
                <button
                  key={notification.id}
                  onClick={() => handleNotificationClick(notification)}
                  className={cn(
                    "w-full p-4 text-left transition-all duration-200 hover:bg-muted/30 active:bg-muted/50",
                    !notification.is_read && "bg-primary/5",
                  )}
                >
                  <div className="flex gap-3">
                    <div className="shrink-0 pt-0.5">{getNotificationIcon(notification.type)}</div>
                    <div className="flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className={cn("text-sm leading-tight", !notification.is_read && "font-semibold")}>
                          {notification.title}
                        </h4>
                        {!notification.is_read && <div className="w-2 h-2 rounded-full bg-primary shrink-0 mt-1" />}
                      </div>
                      <p className="text-xs text-muted-foreground line-clamp-2">{notification.body}</p>
                      <p className="text-xs text-muted-foreground/60">
                        {formatDistanceToNow(new Date(notification.created_at), { addSuffix: true })}
                      </p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
};
