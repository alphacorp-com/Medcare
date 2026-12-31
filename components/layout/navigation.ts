import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard,
  Hourglass,
  Sigma,
  FolderOpen,
  AlarmClock,
  Palmtree,
  ClipboardCheck,
  Scale,
  Users,
  Bed,
  Pill,
  Fingerprint,
  Syringe,
  Activity,
  HeartPulse,
  CreditCard,
  CalendarDays,
  CalendarClock,
  ShieldPlus,
  ClipboardList,
  Warehouse,
  LayoutGrid,
  Package,
  ShoppingCart,
  Coins,
  Wrench,
  BedDouble,
  Stethoscope,
  DoorOpen,
  Ambulance,
  Baby,
  UsersRound,
  CalendarCheck,
  Snowflake,
  TriangleAlert,
  Bug,
  Microscope,
  Apple,
  Wind,
  Ribbon,
  ScrollText,
  Boxes,
  ChartColumn,
  ShieldAlert,
  FlaskConical,
  Droplet,
  ReceiptText,
  HandCoins,
  Tags,
  CalendarRange,
  Building2,
  FilePenLine,
  IdCard,
  FileBadge,
  ChartLine,
  TrendingUp,
  FileDown,
} from "lucide-react";
import { GROUPS, type GroupId } from "@/lib/logistics/navigation";

export type NavGroup = "clinical" | "administrative";

// A sub-item: another page of the module, or a tab of the module's page (?tab=…, read by
// useUrlTab). `permission` hides it without that module permission (e.g. MODULE_HIV).
export type NavChild = {
  // Key in the `common` translation namespace.
  name: string;
  href: string;
  icon: LucideIcon;
  // A section grouping several tabs of the page: it stays active on each of them. Without it,
  // only the tab of `href` makes the sub-item active.
  tabs?: readonly string[];
  permission?: { module: string; action: "read" | "validate" };
};

export type NavItem = {
  // Key in the `common` translation namespace.
  name: string;
  href: string;
  icon: LucideIcon;
  module: string | null;
  group?: NavGroup;
  children?: NavChild[];
};

const LOGISTICS_ICONS: Record<GroupId, LucideIcon> = {
  overview: LayoutGrid,
  stock: Package,
  purchasing: ShoppingCart,
  finance: Coins,
  setup: Wrench,
};

// The Logistics sections, taken from the page's own structure so that the two menus cannot
// drift apart. A section opens on its first tab, which never needs the approval right.
const LOGISTICS_SECTIONS: NavChild[] = GROUPS.map((group) => ({
  name: `nav_logistics_${group.id}`,
  href: `/logistics?tab=${group.tabs[0]}`,
  icon: LOGISTICS_ICONS[group.id],
  tabs: group.tabs,
}));

// Dashboard sits ungrouped at the top; everything clinical (patient-facing
// care) is grouped together, everything administrative (scheduling, money)
// after it. Messages and Settings are rendered separately by each menu since
// neither is gated by a module. Shared by the desktop sidebar and the mobile
// header/bottom navigation so every menu lists the same modules.
export const NAV_ITEMS: NavItem[] = [
  { name: "dashboard", href: "/", icon: LayoutDashboard, module: null },
  { name: "patients", href: "/patients", icon: Users, module: "MODULE_CORE_PATIENT", group: "clinical" },
  { name: "appointments", href: "/appointments", icon: CalendarClock, module: "MODULE_APPOINTMENTS", group: "clinical" },
  {
    name: "stays",
    href: "/stays",
    icon: Bed,
    module: "MODULE_ADMISSION",
    group: "clinical",
    children: [
      { name: "nav_stays", href: "/stays", icon: BedDouble },
      { name: "consultations", href: "/consultations", icon: Stethoscope },
      { name: "discharges", href: "/discharges", icon: DoorOpen },
      { name: "ambulances", href: "/ambulances", icon: Ambulance },
    ],
  },
  {
    name: "maternity",
    href: "/maternity",
    icon: HeartPulse,
    module: "MODULE_MATERNITY",
    group: "clinical",
    children: [
      { name: "nav_pregnancies", href: "/maternity?tab=pregnancies", icon: Baby },
      { name: "nav_family_planning", href: "/maternity?tab=family-planning", icon: UsersRound },
    ],
  },
  {
    name: "disease_programs",
    href: "/disease-programs",
    icon: ShieldPlus,
    module: "MODULE_DISEASE_PROGRAMS",
    group: "clinical",
    children: [
      { name: "nav_vaccination", href: "/disease-programs?tab=vaccination", icon: Syringe },
      { name: "nav_vaccination_sessions", href: "/disease-programs?tab=sessions", icon: CalendarCheck },
      { name: "nav_cold_chain", href: "/disease-programs?tab=cold-chain", icon: Snowflake },
      { name: "nav_aefi", href: "/disease-programs?tab=aefi", icon: TriangleAlert },
      { name: "nav_malaria", href: "/disease-programs?tab=malaria", icon: Bug },
      { name: "nav_tuberculosis", href: "/disease-programs?tab=tuberculosis", icon: Microscope },
      { name: "nav_nutrition", href: "/disease-programs?tab=nutrition", icon: Apple },
      { name: "nav_oxygen", href: "/disease-programs?tab=oxygen", icon: Wind },
      { name: "nav_chronic_care", href: "/disease-programs?tab=chronic", icon: HeartPulse },
      { name: "nav_hiv", href: "/disease-programs?tab=hiv", icon: Ribbon, permission: { module: "MODULE_HIV", action: "read" } },
    ],
  },
  {
    name: "pharmacy",
    href: "/pharmacy",
    icon: Pill,
    module: "MODULE_PHARMACY",
    group: "clinical",
    children: [
      { name: "nav_prescriptions", href: "/pharmacy?tab=prescriptions", icon: ScrollText },
      { name: "nav_inventory", href: "/pharmacy?tab=inventory", icon: Boxes },
      { name: "nav_stock_report", href: "/pharmacy?tab=report", icon: ChartColumn },
      { name: "nav_pharmacovigilance", href: "/pharmacy?tab=pharmacovigilance", icon: ShieldAlert },
    ],
  },
  {
    name: "laboratory",
    href: "/laboratory",
    icon: Fingerprint,
    module: "MODULE_LAB",
    group: "clinical",
    children: [
      { name: "nav_lab_exams", href: "/laboratory", icon: FlaskConical },
      { name: "nav_blood_bank", href: "/blood-bank", icon: Droplet },
    ],
  },
  { name: "surgery", href: "/surgery", icon: Syringe, module: "MODULE_SURGERY", group: "clinical" },
  { name: "radiology", href: "/radiology", icon: Activity, module: "MODULE_RADIOLOGY", group: "clinical" },
  {
    name: "logistics",
    href: "/logistics",
    icon: Warehouse,
    module: "MODULE_LOGISTICS",
    group: "administrative",
    children: LOGISTICS_SECTIONS,
  },
  {
    name: "billing",
    href: "/billing",
    icon: CreditCard,
    module: "MODULE_BILLING",
    group: "administrative",
    children: [
      { name: "nav_invoices", href: "/billing?tab=invoices", icon: ReceiptText },
      { name: "nav_claims", href: "/billing?tab=claims", icon: HandCoins },
      { name: "nav_fee_schedule", href: "/billing?tab=fee_schedule", icon: Tags },
    ],
  },
  {
    name: "planning",
    href: "/planning",
    icon: CalendarDays,
    module: "MODULE_PLANNING",
    group: "administrative",
    children: [
      { name: "nav_rosters", href: "/planning?tab=roster", icon: CalendarRange },
      { name: "nav_departments", href: "/planning?tab=departments", icon: Building2 },
    ],
  },
  {
    // Staff leave (docs/adr/0020): no `module`, since everyone may ask for their own leave.
    // The page shows the other tabs according to the rights the server returns.
    name: "leave",
    href: "/leave",
    icon: Palmtree,
    module: null,
    group: "administrative",
    children: [
      { name: "nav_leave_mine", href: "/leave?tab=mine", icon: CalendarCheck },
      { name: "nav_leave_requests", href: "/leave?tab=requests", icon: ClipboardCheck, permission: { module: "MODULE_HR", action: "read" } },
      { name: "nav_leave_balances", href: "/leave?tab=balances", icon: Scale, permission: { module: "MODULE_HR", action: "read" } },
    ],
  },
  {
    // Staff files (docs/adr/0021): no `module`, since everyone may read their own file.
    name: "staff_files",
    href: "/staff-files",
    icon: IdCard,
    module: null,
    group: "administrative",
    children: [
      { name: "nav_staff_file_mine", href: "/staff-files?tab=mine", icon: IdCard },
      { name: "nav_staff_file_all", href: "/staff-files?tab=all", icon: FolderOpen, permission: { module: "MODULE_HR", action: "read" } },
      { name: "nav_staff_file_deadlines", href: "/staff-files?tab=deadlines", icon: AlarmClock, permission: { module: "MODULE_HR", action: "read" } },
    ],
  },
  {
    // Working time (docs/adr/0022): no `module`, since everyone may read their own hours.
    name: "working_time",
    href: "/working-time",
    icon: Hourglass,
    module: null,
    group: "administrative",
    children: [
      { name: "nav_working_time_mine", href: "/working-time?tab=mine", icon: Hourglass },
      { name: "nav_working_time_team", href: "/working-time?tab=team", icon: Sigma, permission: { module: "MODULE_HR", action: "read" } },
    ],
  },
  {
    // RMA3 monthly form: a sub-module of the core module (lib/sub-modules.ts).
    name: "rma3_entry",
    href: "/rma3-entry",
    icon: ClipboardList,
    module: "MODULE_RMA3",
    group: "administrative",
    children: [
      { name: "nav_rma3_form", href: "/rma3-entry?tab=form", icon: FilePenLine },
      { name: "nav_rma3_civil", href: "/rma3-entry?tab=civil", icon: FileBadge },
      { name: "nav_rma3_identification", href: "/rma3-entry?tab=identification", icon: IdCard },
    ],
  },
  {
    // Data and trends: a sub-module of the core module (lib/sub-modules.ts). Exporting needs
    // the `validate` action; the server checks it again.
    name: "analytics",
    href: "/analytics",
    icon: ChartLine,
    module: "MODULE_ANALYTICS",
    group: "administrative",
    children: [
      { name: "nav_analytics_trends", href: "/analytics?tab=trends", icon: TrendingUp },
      { name: "nav_analytics_exports", href: "/analytics?tab=exports", icon: FileDown, permission: { module: "MODULE_ANALYTICS", action: "validate" } },
    ],
  },
];

export const NAV_GROUP_LABEL_KEY: Record<NavGroup, string> = {
  clinical: "clinical_modules",
  administrative: "administrative",
};

export function isNavHrefActive(href: string, pathname: string) {
  const path = href.split("?")[0];
  return path === "/" ? pathname === "/" : pathname === path || pathname.startsWith(path + "/");
}

// A parent is active on any of its children's pages.
export function isNavItemActive(item: NavItem, pathname: string) {
  return isNavHrefActive(item.href, pathname) || (item.children ?? []).some((c) => isNavHrefActive(c.href, pathname));
}

// The active sub-item: same page, and same ?tab= (the first tab child of the page when the
// URL has none, i.e. the page's default tab).
export function isNavChildActive(child: NavChild, siblings: readonly NavChild[], pathname: string, currentTab: string | null) {
  const [path, query] = child.href.split("?");
  if (!isNavHrefActive(path, pathname)) return false;
  // Another page of the module (e.g. /consultations): the most specific path wins.
  const samePage = siblings.filter((s) => isNavHrefActive(s.href.split("?")[0], pathname));
  const longest = Math.max(...samePage.map((s) => s.href.split("?")[0].length));
  if (path.length < longest) return false;
  const tab = new URLSearchParams(query ?? "").get("tab");
  if (!tab) return true;
  if (currentTab) return child.tabs ? child.tabs.includes(currentTab) : tab === currentTab;
  return samePage.find((s) => s.href.includes("tab="))?.href === child.href;
}
