import { useState, useMemo } from "react";
import { PartyPopper, Calendar, UserPlus, Sparkles, Send, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { formatLocalYmd } from "@/lib/leave-utils";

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

                {/* Hover Overlay: Wish Button + Wish Message Preview */}
                <div className="pointer-events-none group-hover:pointer-events-auto opacity-0 group-hover:opacity-100 transition-opacity duration-200 absolute inset-0 rounded-xl bg-slate-900/92 dark:bg-slate-950/95 text-white p-2.5 flex flex-col justify-between items-center z-20 shadow-lg">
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
}: {
  employees: any[];
  senderName: string;
}) {
  const [bdayPeriod, setBdayPeriod] = useState<CelebrationPeriod>("week");
  const [annivPeriod, setAnnivPeriod] = useState<CelebrationPeriod>("week");
  const [joineePeriod, setJoineePeriod] = useState<CelebrationPeriod>("week");

  const [wishTarget, setWishTarget] = useState<CelebrationItem | null>(null);
  const [wishMessage, setWishMessage] = useState("");
  const [isSendingWish, setIsSendingWish] = useState(false);
  const [wishedMap, setWishedMap] = useState<Record<string, string>>({});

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

    return list.sort((a, b) => a.displayDate.localeCompare(b.displayDate));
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
    const key = `${item.kind}-${item.employee.id}`;
    setWishTarget(item);
    setWishMessage(wishedMap[key] || item.defaultWish);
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
      toast.success(`Wish sent to ${emp.full_name}! ✨`);
      setWishTarget(null);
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

      {/* Send Wish Dialog */}
      <Dialog open={!!wishTarget} onOpenChange={(open) => !open && setWishTarget(null)}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-bold">
              <Sparkles className="size-5 text-pink-500" />
              Send Wish to {wishTarget?.employee?.full_name}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border">
              {wishTarget?.employee?.photo_url ? (
                <img
                  src={wishTarget.employee.photo_url}
                  alt={wishTarget.employee.full_name}
                  className="size-10 rounded-full object-cover"
                />
              ) : (
                <div className="size-10 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center font-black text-sm">
                  {wishTarget?.employee?.full_name?.charAt(0)}
                </div>
              )}
              <div>
                <p className="text-sm font-bold">{wishTarget?.employee?.full_name}</p>
                <p className="text-xs text-muted-foreground">
                  {wishTarget?.employee?.department || "Team Member"} • {wishTarget?.displayDate}
                </p>
              </div>
            </div>
            <Textarea
              value={wishMessage}
              onChange={(e) => setWishMessage(e.target.value)}
              rows={4}
              placeholder="Write your wish message..."
              className="rounded-xl text-sm"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWishTarget(null)} disabled={isSendingWish}>
              Cancel
            </Button>
            <Button
              onClick={handleSendWish}
              disabled={isSendingWish || !wishMessage.trim()}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold gap-1.5"
            >
              <Send className="size-4" />
              {isSendingWish ? "Sending..." : "Send Wish"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
