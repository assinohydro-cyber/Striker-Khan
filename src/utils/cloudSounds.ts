import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, isOwnerAdminUser, OperationType } from '../firebase';
import type { CustomSoundRecord, SoundCategory } from '../types/game';

const CLOUD_COLLECTION = 'cloud_defaults';
const RAW_CHUNK_BYTES = 380 * 1024; // ~507 KB base64 per chunk doc (< 600,000 limit)
const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MiB max per cloud sound
const MAX_CHUNKS = 30;

export interface CloudSoundCatalogItem {
  id: string;
  name: string;
  category: SoundCategory;
  mimeType: string;
  byteSize: number;
  chunkCount: number;
  updatedAtMs: number;
}

function normalizeCategory(raw: unknown): SoundCategory {
  if (raw === 'cry') return 'cry';
  if (raw === 'win_music') return 'win_music';
  return 'mock_any';
}

function sanitizeSoundName(name: string): string {
  const cleaned = name.trim().slice(0, 80);
  return cleaned || 'Audio Clip';
}

function sanitizeMimeType(mimeType: string): string {
  const cleaned = mimeType.trim().slice(0, 80);
  return cleaned.length >= 3 ? cleaned : 'audio/mpeg';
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

export async function fetchPublishedCloudSoundCatalog(): Promise<CloudSoundCatalogItem[]> {
  try {
    const q = query(
      collection(db, CLOUD_COLLECTION),
      where('isPublished', '==', true),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const ts = data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : Date.now();
      return {
        id: d.id,
        name: typeof data.name === 'string' ? data.name : 'Cloud Audio',
        category: normalizeCategory(data.category),
        mimeType: typeof data.mimeType === 'string' ? data.mimeType : 'audio/mpeg',
        byteSize: typeof data.byteSize === 'number' ? data.byteSize : 0,
        chunkCount: typeof data.chunkCount === 'number' ? data.chunkCount : 1,
        updatedAtMs: ts,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, CLOUD_COLLECTION);
  }
}

export async function downloadCloudSoundBlob(
  soundId: string,
  mimeType: string
): Promise<Blob> {
  const path = `${CLOUD_COLLECTION}/${soundId}/chunks`;
  try {
    const q = query(
      collection(db, CLOUD_COLLECTION, soundId, 'chunks'),
      orderBy('index', 'asc'),
      limit(MAX_CHUNKS)
    );
    const snap = await getDocs(q);
    if (snap.empty) {
      throw new Error(`No audio chunks found for ${soundId}`);
    }
    const arrays: Uint8Array[] = [];
    let totalLen = 0;
    for (const d of snap.docs) {
      const chunkData = d.data();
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
    return new Blob([merged], { type: sanitizeMimeType(mimeType) });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function publishSoundToCloud(
  record: CustomSoundRecord
): Promise<{ cloudId: string; updatedAtMs: number }> {
  const user = auth.currentUser;
  if (!user || !isOwnerAdminUser(user)) {
    throw new Error('Only the signed-in owner can publish cloud defaults.');
  }

  const buffer = await record.blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (bytes.length === 0) {
    throw new Error(`"${record.name}" is empty and cannot be uploaded.`);
  }
  if (bytes.length > MAX_AUDIO_BYTES) {
    throw new Error(`"${record.name}" exceeds the 10 MB cloud limit.`);
  }

  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += RAW_CHUNK_BYTES) {
    chunks.push(uint8ArrayToBase64(bytes.subarray(offset, offset + RAW_CHUNK_BYTES)));
  }
  if (chunks.length > MAX_CHUNKS) {
    throw new Error(`"${record.name}" requires too many chunks for cloud storage.`);
  }

  const soundId = `cld_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `${CLOUD_COLLECTION}/${soundId}`;

  try {
    const batch = writeBatch(db);
    const soundRef = doc(db, CLOUD_COLLECTION, soundId);
    batch.set(soundRef, {
      name: sanitizeSoundName(record.name),
      category: normalizeCategory(record.category),
      mimeType: sanitizeMimeType(record.mimeType || record.blob.type || 'audio/mpeg'),
      byteSize: bytes.length,
      chunkCount: chunks.length,
      isPublished: true,
      ownerUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    chunks.forEach((dataStr, idx) => {
      const chunkRef = doc(db, CLOUD_COLLECTION, soundId, 'chunks', `chunk_${idx}`);
      batch.set(chunkRef, {
        index: idx,
        data: dataStr,
        ownerUid: user.uid,
        createdAt: serverTimestamp(),
      });
    });

    await batch.commit();
    return { cloudId: soundId, updatedAtMs: Date.now() };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateCloudSoundMetadata(
  cloudId: string,
  name: string,
  category: SoundCategory
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !isOwnerAdminUser(user)) {
    throw new Error('Only the signed-in owner can update cloud defaults.');
  }
  const path = `${CLOUD_COLLECTION}/${cloudId}`;
  try {
    await updateDoc(doc(db, CLOUD_COLLECTION, cloudId), {
      name: sanitizeSoundName(name),
      category: normalizeCategory(category),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudSoundFromFirestore(cloudId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !isOwnerAdminUser(user)) {
    throw new Error('Only the signed-in owner can delete cloud defaults.');
  }
  const path = `${CLOUD_COLLECTION}/${cloudId}`;
  try {
    const chunksSnap = await getDocs(
      query(collection(db, CLOUD_COLLECTION, cloudId, 'chunks'), limit(MAX_CHUNKS))
    );
    const batch = writeBatch(db);
    for (const chunkDoc of chunksSnap.docs) {
      batch.delete(chunkDoc.ref);
    }
    batch.delete(doc(db, CLOUD_COLLECTION, cloudId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
