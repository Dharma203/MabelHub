import { normalizeStatus } from "@/lib/e-procurement-status";
import { CATEGORY_LABELS } from "@/lib/roles";

export type FlowState = "done" | "active" | "hold" | "stopped" | "todo";

export type FlowStep = {
  id: string;
  /** Urutan tahap; kartu dengan stage sama dikerjakan paralel. */
  stage: number;
  title: string;
  state: FlowState;
  /** Nama pelaksana; kosong bila belum ada. */
  pic: string;
  details: string[];
  date?: string | null;
};

type FlowItem = { kategori?: string; statusBarangAdmin?: string; statusApprovalItem?: string };

export type FlowRow = {
  requestor?: string;
  statusUsulan?: string | null;
  statusAkhir?: string | null;
  tanggalSubmit?: string | null;
  sphReleasedAt?: string | null;
  claims?: { group: string; fullName: string; status?: string }[];
  items?: FlowItem[];
};

/** Nama dari server: Leader Specialist dan calon Admin Specialist per kategori. */
export type FlowPics = { leaders: string[]; candidates: Record<string, string[]> };

const lower = (v: unknown) => String(v ?? "").trim().toLowerCase();

/** Status akhir yang berarti SPH sudah keluar, termasuk nilai lama pasca-SPH. */
const RELEASED = ["rilis sph", "rilis kontrak", "barang terkirim", "terbit bast"];

const isDone = (it: FlowItem) => lower(it.statusBarangAdmin) === "done";
const isCancel = (it: FlowItem) => lower(it.statusBarangAdmin) === "cancel";
const isRevisi = (it: FlowItem) => lower(it.statusBarangAdmin) === "revisi" || lower(it.statusApprovalItem) === "revisi";

/** Satu kartu per Admin Specialist (pemegang klaim); kategori tanpa klaim digabung per daftar calon PIC yang sama. */
function specialistSteps(row: FlowRow, released: boolean, candidates: FlowPics["candidates"]): FlowStep[] {
  const claims = new Map((row.claims ?? []).map((c) => [c.group, c]));
  const itemsOf = new Map<string, FlowItem[]>();
  for (const it of row.items ?? []) {
    const group = it.kategori ?? "";
    itemsOf.set(group, [...(itemsOf.get(group) ?? []), it]);
  }
  const cards = new Map<string, { claimed: boolean; pic: string; groups: string[] }>();
  for (const group of new Set([...claims.keys(), ...itemsOf.keys()])) {
    const owner = claims.get(group)?.fullName;
    const names = (candidates[group] ?? []).join(", ");
    const pic = owner || (names ? `Belum diambil (${names})` : "Belum diambil");
    const card = cards.get(pic) ?? { claimed: !!owner, pic, groups: [] };
    card.groups.push(group);
    cards.set(pic, card);
  }
  if (cards.size === 0) cards.set("", { claimed: false, pic: "Belum diambil", groups: [] });

  return [...cards.values()].map(({ claimed, pic, groups }) => {
    const items = groups.flatMap((g) => itemsOf.get(g) ?? []);
    const live = items.filter((it) => !isCancel(it));
    const statuses = groups.map((g) => claims.get(g)?.status);
    const cancelled = normalizeStatus(row.statusUsulan) === "Cancel" || (items.length > 0 && live.length === 0);
    const finished = released || (live.length > 0 ? live.every((it) => isDone(it) && !isRevisi(it)) : statuses.includes("Done"));
    const state: FlowState = cancelled
      ? "stopped"
      : finished
        ? "done"
        : statuses.includes("Hold") || normalizeStatus(row.statusUsulan) === "Hold"
          ? "hold"
          : claimed || live.some((it) => lower(it.statusBarangAdmin))
            ? "active"
            : "todo";
    return {
      id: `kerja:${pic}`,
      stage: 1,
      title: "Admin Specialist",
      state,
      pic,
      details: groups.map((g) => {
        const own = (itemsOf.get(g) ?? []).filter((it) => !isCancel(it));
        const label = (CATEGORY_LABELS as Record<string, string>)[g] ?? (g || "Tanpa kategori");
        return `${label}: ${own.filter(isDone).length}/${own.length} barang selesai`;
      }),
    };
  });
}

/** Tahapan satu request dari masuk sampai SPH, dari data baris daftar + nama PIC. */
export function requestFlow(row: FlowRow, pics: FlowPics = { leaders: [], candidates: {} }): FlowStep[] {
  const final = lower(row.statusAkhir);
  const live = (row.items ?? []).filter((it) => !isCancel(it));
  const done = live.filter(isDone).length;
  const approved = live.filter((it) => lower(it.statusApprovalItem) === "approve").length;
  const revisi = live.some(isRevisi) || final === "revisi";
  const released = RELEASED.some((s) => final.includes(s));
  const cancelled = normalizeStatus(row.statusUsulan) === "Cancel" || final === "cancel";

  const approval: FlowState =
    released || (live.length > 0 && approved === live.length && done === live.length)
      ? "done"
      : cancelled
        ? "stopped"
        : final === "hold" || revisi
          ? "hold"
          : done > 0
            ? "active"
            : "todo";

  const leader = pics.leaders.join(", ") || "Leader Specialist";

  return [
    { id: "masuk", stage: 0, title: "Request masuk", state: "done", pic: row.requestor ?? "", details: [], date: row.tanggalSubmit },
    ...specialistSteps(row, released, pics.candidates),
    {
      id: "approval",
      stage: 2,
      title: "Approval Leader",
      state: approval,
      pic: leader,
      details: [
        revisi && !released
          ? "Diminta revisi ke Admin Specialist"
          : final === "hold"
            ? "Ditahan Leader"
            : final === "cancel"
              ? "Dibatalkan Leader"
              : `${released ? live.length : approved}/${live.length} barang disetujui`,
      ],
    },
    {
      id: "sph",
      stage: 3,
      title: "Rilis SPH",
      state: released ? "done" : final === "partial sph" ? "active" : "todo",
      pic: leader,
      details: [released ? String(row.statusAkhir) : final === "partial sph" ? "Partial SPH" : "Belum dirilis"],
      date: released ? row.sphReleasedAt : null,
    },
  ];
}
