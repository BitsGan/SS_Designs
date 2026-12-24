import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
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
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { CanvasElement, Layer, PlotConfiguration, ProjectMetadata } from '../types';

export interface CloudProjectRecord {
  id: string;
  ownerId: string;
  projectName: string;
  clientName?: string;
  architectName?: string;
  location?: string;
  scale?: string;
  unit: 'metric' | 'imperial';
  revision?: string;
  elements: CanvasElement[];
  layers: Layer[];
  plotConfig: PlotConfiguration;
  updatedAtMs: number;
  createdAtMs: number;
}

// Firestore rejects `undefined` anywhere inside nested objects/arrays
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function clampString(val: string | undefined | null, max: number, fallback = ''): string {
  const s = (val ?? fallback).trim();
  return s.length > max ? s.slice(0, max) : s;
}

export async function syncUserProfile(
  user: User,
  provider: 'password' | 'google.com'
): Promise<void> {
  if (!user.emailVerified) {
    // Security rules require email_verified == true for Firestore writes
    return;
  }

  const uid = user.uid;
  const displayName = clampString(
    user.displayName || user.email?.split('@')[0] || 'Studio Architect',
    80,
    'Studio Architect'
  );
  const photoURL = user.photoURL ? clampString(user.photoURL, 500) : undefined;
  const email = clampString(user.email || '', 254);

  const publicRef = doc(db, 'users', uid);
  try {
    const existingPublic = await getDoc(publicRef);
    if (!existingPublic.exists()) {
      const publicPayload: Record<string, unknown> = {
        uid,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (photoURL) publicPayload.photoURL = photoURL;
      await setDoc(publicRef, publicPayload);
    } else {
      const updatePayload: Record<string, unknown> = {
        displayName,
        updatedAt: serverTimestamp(),
      };
      if (photoURL) updatePayload.photoURL = photoURL;
      await updateDoc(publicRef, updatePayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }

  if (email.length >= 3) {
    const privateRef = doc(db, 'users', uid, 'private', 'info');
    try {
      const existingPrivate = await getDoc(privateRef);
      if (!existingPrivate.exists()) {
        await setDoc(privateRef, {
          uid,
          email,
          provider,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(privateRef, {
          email,
          provider,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}/private/info`);
    }
  }
}

export async function saveProjectToCloud(
  user: User,
  metadata: ProjectMetadata,
  elements: CanvasElement[],
  layers: Layer[],
  plotConfig: PlotConfiguration,
  existingProjectId?: string | null
): Promise<string> {
  if (!user.emailVerified) {
    throw new Error('Please verify your email address before saving projects to the cloud.');
  }

  const isExisting = !!existingProjectId && /^[a-zA-Z0-9_-]{1,128}$/.test(existingProjectId);
  const sanitizedId =
    isExisting
      ? existingProjectId!
      : `proj_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const boundedElements = stripUndefined(elements.slice(0, 500));
  const boundedLayers = stripUndefined(layers.slice(0, 30));
  const cleanPlot = stripUndefined(plotConfig);

  const projectData: Record<string, unknown> = {
    ownerId: user.uid,
    projectName: clampString(metadata.projectName, 120, 'Untitled Architectural Plan'),
    clientName: clampString(metadata.clientName, 120),
    architectName: clampString(metadata.architectName, 120),
    location: clampString(metadata.location, 120),
    scale: clampString(metadata.scale, 24, '1:50'),
    unit: metadata.unit === 'imperial' ? 'imperial' : 'metric',
    revision: clampString(metadata.revision, 24, 'A.01'),
    elements: boundedElements,
    layers: boundedLayers,
    plotConfig: cleanPlot,
    updatedAt: serverTimestamp(),
  };

  const projRef = doc(db, 'projects', sanitizedId);
  try {
    if (isExisting && (await getDoc(projRef)).exists()) {
      const { ownerId: _ignoredOwner, ...updatableFields } = projectData;
      await updateDoc(projRef, updatableFields);
    } else {
      await setDoc(projRef, {
        ...projectData,
        createdAt: serverTimestamp(),
      });
    }
    return sanitizedId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `projects/${sanitizedId}`);
  }
}

export async function loadUserProjects(uid: string): Promise<CloudProjectRecord[]> {
  try {
    const q = query(
      collection(db, 'projects'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    const results: CloudProjectRecord[] = snap.docs.map((d) => {
      const data = d.data();
      const updatedTs = data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : Date.now();
      const createdTs = data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : updatedTs;
      return {
        id: d.id,
        ownerId: String(data.ownerId || uid),
        projectName: String(data.projectName || 'Untitled Plan'),
        clientName: data.clientName ? String(data.clientName) : undefined,
        architectName: data.architectName ? String(data.architectName) : undefined,
        location: data.location ? String(data.location) : undefined,
        scale: data.scale ? String(data.scale) : undefined,
        unit: data.unit === 'imperial' ? 'imperial' : 'metric',
        revision: data.revision ? String(data.revision) : undefined,
        elements: Array.isArray(data.elements) ? (data.elements as CanvasElement[]) : [],
        layers: Array.isArray(data.layers) ? (data.layers as Layer[]) : [],
        plotConfig: (data.plotConfig as PlotConfiguration) || {
          widthM: 25,
          depthM: 30,
          frontSetbackM: 4.5,
          rearSetbackM: 3.0,
          leftSetbackM: 2.0,
          rightSetbackM: 2.0,
          roadFrontage: 'east',
          northAngleDeg: 0,
          shape: 'rectangular',
        },
        updatedAtMs: updatedTs,
        createdAtMs: createdTs,
      };
    });
    results.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    return results;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'projects');
  }
}

export async function deleteCloudProject(projectId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'projects', projectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `projects/${projectId}`);
  }
}
