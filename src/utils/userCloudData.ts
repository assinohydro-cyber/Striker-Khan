import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  deleteDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  CustomSoundRecord,
  DraftTeamSetup,
  MatchRecord,
  Player,
  PlayerSnapshot,
  SoundCategory,
  SoundPrefs,
  TeamId,
} from '../types/game';
import { normalizeHeadImageUrl } from './defaultCharacters';
import { DEFAULT_TEAM_NAMES, resolveDraftTeamName } from './teamNames';

const RAW_CHUNK_BYTES = 380 * 1024;
const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
const MAX_CHUNKS = 30;
const MAX_HEAD_URL_CHARS = 600000;

const ensuredRootUids = new Set<string>();
const knownSettingsExistUids = new Set<string>();

function sanitizeCategory(raw: unknown): SoundCategory {
  if (raw === 'cry') return 'cry';
  if (raw === 'win_music') return 'win_music';
  return 'mock_any';
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const sliceLen = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += sliceLen) {
    const sub = bytes.subarray(i, i + sliceLen);
    parts.push(String.fromCharCode(...sub));
  }
  return btoa(parts.join(''));
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function isValidSafeDocId(id: string): boolean {
  return id.length >= 1 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

export async function ensureUserRootDocument(user: User): Promise<void> {
  if (!user.uid || ensuredRootUids.has(user.uid)) return;
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        email: (user.email || 'user@strikerkhan.app').slice(0, 200),
        displayName: (user.displayName || '').slice(0, 100),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    ensuredRootUids.add(user.uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchUserPlayers(uid: string): Promise<Player[]> {
  const path = `users/${uid}/players`;
  try {
    const q = query(
      collection(db, 'users', uid, 'players'),
      where('ownerUid', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        const head =
          typeof data.headImageDataUrl === 'string' && data.headImageDataUrl.length > 0
            ? normalizeHeadImageUrl(data.headImageDataUrl)
            : undefined;
        const outfit =
          typeof data.outfitVariant === 'number'
            ? (Math.max(0, Math.min(7, Math.round(data.outfitVariant))) as Player['outfitVariant'])
            : 0;
        return {
          id: d.id,
          name: typeof data.name === 'string' ? data.name : 'Player',
          headImageDataUrl: head,
          outfitVariant: outfit,
          createdAt: typeof data.createdAtMs === 'number' ? data.createdAtMs : Date.now(),
        };
      })
      .sort((a, b) => a.createdAt - b.createdAt);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveUserPlayerToCloud(user: User, player: Player): Promise<void> {
  if (!isValidSafeDocId(player.id)) return;
  await ensureUserRootDocument(user);
  const path = `users/${user.uid}/players/${player.id}`;
  const cleanName = player.name.trim().slice(0, 60) || 'Player';
  const cleanHead =
    player.headImageDataUrl && player.headImageDataUrl.length <= MAX_HEAD_URL_CHARS
      ? player.headImageDataUrl
      : '';
  const outfitVariant = Math.max(0, Math.min(7, Math.round(player.outfitVariant)));
  const createdAtMs = Math.max(0, Math.round(player.createdAt || Date.now()));

  try {
    const ref = doc(db, 'users', user.uid, 'players', player.id);
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        name: cleanName,
        headImageDataUrl: cleanHead,
        outfitVariant,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        name: cleanName,
        headImageDataUrl: cleanHead,
        outfitVariant,
        createdAtMs,
        ownerUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteUserPlayerFromCloud(user: User, playerId: string): Promise<void> {
  if (!isValidSafeDocId(playerId)) return;
  await ensureUserRootDocument(user);
  const path = `users/${user.uid}/players/${playerId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'players', playerId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function sanitizePlayerSnapshotsForMatch(
  snapshots: [PlayerSnapshot, PlayerSnapshot],
  maxHeadCharsPerPlayer: number
): [PlayerSnapshot, PlayerSnapshot] {
  const cleanOne = (p: PlayerSnapshot): PlayerSnapshot => {
    const out: PlayerSnapshot = {
      id: p.id,
      name: (p.name || 'Player').slice(0, 60),
      outfitVariant: Math.max(0, Math.min(7, Math.round(p.outfitVariant ?? 0))) as Player['outfitVariant'],
    };
    if (p.headImageDataUrl && p.headImageDataUrl.length <= maxHeadCharsPerPlayer) {
      out.headImageDataUrl = p.headImageDataUrl;
    }
    return out;
  };
  return [cleanOne(snapshots[0]), cleanOne(snapshots[1])];
}

export async function fetchUserMatches(uid: string): Promise<MatchRecord[]> {
  const path = `users/${uid}/matches`;
  try {
    const q = query(
      collection(db, 'users', uid, 'matches'),
      where('ownerUid', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          dateIso: typeof data.dateIso === 'string' ? data.dateIso : new Date().toISOString(),
          targetScore: typeof data.targetScore === 'number' ? data.targetScore : 25,
          totalBoards: typeof data.totalBoards === 'number' ? data.totalBoards : 0,
          winner: (data.winner === 'neela' ? 'neela' : 'lal') as TeamId,
          lalTeamName:
            typeof data.lalTeamName === 'string' && data.lalTeamName.trim()
              ? data.lalTeamName
              : DEFAULT_TEAM_NAMES.lal,
          neelaTeamName:
            typeof data.neelaTeamName === 'string' && data.neelaTeamName.trim()
              ? data.neelaTeamName
              : DEFAULT_TEAM_NAMES.neela,
          lalScore: typeof data.lalScore === 'number' ? data.lalScore : 0,
          neelaScore: typeof data.neelaScore === 'number' ? data.neelaScore : 0,
          lalPlayers: Array.isArray(data.lalPlayers)
            ? (data.lalPlayers.map((p: PlayerSnapshot) => ({
                ...p,
                headImageDataUrl: normalizeHeadImageUrl(p?.headImageDataUrl),
              })) as [PlayerSnapshot, PlayerSnapshot])
            : (data.lalPlayers as [PlayerSnapshot, PlayerSnapshot]),
          neelaPlayers: Array.isArray(data.neelaPlayers)
            ? (data.neelaPlayers.map((p: PlayerSnapshot) => ({
                ...p,
                headImageDataUrl: normalizeHeadImageUrl(p?.headImageDataUrl),
              })) as [PlayerSnapshot, PlayerSnapshot])
            : (data.neelaPlayers as [PlayerSnapshot, PlayerSnapshot]),
          boards: Array.isArray(data.boards) ? data.boards : [],
        };
      })
      .sort((a, b) => b.dateIso.localeCompare(a.dateIso));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveUserMatchToCloud(user: User, match: MatchRecord): Promise<void> {
  if (!isValidSafeDocId(match.id) || match.boards.length === 0) return;
  await ensureUserRootDocument(user);
  const path = `users/${user.uid}/matches/${match.id}`;

  const totalHeadsLength =
    [...match.lalPlayers, ...match.neelaPlayers].reduce(
      (sum, p) => sum + (p.headImageDataUrl?.length ?? 0),
      0
    );
  const perPlayerHeadLimit = totalHeadsLength > 650000 ? 0 : 180000;

  try {
    const ref = doc(db, 'users', user.uid, 'matches', match.id);
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        boards: match.boards.slice(0, 500),
        totalBoards: Math.max(1, Math.min(500, match.boards.length)),
        lalScore: Math.max(0, Math.min(1000, Math.round(match.lalScore))),
        neelaScore: Math.max(0, Math.min(1000, Math.round(match.neelaScore))),
        winner: match.winner === 'neela' ? 'neela' : 'lal',
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        dateIso: match.dateIso.slice(0, 40),
        targetScore: Math.max(1, Math.min(500, Math.round(match.targetScore))),
        totalBoards: Math.max(1, Math.min(500, match.boards.length)),
        winner: match.winner === 'neela' ? 'neela' : 'lal',
        lalTeamName:
          (match.lalTeamName || DEFAULT_TEAM_NAMES.lal).trim().slice(0, 40) ||
          DEFAULT_TEAM_NAMES.lal,
        neelaTeamName:
          (match.neelaTeamName || DEFAULT_TEAM_NAMES.neela).trim().slice(0, 40) ||
          DEFAULT_TEAM_NAMES.neela,
        lalScore: Math.max(0, Math.min(1000, Math.round(match.lalScore))),
        neelaScore: Math.max(0, Math.min(1000, Math.round(match.neelaScore))),
        lalPlayers: sanitizePlayerSnapshotsForMatch(match.lalPlayers, perPlayerHeadLimit),
        neelaPlayers: sanitizePlayerSnapshotsForMatch(match.neelaPlayers, perPlayerHeadLimit),
        boards: match.boards.slice(0, 500),
        ownerUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteUserMatchFromCloud(user: User, matchId: string): Promise<void> {
  if (!isValidSafeDocId(matchId)) return;
  await ensureUserRootDocument(user);
  const path = `users/${user.uid}/matches/${matchId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'matches', matchId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function sanitizeDraftForCloud(draft: DraftTeamSetup): DraftTeamSetup {
  return {
    lal: [draft.lal[0] ?? null, draft.lal[1] ?? null],
    neela: [draft.neela[0] ?? null, draft.neela[1] ?? null],
    teamNames: {
      lal: resolveDraftTeamName(draft.teamNames?.lal, 'lal').slice(0, 40),
      neela: resolveDraftTeamName(draft.teamNames?.neela, 'neela').slice(0, 40),
    },
    targetScore: Math.max(1, Math.min(500, Math.round(draft.targetScore || 25))),
  };
}

function sanitizeSoundPrefsForCloud(prefs: SoundPrefs): SoundPrefs {
  return {
    muted: Boolean(prefs.muted),
    playBuiltInFallback: prefs.playBuiltInFallback !== false,
    volume: typeof prefs.volume === 'number' ? Math.max(0, Math.min(1, prefs.volume)) : 0.9,
  };
}

export async function fetchUserSettings(
  uid: string
): Promise<{ draft: DraftTeamSetup; soundPrefs: SoundPrefs } | null> {
  const path = `users/${uid}/settings/app`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'settings', 'app'));
    if (!snap.exists()) return null;
    knownSettingsExistUids.add(uid);
    const data = snap.data();
    return {
      draft: sanitizeDraftForCloud(data.draft as DraftTeamSetup),
      soundPrefs: sanitizeSoundPrefsForCloud(data.soundPrefs as SoundPrefs),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserSettingsToCloud(
  user: User,
  draft: DraftTeamSetup,
  soundPrefs: SoundPrefs
): Promise<void> {
  await ensureUserRootDocument(user);
  const path = `users/${user.uid}/settings/app`;
  const cleanDraft = sanitizeDraftForCloud(draft);
  const cleanPrefs = sanitizeSoundPrefsForCloud(soundPrefs);

  try {
    const ref = doc(db, 'users', user.uid, 'settings', 'app');
    if (knownSettingsExistUids.has(user.uid)) {
      await updateDoc(ref, {
        draft: cleanDraft,
        soundPrefs: cleanPrefs,
        updatedAt: serverTimestamp(),
      });
    } else {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        knownSettingsExistUids.add(user.uid);
        await updateDoc(ref, {
          draft: cleanDraft,
          soundPrefs: cleanPrefs,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          draft: cleanDraft,
          soundPrefs: cleanPrefs,
          ownerUid: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        knownSettingsExistUids.add(user.uid);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface CloudOverrideEntry {
  cloudId: string;
  hidden: boolean;
  customName: string;
  customCategory: SoundCategory | '';
}

export async function fetchUserCloudOverrides(uid: string): Promise<CloudOverrideEntry[]> {
  const path = `users/${uid}/cloud_overrides`;
  try {
    const q = query(
      collection(db, 'users', uid, 'cloud_overrides'),
      where('ownerUid', '==', uid),
      limit(200)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const cat =
        data.customCategory === 'mock_any' ||
        data.customCategory === 'cry' ||
        data.customCategory === 'win_music'
          ? data.customCategory
          : '';
      return {
        cloudId: typeof data.cloudId === 'string' ? data.cloudId : d.id,
        hidden: Boolean(data.hidden),
        customName: typeof data.customName === 'string' ? data.customName : '',
        customCategory: cat,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertUserCloudOverride(
  user: User,
  cloudId: string,
  patch: { hidden?: boolean; customName?: string; customCategory?: SoundCategory | '' }
): Promise<void> {
  if (!isValidSafeDocId(cloudId)) return;
  await ensureUserRootDocument(user);
  const path = `users/${user.uid}/cloud_overrides/${cloudId}`;
  try {
    const ref = doc(db, 'users', user.uid, 'cloud_overrides', cloudId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const cur = snap.data();
      await updateDoc(ref, {
        hidden: patch.hidden !== undefined ? patch.hidden : Boolean(cur.hidden),
        customName: (
          patch.customName !== undefined ? patch.customName : String(cur.customName || '')
        ).slice(0, 80),
        customCategory:
          patch.customCategory !== undefined
            ? patch.customCategory
            : typeof cur.customCategory === 'string'
            ? cur.customCategory
            : '',
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        cloudId,
        hidden: Boolean(patch.hidden),
        customName: (patch.customName || '').slice(0, 80),
        customCategory: patch.customCategory || '',
        ownerUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function clearAllUserCloudOverrides(
  user: User,
  scope: 'audio' | 'all' = 'audio'
): Promise<void> {
  await ensureUserRootDocument(user);
  const path = `users/${user.uid}/cloud_overrides`;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', user.uid, 'cloud_overrides'), where('ownerUid', '==', user.uid), limit(200))
    );
    if (snap.empty) return;
    const docsToDelete =
      scope === 'all'
        ? snap.docs
        : snap.docs.filter((d) => !d.id.startsWith('def_char_'));
    if (docsToDelete.length === 0) return;
    const batch = writeBatch(db);
    for (const d of docsToDelete) {
      batch.delete(d.ref);
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearUserDefaultCharacterOverrides(user: User): Promise<void> {
  await ensureUserRootDocument(user);
  const path = `users/${user.uid}/cloud_overrides`;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', user.uid, 'cloud_overrides'), where('ownerUid', '==', user.uid), limit(200))
    );
    const charDocs = snap.docs.filter((d) => d.id.startsWith('def_char_'));
    if (charDocs.length === 0) return;
    const batch = writeBatch(db);
    for (const d of charDocs) {
      batch.delete(d.ref);
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface UserPrivateSoundCatalogItem {
  id: string;
  name: string;
  category: SoundCategory;
  mimeType: string;
  byteSize: number;
  chunkCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export async function fetchUserPrivateSoundCatalog(
  uid: string
): Promise<UserPrivateSoundCatalogItem[]> {
  const path = `users/${uid}/sounds`;
  try {
    const q = query(
      collection(db, 'users', uid, 'sounds'),
      where('ownerUid', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const updatedMs =
        data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : Date.now();
      return {
        id: d.id,
        name: typeof data.name === 'string' ? data.name : 'My Audio',
        category: sanitizeCategory(data.category),
        mimeType: typeof data.mimeType === 'string' ? data.mimeType : 'audio/mpeg',
        byteSize: typeof data.byteSize === 'number' ? data.byteSize : 0,
        chunkCount: typeof data.chunkCount === 'number' ? data.chunkCount : 1,
        createdAtMs: typeof data.createdAtMs === 'number' ? data.createdAtMs : updatedMs,
        updatedAtMs: updatedMs,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function downloadUserPrivateSoundBlob(
  uid: string,
  soundId: string,
  mimeType: string
): Promise<Blob> {
  const path = `users/${uid}/sounds/${soundId}/chunks`;
  try {
    const q = query(
      collection(db, 'users', uid, 'sounds', soundId, 'chunks'),
      where('ownerUid', '==', uid),
      limit(MAX_CHUNKS)
    );
    const snap = await getDocs(q);
    if (snap.empty) {
      throw new Error(`No private audio chunks found for ${soundId}`);
    }
    const sortedDocs = snap.docs
      .map((d) => d.data())
      .sort((a, b) => Number(a.index ?? 0) - Number(b.index ?? 0));

    const arrays: Uint8Array[] = [];
    let totalLen = 0;
    for (const chunkData of sortedDocs) {
      if (typeof chunkData.data !== 'string' || !chunkData.data) continue;
      const bytes = base64ToUint8Array(chunkData.data);
      arrays.push(bytes);
      totalLen += bytes.length;
    }
    const merged = new Uint8Array(totalLen);
    let offset = 0;
    for (const arr of arrays) {
      merged.set(arr, offset);
      offset += arr.length;
    }
    const cleanMime = mimeType.trim().slice(0, 80);
    return new Blob([merged], { type: cleanMime.length >= 3 ? cleanMime : 'audio/mpeg' });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function uploadPrivateUserSoundToCloud(
  user: User,
  record: CustomSoundRecord
): Promise<{ soundId: string; updatedAtMs: number }> {
  await ensureUserRootDocument(user);
  const buffer = await record.blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (bytes.length === 0) {
    throw new Error(`"${record.name}" is empty and cannot be saved.`);
  }
  if (bytes.length > MAX_AUDIO_BYTES) {
    throw new Error(`"${record.name}" exceeds the 10 MB cloud storage limit.`);
  }

  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += RAW_CHUNK_BYTES) {
    chunks.push(uint8ArrayToBase64(bytes.subarray(offset, offset + RAW_CHUNK_BYTES)));
  }
  if (chunks.length > MAX_CHUNKS) {
    throw new Error(`"${record.name}" requires too many chunks for cloud storage.`);
  }

  const soundId = isValidSafeDocId(record.id)
    ? record.id
    : `snd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `users/${user.uid}/sounds/${soundId}`;

  const cleanName = record.name.trim().slice(0, 80) || 'My Audio';
  const rawMime = (record.mimeType || record.blob.type || 'audio/mpeg').trim().slice(0, 80);
  const cleanMime = rawMime.length >= 3 ? rawMime : 'audio/mpeg';

  try {
    const batch = writeBatch(db);
    const soundRef = doc(db, 'users', user.uid, 'sounds', soundId);
    batch.set(soundRef, {
      name: cleanName,
      category: sanitizeCategory(record.category),
      mimeType: cleanMime,
      byteSize: bytes.length,
      chunkCount: chunks.length,
      createdAtMs: Math.max(0, Math.round(record.createdAt || Date.now())),
      ownerUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    chunks.forEach((dataStr, idx) => {
      const chunkRef = doc(db, 'users', user.uid, 'sounds', soundId, 'chunks', `chunk_${idx}`);
      batch.set(chunkRef, {
        index: idx,
        data: dataStr,
        ownerUid: user.uid,
        createdAt: serverTimestamp(),
      });
    });

    await batch.commit();
    return { soundId, updatedAtMs: Date.now() };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updatePrivateUserSoundMetadata(
  user: User,
  soundId: string,
  name: string,
  category: SoundCategory
): Promise<void> {
  if (!isValidSafeDocId(soundId)) return;
  await ensureUserRootDocument(user);
  const path = `users/${user.uid}/sounds/${soundId}`;
  try {
    await updateDoc(doc(db, 'users', user.uid, 'sounds', soundId), {
      name: name.trim().slice(0, 80) || 'My Audio',
      category: sanitizeCategory(category),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePrivateUserSoundFromCloud(
  user: User,
  soundId: string
): Promise<void> {
  if (!isValidSafeDocId(soundId)) return;
  await ensureUserRootDocument(user);
  const path = `users/${user.uid}/sounds/${soundId}`;
  try {
    const chunksSnap = await getDocs(
      query(
        collection(db, 'users', user.uid, 'sounds', soundId, 'chunks'),
        where('ownerUid', '==', user.uid),
        limit(MAX_CHUNKS)
      )
    );
    const batch = writeBatch(db);
    for (const chunkDoc of chunksSnap.docs) {
      batch.delete(chunkDoc.ref);
    }
    batch.delete(doc(db, 'users', user.uid, 'sounds', soundId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
