/** Pengaturan aplikasi yang bisa diubah Superadmin dari halaman /settings. */
import type { Db } from "mongodb";

export const SETTINGS_COLLECTION = "app_settings";
const EPROC_EMAIL_KEY = "eproc_email";

type SettingDoc = { key: string; enabled: boolean; updated_at: Date; updated_by: string };

/** Tanpa dokumen berarti nonaktif. */
export async function isEprocEmailEnabled(db: Db): Promise<boolean> {
  const doc = await db.collection<SettingDoc>(SETTINGS_COLLECTION).findOne({ key: EPROC_EMAIL_KEY });
  return doc?.enabled === true;
}

export async function setEprocEmailEnabled(db: Db, enabled: boolean, actor: string): Promise<void> {
  await db
    .collection<SettingDoc>(SETTINGS_COLLECTION)
    .findOneAndUpdate(
      { key: EPROC_EMAIL_KEY },
      { $set: { enabled, updated_at: new Date(), updated_by: actor } },
      { upsert: true },
    );
}
