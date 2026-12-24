import { useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { CloudProjectRecord, loadUserProjects, saveProjectToCloud } from '../services/firebaseService';
import { CanvasElement, Layer, PlotConfiguration, ProjectMetadata } from '../types';

export type SaveStatus = 'signed-out' | 'ready' | 'saving' | 'saved' | 'local' | 'error';

export interface Draft {
  metadata: ProjectMetadata;
  elements: CanvasElement[];
  layers: Layer[];
  plotConfig: PlotConfiguration;
  cloudId: string | null;
}

interface Options extends Draft {
  user: User | null;
  onCloudId: (id: string) => void;
  onRestore: (draft: Draft) => void;
}

const draftKey = (uid: string) => `ss-autosave:${uid}`;

type StoredDraft = Draft & { savedAt?: number };

function readLocalDraft(uid: string): StoredDraft | null {
  try {
    return JSON.parse(localStorage.getItem(draftKey(uid)) || 'null');
  } catch (err) {
    console.warn('Could not read the saved draft:', err);
    return null;
  }
}

const fromCloud = (rec: CloudProjectRecord, current: Draft): Draft => ({
  metadata: {
    ...current.metadata,
    projectName: rec.projectName,
    clientName: rec.clientName ?? current.metadata.clientName,
    architectName: rec.architectName ?? current.metadata.architectName,
    location: rec.location ?? current.metadata.location,
    scale: rec.scale ?? current.metadata.scale,
    unit: rec.unit,
    revision: rec.revision ?? current.metadata.revision,
  },
  elements: rec.elements,
  layers: rec.layers.length > 0 ? rec.layers : current.layers,
  plotConfig: rec.plotConfig,
  cloudId: rec.id,
});

/** The newer of this browser's draft and the account's latest cloud project */
async function findSavedPlan(uid: string, current: Draft): Promise<Draft | null> {
  const local = readLocalDraft(uid);
  try {
    const projects = await loadUserProjects(uid);
    const latest = projects[0];
    if (latest && (!local || latest.updatedAtMs > (local.savedAt ?? 0))) return fromCloud(latest, current);
    // A draft of a project that has since been deleted is saved as a new one
    if (local?.cloudId && !projects.some((p) => p.id === local.cloudId)) return { ...local, cloudId: null };
  } catch (err) {
    console.warn('Could not load cloud projects:', err);
  }
  return local;
}

/**
 * Saves a signed-in user's plan as they work: at once in this browser, and shortly after in the cloud
 * (verified emails only). Signed-out visitors are never saved.
 */
export function useAutoSave({ user, onCloudId, onRestore, ...draft }: Options): SaveStatus {
  const { metadata, elements, layers, plotConfig, cloudId } = draft;
  const [status, setStatus] = useState<SaveStatus>('signed-out');
  const [readyUid, setReadyUid] = useState<string | null>(null);

  // Setback warnings are recalculated by the app, so they are not an edit
  const signature = JSON.stringify([
    elements.map(({ isSetbackViolated, setbackViolationAmountM, ...el }) => el),
    layers,
    plotConfig,
    metadata,
  ]);
  const untouched = useRef<string | null>(null); // the sample plan, which is never worth saving
  const uploaded = useRef<string | null>(null);
  const cloudIdRef = useRef(cloudId);
  const queue = useRef<Promise<void>>(Promise.resolve());
  cloudIdRef.current = cloudId;
  const signatureRef = useRef(signature);
  signatureRef.current = signature;

  useEffect(() => {
    if (untouched.current === null && elements.length > 0) untouched.current = signature;
  }, [signature, elements.length]);

  // On sign in, bring back the last saved plan unless there is new work on the canvas
  useEffect(() => {
    uploaded.current = null;
    if (!user) {
      setReadyUid(null);
      setStatus('signed-out');
      return;
    }
    let cancelled = false;
    // Nothing is saved until the old plan is back, so it cannot be overwritten
    setReadyUid(null);
    setStatus('ready');
    (async () => {
      if (signatureRef.current === untouched.current || untouched.current === null) {
        const saved = await findSavedPlan(user.uid, draft);
        if (cancelled) return;
        // Leave the canvas alone if something was drawn while loading
        if (saved && signatureRef.current === untouched.current) onRestore(saved);
      }
      if (!cancelled) setReadyUid(user.uid);
    })();
    return () => {
      cancelled = true;
    };
    // Only when the account changes
  }, [user?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!user || readyUid !== user.uid) return;
    if (signature === untouched.current && !cloudId) return;

    try {
      localStorage.setItem(draftKey(user.uid), JSON.stringify({ ...draft, savedAt: Date.now() }));
    } catch (err) {
      console.warn('Could not keep a local draft:', err);
    }
    if (!user.emailVerified) {
      setStatus('local');
      return;
    }
    if (signature === uploaded.current) return;

    const timer = window.setTimeout(() => {
      // One upload at a time, so a new plan is only created once
      queue.current = queue.current.then(async () => {
        setStatus('saving');
        try {
          const target = cloudIdRef.current;
          const id = await saveProjectToCloud(user, metadata, elements, layers, plotConfig, target);
          uploaded.current = signature;
          if (!target && !cloudIdRef.current) {
            cloudIdRef.current = id;
            onCloudId(id);
          }
          setStatus('saved');
        } catch (err) {
          console.warn('Auto-save failed:', err);
          setStatus('error');
        }
      });
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [user, readyUid, signature, cloudId]); // eslint-disable-line react-hooks/exhaustive-deps

  return status;
}
