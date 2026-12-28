/** Menu sidebar MPMS; terpisah dari `MENUS_BY_ROLE` sehingga tidak mengubah menu modul lain. */
export type MpmsMenuItem = { label: string; href: string; icon: string; badge?: "sph" | "khusus" };

const I = {
  dashboard: "M3 3h7v7H3V3Zm11 0h7v7h-7V3ZM3 14h7v7H3v-7Zm11 0h7v7h-7v-7Z",
  inbox: "M4 4h16l2 9v7H2v-7l2-9Zm1.6 2L4.2 13H9a3 3 0 0 0 6 0h4.8L18.4 6H5.6Z",
  deal: "M4 4h16v12H8l-4 4V4Zm4 4v2h8V8H8Zm0 4v2h5v-2H8Z",
  costing: "M3 5h18v14H3V5Zm2 2v10h14V7H5Zm7 1.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Z",
  special: "M12 1 3 5v6c0 5.5 3.8 10.7 9 12 5.2-1.3 9-6.5 9-12V5l-9-4Zm-1 14-4-4 1.4-1.4L11 12.2l4.6-4.6L17 9l-6 6Z",
  contract: "M6 2h9l5 5v15H6V2Zm8 1.5V8h4.5L14 3.5ZM8 12h8v2H8v-2Zm0 4h8v2H8v-2Z",
  pr: "M9 11l-4 4-2-2 1.4-1.4L5 12.2l2.6-2.6L9 11Zm3-4h9v2h-9V7Zm0 8h9v2h-9v-2ZM3 5h4v4H3V5Zm0 10h4v4H3v-4Z",
  monitor: "M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm1 5v5.4l4 2.4-1 1.7-5-3V7h2Z",
  reference: "M4 3h16v18H4V3Zm2 2v14h12V5H6Zm2 2h8v2H8V7Zm0 4h8v2H8v-2Zm0 4h5v2H8v-2Z",
  activity: "M3 13h4l3-9 4 16 3-7h4v-2h-5.4L14 15.5 10 .5 6.4 11H3v2Z",
  bell: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Zm-8 11h4a2 2 0 0 1-4 0Z",
};

const LETTER_ITEM: MpmsMenuItem = { label: "Surat RFQ & PO", href: "/mpms/surat", icon: I.contract };

export const MPMS_MENU: { title: string; items: MpmsMenuItem[] }[] = [
  {
    title: "Workspace",
    items: [
      { label: "Dashboard", href: "/mpms", icon: I.dashboard },
      { label: "SPH Released", href: "/mpms/sph", icon: I.inbox, badge: "sph" },
    ],
  },
  {
    title: "Komersial",
    items: [
      { label: "Deal & Negosiasi", href: "/mpms/deal", icon: I.deal },
      { label: "Costing & Margin", href: "/mpms/costing", icon: I.costing },
      { label: "Harga Khusus", href: "/mpms/harga-khusus", icon: I.special, badge: "khusus" },
      { label: "Kontrak & Perubahan Harga", href: "/mpms/kontrak", icon: I.contract },
    ],
  },
  {
    title: "Pengadaan",
    items: [
      { label: "Purchase Requisition", href: "/mpms/pr", icon: I.pr },
      LETTER_ITEM,
      { label: "Monitoring Proyek", href: "/mpms/monitoring", icon: I.monitor },
      { label: "Referensi Supplier & Harga", href: "/mpms/referensi", icon: I.reference },
    ],
  },
  {
    title: "Activity",
    items: [
      { label: "Riwayat Aktivitas", href: "/mpms/aktivitas", icon: I.activity },
      { label: "Notifikasi", href: "/mpms/notifikasi", icon: I.bell },
    ],
  },
];

/** Admin Purchasing hanya mengurus surat ke vendor. */
export const PURCHASING_MENU: (typeof MPMS_MENU)[number] = { title: "Pengadaan", items: [LETTER_ITEM] };

export const APPROVAL_MENU: (typeof MPMS_MENU)[number] = {
  title: "Leader",
  items: [{ label: "Persetujuan", href: "/mpms/persetujuan", icon: I.special }],
};

export const titleFor = (pathname: string) =>
  [...MPMS_MENU, APPROVAL_MENU].flatMap((g) => g.items).find((i) => i.href === pathname)?.label ??
  (pathname.startsWith(`${APPROVAL_MENU.items[0].href}/`) ? "Detail Request" : "Detail Proyek");
