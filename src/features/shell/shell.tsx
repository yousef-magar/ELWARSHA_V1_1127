"use client";
import { BellRing, Camera, Car, ChartNoAxesCombined, History, LayoutDashboard, LogOut, Menu, Mic, Package, PanelRightClose, PanelRightOpen, ReceiptText, Scale, Search, Settings, Store, Users, Wrench, type LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Button, ButtonLink, buttonClass } from "@/components/ui/button";
import { Logo, Plate } from "@/components/ui/display";
import { FeedbackProvider, Sheet } from "@/components/ui/overlay";
import { vehicleName } from "@/components/shared/pickers";
import { Assistant } from "@/features/assistant/assistant";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { can, ROLE_LABEL, type Permission, type Role } from "@/lib/domain";
import type { PartOption } from "@/server/services/parts";
import type { VehicleOption } from "@/server/services/vehicles";

interface Item { href: string; label: string; icon: LucideIcon; needs?: Permission }
const NAV: Item[] = [
  { href: "/visits", label: "الصيانة", icon: Wrench },
  { href: "/vehicles", label: "السيارات", icon: Car },
  { href: "/dashboard", label: "الملخص", icon: LayoutDashboard },
  { href: "/customers", label: "العملاء", icon: Users },
  { href: "/parts", label: "قطع الغيار", icon: Package },
  { href: "/invoices", label: "فواتير الشراء", icon: ReceiptText },
  { href: "/suppliers", label: "الموردون", icon: Store },
  { href: "/compare", label: "مقارنة القطع", icon: Scale },
  { href: "/reminders", label: "التذكيرات", icon: BellRing },
  { href: "/analytics", label: "التحليلات", icon: ChartNoAxesCombined, needs: "finance.view" },
  { href: "/history", label: "السجل", icon: History, needs: "history.view" },
  { href: "/settings", label: "الإعدادات", icon: Settings, needs: "settings.manage" },
];
const isAt = (path: string, href: string) => path === href || path.startsWith(`${href}/`);

interface Found { vehicles: VehicleOption[]; customers: { id: number; name: string; phone: string }[]; parts: PartOption[] }
function SearchDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  useEffect(() => {
    if (!q.trim()) return;
    const c = new AbortController();
    const t = setTimeout(() => { api<Found>("GET", `/api/search?q=${encodeURIComponent(q)}`, undefined, c.signal).then(setFound).catch(() => {}); }, 180);
    return () => { clearTimeout(t); c.abort(); };
  }, [q]);
  const shown = q.trim() ? found : null;
  const close = () => { setQ(""); setFound(null); onClose(); };
  const group = (title: string, rows: ReactNode[]) => rows.length > 0 && <section className="mt-5"><h3 className="mb-1 text-sm text-faint">{title}</h3><ul>{rows}</ul></section>;
  const item = (key: string, href: string, body: ReactNode) => <li key={key}><Link href={href} onClick={close} className="flex min-h-12 items-center justify-between gap-3 rounded-lg px-3 py-2 hover:bg-hover">{body}</Link></li>;
  return (
    <Sheet open={open} onClose={close} title="بحث سريع">
      <input autoFocus className="control" aria-label="بحث" placeholder="رقم لوحة أو هاتف أو اسم عميل أو موديل أو قطعة" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="min-h-40" aria-live="polite">
        {shown && <>
          {group("السيارات", shown.vehicles.map((v) => item(`v${v.id}`, `/vehicles/${v.id}`, <><span>{vehicleName(v)} <span className="text-sm text-faint">{v.customer}</span></span><Plate value={v.plate} /></>)))}
          {group("العملاء", shown.customers.map((c) => item(`c${c.id}`, `/customers/${c.id}`, <><span>{c.name}</span><bdi dir="ltr" className="text-sm text-faint">{c.phone}</bdi></>)))}
          {group("قطع الغيار", shown.parts.map((p) => item(`p${p.id}`, `/parts/${p.id}`, <><span>{p.name}</span><span className="text-sm text-faint">{p.compatibleVehicle}</span></>)))}
          {!shown.vehicles.length && !shown.customers.length && !shown.parts.length && <p className="py-10 text-center text-muted">لا توجد نتائج لـ &quot;{q}&quot;</p>}
        </>}
      </div>
    </Sheet>
  );
}

export function Shell({ user, workshop, due, today, collapsed: startCollapsed, children }: { user: { name: string; role: Role }; workshop: string; due: number; today: string; collapsed: boolean; children: ReactNode }) {
  const path = usePathname();
  const [collapsed, setCollapsed] = useState(startCollapsed);
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const [voice, setVoice] = useState(false);
  const nav = NAV.filter((n) => !n.needs || can(user.role, n.needs));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.code === "KeyK") { e.preventDefault(); setSearch(true); } };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  const toggle = () => { const next = !collapsed; setCollapsed(next); document.cookie = `sidebar=${next ? "1" : "0"};path=/;max-age=31536000;samesite=lax`; };
  const logout = async () => { await api("POST", "/api/auth/logout").catch(() => {}); location.assign("/login"); };

  const links = (mini: boolean, id: string) => nav.map((n) => {
    const on = isAt(path, n.href);
    return (
      <Link key={n.href} href={n.href} onClick={() => setMenu(false)} aria-current={on ? "page" : undefined} title={mini ? n.label : undefined}
        className={cn("relative flex min-h-11 items-center gap-3 rounded-xl px-3 transition-colors", on ? "font-semibold text-ink" : "text-muted hover:bg-raised hover:text-ink")}>
        {on && <motion.span layoutId={`nav-${id}`} className="absolute inset-0 rounded-xl border border-amber/25 bg-gradient-to-l from-amber/20 to-amber/5 shadow-[inset_-3px_0_0_var(--color-amber)]" transition={{ type: "spring", damping: 30, stiffness: 380 }} />}
        <n.icon className={cn("relative size-5 shrink-0", on && "text-amber")} aria-hidden />
        <span className={cn("relative whitespace-nowrap", mini && "sr-only")}>{n.label}</span>
        {n.href === "/reminders" && due > 0 && <span className={cn("relative rounded-full bg-warn px-1.5 text-xs font-semibold leading-5 text-amber-ink", mini ? "absolute end-0.5 top-0.5" : "ms-auto")}>{due}</span>}
      </Link>
    );
  });
  const tab = (n: Item) => <Link key={n.href} href={n.href} aria-current={isAt(path, n.href) ? "page" : undefined} className={cn("flex flex-1 flex-col items-center gap-0.5 py-2 text-xs", isAt(path, n.href) ? "text-amber-hi" : "text-muted")}><n.icon className="size-5" aria-hidden />{n.label}</Link>;

  return (
    <FeedbackProvider>
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-amber focus:px-4 focus:py-2 focus:text-amber-ink">الانتقال إلى المحتوى</a>
        <div className="flex min-h-dvh">
          <aside className={cn("no-print sticky top-0 hidden h-dvh shrink-0 flex-col border-e border-line bg-gradient-to-b from-[#16191e] to-[#0c0e11] transition-[width] duration-300 ease-out-soft md:flex", collapsed ? "w-[4.75rem]" : "w-60")}>
            <Link href="/visits" className="flex h-16 items-center gap-3 overflow-hidden px-4"><Logo className="size-10 shrink-0" /><span className={cn("min-w-0 transition-opacity", collapsed && "opacity-0")}><span dir="ltr" className="block text-lg font-bold leading-tight tracking-wide">ELWARSHA</span><span className="block truncate text-xs text-faint">{workshop}</span></span></Link>
            <nav aria-label="القائمة الرئيسية" className="flex-1 space-y-1 overflow-y-auto overflow-x-hidden p-3">{links(collapsed, "side")}</nav>
            <div className="border-t border-line p-3"><button type="button" onClick={toggle} aria-label={collapsed ? "توسيع القائمة" : "تصغير القائمة"} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-faint hover:bg-raised hover:text-ink">{collapsed ? <PanelRightOpen className="size-5" /> : <><PanelRightClose className="size-5" /><span className="whitespace-nowrap text-sm">تصغير القائمة</span></>}</button></div>
          </aside>
          <div className="lamp flex min-w-0 flex-1 flex-col">
            <header className="no-print sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-line bg-bg/85 px-4 backdrop-blur lg:px-8">
              <Link href="/visits" className="md:hidden" aria-label="الصيانة"><Logo className="size-9" /></Link>
              <button type="button" onClick={() => setSearch(true)} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-xl border border-line-strong bg-panel px-3 text-start text-faint transition-colors hover:border-[#50565f] sm:max-w-md">
                <Search className="size-4 shrink-0" aria-hidden /><span className="truncate">ابحث بلوحة أو هاتف أو اسم</span><kbd dir="ltr" className="ms-auto hidden rounded border border-line-strong px-1.5 text-xs lg:block">Ctrl K</kbd>
              </button>
              {path !== "/visits/new" && <ButtonLink href="/visits/new?scan=1" className="ms-auto max-sm:px-3" title="صوّر رقم الشاسيه والسيارة لتُملأ البيانات" aria-label="تصوير السيارة"><Camera className="size-4 text-amber" aria-hidden /><span className="max-sm:hidden">تصوير السيارة</span></ButtonLink>}
              <Button className={cn("max-md:hidden", path === "/visits/new" && "ms-auto")} onClick={() => setVoice(true)}><Mic className="size-4 text-amber" aria-hidden /> المساعد الصوتي</Button>
              <div className="hidden items-center gap-2 border-s border-line ps-4 md:flex"><div className="text-sm leading-tight"><div>{user.name}</div><div className="text-xs text-faint">{ROLE_LABEL[user.role]}</div></div><Button variant="ghost" size="icon" aria-label="تسجيل الخروج" onClick={logout}><LogOut className="size-4" /></Button></div>
            </header>
            <main id="main" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 pb-24 pt-6 outline-none md:pb-10 lg:px-8">{children}</main>
          </div>
        </div>
        <nav aria-label="التنقل السريع" className="no-print fixed inset-x-0 bottom-0 z-30 flex h-16 items-center border-t border-line-strong bg-[#111317] shadow-[0_-12px_30px_-10px_rgb(0_0_0/0.8)] md:hidden">
          {tab(NAV[0])}{tab(NAV[1])}
          <button type="button" aria-label="المساعد الصوتي" onClick={() => setVoice(true)} className="-mt-7 grid size-14 shrink-0 place-items-center rounded-full mic-glow border-4 border-bg text-amber-ink transition active:scale-95"><Mic className="size-6" /></button>
          {tab(NAV[2])}
          <button type="button" onClick={() => setMenu(true)} className="flex flex-1 flex-col items-center gap-0.5 py-2 text-xs text-muted"><Menu className="size-5" aria-hidden />المزيد</button>
        </nav>
        <Sheet open={menu} onClose={() => setMenu(false)} title={workshop}><nav aria-label="جميع الأقسام" className="space-y-1">{links(false, "menu")}</nav><button type="button" onClick={logout} className={buttonClass({}, "mt-5 w-full")}><LogOut className="size-4" aria-hidden /> تسجيل الخروج ({user.name})</button></Sheet>
        <SearchDialog open={search} onClose={() => setSearch(false)} />
        <Assistant open={voice} onClose={() => setVoice(false)} today={today} />
    </FeedbackProvider>
  );
}
