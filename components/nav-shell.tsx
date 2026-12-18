"use client";

import { useState } from "react";
import { toast } from "sonner";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Download,
  Film,
  LayoutDashboard,
  LibraryBig,
  LogOut,
  Menu,
  Info,
  X,
  Users,
  Award,
  ListChecks,
  Rss,
  FileCheck,
  FilePlus,
  Pencil,
  ShieldCheck,
  Flag,
  BarChart3,
  Megaphone,
  ShieldQuestion,
  CalendarDays,
  Bookmark,
  Tags,
  ChevronDown,
  MoreHorizontal,
  TrendingUp,
  Eye,
  Layers,
  LifeBuoy,
  MessageSquareText,
  Inbox,
  ScanLine,
  ScanBarcode,
  ToggleRight,
  CalendarClock,
  PieChart,
  Search,
  ClipboardCheck,
  SquarePen,
  ScrollText,
  Sparkles,
  Activity,
  Bell,
  Clapperboard,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/locale-provider";
import { signOut } from "@/actions/auth";
import { clearSnapshot } from "@/lib/shop-offline";
import type { Profile } from "@/types/database";
import { Logo } from "@/components/brand/logo";
import { Avatar } from "@/components/avatar";
import { FeedbackDialog } from "@/components/feedback-dialog";
import { GlobalSearch } from "@/components/global-search";
import { ReelAssistant } from "@/components/help/reel-assistant";
import { InstallAppDialog } from "@/components/install-app-dialog";
import { useInstallApp } from "@/lib/install-prompt";
import { useLocalFlag } from "@/lib/use-local-flag";

const REEL_HIDDEN_KEY = "fv_reel_hidden";

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function CountBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="ml-auto min-w-5 rounded-full bg-primary px-1.5 text-center text-[11px] font-semibold leading-5 text-primary-foreground tabular-nums">
      {count > 99 ? "99+" : count}
    </span>
  );
}

function NavLink({
  href,
  icon: Icon,
  label,
  onNavigate,
  count = 0,
}: {
  href: string;
  icon: typeof Film;
  label: string;
  onNavigate: () => void;
  count?: number;
}) {
  const pathname = usePathname();
  const active = isActive(pathname, href);
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
        active ? "bg-elevated text-foreground" : "text-muted-foreground hover:bg-elevated/60 hover:text-foreground",
      )}
    >
      {/* Amber "projector beam" marker on the active item. */}
      <span
        aria-hidden
        className={cn(
          "absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-full bg-primary transition-opacity",
          active ? "opacity-100" : "opacity-0",
        )}
      />
      <Icon className={cn("h-4 w-4", active ? "text-primary" : "text-muted-foreground group-hover:text-foreground")} />
      {label}
      <CountBadge count={count} />
    </Link>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="px-3 pb-1 pt-5 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/70">{children}</p>;
}

/** Mobile bottom tab — the four most-used destinations plus "Meer". */
function TabLink({ href, icon: Icon, label }: { href: string; icon: typeof Film; label: string }) {
  const pathname = usePathname();
  const active = isActive(pathname, href);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex flex-1 flex-col items-center gap-1 py-2 text-[11px] font-medium transition-colors",
        active ? "text-primary" : "text-muted-foreground",
      )}
    >
      <Icon className="h-5 w-5" />
      {label}
    </Link>
  );
}

export function NavShell({
  profile,
  beginner = false,
  feedbackNewCount = 0,
  unreadNotifications = 0,
  children,
}: {
  profile: Profile | null;
  beginner?: boolean;
  /** New feedback items, shown on the admin menu (admins only, else 0). */
  feedbackNewCount?: number;
  /** Unread notifications (e.g. a barcode you submitted was approved). */
  unreadNotifications?: number;
  children: React.ReactNode;
}) {
  const { t } = useT();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(() => pathname.startsWith("/admin"));
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const { platform: installPlatform } = useInstallApp();
  const [searchOpen, setSearchOpen] = useState(false);
  const [reelOpen, setReelOpen] = useState(false);
  const [reelHidden, setReelHidden] = useLocalFlag(REEL_HIDDEN_KEY);
  const close = () => setOpen(false);

  function setReelVisibility(hidden: boolean) {
    setReelHidden(hidden);
    if (hidden) toast(t("reel_hidden_toast"));
  }

  const sidebar = (
    <nav className="flex h-full w-64 flex-col gap-0.5 overflow-y-auto border-r border-border bg-card/80 p-3 backdrop-blur">
      <div className="flex items-center justify-between px-2 pb-4 pt-1">
        <Link href="/dashboard" onClick={close} aria-label={t("app_name")}>
          <Logo markClassName="size-7" />
        </Link>
        <button className="rounded-full p-1 text-muted-foreground hover:bg-elevated md:hidden" onClick={close} aria-label={t("action_cancel")}>
          <X className="h-5 w-5" />
        </button>
      </div>

      <button
        type="button"
        onClick={() => {
          close();
          setSearchOpen(true);
        }}
        className="mb-2 flex items-center gap-3 rounded-lg border border-border bg-background/60 px-3 py-2 text-left text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <Search className="h-4 w-4" />
        <span className="flex-1">{t("search_title")}</span>
        <kbd className="rounded border border-border px-1.5 text-[10px] font-medium">/</kbd>
      </button>
      <NavLink href="/dashboard" icon={LayoutDashboard} label={t("dashboard_title")} onNavigate={close} />

      <SectionLabel>{t("nav_section_collection")}</SectionLabel>
      <NavLink href="/collections" icon={LibraryBig} label={t("collections_label")} onNavigate={close} />
      <NavLink href="/vanavond" icon={Clapperboard} label={t("nav_tonight")} onNavigate={close} />
      <NavLink href="/scannen" icon={ScanBarcode} label={t("nav_scan")} onNavigate={close} />
      <NavLink href="/wishlist" icon={Bookmark} label={t("nav_wishlist")} onNavigate={close} />
      <details open={!beginner || !["/dashboard", "/collections", "/scannen", "/wishlist"].some((p) => isActive(pathname, p))}>
      <summary className="cursor-pointer px-3 py-3 text-sm font-medium text-muted-foreground hover:text-foreground">{t("nav_discover_more")}</summary>
      <NavLink href="/watched" icon={Eye} label={t("nav_watched")} onNavigate={close} />
      <NavLink href="/statistieken" icon={PieChart} label={t("stats_title")} onNavigate={close} />

      <SectionLabel>{t("nav_section_discover")}</SectionLabel>
      <NavLink href="/films" icon={Film} label={t("nav_films_series")} onNavigate={close} />
      <NavLink href="/reeksen" icon={Layers} label={t("franchise_nav")} onNavigate={close} />
      <NavLink href="/upgrades" icon={Sparkles} label={t("upgrades_nav")} onNavigate={close} />
      <NavLink href="/releases" icon={CalendarClock} label={t("releases_title")} onNavigate={close} />
      <NavLink href="/lists" icon={ListChecks} label={t("nav_lists")} onNavigate={close} />
      <NavLink href="/recap" icon={CalendarDays} label={t("nav_yearly_recap")} onNavigate={close} />

      <SectionLabel>{t("nav_section_social")}</SectionLabel>
      <NavLink href="/feed" icon={Rss} label={t("nav_feed")} onNavigate={close} />
      <NavLink href="/friends" icon={Users} label={t("nav_friends")} onNavigate={close} />
      <NavLink href="/badges" icon={Award} label={t("nav_badges")} onNavigate={close} />
      <NavLink href="/meldingen" icon={Bell} label={t("notifications_title")} onNavigate={close} count={unreadNotifications} />

      </details>

      {profile?.is_admin && (
        <>
          <button
            type="button"
            onClick={() => setAdminOpen((v) => !v)}
            aria-expanded={adminOpen}
            className="flex items-center justify-between px-3 pb-1 pt-5 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/70 hover:text-foreground"
          >
            {t("nav_section_admin")}
            <span className="flex items-center gap-2">
              {!adminOpen && <CountBadge count={feedbackNewCount} />}
              <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", adminOpen && "rotate-180")} />
            </span>
          </button>
          {adminOpen && (
            <>
              <NavLink href="/admin/status" icon={Activity} label={t("admin_status_label")} onNavigate={close} />
              <NavLink href="/admin/pending-barcodes" icon={FileCheck} label={t("pending_approvals_label")} onNavigate={close} />
              <NavLink href="/admin/metadata-suggestions" icon={SquarePen} label={t("admin_metadata_suggestions_label")} onNavigate={close} />
              <NavLink href="/admin/add-film" icon={FilePlus} label={t("admin_add_film_label")} onNavigate={close} />
              <NavLink href="/admin/scan-shelf" icon={ScanLine} label={t("admin_shelf_scan_label")} onNavigate={close} />
              <NavLink href="/admin/manage-films" icon={Pencil} label={t("admin_manage_films_label")} onNavigate={close} />
              <NavLink href="/admin/quality" icon={ClipboardCheck} label={t("admin_quality_label")} onNavigate={close} />
              <NavLink href="/admin/manage-types" icon={Tags} label={t("admin_manage_types_label")} onNavigate={close} />
              <NavLink href="/admin/users" icon={ShieldCheck} label={t("admin_users_label")} onNavigate={close} />
              <NavLink href="/admin/reports" icon={Flag} label={t("moderation_title")} onNavigate={close} />
              <NavLink href="/admin/feedback" icon={Inbox} label={t("admin_feedback_title")} onNavigate={close} count={feedbackNewCount} />
              <NavLink href="/admin/features" icon={ToggleRight} label={t("features_title")} onNavigate={close} />
              <NavLink href="/admin/log" icon={ScrollText} label={t("admin_log_label")} onNavigate={close} />
              <NavLink href="/admin/stats" icon={BarChart3} label={t("admin_stats_label")} onNavigate={close} />
              <NavLink href="/admin/growth" icon={TrendingUp} label={t("admin_growth_label")} onNavigate={close} />
              <NavLink href="/admin/announcement" icon={Megaphone} label={t("admin_announcement_label")} onNavigate={close} />
            </>
          )}
        </>
      )}

      <div className="mt-auto flex flex-col gap-0.5 border-t border-border pt-3">
        {profile && (
          <Link
            href="/profile"
            onClick={close}
            className="mb-1 flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-elevated/60"
          >
            <Avatar src={profile.avatar_url} name={profile.name} className="size-8" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{profile.name ?? profile.email}</span>
              {profile.name && profile.email && <span className="block truncate text-xs text-muted-foreground">{profile.email}</span>}
            </span>
          </Link>
        )}
        <button
          type="button"
          onClick={() => {
            close();
            setFeedbackOpen(true);
          }}
          className="flex items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium text-muted-foreground transition-colors hover:bg-elevated/60 hover:text-foreground"
        >
          <MessageSquareText className="h-4 w-4" />
          {t("feedback_nav")}
        </button>
        <button
          type="button"
          onClick={() => {
            close();
            if (reelHidden) setReelVisibility(false);
            setReelOpen(true);
          }}
          className="flex items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium text-muted-foreground transition-colors hover:bg-elevated/60 hover:text-foreground"
        >
          <LifeBuoy className="h-4 w-4" />
          {t("reel_nav")}
        </button>
        {installPlatform !== "installed" && (
          <button
            type="button"
            onClick={() => {
              close();
              setInstallOpen(true);
            }}
            className="flex items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium text-muted-foreground transition-colors hover:bg-elevated/60 hover:text-foreground"
          >
            <Download className="h-4 w-4" />
            {t("install_menu")}
          </button>
        )}
        <NavLink href="/my-feedback" icon={Inbox} label={t("feedback_my_nav")} onNavigate={close} />
        <NavLink href="/privacy" icon={ShieldQuestion} label={t("privacy_policy_link")} onNavigate={close} />
        <NavLink href="/about" icon={Info} label={t("nav_about")} onNavigate={close} />
        <button
          onClick={() => {
            close();
            clearSnapshot();
            signOut().then(() => {
              router.replace("/login");
              router.refresh();
            });
          }}
          className="flex items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium text-muted-foreground transition-colors hover:bg-elevated/60 hover:text-foreground"
        >
          <LogOut className="h-4 w-4" />
          {t("nav_logout")}
        </button>
      </div>
    </nav>
  );

  return (
    <div className="flex min-h-screen">
      <FeedbackDialog open={feedbackOpen} onOpenChange={setFeedbackOpen} />
      <InstallAppDialog open={installOpen} onOpenChange={setInstallOpen} />
      {profile && <GlobalSearch open={searchOpen} onOpenChange={setSearchOpen} />}
      {profile && (
        <div className="print:hidden">
        <ReelAssistant open={reelOpen} onOpenChange={setReelOpen} hidden={reelHidden} onHide={() => setReelVisibility(true)} />
        </div>
      )}
      <div className="sticky top-0 hidden h-screen md:block print:hidden">{sidebar}</div>

      {open && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm animate-in fade-in-0" onClick={close} />
          <div className="absolute inset-y-0 left-0 bg-card animate-in slide-in-from-left duration-200">{sidebar}</div>
        </div>
      )}

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b print:hidden border-border/60 bg-background/75 px-4 py-3 backdrop-blur-md md:hidden">
          <button
            onClick={() => setOpen(true)}
            aria-label={t("nav_menu_description")}
            className="-ml-1 rounded-full p-1 text-muted-foreground hover:bg-elevated hover:text-foreground"
          >
            <Menu className="h-5 w-5" />
          </button>
          <Link href="/dashboard" aria-label={t("app_name")}>
            <Logo markClassName="size-6" className="[&>span:last-child]:text-lg" />
          </Link>
          {profile && (
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="ml-auto rounded-full p-1.5 text-muted-foreground hover:bg-elevated hover:text-foreground"
              aria-label={t("search_title")}
            >
              <Search className="size-5" />
            </button>
          )}
          {profile && (
            <Link
              href="/meldingen"
              className="relative rounded-full p-1.5 text-muted-foreground hover:bg-elevated hover:text-foreground"
              aria-label={unreadNotifications > 0 ? t("notifications_unread", unreadNotifications) : t("notifications_title")}
            >
              <Bell className="size-5" />
              {unreadNotifications > 0 && (
                <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] font-semibold leading-4 text-primary-foreground tabular-nums">
                  {unreadNotifications > 9 ? "9+" : unreadNotifications}
                </span>
              )}
            </Link>
          )}
          {profile && (
            <Link href="/profile" aria-label={t("profile_title")}>
              <Avatar src={profile.avatar_url} name={profile.name} className="size-8" />
            </Link>
          )}
        </header>

        <main className="flex-1 p-4 pb-24 md:p-8 print:p-0">{children}</main>

        <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t print:hidden border-border/60 bg-background/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden">
          <TabLink href="/dashboard" icon={LayoutDashboard} label={t("nav_home")} />
          <TabLink href="/collections" icon={LibraryBig} label={t("collections_label")} />
          <TabLink href="/scannen" icon={ScanBarcode} label={t("nav_scan")} />
          <TabLink href="/wishlist" icon={Bookmark} label={t("nav_wishlist")} />
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="flex flex-1 flex-col items-center gap-1 py-2 text-[11px] font-medium text-muted-foreground"
          >
            <MoreHorizontal className="h-5 w-5" />
            {t("nav_more")}
          </button>
        </nav>
      </div>
    </div>
  );
}
