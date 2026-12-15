import { useState, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PartyPopper, Calendar, UserPlus, Sparkles, Check, ThumbsUp, MessageSquare, Smile } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { formatLocalYmd } from "@/lib/leave-utils";

const WISH_EMOJIS = ["🎉", "🎂", "✨", "👏", "💐", "🥳", "❤️"];

function formatWishTime(isoStr?: string): string {
  if (!isoStr) return "Just now";
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return "Just now";
  const now = new Date();
  const isToday =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const timePart = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).toLowerCase();
  if (isToday) return `Today at ${timePart}`;
  const datePart = d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
  return `${datePart} at ${timePart}`;
}

type CelebrationPeriod = "today" | "tomorrow" | "week";
type CelebrationKind = "birthday" | "anniversary" | "joinee";

interface CelebrationItem {
  employee: any;
  kind: CelebrationKind;
  displayDate: string;
  isToday: boolean;
  years?: number;
  defaultWish: string;
}

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatDayMonth(dateStr: string): string {
  const parts = dateStr.split("-").map(Number);
  if (parts.length < 3) return dateStr;
  return `${parts[2]} ${MONTHS_SHORT[(parts[1] || 1) - 1] || ""}`;
}

function getTargetWindowDates(period: CelebrationPeriod): { dates: Set<string>; todayYmd: string; tomorrowYmd: string } {
  const now = new Date();
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayYmd = formatLocalYmd(base);
  const tom = new Date(base);
  tom.setDate(tom.getDate() + 1);
  const tomorrowYmd = formatLocalYmd(tom);

  const dates = new Set<string>();
  if (period === "today") {
    dates.add(todayYmd);
  } else if (period === "tomorrow") {
    dates.add(tomorrowYmd);
  } else {
    for (let i = 0; i < 7; i++) {
      const d = new Date(base);
      d.setDate(d.getDate() + i);
      dates.add(formatLocalYmd(d));
    }
  }
  return { dates, todayYmd, tomorrowYmd };
}

function PeriodTabs({
  value,
  onChange,
}: {
  value: CelebrationPeriod;
  onChange: (v: CelebrationPeriod) => void;
}) {
  const tabs: { id: CelebrationPeriod; label: string }[] = [
    { id: "today", label: "Today" },
    { id: "tomorrow", label: "Tomorrow" },
    { id: "week", label: "This Week" },
  ];
  return (
    <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 p-0.5 text-xs">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onChange(t.id)}
          className={cn(
            "px-3 py-1 rounded-md font-semibold transition-all",
            value === t.id
              ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm"
              : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

interface CelebrationSectionProps {
  title: string;
  icon: any;
  iconColorClass: string;
  items: CelebrationItem[];
  period: CelebrationPeriod;
  onPeriodChange: (v: CelebrationPeriod) => void;
  wishedMap: Record<string, string>;
  onOpenWish: (item: CelebrationItem) => void;
  onWishAll?: (items: CelebrationItem[]) => void;
  isSendingAll?: boolean;
  emptyText: string;
}

function CelebrationSection({
  title,
  icon: Icon,
  iconColorClass,
  items,
  period,
  onPeriodChange,
  wishedMap,
  onOpenWish,
  onWishAll,
  isSendingAll,
  emptyText,
}: CelebrationSectionProps) {
  const unwishedItems = items.filter((i) => !wishedMap[`${i.kind}-${i.employee.id}`]);

  return (
    <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-4 shadow-sm space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Icon className={cn("size-4 shrink-0", iconColorClass)} />
          <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">{title}</h3>
          {items.length > 0 && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              {items.length}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {items.length >= 2 && unwishedItems.length > 0 && onWishAll && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSendingAll}
              onClick={() => onWishAll(unwishedItems)}
              className="h-7 px-2.5 text-[11px] font-bold gap-1 rounded-lg border-indigo-200 text-indigo-600 hover:bg-indigo-50"
            >
              <Sparkles className="size-3" /> Wish All ({unwishedItems.length})
            </Button>
          )}
          <PeriodTabs value={period} onChange={onPeriodChange} />
        </div>
      </div>

      {items.length === 0 ? (
        <div className="py-4 text-center text-xs text-muted-foreground italic border border-dashed rounded-xl bg-slate-50/40 dark:bg-slate-950/30">
          {emptyText}
        </div>
      ) : (
        <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1.5 pt-0.5 custom-scrollbar">
          {items.map((item) => {
            const emp = item.employee;
            const wishKey = `${item.kind}-${emp.id}`;
            const sentWish = wishedMap[wishKey];
            const previewMsg = sentWish || item.defaultWish;

            return (
              <div
                key={wishKey}
                onClick={() => onOpenWish(item)}
                className={cn(
                  "group relative shrink-0 w-[126px] rounded-xl border p-3 flex flex-col items-center text-center cursor-pointer transition-all bg-white dark:bg-slate-950",
                  item.isToday
                    ? "border-rose-200 dark:border-rose-900/60 hover:border-rose-400 hover:shadow-md"
                    : "border-slate-200/80 dark:border-slate-800 hover:border-indigo-300 hover:shadow-md"
                )}
              >
                {/* Avatar */}
                {emp.photo_url ? (
                  <img
                    src={emp.photo_url}
                    alt={emp.full_name}
                    className="size-12 rounded-full object-cover border border-slate-200 dark:border-slate-700 shadow-sm"
                  />
                ) : (
                  <div className="size-12 rounded-full bg-gradient-to-br from-indigo-100 to-violet-100 dark:from-indigo-950 dark:to-violet-950 text-indigo-700 dark:text-indigo-300 flex items-center justify-center font-black text-base border border-indigo-200/60 dark:border-indigo-800">
                    {emp.full_name?.trim()?.charAt(0)?.toUpperCase() || "?"}
                  </div>
                )}

                {/* Name */}
                <p
                  className="mt-2.5 text-xs font-bold text-slate-800 dark:text-slate-100 w-full truncate"
                  title={emp.full_name}
                >
                  {emp.full_name}
                </p>

                {/* Date Pill */}
                <span
                  className={cn(
                    "mt-1.5 inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold",
                    item.isToday
                      ? "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                      : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                  )}
                >
                  {item.displayDate}
                </span>

                {/* Tenure / Dept subtitle */}
                {item.kind === "anniversary" && typeof item.years === "number" ? (
                  <p className="mt-1 text-[11px] font-medium text-slate-400">
                    {item.years} Year{item.years !== 1 ? "s" : ""}
                  </p>
                ) : item.kind === "joinee" && emp.department ? (
                  <p className="mt-1 text-[10px] font-medium text-slate-400 w-full truncate" title={emp.department}>
                    {emp.department}
                  </p>
                ) : null}

                {/* Mobile PWA visible Wish tap button (no hover required) */}
                <Button
                  type="button"
                  size="sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenWish(item);
                  }}
                  className={cn(
                    "md:hidden mt-2 w-full h-6 px-2 text-[10px] font-bold rounded-lg gap-1",
                    sentWish
                      ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                      : "bg-indigo-600 hover:bg-indigo-700 text-white"
                  )}
                >
                  {sentWish ? (
                    <>
                      <Check className="size-2.5" /> Wished
                    </>
                  ) : (
                    <>
                      <Sparkles className="size-2.5" /> Wish
                    </>
                  )}
                </Button>

                {/* Desktop Hover Overlay: Wish Button + Wish Message Preview */}
                <div className="hidden md:flex pointer-events-none group-hover:pointer-events-auto opacity-0 group-hover:opacity-100 transition-opacity duration-200 absolute inset-0 rounded-xl bg-slate-900/92 dark:bg-slate-950/95 text-white p-2.5 flex-col justify-between items-center z-20 shadow-lg">
                  <p className="text-[10px] leading-snug text-slate-100 line-clamp-3 font-medium">
                    {previewMsg}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenWish(item);
                    }}
                    className={cn(
                      "w-full h-7 text-[11px] font-bold rounded-lg gap-1",
                      sentWish
                        ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                        : "bg-indigo-600 hover:bg-indigo-500 text-white"
                    )}
                  >
                    {sentWish ? (
                      <>
                        <Check className="size-3" /> Wished
                      </>
                    ) : (
                      <>
                        <Sparkles className="size-3" /> Wish
                      </>
                    )}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function DashboardCelebrations({
  employees,
  senderName,
  myEmployee,
}: {
  employees: any[];
  senderName: string;
  myEmployee?: any;
}) {
  const qc = useQueryClient();
  const [bdayPeriod, setBdayPeriod] = useState<CelebrationPeriod>("week");
  const [annivPeriod, setAnnivPeriod] = useState<CelebrationPeriod>("week");
  const [joineePeriod, setJoineePeriod] = useState<CelebrationPeriod>("week");

  const [wishTarget, setWishTarget] = useState<CelebrationItem | null>(null);
  const [wishMessage, setWishMessage] = useState("");
  const [isSendingWish, setIsSendingWish] = useState(false);
  const [wishedMap, setWishedMap] = useState<Record<string, string>>({});
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [likedWishIds, setLikedWishIds] = useState<Set<string>>(new Set());
  const [activeCommentWishId, setActiveCommentWishId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState("");
  const [commentsByWishId, setCommentsByWishId] = useState<
    Record<string, { id: string; author: string; text: string; time: string }[]>
  >({});

  const receiverEmpId = wishTarget?.employee?.id;
  const { data: receivedWishes = [], isLoading: isLoadingWishes } = useQuery({
    queryKey: ["celebration-wishes", receiverEmpId],
    enabled: !!receiverEmpId,
    queryFn: async () => {
      const { data, error } = await (supabase.from("birthday_wishes" as any) as any)
        .select("*, sender:employees!birthday_wishes_sender_employee_id_fkey(id, full_name, photo_url, department, designation)")
        .eq("receiver_employee_id", receiverEmpId)
        .order("created_at", { ascending: false });
      if (error) {
        console.error("Failed to load wishes:", error);
        return [];
      }
      return (data as any[]) || [];
    },
  });

  const activeEmployees = useMemo(
    () => (employees || []).filter((e: any) => (e.status || "").toLowerCase() === "active"),
    [employees]
  );

  // 1. Birthdays
  const birthdayItems = useMemo(() => {
    const { dates, todayYmd } = getTargetWindowDates(bdayPeriod);
    const mdLookup: Record<string, string> = {};
    dates.forEach((ymd) => {
      mdLookup[ymd.slice(5, 10)] = ymd;
    });

    const list: CelebrationItem[] = [];
    activeEmployees.forEach((emp: any) => {
      const dobRaw = emp.manual_birthday_date || emp.date_of_birth;
      if (!dobRaw) return;
      const dobStr = String(dobRaw).slice(0, 10);
      const md = dobStr.slice(5, 10);
      const matchedYmd = mdLookup[md];
      if (!matchedYmd) return;
      list.push({
        employee: emp,
        kind: "birthday",
        displayDate: formatDayMonth(matchedYmd),
        isToday: matchedYmd === todayYmd,
        defaultWish: `Happy Birthday, ${emp.full_name}! 🎂 Wishing you joy, good health, and a wonderful year ahead!`,
      });
    });

    return list.sort((a, b) =>
      a.isToday === b.isToday ? a.displayDate.localeCompare(b.displayDate) : a.isToday ? -1 : 1
    );
  }, [activeEmployees, bdayPeriod]);

  // 2. Work Anniversaries
  const anniversaryItems = useMemo(() => {
    const { dates, todayYmd } = getTargetWindowDates(annivPeriod);
    const mdLookup: Record<string, string> = {};
    dates.forEach((ymd) => {
      mdLookup[ymd.slice(5, 10)] = ymd;
    });

    const list: CelebrationItem[] = [];
    activeEmployees.forEach((emp: any) => {
      if (!emp.joining_date) return;
      const joinStr = String(emp.joining_date).slice(0, 10);
      const joinYear = Number(joinStr.slice(0, 4));
      const md = joinStr.slice(5, 10);
      const matchedYmd = mdLookup[md];
      if (!matchedYmd) return;
      const targetYear = Number(matchedYmd.slice(0, 4));
      const years = targetYear - joinYear;
      if (years < 1) return;

      list.push({
        employee: emp,
        kind: "anniversary",
        displayDate: formatDayMonth(matchedYmd),
        isToday: matchedYmd === todayYmd,
        years,
        defaultWish: `Happy ${years}-Year Work Anniversary, ${emp.full_name}! 🎉 Thank you for your dedication and impact on the team!`,
      });
    });

    return list.sort((a, b) => (a.isToday === b.isToday ? (b.years || 0) - (a.years || 0) : a.isToday ? -1 : 1));
  }, [activeEmployees, annivPeriod]);

  // 3. New Joinees
  const joineeItems = useMemo(() => {
    const now = new Date();
    const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayYmd = formatLocalYmd(base);
    const tom = new Date(base);
    tom.setDate(tom.getDate() + 1);
    const tomorrowYmd = formatLocalYmd(tom);

    const weekStart = new Date(base);
    weekStart.setDate(weekStart.getDate() - 6);
    const weekStartYmd = formatLocalYmd(weekStart);
    const weekEnd = new Date(base);
    weekEnd.setDate(weekEnd.getDate() + 6);
    const weekEndYmd = formatLocalYmd(weekEnd);

    const list: CelebrationItem[] = [];
    activeEmployees.forEach((emp: any) => {
      if (!emp.joining_date) return;
      const joinStr = String(emp.joining_date).slice(0, 10);
      const matches =
        joineePeriod === "today"
          ? joinStr === todayYmd
          : joineePeriod === "tomorrow"
          ? joinStr === tomorrowYmd
          : joinStr >= weekStartYmd && joinStr <= weekEndYmd;
      if (!matches) return;

      list.push({
        employee: emp,
        kind: "joinee",
        displayDate: formatDayMonth(joinStr),
        isToday: joinStr === todayYmd,
        defaultWish: `Welcome to the team, ${emp.full_name}! 👋 Wishing you a great start and an exciting journey ahead with us!`,
      });
    });

    return list.sort((a, b) =>
      String(b.employee.joining_date || "").localeCompare(String(a.employee.joining_date || ""))
    );
  }, [activeEmployees, joineePeriod]);

  const openWishDialog = (item: CelebrationItem) => {
    const firstMsg =
      item.kind === "birthday"
        ? `Happy birthday ${item.employee.full_name} 🎉`
        : item.kind === "anniversary"
        ? `Happy ${item.years || 1}-year work anniversary ${item.employee.full_name} 🎉`
        : `Welcome to the team ${item.employee.full_name} 👋`;
    setWishTarget(item);
    setWishMessage(firstMsg);
    setShowEmojiPicker(false);
    setActiveCommentWishId(null);
  };

  const resolveSenderEmployeeId = (): string | null => {
    if (myEmployee?.id) return myEmployee.id;
    const match = (employees || []).find(
      (e: any) => (e.full_name || "").toLowerCase().includes("admin")
    );
    return match?.id || null;
  };

  const handleSendWish = async () => {
    if (!wishTarget || !wishMessage.trim()) return;
    setIsSendingWish(true);
    try {
      const emp = wishTarget.employee;
      const titleMap: Record<CelebrationKind, string> = {
        birthday: "Happy Birthday! 🎂",
        anniversary: `Happy ${wishTarget.years || 1}-Year Work Anniversary! 🎉`,
        joinee: "Welcome to the Team! 👋",
      };

      const senderEmpId = resolveSenderEmployeeId();
      if (senderEmpId) {
        const { error: wishErr } = await (supabase.from("birthday_wishes" as any) as any).insert({
          sender_employee_id: senderEmpId,
          receiver_employee_id: emp.id,
          wish_text: wishMessage.trim(),
          emoji: wishTarget.kind === "birthday" ? "🎂" : wishTarget.kind === "anniversary" ? "🎉" : "👋",
        });
        if (wishErr) {
          console.error("birthday_wishes insert warning:", wishErr);
        }
      }

      if (emp.user_id) {
        const { error } = await (supabase.from("notifications" as any) as any).insert({
          user_id: emp.user_id,
          title: `${titleMap[wishTarget.kind]} (from ${senderName})`,
          message: wishMessage.trim(),
          type: "celebration",
          is_read: false,
          link: "/dashboard",
        });
        if (error) {
          console.error("Wish notification insert warning:", error);
        }
      }

      const key = `${wishTarget.kind}-${emp.id}`;
      setWishedMap((prev) => ({ ...prev, [key]: wishMessage.trim() }));
      await qc.invalidateQueries({ queryKey: ["celebration-wishes", emp.id] });
      toast.success(`Wish sent to ${emp.full_name}! ✨`);
      setWishMessage("");
    } finally {
      setIsSendingWish(false);
    }
  };

  const handleWishAll = async (itemsToWish: CelebrationItem[]) => {
    if (itemsToWish.length === 0) return;
    setIsSendingWish(true);
    try {
      const titleMap: Record<CelebrationKind, string> = {
        birthday: "Happy Birthday! 🎂",
        anniversary: "Happy Work Anniversary! 🎉",
        joinee: "Welcome to the Team! 👋",
      };
      const senderEmpId = resolveSenderEmployeeId();
      if (senderEmpId) {
        const wishRows = itemsToWish.map((i) => ({
          sender_employee_id: senderEmpId,
          receiver_employee_id: i.employee.id,
          wish_text: i.defaultWish,
          emoji: i.kind === "birthday" ? "🎂" : i.kind === "anniversary" ? "🎉" : "👋",
        }));
        await (supabase.from("birthday_wishes" as any) as any).insert(wishRows);
      }

      const notificationsPayload = itemsToWish
        .filter((i) => !!i.employee?.user_id)
        .map((i) => ({
          user_id: i.employee.user_id,
          title: `${
            i.kind === "anniversary"
              ? `Happy ${i.years || 1}-Year Work Anniversary! 🎉`
              : titleMap[i.kind]
          } (from ${senderName})`,
          message: i.defaultWish,
          type: "celebration",
          is_read: false,
          link: "/dashboard",
        }));

      if (notificationsPayload.length > 0) {
        const { error } = await (supabase.from("notifications" as any) as any).insert(notificationsPayload);
        if (error) console.error("Bulk wish notification warning:", error);
      }

      setWishedMap((prev) => {
        const next = { ...prev };
        itemsToWish.forEach((i) => {
          next[`${i.kind}-${i.employee.id}`] = i.defaultWish;
        });
        return next;
      });
      toast.success(`Wishes sent to ${itemsToWish.length} colleague${itemsToWish.length > 1 ? "s" : ""}! ✨`);
    } finally {
      setIsSendingWish(false);
    }
  };

  return (
    <div className="space-y-4">
      <CelebrationSection
        title="Birthdays"
        icon={PartyPopper}
        iconColorClass="text-pink-500"
        items={birthdayItems}
        period={bdayPeriod}
        onPeriodChange={setBdayPeriod}
        wishedMap={wishedMap}
        onOpenWish={openWishDialog}
        onWishAll={handleWishAll}
        isSendingAll={isSendingWish}
        emptyText={`No employee birthdays ${bdayPeriod === "today" ? "today" : bdayPeriod === "tomorrow" ? "tomorrow" : "this week"}.`}
      />

      <CelebrationSection
        title="Work Anniversaries"
        icon={Calendar}
        iconColorClass="text-teal-500"
        items={anniversaryItems}
        period={annivPeriod}
        onPeriodChange={setAnnivPeriod}
        wishedMap={wishedMap}
        onOpenWish={openWishDialog}
        onWishAll={handleWishAll}
        isSendingAll={isSendingWish}
        emptyText={`No work anniversaries ${annivPeriod === "today" ? "today" : annivPeriod === "tomorrow" ? "tomorrow" : "this week"}.`}
      />

      <CelebrationSection
        title="New Joinees"
        icon={UserPlus}
        iconColorClass="text-sky-500"
        items={joineeItems}
        period={joineePeriod}
        onPeriodChange={setJoineePeriod}
        wishedMap={wishedMap}
        onOpenWish={openWishDialog}
        onWishAll={handleWishAll}
        isSendingAll={isSendingWish}
        emptyText={`No new joinees ${joineePeriod === "today" ? "today" : joineePeriod === "tomorrow" ? "tomorrow" : "this week"}.`}
      />

      {/* Keka-style Right-Side Wishes Drawer */}
      <Sheet open={!!wishTarget} onOpenChange={(open) => { if (!open) setWishTarget(null); }}>
        <SheetContent
          side="right"
          className="w-full sm:max-w-[540px] p-0 flex flex-col overflow-hidden bg-white dark:bg-slate-950"
        >
          <SheetTitle className="sr-only">
            {wishTarget ? `Wishes for ${wishTarget.employee?.full_name}` : "Celebration Wishes"}
          </SheetTitle>
          <SheetDescription className="sr-only">
            Send and view celebration wishes
          </SheetDescription>
          {wishTarget && (
            <>
              {/* Confetti Header Banner */}
              <div className="relative z-0 pt-8 pb-6 px-6 text-center bg-gradient-to-b from-indigo-50/70 via-white to-white dark:from-indigo-950/30 dark:via-slate-950 dark:to-slate-950 border-b overflow-hidden shrink-0">
                {/* Decorative confetti accents */}
                <svg
                  className="pointer-events-none absolute inset-0 w-full h-full opacity-75"
                  viewBox="0 0 540 160"
                  fill="none"
                >
                  <path d="M40 24c12 8 6 20-4 24" stroke="#8b5cf6" strokeWidth="2.5" strokeLinecap="round" />
                  <path d="M120 18c-8 10 2 22 12 18" stroke="#6366f1" strokeWidth="2.5" strokeLinecap="round" />
                  <path d="M415 26c10 6 10 18-2 22" stroke="#8b5cf6" strokeWidth="2.5" strokeLinecap="round" />
                  <path d="M482 42c-10 8-2 22 10 18" stroke="#6366f1" strokeWidth="2.5" strokeLinecap="round" />
                  <rect x="75" y="45" width="9" height="5" rx="2" transform="rotate(24 75 45)" fill="#8b5cf6" />
                  <rect x="170" y="20" width="8" height="4" rx="2" transform="rotate(-18 170 20)" fill="#312e81" />
                  <rect x="355" y="18" width="9" height="5" rx="2" transform="rotate(30 355 18)" fill="#6366f1" />
                  <rect x="455" y="75" width="8" height="4" rx="2" transform="rotate(-24 455 75)" fill="#8b5cf6" />
                  <circle cx="52" cy="82" r="3" fill="#a78bfa" />
                  <circle cx="496" cy="24" r="3" fill="#a78bfa" />
                </svg>

                <div className="relative z-10 flex flex-col items-center">
                  {wishTarget.employee?.photo_url ? (
                    <img
                      src={wishTarget.employee.photo_url}
                      alt={wishTarget.employee.full_name}
                      className="size-16 rounded-full object-cover border-2 border-white dark:border-slate-800 shadow-md"
                    />
                  ) : (
                    <div className="size-16 rounded-full bg-indigo-100 dark:bg-indigo-900 text-indigo-700 dark:text-indigo-200 flex items-center justify-center font-black text-xl border-2 border-white dark:border-slate-800 shadow-md">
                      {wishTarget.employee?.full_name?.charAt(0)}
                    </div>
                  )}

                  <h3 className="mt-3 text-lg font-bold text-slate-900 dark:text-white">
                    {wishTarget.employee?.full_name}
                  </h3>
                  <p className="text-xs text-muted-foreground font-medium">
                    {wishTarget.employee?.designation || wishTarget.employee?.department || "Team Member"}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {wishTarget.kind === "birthday"
                      ? "Wish them a happy birthday"
                      : wishTarget.kind === "anniversary"
                      ? `Wish them a happy ${wishTarget.years || 1}-year work anniversary`
                      : "Welcome them to the team"}
                  </p>
                </div>
              </div>

              {/* Wish Composer + Wishes Received Feed */}
              <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
                {/* Composer Card */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
                  <div className="flex items-start gap-3">
                    {myEmployee?.photo_url ? (
                      <img
                        src={myEmployee.photo_url}
                        alt={senderName}
                        className="size-9 rounded-full object-cover shrink-0 mt-1 border"
                      />
                    ) : (
                      <div className="size-9 rounded-full bg-indigo-100 dark:bg-indigo-900 text-indigo-700 dark:text-indigo-200 flex items-center justify-center font-bold text-xs shrink-0 mt-1">
                        {senderName?.charAt(0)?.toUpperCase() || "A"}
                      </div>
                    )}
                    <Textarea
                      value={wishMessage}
                      onChange={(e) => setWishMessage(e.target.value)}
                      rows={3}
                      placeholder={`Write your wish for ${wishTarget.employee?.full_name}...`}
                      className="border-none shadow-none focus-visible:ring-0 resize-none p-1 text-sm bg-transparent"
                    />
                  </div>

                  {showEmojiPicker && (
                    <div className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border w-fit">
                      {WISH_EMOJIS.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => setWishMessage((prev) => `${prev}${prev.endsWith(" ") || !prev ? "" : " "}${em}`)}
                          className="text-base hover:scale-125 transition-transform px-1"
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setShowEmojiPicker((v) => !v)}
                      className="text-muted-foreground hover:text-indigo-600 transition-colors p-1 rounded-md"
                      title="Add emoji"
                    >
                      <Smile className="size-4" />
                    </button>

                    <Button
                      onClick={handleSendWish}
                      disabled={isSendingWish || !wishMessage.trim()}
                      className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-5 h-9 rounded-lg"
                    >
                      {isSendingWish ? "Sending..." : "Wish"}
                    </Button>
                  </div>
                </div>

                {/* Wishes Received List */}
                <div className="space-y-3">
                  <h4 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                    Wishes Received ({receivedWishes.length})
                  </h4>

                  {isLoadingWishes ? (
                    <div className="py-8 text-center text-xs text-muted-foreground animate-pulse">
                      Loading wishes...
                    </div>
                  ) : receivedWishes.length === 0 ? (
                    <div className="py-8 text-center text-xs text-muted-foreground border border-dashed rounded-xl">
                      No wishes yet. Be the first to wish {wishTarget.employee?.full_name}!
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {receivedWishes.map((w: any) => {
                        const isLiked = likedWishIds.has(w.id);
                        const replies = commentsByWishId[w.id] || [];
                        const isCommentOpen = activeCommentWishId === w.id;

                        return (
                          <div key={w.id} className="py-4 space-y-2.5">
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                {w.sender?.photo_url ? (
                                  <img
                                    src={w.sender.photo_url}
                                    alt={w.sender.full_name}
                                    className="size-9 rounded-full object-cover shrink-0 border"
                                  />
                                ) : (
                                  <div className="size-9 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center font-bold text-xs shrink-0">
                                    {w.sender?.full_name?.charAt(0) || "?"}
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                    {w.sender?.full_name || "Colleague"}
                                  </p>
                                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 break-words">
                                    {w.wish_text}
                                  </p>
                                </div>
                              </div>
                              <span className="text-[11px] text-muted-foreground shrink-0">
                                {formatWishTime(w.created_at)}
                              </span>
                            </div>

                            <div className="pl-12 flex items-center justify-between text-xs text-muted-foreground">
                              <div className="flex items-center gap-4">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setLikedWishIds((prev) => {
                                      const next = new Set(prev);
                                      if (next.has(w.id)) next.delete(w.id);
                                      else next.add(w.id);
                                      return next;
                                    });
                                  }}
                                  className={cn(
                                    "inline-flex items-center gap-1 font-medium hover:text-indigo-600 transition-colors",
                                    isLiked && "text-indigo-600 font-bold"
                                  )}
                                >
                                  <ThumbsUp className="size-3.5" />
                                  {isLiked ? "Liked (1)" : "Like"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveCommentWishId(isCommentOpen ? null : w.id);
                                    setCommentDraft("");
                                  }}
                                  className="inline-flex items-center gap-1 font-medium hover:text-indigo-600 transition-colors"
                                >
                                  <MessageSquare className="size-3.5" /> Comment
                                </button>
                              </div>
                              <span className="text-[11px]">
                                {replies.length} Comment{replies.length !== 1 ? "s" : ""}
                              </span>
                            </div>

                            {replies.length > 0 && (
                              <div className="pl-12 space-y-1.5 pt-1">
                                {replies.map((rep) => (
                                  <div key={rep.id} className="p-2 rounded-lg bg-slate-50 dark:bg-slate-900 border text-xs">
                                    <span className="font-bold text-slate-800 dark:text-slate-200">{rep.author}: </span>
                                    <span className="text-slate-600 dark:text-slate-300">{rep.text}</span>
                                  </div>
                                ))}
                              </div>
                            )}

                            {isCommentOpen && (
                              <div className="pl-12 flex items-center gap-2 pt-1">
                                <Input
                                  value={commentDraft}
                                  onChange={(e) => setCommentDraft(e.target.value)}
                                  placeholder="Write a comment..."
                                  className="h-8 text-xs"
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter" && commentDraft.trim()) {
                                      e.preventDefault();
                                      setCommentsByWishId((prev) => ({
                                        ...prev,
                                        [w.id]: [
                                          ...(prev[w.id] || []),
                                          {
                                            id: `${Date.now()}`,
                                            author: senderName,
                                            text: commentDraft.trim(),
                                            time: "Just now",
                                          },
                                        ],
                                      }));
                                      setCommentDraft("");
                                    }
                                  }}
                                />
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-8 text-xs font-bold"
                                  onClick={() => {
                                    if (!commentDraft.trim()) return;
                                    setCommentsByWishId((prev) => ({
                                      ...prev,
                                      [w.id]: [
                                        ...(prev[w.id] || []),
                                        {
                                          id: `${Date.now()}`,
                                          author: senderName,
                                          text: commentDraft.trim(),
                                          time: "Just now",
                                        },
                                      ],
                                    }));
                                    setCommentDraft("");
                                  }}
                                >
                                  Post
                                </Button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
