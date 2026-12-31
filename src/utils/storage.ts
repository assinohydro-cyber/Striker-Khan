import type { User } from 'firebase/auth';
import { auth } from '../firebase';
import type {
  CustomSoundMeta,
  CustomSoundRecord,
  DraftTeamSetup,
  MatchRecord,
  Player,
  SoundCategory,
  SoundPrefs,
} from '../types/game';
import {
  deleteCloudSoundFromFirestore,
  downloadCloudSoundBlob,
  fetchPublishedCloudSoundCatalog,
  publishSoundToCloud,
  updateCloudSoundMetadata,
} from './cloudSounds';
import {
  clearAllUserCloudOverrides,
  deletePrivateUserSoundFromCloud,
  downloadUserPrivateSoundBlob,
  fetchUserCloudOverrides,
  fetchUserPrivateSoundCatalog,
  updatePrivateUserSoundMetadata,
  uploadPrivateUserSoundToCloud,
  upsertUserCloudOverride,
} from './userCloudData';
import { normalizeHeadImageUrl } from './defaultCharacters';

const PLAYERS_BASE_KEY = 'striker_khan_players_v1';
const MATCHES_BASE_KEY = 'striker_khan_matches_v1';
const DRAFT_BASE_KEY = 'striker_khan_draft_v1';
const SOUND_PREFS_BASE_KEY = 'striker_khan_sound_prefs_v1';
const DELETED_CLOUD_IDS_BASE_KEY = 'striker_khan_deleted_cloud_ids_v1';
const CLOUD_OVERRIDES_BASE_KEY = 'striker_khan_cloud_overrides_v1';
const PURGED_SYNTH_SEED_KEY = 'striker_khan_purged_synth_v1';
const LEGACY_CLAIMED_KEY = 'striker_khan_legacy_claimed_v1';

const SYNTH_SEED_IDS = new Set([
  'def_mock_1',
  'def_mock_2',
  'def_mock_3',
  'def_cry_1',
  'def_cry_2',
  'def_cry_3',
  'def_win_1',
  'def_win_2',
]);

const DB_NAME = 'striker_khan_audio_db';
const DB_VERSION = 1;
const SOUND_STORE = 'sounds';

let activeUid: string | null = null;
let guestModeActive = false;
let guestSoundRecords = new Map<string, CustomSoundRecord>();
let guestDeletedCloudIds = new Set<string>();
let guestCloudOverrides: CloudOverrideMap = {};
let cloudSyncInFlight: Promise<{ cloudCount: number; downloadedCount: number; ok: boolean }> | null = null;
let synthPurgeDone = false;

export function setGuestStorageMode(enabled: boolean): void {
  guestModeActive = enabled;
  guestSoundRecords = new Map();
  guestDeletedCloudIds = new Set();
  guestCloudOverrides = {};
  cloudSyncInFlight = null;
  if (enabled) {
    activeUid = null;
  }
}

export function isGuestStorageMode(): boolean {
  return guestModeActive;
}

export function setActiveStorageUser(uid: string | null): void {
  activeUid = uid;
  cloudSyncInFlight = null;
}

function scopedKey(base: string, uidOverride?: string | null): string {
  const uid = uidOverride !== undefined ? uidOverride : activeUid;
  return uid ? `${base}__${uid}` : base;
}

function isVerifiedUser(user: User | null | undefined): user is User {
  return Boolean(user && user.uid && user.emailVerified);
}

export function loadPlayers(uidOverride?: string | null): Player[] {
  try {
    const raw = localStorage.getItem(scopedKey(PLAYERS_BASE_KEY, uidOverride));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((p: Player) => ({
      ...p,
      headImageDataUrl: normalizeHeadImageUrl(p?.headImageDataUrl),
    }));
  } catch {
    return [];
  }
}

export function savePlayers(players: Player[], uidOverride?: string | null): void {
  if (guestModeActive) return;
  try {
    localStorage.setItem(scopedKey(PLAYERS_BASE_KEY, uidOverride), JSON.stringify(players));
  } catch (err) {
    console.warn('Could not save players to localStorage:', err);
  }
}

export function loadMatches(uidOverride?: string | null): MatchRecord[] {
  if (guestModeActive) return [];
  try {
    const raw = localStorage.getItem(scopedKey(MATCHES_BASE_KEY, uidOverride));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((m: MatchRecord) => ({
      ...m,
      lalPlayers: Array.isArray(m?.lalPlayers)
        ? (m.lalPlayers.map((p) => ({
            ...p,
            headImageDataUrl: normalizeHeadImageUrl(p?.headImageDataUrl),
          })) as MatchRecord['lalPlayers'])
        : m.lalPlayers,
      neelaPlayers: Array.isArray(m?.neelaPlayers)
        ? (m.neelaPlayers.map((p) => ({
            ...p,
            headImageDataUrl: normalizeHeadImageUrl(p?.headImageDataUrl),
          })) as MatchRecord['neelaPlayers'])
        : m.neelaPlayers,
    }));
  } catch {
    return [];
  }
}

export function saveMatches(matches: MatchRecord[], uidOverride?: string | null): void {
  if (guestModeActive) return;
  try {
    localStorage.setItem(scopedKey(MATCHES_BASE_KEY, uidOverride), JSON.stringify(matches));
  } catch (err) {
    console.warn('Could not save matches to localStorage:', err);
  }
}

export function loadDraftSetup(uidOverride?: string | null): DraftTeamSetup {
  const defaultTeamNames = { lal: 'Lal', neela: 'Neela' };
  if (guestModeActive) {
    return { lal: [null, null], neela: [null, null], teamNames: defaultTeamNames, targetScore: 25 };
  }
  const cleanTeamName = (val: unknown, fallback: string) => {
    if (typeof val !== 'string' || !val.trim()) return fallback;
    const stripped = val.replace(/^team\s+/i, '').trim();
    return stripped || fallback;
  };
  try {
    const raw = localStorage.getItem(scopedKey(DRAFT_BASE_KEY, uidOverride));
    if (!raw) {
      return { lal: [null, null], neela: [null, null], teamNames: defaultTeamNames, targetScore: 25 };
    }
    const parsed = JSON.parse(raw);
    return {
      lal: Array.isArray(parsed.lal) ? [parsed.lal[0] ?? null, parsed.lal[1] ?? null] : [null, null],
      neela: Array.isArray(parsed.neela) ? [parsed.neela[0] ?? null, parsed.neela[1] ?? null] : [null, null],
      teamNames: {
        lal: cleanTeamName(parsed.teamNames?.lal, 'Lal'),
        neela: cleanTeamName(parsed.teamNames?.neela, 'Neela'),
      },
      targetScore: typeof parsed.targetScore === 'number' && parsed.targetScore > 0 ? parsed.targetScore : 25,
    };
  } catch {
    return { lal: [null, null], neela: [null, null], teamNames: defaultTeamNames, targetScore: 25 };
  }
}

export function saveDraftSetup(draft: DraftTeamSetup, uidOverride?: string | null): void {
  if (guestModeActive) return;
  try {
    localStorage.setItem(scopedKey(DRAFT_BASE_KEY, uidOverride), JSON.stringify(draft));
  } catch {
    // ignore quota issues for draft
  }
}

export function loadSoundPrefs(uidOverride?: string | null): SoundPrefs {
  if (guestModeActive) return { muted: false, playBuiltInFallback: true, volume: 0.9 };
  try {
    const raw = localStorage.getItem(scopedKey(SOUND_PREFS_BASE_KEY, uidOverride));
    if (!raw) return { muted: false, playBuiltInFallback: true, volume: 0.9 };
    const parsed = JSON.parse(raw);
    return {
      muted: Boolean(parsed.muted),
      playBuiltInFallback: parsed.playBuiltInFallback !== false,
      volume: typeof parsed.volume === 'number' ? Math.max(0, Math.min(1, parsed.volume)) : 0.9,
    };
  } catch {
    return { muted: false, playBuiltInFallback: true, volume: 0.9 };
  }
}

export function saveSoundPrefs(prefs: SoundPrefs, uidOverride?: string | null): void {
  if (guestModeActive) return;
  try {
    localStorage.setItem(scopedKey(SOUND_PREFS_BASE_KEY, uidOverride), JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export function loadDeletedCloudIds(uidOverride?: string | null): Set<string> {
  try {
    const raw = localStorage.getItem(scopedKey(DELETED_CLOUD_IDS_BASE_KEY, uidOverride));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

export function saveDeletedCloudIds(ids: Set<string>, uidOverride?: string | null): void {
  if (guestModeActive) return;
  try {
    localStorage.setItem(
      scopedKey(DELETED_CLOUD_IDS_BASE_KEY, uidOverride),
      JSON.stringify(Array.from(ids))
    );
  } catch {
    // ignore
  }
}

export function markDefaultCharacterHiddenLocal(
  charId: string,
  hidden: boolean,
  uidOverride?: string | null
): void {
  if (guestModeActive) return;
  const ids = loadDeletedCloudIds(uidOverride);
  if (hidden) {
    ids.add(charId);
  } else {
    ids.delete(charId);
  }
  saveDeletedCloudIds(ids, uidOverride);
}

export function clearDefaultCharacterHiddenLocal(uidOverride?: string | null): void {
  if (guestModeActive) return;
  const ids = loadDeletedCloudIds(uidOverride);
  let changed = false;
  for (const id of Array.from(ids)) {
    if (id.startsWith('def_char_')) {
      ids.delete(id);
      changed = true;
    }
  }
  if (changed) {
    saveDeletedCloudIds(ids, uidOverride);
  }
}

type CloudOverrideMap = Record<string, { name?: string; category?: SoundCategory }>;

export function loadCloudOverrides(uidOverride?: string | null): CloudOverrideMap {
  try {
    const raw = localStorage.getItem(scopedKey(CLOUD_OVERRIDES_BASE_KEY, uidOverride));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as CloudOverrideMap) : {};
  } catch {
    return {};
  }
}

function saveCloudOverrides(map: CloudOverrideMap, uidOverride?: string | null): void {
  try {
    localStorage.setItem(scopedKey(CLOUD_OVERRIDES_BASE_KEY, uidOverride), JSON.stringify(map));
  } catch {
    // ignore
  }
}

function openAudioDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB not supported'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SOUND_STORE)) {
        db.createObjectStore(SOUND_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open audio DB'));
  });
}

function normalizeSoundCategory(raw: string): SoundCategory {
  if (raw === 'cry') return 'cry';
  if (raw === 'win_music') return 'win_music';
  return 'mock_any';
}

async function purgeLegacySynthSeedsOnce(): Promise<void> {
  if (synthPurgeDone) return;
  synthPurgeDone = true;
  try {
    if (localStorage.getItem(PURGED_SYNTH_SEED_KEY) === '1') return;
  } catch {
    // continue
  }

  try {
    const db = await openAudioDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SOUND_STORE, 'readwrite');
      const store = tx.objectStore(SOUND_STORE);
      for (const synthId of SYNTH_SEED_IDS) {
        store.delete(synthId);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    try {
      localStorage.setItem(PURGED_SYNTH_SEED_KEY, '1');
    } catch {
      // ignore
    }
  } catch {
    // ignore
  }
}

async function readAllRecordsRaw(): Promise<CustomSoundRecord[]> {
  await purgeLegacySynthSeedsOnce();
  const db = await openAudioDb();
  return await new Promise((resolve, reject) => {
    const tx = db.transaction(SOUND_STORE, 'readonly');
    const store = tx.objectStore(SOUND_STORE);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as CustomSoundRecord[]) || []);
    req.onerror = () => reject(req.error);
  });
}

async function putSoundRecord(record: CustomSoundRecord): Promise<void> {
  const db = await openAudioDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SOUND_STORE, 'readwrite');
    const store = tx.objectStore(SOUND_STORE);
    const req = store.put(record);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function deleteSoundRecordRaw(id: string): Promise<void> {
  const db = await openAudioDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SOUND_STORE, 'readwrite');
    const store = tx.objectStore(SOUND_STORE);
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function claimLegacyLocalSoundsForUser(user: User): Promise<CustomSoundRecord[]> {
  try {
    if (localStorage.getItem(LEGACY_CLAIMED_KEY) === '1') {
      return [];
    }
  } catch {
    // proceed
  }

  const all = await readAllRecordsRaw();
  const unclaimed = all.filter((r) => !r.userId && !r.isCloudDefault);
  const migrated: CustomSoundRecord[] = [];

  for (const rec of unclaimed) {
    const tagged: CustomSoundRecord = { ...rec, userId: user.uid };
    await putSoundRecord(tagged);
    migrated.push(tagged);
  }

  // Also migrate any pre-login un-tagged cached cloud defaults to remove legacy collisions
  for (const rec of all) {
    if (!rec.userId && rec.isCloudDefault) {
      await deleteSoundRecordRaw(rec.id);
    }
  }

  try {
    localStorage.setItem(LEGACY_CLAIMED_KEY, '1');
  } catch {
    // ignore
  }
  return migrated;
}

export function readAndClearLegacyLocalData(): {
  players: Player[];
  matches: MatchRecord[];
  draft: DraftTeamSetup | null;
  soundPrefs: SoundPrefs | null;
  deletedCloudIds: string[];
  cloudOverrides: CloudOverrideMap;
} {
  const hasRaw = (key: string) => Boolean(localStorage.getItem(key));
  const players = hasRaw(PLAYERS_BASE_KEY) ? loadPlayers(null) : [];
  const matches = hasRaw(MATCHES_BASE_KEY) ? loadMatches(null) : [];
  const draft = hasRaw(DRAFT_BASE_KEY) ? loadDraftSetup(null) : null;
  const soundPrefs = hasRaw(SOUND_PREFS_BASE_KEY) ? loadSoundPrefs(null) : null;
  const deletedCloudIds = hasRaw(DELETED_CLOUD_IDS_BASE_KEY)
    ? Array.from(loadDeletedCloudIds(null))
    : [];
  const cloudOverrides = hasRaw(CLOUD_OVERRIDES_BASE_KEY)
    ? loadCloudOverrides(null)
    : {};

  try {
    localStorage.removeItem(PLAYERS_BASE_KEY);
    localStorage.removeItem(MATCHES_BASE_KEY);
    localStorage.removeItem(DRAFT_BASE_KEY);
    localStorage.removeItem(SOUND_PREFS_BASE_KEY);
    localStorage.removeItem(DELETED_CLOUD_IDS_BASE_KEY);
    localStorage.removeItem(CLOUD_OVERRIDES_BASE_KEY);
  } catch {
    // ignore
  }

  return { players, matches, draft, soundPrefs, deletedCloudIds, cloudOverrides };
}

function getRecordsForCurrentUser(all: CustomSoundRecord[], uid: string | null): CustomSoundRecord[] {
  if (!uid) return [];
  return all.filter((r) => r.userId === uid);
}

export async function syncCloudDefaultSounds(options?: {
  force?: boolean;
  user?: User | null;
  guest?: boolean;
}): Promise<{ cloudCount: number; downloadedCount: number; ok: boolean }> {
  const force = Boolean(options?.force);
  const isGuest = Boolean(options?.guest || guestModeActive);
  const user = options?.user ?? auth.currentUser;
  const uid = isGuest ? '__guest__' : user?.uid ?? activeUid;
  if (!uid) {
    return { cloudCount: 0, downloadedCount: 0, ok: true };
  }

  if (!force && cloudSyncInFlight) {
    return cloudSyncInFlight;
  }

  const runSync = async (): Promise<{
    cloudCount: number;
    downloadedCount: number;
    ok: boolean;
  }> => {
    try {
      const catalog = await fetchPublishedCloudSoundCatalog();

      if (isGuest) {
        const byCloudId = new Map<string, CustomSoundRecord>();
        for (const rec of guestSoundRecords.values()) {
          if (rec.isCloudDefault && rec.cloudId) {
            byCloudId.set(rec.cloudId, rec);
          }
        }

        let downloadedCount = 0;
        const catalogIds = new Set(catalog.map((item) => item.id));

        for (const item of catalog) {
          if (guestDeletedCloudIds.has(item.id)) {
            const existingDeleted = byCloudId.get(item.id);
            if (existingDeleted) {
              guestSoundRecords.delete(existingDeleted.id);
            }
            continue;
          }

          const override = guestCloudOverrides[item.id];
          const desiredName = override?.name?.trim() || item.name;
          const desiredCategory = override?.category ?? item.category;

          const existing = byCloudId.get(item.id);
          if (existing && existing.cloudUpdatedAtMs === item.updatedAtMs && !force) {
            if (existing.name !== desiredName || existing.category !== desiredCategory) {
              guestSoundRecords.set(existing.id, {
                ...existing,
                name: desiredName,
                category: desiredCategory,
              });
            }
            continue;
          }

          const blob = await downloadCloudSoundBlob(item.id, item.mimeType);
          const record: CustomSoundRecord = {
            id: `cloud_guest_${item.id}`,
            name: desiredName,
            category: desiredCategory,
            mimeType: item.mimeType || blob.type || 'audio/mpeg',
            createdAt: existing?.createdAt ?? item.updatedAtMs,
            cloudId: item.id,
            cloudUpdatedAtMs: item.updatedAtMs,
            isCloudDefault: true,
            userId: '__guest__',
            blob,
          };
          guestSoundRecords.set(record.id, record);
          downloadedCount += 1;
        }

        for (const rec of Array.from(guestSoundRecords.values())) {
          if (rec.isCloudDefault && rec.cloudId && !catalogIds.has(rec.cloudId)) {
            guestSoundRecords.delete(rec.id);
          }
        }

        return { cloudCount: catalog.length, downloadedCount, ok: true };
      }

      const allRecords = await readAllRecordsRaw();
      const userRecords = getRecordsForCurrentUser(allRecords, uid);

      // Sync cloud overrides from Firestore if verified user
      const deletedIds = loadDeletedCloudIds(uid);
      const overrides = loadCloudOverrides(uid);

      if (isVerifiedUser(user)) {
        try {
          const remoteOverrides = await fetchUserCloudOverrides(user.uid);
          for (const ov of remoteOverrides) {
            if (ov.hidden) {
              deletedIds.add(ov.cloudId);
            } else {
              deletedIds.delete(ov.cloudId);
            }
            if (ov.customName || ov.customCategory) {
              overrides[ov.cloudId] = {
                ...(ov.customName ? { name: ov.customName } : {}),
                ...(ov.customCategory ? { category: ov.customCategory } : {}),
              };
            }
          }
          saveDeletedCloudIds(deletedIds, uid);
          saveCloudOverrides(overrides, uid);
        } catch (err) {
          console.warn('Could not sync cloud overrides:', err);
        }
      }

      const byCloudId = new Map<string, CustomSoundRecord>();
      for (const rec of userRecords) {
        if (rec.isCloudDefault && rec.cloudId) {
          byCloudId.set(rec.cloudId, rec);
        }
      }

      let downloadedCount = 0;
      const catalogIds = new Set(catalog.map((item) => item.id));

      for (const item of catalog) {
        if (deletedIds.has(item.id)) {
          const existingDeleted = byCloudId.get(item.id);
          if (existingDeleted) {
            await deleteSoundRecordRaw(existingDeleted.id);
          }
          continue;
        }

        const override = overrides[item.id];
        const desiredName = override?.name?.trim() || item.name;
        const desiredCategory = override?.category ?? item.category;

        const existing = byCloudId.get(item.id);
        if (existing && existing.cloudUpdatedAtMs === item.updatedAtMs && !force) {
          if (
            existing.name !== desiredName ||
            existing.category !== desiredCategory ||
            !existing.isCloudDefault ||
            existing.userId !== uid
          ) {
            await putSoundRecord({
              ...existing,
              name: desiredName,
              category: desiredCategory,
              isCloudDefault: true,
              userId: uid,
            });
          }
          continue;
        }

        const blob = await downloadCloudSoundBlob(item.id, item.mimeType);
        const record: CustomSoundRecord = {
          id: `cloud_${uid}_${item.id}`,
          name: desiredName,
          category: desiredCategory,
          mimeType: item.mimeType || blob.type || 'audio/mpeg',
          createdAt: existing?.createdAt ?? item.updatedAtMs,
          cloudId: item.id,
          cloudUpdatedAtMs: item.updatedAtMs,
          isCloudDefault: true,
          userId: uid,
          blob,
        };
        await putSoundRecord(record);
        downloadedCount += 1;
      }

      // Remove cached cloud defaults that the owner deleted/unpublished from the cloud
      for (const rec of userRecords) {
        if (rec.isCloudDefault && rec.cloudId && !catalogIds.has(rec.cloudId)) {
          await deleteSoundRecordRaw(rec.id);
        }
      }

      // Sync user's private cloud sounds
      if (isVerifiedUser(user)) {
        try {
          const privateCatalog = await fetchUserPrivateSoundCatalog(user.uid);
          const privateCatalogIds = new Set(privateCatalog.map((p) => p.id));
          const byPrivateId = new Map<string, CustomSoundRecord>();
          for (const rec of userRecords) {
            if (!rec.isCloudDefault) {
              byPrivateId.set(rec.id, rec);
            }
          }

          for (const item of privateCatalog) {
            const existingPriv = byPrivateId.get(item.id);
            if (existingPriv && existingPriv.cloudUpdatedAtMs === item.updatedAtMs && !force) {
              if (existingPriv.name !== item.name || existingPriv.category !== item.category) {
                await putSoundRecord({
                  ...existingPriv,
                  name: item.name,
                  category: item.category,
                });
              }
              continue;
            }
            const blob = await downloadUserPrivateSoundBlob(user.uid, item.id, item.mimeType);
            await putSoundRecord({
              id: item.id,
              name: item.name,
              category: item.category,
              mimeType: item.mimeType || blob.type || 'audio/mpeg',
              createdAt: item.createdAtMs,
              cloudUpdatedAtMs: item.updatedAtMs,
              isCloudDefault: false,
              userId: user.uid,
              blob,
            });
            downloadedCount += 1;
          }

          // Upload any local-only private sounds for this user that aren't in cloud yet
          for (const rec of userRecords) {
            if (!rec.isCloudDefault && !privateCatalogIds.has(rec.id) && !rec.cloudUpdatedAtMs) {
              const { updatedAtMs } = await uploadPrivateUserSoundToCloud(user, rec);
              await putSoundRecord({
                ...rec,
                cloudUpdatedAtMs: updatedAtMs,
              });
            }
          }
        } catch (err) {
          console.warn('Could not sync private user sounds:', err);
        }
      }

      return { cloudCount: catalog.length, downloadedCount, ok: true };
    } catch (err) {
      console.warn('Cloud sound sync skipped or failed:', err);
      return { cloudCount: 0, downloadedCount: 0, ok: false };
    } finally {
      cloudSyncInFlight = null;
    }
  };

  cloudSyncInFlight = runSync();
  return cloudSyncInFlight;
}

export async function restoreCloudDefaultsForMe(): Promise<{
  cloudCount: number;
  downloadedCount: number;
  ok: boolean;
}> {
  if (guestModeActive) {
    guestDeletedCloudIds = new Set(
      Array.from(guestDeletedCloudIds).filter((id) => id.startsWith('def_char_'))
    );
    guestCloudOverrides = {};
    return syncCloudDefaultSounds({ force: true, guest: true });
  }
  const user = auth.currentUser;
  const uid = user?.uid ?? activeUid;
  const preservedCharDeletes = new Set(
    Array.from(loadDeletedCloudIds(uid)).filter((id) => id.startsWith('def_char_'))
  );
  saveDeletedCloudIds(preservedCharDeletes, uid);
  saveCloudOverrides({}, uid);
  if (isVerifiedUser(user)) {
    await clearAllUserCloudOverrides(user, 'audio');
  }
  return syncCloudDefaultSounds({ force: true, user });
}

export async function publishOwnerAudioLibraryToCloud(
  onProgress?: (done: number, total: number, label: string) => void
): Promise<{
  uploaded: number;
  updated: number;
  deleted: number;
  totalPublished: number;
}> {
  if (guestModeActive) {
    throw new Error('Publishing is not available in Guest Mode.');
  }
  const user = auth.currentUser;
  const uid = user?.uid ?? activeUid;
  const allRecords = await readAllRecordsRaw();
  const existingRecords = getRecordsForCurrentUser(allRecords, uid);
  const catalog = await fetchPublishedCloudSoundCatalog();
  const deletedIds = loadDeletedCloudIds(uid);
  const overrides = loadCloudOverrides(uid);

  const localOnlyToUpload = existingRecords.filter((r) => !r.isCloudDefault);
  const cloudToUpdate = existingRecords.filter(
    (r) => Boolean(r.isCloudDefault && r.cloudId && overrides[r.cloudId!])
  );
  const cloudIdsToDelete = catalog
    .map((c) => c.id)
    .filter((id) => deletedIds.has(id));

  const totalSteps =
    localOnlyToUpload.length + cloudToUpdate.length + cloudIdsToDelete.length;
  let doneSteps = 0;

  let uploaded = 0;
  for (const rec of localOnlyToUpload) {
    onProgress?.(doneSteps, totalSteps, `Uploading ${rec.name}...`);
    const { cloudId, updatedAtMs } = await publishSoundToCloud(rec);
    const nextRec: CustomSoundRecord = {
      ...rec,
      id: `cloud_${uid}_${cloudId}`,
      cloudId,
      cloudUpdatedAtMs: updatedAtMs,
      isCloudDefault: true,
      userId: uid || undefined,
    };
    await putSoundRecord(nextRec);
    await deleteSoundRecordRaw(rec.id);
    if (isVerifiedUser(user)) {
      await deletePrivateUserSoundFromCloud(user, rec.id).catch(() => {});
    }
    uploaded += 1;
    doneSteps += 1;
  }

  let updated = 0;
  for (const rec of cloudToUpdate) {
    if (!rec.cloudId) continue;
    onProgress?.(doneSteps, totalSteps, `Updating ${rec.name}...`);
    await updateCloudSoundMetadata(rec.cloudId, rec.name, normalizeSoundCategory(rec.category));
    updated += 1;
    doneSteps += 1;
  }

  let deleted = 0;
  for (const cloudId of cloudIdsToDelete) {
    onProgress?.(doneSteps, totalSteps, 'Removing deleted cloud sound...');
    await deleteCloudSoundFromFirestore(cloudId);
    deleted += 1;
    doneSteps += 1;
  }

  const preservedCharDeletes = new Set(
    Array.from(loadDeletedCloudIds(uid)).filter((id) => id.startsWith('def_char_'))
  );
  saveDeletedCloudIds(preservedCharDeletes, uid);
  saveCloudOverrides({}, uid);
  if (isVerifiedUser(user)) {
    await clearAllUserCloudOverrides(user, 'audio').catch(() => {});
  }

  const refreshed = await syncCloudDefaultSounds({ force: true, user });
  return {
    uploaded,
    updated,
    deleted,
    totalPublished: refreshed.cloudCount,
  };
}

export async function getAllCustomSounds(): Promise<CustomSoundMeta[]> {
  try {
    if (guestModeActive) {
      return Array.from(guestSoundRecords.values())
        .map(
          ({
            id,
            name,
            category,
            mimeType,
            createdAt,
            cloudId,
            cloudUpdatedAtMs,
            isCloudDefault,
            userId,
          }) => ({
            id,
            name,
            category: normalizeSoundCategory(category),
            mimeType,
            createdAt,
            cloudId,
            cloudUpdatedAtMs,
            isCloudDefault,
            userId,
          })
        )
        .sort((a, b) => b.createdAt - a.createdAt);
    }
    const uid = auth.currentUser?.uid ?? activeUid;
    const records = getRecordsForCurrentUser(await readAllRecordsRaw(), uid);
    return records
      .map(
        ({
          id,
          name,
          category,
          mimeType,
          createdAt,
          cloudId,
          cloudUpdatedAtMs,
          isCloudDefault,
          userId,
        }) => ({
          id,
          name,
          category: normalizeSoundCategory(category),
          mimeType,
          createdAt,
          cloudId,
          cloudUpdatedAtMs,
          isCloudDefault,
          userId,
        })
      )
      .sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export async function getAllCustomSoundRecords(): Promise<CustomSoundRecord[]> {
  try {
    if (guestModeActive) {
      return Array.from(guestSoundRecords.values()).map((r) => ({
        ...r,
        category: normalizeSoundCategory(r.category),
      }));
    }
    const uid = auth.currentUser?.uid ?? activeUid;
    const records = getRecordsForCurrentUser(await readAllRecordsRaw(), uid);
    return records.map((r) => ({
      ...r,
      category: normalizeSoundCategory(r.category),
    }));
  } catch {
    return [];
  }
}

export async function addCustomSound(
  blob: Blob,
  name: string,
  category: SoundCategory,
  options?: { syncAsOwnerToCloud?: boolean }
): Promise<CustomSoundMeta> {
  if (guestModeActive) {
    const guestRecord: CustomSoundRecord = {
      id: `snd_guest_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      name: name.trim().slice(0, 80) || 'Pashto Clip',
      category,
      mimeType: blob.type || 'audio/mpeg',
      createdAt: Date.now(),
      isCloudDefault: false,
      userId: '__guest__',
      blob,
    };
    guestSoundRecords.set(guestRecord.id, guestRecord);
    return {
      id: guestRecord.id,
      name: guestRecord.name,
      category: guestRecord.category,
      mimeType: guestRecord.mimeType,
      createdAt: guestRecord.createdAt,
      isCloudDefault: false,
      userId: guestRecord.userId,
    };
  }
  const user = auth.currentUser;
  const uid = user?.uid ?? activeUid ?? undefined;
  const baseRecord: CustomSoundRecord = {
    id: `snd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    name: name.trim().slice(0, 80) || 'Pashto Clip',
    category,
    mimeType: blob.type || 'audio/mpeg',
    createdAt: Date.now(),
    isCloudDefault: false,
    userId: uid,
    blob,
  };

  if (options?.syncAsOwnerToCloud) {
    const { cloudId, updatedAtMs } = await publishSoundToCloud(baseRecord);
    const cloudRecord: CustomSoundRecord = {
      ...baseRecord,
      id: `cloud_${uid || 'owner'}_${cloudId}`,
      cloudId,
      cloudUpdatedAtMs: updatedAtMs,
      isCloudDefault: true,
      userId: uid,
    };
    await putSoundRecord(cloudRecord);
    return {
      id: cloudRecord.id,
      name: cloudRecord.name,
      category: cloudRecord.category,
      mimeType: cloudRecord.mimeType,
      createdAt: cloudRecord.createdAt,
      cloudId: cloudRecord.cloudId,
      cloudUpdatedAtMs: cloudRecord.cloudUpdatedAtMs,
      isCloudDefault: true,
      userId: uid,
    };
  }

  let cloudUpdatedAtMs: number | undefined;
  if (isVerifiedUser(user)) {
    const res = await uploadPrivateUserSoundToCloud(user, baseRecord);
    cloudUpdatedAtMs = res.updatedAtMs;
  }

  const savedRecord: CustomSoundRecord = {
    ...baseRecord,
    cloudUpdatedAtMs,
  };
  await putSoundRecord(savedRecord);
  return {
    id: savedRecord.id,
    name: savedRecord.name,
    category: savedRecord.category,
    mimeType: savedRecord.mimeType,
    createdAt: savedRecord.createdAt,
    cloudUpdatedAtMs,
    isCloudDefault: false,
    userId: uid,
  };
}

export async function updateCustomSoundCategory(
  id: string,
  category: SoundCategory,
  options?: { syncAsOwnerToCloud?: boolean }
): Promise<void> {
  if (guestModeActive) {
    const existing = guestSoundRecords.get(id);
    if (!existing) return;
    guestSoundRecords.set(id, { ...existing, category });
    if (existing.isCloudDefault && existing.cloudId) {
      guestCloudOverrides[existing.cloudId] = {
        ...guestCloudOverrides[existing.cloudId],
        category,
      };
    }
    return;
  }

  const db = await openAudioDb();
  const existing = await new Promise<CustomSoundRecord | undefined>((resolve, reject) => {
    const tx = db.transaction(SOUND_STORE, 'readonly');
    const req = tx.objectStore(SOUND_STORE).get(id);
    req.onsuccess = () => resolve(req.result as CustomSoundRecord | undefined);
    req.onerror = () => reject(req.error);
  });
  if (!existing) return;

  existing.category = category;
  await putSoundRecord(existing);

  const user = auth.currentUser;
  const uid = user?.uid ?? activeUid;

  if (existing.isCloudDefault && existing.cloudId) {
    if (options?.syncAsOwnerToCloud) {
      await updateCloudSoundMetadata(existing.cloudId, existing.name, category);
      const overrides = loadCloudOverrides(uid);
      delete overrides[existing.cloudId];
      saveCloudOverrides(overrides, uid);
    } else {
      const overrides = loadCloudOverrides(uid);
      overrides[existing.cloudId] = {
        ...overrides[existing.cloudId],
        category,
      };
      saveCloudOverrides(overrides, uid);
      if (isVerifiedUser(user)) {
        await upsertUserCloudOverride(user, existing.cloudId, {
          customCategory: category,
        });
      }
    }
  } else if (!existing.isCloudDefault && isVerifiedUser(user)) {
    await updatePrivateUserSoundMetadata(user, existing.id, existing.name, category);
  }
}

export async function renameCustomSound(
  id: string,
  nextName: string,
  options?: { syncAsOwnerToCloud?: boolean }
): Promise<void> {
  const trimmed = nextName.trim().slice(0, 80);
  if (!trimmed) return;

  if (guestModeActive) {
    const existing = guestSoundRecords.get(id);
    if (!existing) return;
    guestSoundRecords.set(id, { ...existing, name: trimmed });
    if (existing.isCloudDefault && existing.cloudId) {
      guestCloudOverrides[existing.cloudId] = {
        ...guestCloudOverrides[existing.cloudId],
        name: trimmed,
      };
    }
    return;
  }

  const db = await openAudioDb();
  const existing = await new Promise<CustomSoundRecord | undefined>((resolve, reject) => {
    const tx = db.transaction(SOUND_STORE, 'readonly');
    const req = tx.objectStore(SOUND_STORE).get(id);
    req.onsuccess = () => resolve(req.result as CustomSoundRecord | undefined);
    req.onerror = () => reject(req.error);
  });
  if (!existing) return;

  existing.name = trimmed;
  await putSoundRecord(existing);

  const user = auth.currentUser;
  const uid = user?.uid ?? activeUid;

  if (existing.isCloudDefault && existing.cloudId) {
    if (options?.syncAsOwnerToCloud) {
      await updateCloudSoundMetadata(
        existing.cloudId,
        trimmed,
        normalizeSoundCategory(existing.category)
      );
      const overrides = loadCloudOverrides(uid);
      delete overrides[existing.cloudId];
      saveCloudOverrides(overrides, uid);
    } else {
      const overrides = loadCloudOverrides(uid);
      overrides[existing.cloudId] = {
        ...overrides[existing.cloudId],
        name: trimmed,
      };
      saveCloudOverrides(overrides, uid);
      if (isVerifiedUser(user)) {
        await upsertUserCloudOverride(user, existing.cloudId, {
          customName: trimmed,
        });
      }
    }
  } else if (!existing.isCloudDefault && isVerifiedUser(user)) {
    await updatePrivateUserSoundMetadata(
      user,
      existing.id,
      trimmed,
      normalizeSoundCategory(existing.category)
    );
  }
}

export async function deleteCustomSound(
  id: string,
  options?: { syncAsOwnerToCloud?: boolean }
): Promise<void> {
  if (guestModeActive) {
    const existing = guestSoundRecords.get(id);
    guestSoundRecords.delete(id);
    if (existing?.isCloudDefault && existing.cloudId) {
      delete guestCloudOverrides[existing.cloudId];
      guestDeletedCloudIds.add(existing.cloudId);
    }
    return;
  }

  const db = await openAudioDb();
  const existing = await new Promise<CustomSoundRecord | undefined>((resolve, reject) => {
    const tx = db.transaction(SOUND_STORE, 'readonly');
    const req = tx.objectStore(SOUND_STORE).get(id);
    req.onsuccess = () => resolve(req.result as CustomSoundRecord | undefined);
    req.onerror = () => reject(req.error);
  });

  await deleteSoundRecordRaw(id);

  const user = auth.currentUser;
  const uid = user?.uid ?? activeUid;

  if (existing?.isCloudDefault && existing.cloudId) {
    const overrides = loadCloudOverrides(uid);
    if (overrides[existing.cloudId]) {
      delete overrides[existing.cloudId];
      saveCloudOverrides(overrides, uid);
    }

    if (options?.syncAsOwnerToCloud) {
      await deleteCloudSoundFromFirestore(existing.cloudId);
      const deleted = loadDeletedCloudIds(uid);
      deleted.delete(existing.cloudId);
      saveDeletedCloudIds(deleted, uid);
    } else {
      const deleted = loadDeletedCloudIds(uid);
      deleted.add(existing.cloudId);
      saveDeletedCloudIds(deleted, uid);
      if (isVerifiedUser(user)) {
        await upsertUserCloudOverride(user, existing.cloudId, {
          hidden: true,
          customName: '',
          customCategory: '',
        });
      }
    }
  } else if (existing && !existing.isCloudDefault && isVerifiedUser(user)) {
    await deletePrivateUserSoundFromCloud(user, existing.id);
  }
}

export async function getCustomSoundBlob(id: string): Promise<Blob | null> {
  if (guestModeActive) {
    return guestSoundRecords.get(id)?.blob ?? null;
  }
  try {
    const db = await openAudioDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(SOUND_STORE, 'readonly');
      const store = tx.objectStore(SOUND_STORE);
      const req = store.get(id);
      req.onsuccess = () => {
        const rec = req.result as CustomSoundRecord | undefined;
        resolve(rec?.blob ?? null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}
