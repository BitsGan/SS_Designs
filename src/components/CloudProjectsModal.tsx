import React, { useCallback, useEffect, useState } from 'react';
import { User, sendEmailVerification } from 'firebase/auth';
import {
  Cloud,
  CloudUpload,
  FolderOpen,
  Loader2,
  MailWarning,
  Plus,
  RefreshCw,
  Trash2,
  X,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { CanvasElement, Layer, PlotConfiguration, ProjectMetadata } from '../types';
import {
  CloudProjectRecord,
  deleteCloudProject,
  loadUserProjects,
  saveProjectToCloud,
} from '../services/firebaseService';
import { sound } from '../utils/audio';

interface CloudProjectsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  currentProjectId: string | null;
  projectMetadata: ProjectMetadata;
  elements: CanvasElement[];
  layers: Layer[];
  plotConfig: PlotConfiguration;
  onLoadProject: (record: CloudProjectRecord) => void;
  onSavedProject: (projectId: string) => void;
  onDeletedProject: (id: string) => void;
  onOpenAuth: () => void;
  onRefreshUser: () => Promise<void>;
}

export const CloudProjectsModal: React.FC<CloudProjectsModalProps> = ({
  isOpen,
  onClose,
  user,
  currentProjectId,
  projectMetadata,
  elements,
  layers,
  plotConfig,
  onLoadProject,
  onSavedProject,
  onDeletedProject,
  onOpenAuth,
  onRefreshUser,
}) => {
  const [projects, setProjects] = useState<CloudProjectRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const fetchProjects = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await loadUserProjects(user.uid);
      setProjects(list);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not load cloud projects.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (isOpen && user) {
      fetchProjects();
    }
  }, [isOpen, user, fetchProjects]);

  if (!isOpen) return null;

  const handleSave = async (asNewCopy: boolean) => {
    if (!user) {
      onOpenAuth();
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const savedId = await saveProjectToCloud(
        user,
        projectMetadata,
        elements,
        layers,
        plotConfig,
        asNewCopy ? null : currentProjectId
      );
      onSavedProject(savedId);
      sound.playSuccess();
      setStatusMsg(
        asNewCopy ? 'Saved as a new cloud blueprint.' : 'Cloud blueprint updated.'
      );
      await fetchProjects();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save project to cloud.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (projectId: string) => {
    setDeletingId(projectId);
    setErrorMsg(null);
    try {
      await deleteCloudProject(projectId);
      onDeletedProject(projectId);
      sound.playDelete();
      setProjects((prev) => prev.filter((p) => p.id !== projectId));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not delete project.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleResendVerification = async () => {
    if (!user) return;
    setErrorMsg(null);
    try {
      await sendEmailVerification(user);
      setStatusMsg(`Verification link sent to ${user.email}.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not send verification email.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200">
      <div className="w-full max-w-2xl bg-[#0a0f1d] ring-1 ring-[#1e3a5f] rounded-2xl shadow-2xl flex flex-col max-h-[85vh] overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-[#0d1424] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#1e3a5f] flex items-center justify-center text-[#4fc3f7]">
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bebas text-2xl tracking-[1.5px] text-[#4fc3f7] leading-none">
                CLOUD PROJECTS & SYNC
              </h2>
              <p className="text-xs text-slate-400 font-dm-sans mt-0.5">
                {user
                  ? `Signed in as ${user.displayName || user.email}`
                  : 'Sign in to save and sync your floor plans across devices'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-slate-200 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto custom-scrollbar space-y-4">
          {!user ? (
            <div className="p-6 rounded-xl bg-[#111827] ring-1 ring-[#1e3a5f] text-center space-y-3">
              <p className="text-xs text-slate-300">
                Sign in with your email or Google account to save blueprints to Firebase Cloud Firestore.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth();
                }}
                className="px-4 py-2 rounded-lg bg-[#4fc3f7] hover:bg-[#38bdf8] text-[#0d1117] font-semibold text-xs cursor-pointer"
              >
                Sign In / Register
              </button>
            </div>
          ) : (
            <>
              {!user.emailVerified && (
                <div className="p-3.5 rounded-xl bg-amber-950/40 ring-1 ring-amber-500/40 text-amber-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <MailWarning className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span>
                      Verify your email ({user.email}) to unlock cloud saves.
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleResendVerification}
                      className="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 font-dm-mono text-[10px] cursor-pointer"
                    >
                      Resend Link
                    </button>
                    <button
                      type="button"
                      onClick={onRefreshUser}
                      className="px-2.5 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 font-dm-mono text-[10px] cursor-pointer"
                    >
                      I've Verified
                    </button>
                  </div>
                </div>
              )}

              {errorMsg && (
                <div className="p-3 rounded-xl bg-red-950/50 ring-1 ring-red-500/40 text-red-200 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {statusMsg && (
                <div className="p-3 rounded-xl bg-emerald-950/50 ring-1 ring-emerald-500/40 text-emerald-200 text-xs flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{statusMsg}</span>
                </div>
              )}

              {/* Current workspace save actions */}
              <div className="p-4 rounded-xl bg-[#111827] ring-1 ring-[#1e3a5f] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-[10px] font-dm-mono uppercase text-amber-400">
                    Active Canvas
                  </div>
                  <div className="text-sm font-semibold text-white">
                    {projectMetadata.projectName}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {elements.length} elements · {layers.length} layers
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={saving || !user.emailVerified}
                    onClick={() => handleSave(false)}
                    className="px-3.5 py-2 rounded-lg bg-[#4fc3f7] hover:bg-[#38bdf8] disabled:opacity-40 text-[#0d1117] font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    {saving ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CloudUpload className="w-3.5 h-3.5" />
                    )}
                    <span>{currentProjectId ? 'Update Cloud Save' : 'Save to Cloud'}</span>
                  </button>
                  {currentProjectId && (
                    <button
                      type="button"
                      disabled={saving || !user.emailVerified}
                      onClick={() => handleSave(true)}
                      className="px-3 py-2 rounded-lg bg-[#1e293b] hover:bg-[#2a3852] disabled:opacity-40 text-slate-200 text-xs flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Save Copy</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Saved projects list */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-dm-mono uppercase tracking-wider text-slate-400">
                    Saved Cloud Blueprints ({projects.length})
                  </span>
                  <button
                    type="button"
                    onClick={fetchProjects}
                    disabled={loading}
                    className="text-[11px] font-dm-mono text-[#4fc3f7] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                </div>

                {loading ? (
                  <div className="p-8 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-[#4fc3f7]" />
                    <span>Loading cloud projects...</span>
                  </div>
                ) : projects.length === 0 ? (
                  <div className="p-6 rounded-xl bg-[#111827] text-center text-xs text-slate-400">
                    No cloud projects saved yet. Click "Save to Cloud" above to store your current floor plan.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {projects.map((proj) => (
                      <div
                        key={proj.id}
                        className={`p-3.5 rounded-xl bg-[#111827] flex items-center justify-between gap-3 ${
                          currentProjectId === proj.id
                            ? 'ring-1 ring-[#4fc3f7]'
                            : 'ring-1 ring-[#1e293b]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-slate-100 truncate">
                              {proj.projectName}
                            </span>
                            {currentProjectId === proj.id && (
                              <span className="px-1.5 py-0.5 rounded bg-[#1e3a5f] text-[#4fc3f7] font-dm-mono text-[9px]">
                                OPEN
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] font-dm-mono text-slate-400 mt-0.5">
                            {proj.elements.length} elements · Updated{' '}
                            {new Date(proj.updatedAtMs).toLocaleString()}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              sound.playSuccess();
                              onLoadProject(proj);
                              onClose();
                            }}
                            className="px-3 py-1.5 rounded-lg bg-[#1e3a5f] hover:bg-[#2563eb] text-[#4fc3f7] hover:text-white text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                            <span>Open</span>
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === proj.id || !user.emailVerified}
                            onClick={() => handleDelete(proj.id)}
                            title="Delete cloud project"
                            className="p-1.5 rounded-lg bg-[#0d1424] hover:bg-red-950/60 text-slate-400 hover:text-red-400 cursor-pointer transition-colors disabled:opacity-40"
                          >
                            {deletingId === proj.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
