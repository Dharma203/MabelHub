import { canSeeKontrak } from "@/lib/kontrak";
import { portalOf } from "@/lib/qms-access";
import { isLeaderSalesPortal, type Role } from "@/lib/roles";

/** Menu sidebar khusus QMS; ubah di sini tanpa memengaruhi `MENUS_BY_ROLE`. */
export type QmsMenuItem = {
  label: string;
  href: string;
  title: string;
  /** Path SVG 24x24 (gaya HRIS). */
  icon: string;
  badge?: "inbox" | "pending" | "notif" | "newTask" | "revision";
};

export type QmsMenuGroup = { title: string; items: QmsMenuItem[] };

const I = {
  dashboard: "M3 3h7v7H3V3Zm11 0h7v7h-7V3ZM3 14h7v7H3v-7Zm11 0h7v7h-7v-7Z",
  inbox: "M4 4h16l2 9v7H2v-7l2-9Zm1.6 2L4.2 13H9a3 3 0 0 0 6 0h4.8L18.4 6H5.6Z",
  tasks: "M9 11l-4 4-2-2 1.4-1.4L5 12.2l2.6-2.6L9 11Zm3-4h9v2h-9V7Zm0 8h9v2h-9v-2ZM3 5h4v4H3V5Zm0 10h4v4H3v-4Z",
  pending: "M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm1 5v5.4l4 2.4-1 1.7-5-3V7h2Z",
  done: "M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm-1 15-5-5 1.41-1.41L11 14.17l5.59-5.58L18 10l-7 7Z",
  catalog: "M4 3h16v18H4V3Zm2 2v14h12V5H6Zm2 2h8v2H8V7Zm0 4h8v2H8v-2Zm0 4h5v2H8v-2Z",
  price: "M3 5h18v14H3V5Zm2 2v10h14V7H5Zm7 1.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Z",
  request: "M6 2h9l5 5v15H6V2Zm8 1.5V8h4.5L14 3.5ZM8 12h8v2H8v-2Zm0 4h8v2H8v-2Z",
  proposal: "M4 4h16v12H8l-4 4V4Zm4 4v2h8V8H8Zm0 4v2h5v-2H8Z",
  approval: "M12 1 3 5v6c0 5.5 3.8 10.7 9 12 5.2-1.3 9-6.5 9-12V5l-9-4Zm-1 14-4-4 1.4-1.4L11 12.2l4.6-4.6L17 9l-6 6Z",
  vendor: "M3 21V9l9-6 9 6v12h-7v-6h-4v6H3Zm2-2h3v-6h8v6h3v-9l-7-4.7L5 10v9Z",
  contract: "M6 2h9l5 5v15H4V2h2Zm8 1.5V8h4.5L14 3.5ZM8 17l2-2 2 2 4-4-1.4-1.4L12 14.2l-2-2L6.6 15.6 8 17Z",
  bell: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Zm-8 11h4a2 2 0 0 1-4 0Z",
};

/** Grup yang sama untuk semua portal QMS. */
const PRODUCT_DATA: QmsMenuGroup = {
  title: "Product & Data",
  items: [
    { label: "Product Catalog", href: "/qms/catalog", title: "Product Catalog", icon: I.catalog },
    { label: "Price Database", href: "/qms/prices", title: "Price Database", icon: I.price },
  ],
};

/** Master vendor: Admin Specialist dan Superadmin. */
const VENDOR_ITEM: QmsMenuItem = { label: "Vendor", href: "/qms/vendor", title: "Vendor", icon: I.vendor };
const PRODUCT_DATA_VENDOR: QmsMenuGroup = { ...PRODUCT_DATA, items: [...PRODUCT_DATA.items, VENDOR_ITEM] };

const ACTIVITY: QmsMenuGroup = {
  title: "Activity",
  items: [
    { label: "Notifications", href: "/qms/notifications", title: "Notifications", icon: I.bell, badge: "notif" },
  ],
};

const SPECIALIST_MENU: QmsMenuGroup[] = [
  {
    title: "Workspace",
    items: [
      { label: "Dashboard", href: "/qms", title: "Dashboard", icon: I.dashboard },
      { label: "Task Inbox", href: "/qms/inbox", title: "Task Inbox", icon: I.inbox, badge: "inbox" },
      { label: "New Task", href: "/qms/new-task", title: "New Task", icon: I.tasks, badge: "newTask" },
      { label: "Pending Tasks", href: "/qms/pending", title: "Pending Tasks", icon: I.pending, badge: "pending" },
      { label: "Revision Task", href: "/qms/revision", title: "Revision Task", icon: I.approval, badge: "revision" },
      { label: "Completed Tasks", href: "/qms/completed", title: "Completed Tasks", icon: I.done },
    ],
  },
  PRODUCT_DATA_VENDOR,
  ACTIVITY,
];

const DASHBOARD: QmsMenuGroup = {
  title: "Workspace",
  items: [{ label: "Dashboard", href: "/qms", title: "Dashboard", icon: I.dashboard }],
};

/** Diletakkan paling bawah di sidebar. */
const SPH: QmsMenuGroup = {
  title: "SPH",
  items: [{ label: "SPH Mandiri", href: "/qms/sales/usulan", title: "SPH Mandiri", icon: I.proposal }],
};

const PENGAJUAN: QmsMenuGroup = {
  title: "Pengajuan",
  items: [
    { label: "Form Quotation", href: "/qms/sales/eproc", title: "Form Quotation", icon: I.request },
  ],
};

const CATALOG_ONLY: QmsMenuGroup = { ...PRODUCT_DATA, items: PRODUCT_DATA.items.filter((i) => i.href === "/qms/catalog") };

/** Hanya Sales dan Leader Sales (lihat `canSeeKontrak`). */
const KONTRAK: QmsMenuGroup = {
  title: "Kontrak",
  items: [{ label: "Kontrak", href: "/qms/kontrak", title: "Kontrak", icon: I.contract }],
};

const SALES_MENU: QmsMenuGroup[] = [
  DASHBOARD,
  PENGAJUAN,
  CATALOG_ONLY,
  ACTIVITY,
  KONTRAK,
  SPH,
];

const APPROVAL: QmsMenuGroup = {
  title: "Approval",
  items: [
    { label: "Menunggu Approval", href: "/qms/leader/approval-menunggu", title: "Menunggu Approval", icon: I.approval },
    { label: "Partial Approval", href: "/qms/leader/approval-partial", title: "Partial Approval", icon: I.pending },
    { label: "Completed Approval", href: "/qms/leader/approval-selesai", title: "Completed Approval", icon: I.done },
    { label: "Approval SPH Mandiri", href: "/qms/leader/approval-usulan", title: "Approval SPH Mandiri", icon: I.proposal },
  ],
};

const LEADER_APPROVAL: QmsMenuGroup = { ...APPROVAL, items: APPROVAL.items.filter((i) => i.href !== "/qms/leader/approval-usulan") };

const LEADER_WORKSPACE: QmsMenuGroup = {
  ...DASHBOARD,
  items: [
    ...DASHBOARD.items,
    { label: "Quotation Inbox", href: "/qms/leader/eproc-inbox", title: "Quotation Inbox", icon: I.request },
    { label: "SPH Mandiri Inbox", href: "/qms/leader/sph-mandiri-inbox", title: "SPH Mandiri Inbox", icon: I.proposal },
  ],
};

const LEADER_MENU: QmsMenuGroup[] = [LEADER_WORKSPACE, LEADER_APPROVAL, PRODUCT_DATA, ACTIVITY];

const SUPERADMIN_MENU: QmsMenuGroup[] = [SPECIALIST_MENU[0], PENGAJUAN, APPROVAL, PRODUCT_DATA_VENDOR, ACTIVITY, SPH];

/** Leader Sales dan Admin Sales: Dashboard, pengajuan (bisa buat/edit), katalog, dan aktivitas; menu kerja specialist dan approval tidak ditampilkan. */
const LEADER_SALES_MENU: QmsMenuGroup[] = [
  DASHBOARD,
  PENGAJUAN,
  CATALOG_ONLY,
  ACTIVITY,
  KONTRAK,
  SPH,
];

/** Menu sidebar sesuai role; Login As superadmin ada di footer sidebar sebagai modal. */
export function getQmsMenu(role: Role | undefined | null): QmsMenuGroup[] {
  if (role === "SUPERADMIN") return SUPERADMIN_MENU;
  if (isLeaderSalesPortal(role)) {
    return canSeeKontrak(role) ? LEADER_SALES_MENU : LEADER_SALES_MENU.filter((g) => g !== KONTRAK);
  }
  switch (portalOf(role)) {
    case "sales":
      return SALES_MENU;
    case "leader":
      return LEADER_MENU;
    default:
      return SPECIALIST_MENU;
  }
}

export function titleFor(pathname: string): string {
  if (pathname.startsWith("/qms/new-task/")) return "Task Detail";
  if (pathname.startsWith("/qms/vendor/")) return "Detail Vendor";
  if (pathname.startsWith("/qms/leader/eproc-inbox/") || pathname.startsWith("/qms/leader/sph-mandiri-inbox/")) return "Detail Request";
  if (pathname.startsWith("/qms/sales/eproc/")) return "Form Quotation";
  if (pathname.startsWith("/qms/sales/usulan/")) return "SPH Mandiri";
  if (pathname.startsWith("/qms/leader/approval-request/") || pathname.startsWith("/qms/leader/approval-usulan/")) {
    return "Detail Approval";
  }
  const all = [...SPECIALIST_MENU, ...SALES_MENU, ...LEADER_MENU].flatMap((g) => g.items);
  const exact = all.find((i) => i.href === pathname);
  return exact?.title ?? "QMS";
}
