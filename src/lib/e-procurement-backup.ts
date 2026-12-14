import { buildEProcScope } from "@/lib/e-procurement-query";
import { CLOSED_STATUSES, isClosed } from "@/lib/e-procurement-status";
import type { SpecialistCategory } from "@/lib/roles";
import { addBusinessHours } from "@/lib/sph/model";

/** Lama request dibiarkan tanpa klaim sebelum PIC backup boleh melihat dan mengambilnya. */
export const BACKUP_WAIT_HOURS = 4;

export type BackupRule = {
  group: SpecialistCategory;
  subKategori: string[];
  primaryUnavailable: boolean;
};

/** Cakupan satu Admin Specialist; groups = null untuk role tanpa batasan. */
export type SpecialistScope = {
  userId: string;
  /** Kategori yang dipegang admin ini. */
  groups: SpecialistCategory[] | null;
  /** Sub-kategori dari groups; null = tanpa batasan, [] = tidak ada yang cocok. */
  subKategori: string[] | null;
  /** Kategori keluarga yang bisa dibackup, hanya terlihat bila dibutuhkan. */
  backupRules: BackupRule[];
  /** Admin Specialist aktif; klaim milik selain mereka boleh diambil alih. */
  activeSpecialistIds: string[];
};

type RequestState = {
  statusUsulan?: unknown;
  tanggalSubmit?: unknown;
  claims?: Record<string, { userId?: string; status?: string } | undefined>;
};

/**
 * Kategori request yang boleh dilihat penampil: milik sendiri, yang dia klaim,
 * dan kategori backup yang sedang butuh pengganti. null = tanpa batasan.
 */
export function visibleGroups(
  scope: SpecialistScope,
  doc: object,
  now: Date = new Date(),
): SpecialistCategory[] | null {
  if (scope.groups === null) return null;
  const { statusUsulan, tanggalSubmit, claims } = doc as RequestState;
  const backup = scope.backupRules.filter(({ group, primaryUnavailable }) => {
    const claim = claims?.[group];
    if (claim?.userId === scope.userId) return true;
    if (isClosed(statusUsulan)) return false;
    if (claim) {
      return claim.status !== "Cancel" && !scope.activeSpecialistIds.includes(claim.userId ?? "");
    }
    if (primaryUnavailable) return true;
    if (typeof tanggalSubmit !== "string" && !(tanggalSubmit instanceof Date)) return false;
    return now >= addBusinessHours(new Date(tanggalSubmit), BACKUP_WAIT_HOURS);
  });
  return [...scope.groups, ...backup.map((r) => r.group)];
}

/** Waktu submit paling akhir yang jeda backup-nya sudah habis pada `now`. */
export function backupCutoff(now: Date): Date {
  // addBusinessHours tidak pernah mundur, jadi batasnya bisa dicari dengan bagi dua.
  let low = now.getTime() - 60 * 24 * 60 * 60 * 1000;
  let high = now.getTime();
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (addBusinessHours(new Date(mid), BACKUP_WAIT_HOURS) <= now) low = mid;
    else high = mid;
  }
  return new Date(low);
}

/** Bentuk filter Mongo dari visibleGroups, untuk daftar request dan opsi filternya. */
export function visibilityFilter(
  scope: SpecialistScope,
  now: Date = new Date(),
): Record<string, unknown> {
  const own = buildEProcScope(scope.subKategori);
  if (scope.groups === null || scope.backupRules.length === 0) return own;

  const open = CLOSED_STATUSES.map((s) => ({ statusUsulan: { $regex: `^${s}$`, $options: "i" } }));
  const cutoff = backupCutoff(now).toISOString();

  const backup = scope.backupRules.map(({ group, subKategori, primaryUnavailable }) => {
    const claim = `claims.${group}`;
    return {
      $and: [
        buildEProcScope(subKategori),
        {
          $or: [
            { [`${claim}.userId`]: scope.userId },
            {
              $and: [
                { $nor: open },
                {
                  $or: [
                    {
                      [claim]: { $exists: false },
                      ...(primaryUnavailable ? {} : { tanggalSubmit: { $lte: cutoff } }),
                    },
                    {
                      [`${claim}.userId`]: { $exists: true, $nin: scope.activeSpecialistIds },
                      [`${claim}.status`]: { $ne: "Cancel" },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
  });
  return { $or: [own, ...backup] };
}
