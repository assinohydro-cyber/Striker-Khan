import React, { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Check,
  Cloud,
  CloudUpload,
  LogIn,
  LogOut,
  Mic,
  Music,
  Pencil,
  Play,
  RotateCcw,
  Square,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  auth,
  isOwnerAdminUser,
  signOutFirebase,
} from '../firebase';
import type { CustomSoundMeta, SoundCategory, SoundPrefs } from '../types/game';
import {
  addCustomSound,
  deleteCustomSound,
  getAllCustomSounds,
  isGuestStorageMode,
  publishOwnerAudioLibraryToCloud,
  renameCustomSound,
  restoreCloudDefaultsForMe,
  syncCloudDefaultSounds,
  updateCustomSoundCategory,
} from '../utils/storage';
import { soundEngine } from '../utils/soundEngine';

interface SoundStudioModalProps {
  isOpen: boolean;
  isGuest?: boolean;
  prefs: SoundPrefs;
  onUpdatePrefs: (next: SoundPrefs) => void;
  onClose: () => void;
  onSoundsChanged: () => void;
  onExitGuest?: () => void;
}

const CATEGORY_INFO: Array<{
  id: SoundCategory;
  label: string;
  desc: string;
  accent: string;
}> = [
  {
    id: 'mock_any',
    label: 'Scoring Mock',
    desc: 'Played randomly by one scoring player whenever a team scores.',
    accent: 'bg-[#F6CA38] text-[#18192B]',
  },
  {
    id: 'cry',
    label: 'Loser Cry',
    desc: 'Played randomly by one losing player right after the scoring mock.',
    accent: 'bg-[#E0F2FE] text-[#0C4A6E]',
  },
  {
    id: 'win_music',
    label: 'Winning Song',
    desc: 'Celebration song played randomly on the winning screen.',
    accent: 'bg-[#18192B] text-white',
  },
];

export const SoundStudioModal: React.FC<SoundStudioModalProps> = ({
  isOpen,
  isGuest = false,
  prefs,
  onUpdatePrefs,
  onClose,
  onSoundsChanged,
  onExitGuest,
}) => {
  const [sounds, setSounds] = useState<CustomSoundMeta[]>([]);
  const [activeCategory, setActiveCategory] = useState<SoundCategory>('mock_any');
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [cloudNotice, setCloudNotice] = useState<string | null>(null);
  const [editingClipId, setEditingClipId] = useState<string | null>(null);
  const [editingClipName, setEditingClipName] = useState('');

  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(auth.currentUser);
  const [syncToCloudAsOwner, setSyncToCloudAsOwner] = useState(true);
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [publishingCloud, setPublishingCloud] = useState(false);
  const [publishProgressText, setPublishProgressText] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const guestMode = isGuest || isGuestStorageMode();
  const isOwner = !guestMode && authReady && isOwnerAdminUser(currentUser);
  const useOwnerCloudSync = isOwner && syncToCloudAsOwner;

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const refreshLocalList = async () => {
    const list = await getAllCustomSounds();
    setSounds(list);
    onSoundsChanged();
  };

  useEffect(() => {
    if (isOpen) {
      setStatusError(null);
      setCloudNotice(null);
      setEditingClipId(null);
      void (async () => {
        await refreshLocalList();
        setSyncingCloud(true);
        await syncCloudDefaultSounds({ guest: guestMode });
        setSyncingCloud(false);
        await refreshLocalList();
      })();
    } else {
      setEditingClipId(null);
      setCloudNotice(null);
      stopRecordingCleanup();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const stopRecordingCleanup = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    mediaRecorderRef.current?.stream.getTracks().forEach((t) => t.stop());
    mediaRecorderRef.current = null;
    setRecording(false);
    setRecordSeconds(0);
  };

  useEffect(() => {
    return () => stopRecordingCleanup();
  }, []);

  const handleUploadFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setStatusError(null);
    setCloudNotice(null);

    try {
      for (const file of Array.from(files)) {
        const cleanName = file.name.replace(/\.[^/.]+$/, '');
        await addCustomSound(file, cleanName, activeCategory, {
          syncAsOwnerToCloud: useOwnerCloudSync,
        });
      }
      if (guestMode) {
        setCloudNotice('Added for this session only — not saved after you leave Guest Mode.');
      } else if (useOwnerCloudSync) {
        setCloudNotice('Uploaded and saved to Cloud Defaults for everyone.');
      } else {
        setCloudNotice('Uploaded and saved privately to your account.');
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Failed to upload audio.');
    } finally {
      e.target.value = '';
      await refreshLocalList();
    }
  };

  const handleStartRecording = async () => {
    setStatusError(null);
    setCloudNotice(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setStatusError('Microphone recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (chunksRef.current.length > 0) {
          try {
            const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
            const catLabel = CATEGORY_INFO.find((c) => c.id === activeCategory)?.label ?? 'Clip';
            const stamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            await addCustomSound(blob, `${catLabel} ${stamp}`, activeCategory, {
              syncAsOwnerToCloud: useOwnerCloudSync,
            });
            if (guestMode) {
              setCloudNotice('Recorded for this session only — not saved in Guest Mode.');
            } else if (useOwnerCloudSync) {
              setCloudNotice('Recorded clip saved to Cloud Defaults for everyone.');
            } else {
              setCloudNotice('Recorded clip saved privately to your account.');
            }
          } catch (err) {
            setStatusError(err instanceof Error ? err.message : 'Could not save recording.');
          }
          await refreshLocalList();
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setStatusError('Microphone permission denied. Upload an audio file instead.');
    }
  };

  const handleStopRecording = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
    setRecordSeconds(0);
  };

  const handleDelete = async (id: string) => {
    setStatusError(null);
    if (editingClipId === id) {
      setEditingClipId(null);
    }
    try {
      await deleteCustomSound(id, { syncAsOwnerToCloud: useOwnerCloudSync });
      await refreshLocalList();
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Could not delete audio.');
    }
  };

  const handleMoveCategory = async (id: string, nextCat: SoundCategory) => {
    setStatusError(null);
    try {
      await updateCustomSoundCategory(id, nextCat, {
        syncAsOwnerToCloud: useOwnerCloudSync,
      });
      await refreshLocalList();
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Could not move category.');
    }
  };

  const startRenameClip = (clip: CustomSoundMeta) => {
    setEditingClipId(clip.id);
    setEditingClipName(clip.name);
  };

  const commitRenameClip = async (clip: CustomSoundMeta) => {
    const trimmed = editingClipName.trim();
    setEditingClipId(null);
    if (!trimmed || trimmed === clip.name) return;
    setStatusError(null);
    try {
      await renameCustomSound(clip.id, trimmed, {
        syncAsOwnerToCloud: useOwnerCloudSync,
      });
      await refreshLocalList();
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Could not rename audio.');
    }
  };

  const handleSignOut = async () => {
    setStatusError(null);
    setCloudNotice(null);
    try {
      await signOutFirebase();
    } catch {
      setStatusError('Could not sign out.');
    }
  };

  const handlePublishToCloud = async () => {
    if (!isOwner || publishingCloud) return;
    setStatusError(null);
    setCloudNotice(null);
    setPublishingCloud(true);
    setPublishProgressText('Preparing cloud upload...');
    try {
      const summary = await publishOwnerAudioLibraryToCloud((done, total, label) => {
        setPublishProgressText(total > 0 ? `${label} (${done + 1}/${total})` : label);
      });
      await refreshLocalList();
      setCloudNotice(
        `Cloud Defaults live! ${summary.totalPublished} track${
          summary.totalPublished === 1 ? '' : 's'
        } available to everyone with the link (${summary.uploaded} uploaded, ${summary.updated} updated, ${summary.deleted} removed).`
      );
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : 'Failed to publish sounds to Cloud Defaults.'
      );
    } finally {
      setPublishingCloud(false);
      setPublishProgressText(null);
    }
  };

  const handleRestoreDefaults = async () => {
    setStatusError(null);
    setCloudNotice(null);
    setSyncingCloud(true);
    try {
      const res = await restoreCloudDefaultsForMe();
      await refreshLocalList();
      setCloudNotice(
        res.cloudCount > 0
          ? `Restored ${res.cloudCount} cloud default sound${
              res.cloudCount === 1 ? '' : 's'
            } for your device.`
          : 'No cloud defaults have been published yet.'
      );
    } catch {
      setStatusError('Could not reach cloud defaults right now.');
    } finally {
      setSyncingCloud(false);
    }
  };

  if (!isOpen) return null;

  const currentInfo = CATEGORY_INFO.find((c) => c.id === activeCategory)!;
  const filteredSounds = sounds.filter((s) => s.category === activeCategory);
  const localOnlyCount = sounds.filter((s) => !s.isCloudDefault).length;
  const cloudCount = sounds.filter((s) => s.isCloudDefault).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sound-studio-title"
    >
      <div className="comic-card relative w-full max-w-xl rounded-3xl p-5 sm:p-6 my-auto max-h-[92vh] overflow-y-auto">
        <button
          type="button"
          onClick={() => {
            soundEngine.stopEffectsOnly();
            onClose();
          }}
          aria-label="Close sound studio"
          className="absolute top-4 right-4 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-[#18192B] hover:bg-black/5"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2.5 pr-10">
          <div className="w-10 h-10 rounded-2xl border-2 border-[#18192B] bg-[#F6CA38] flex items-center justify-center shrink-0">
            <Music className="w-5 h-5 text-[#18192B]" />
          </div>
          <div>
            <h2 id="sound-studio-title" className="text-2xl font-bold text-[#18192B] leading-tight">
              Sound Effects &amp; Music
            </h2>
            <p className="text-xs text-[#4B4D63]">
              {guestMode
                ? 'Default audio loads for play. Any added or edited clips stay for this session only.'
                : 'Cloud defaults load for everyone. Any delete, rename, or upload here is yours only.'}
            </p>
          </div>
        </div>

        {/* Cloud Sync / Guest / Owner Banner */}
        <div
          className={`mt-4 rounded-2xl border-2 border-[#18192B] px-3.5 py-2.5 ${
            guestMode ? 'bg-[#FFF5CC]' : isOwner ? 'bg-[#FFF5CC]' : 'bg-[#EEF5FF]'
          }`}
        >
          {guestMode ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <Cloud className="w-4 h-4 text-[#E12D39] shrink-0" />
                <span className="text-[11px] font-semibold text-[#18192B]">
                  {syncingCloud
                    ? 'Loading default audio...'
                    : `Guest Mode • ${cloudCount} default audio clip${
                        cloudCount === 1 ? '' : 's'
                      } ready. Added music & edits are NOT saved after you leave.`}
                </span>
              </div>
              {onExitGuest && (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.stopEffectsOnly();
                    onClose();
                    onExitGuest();
                  }}
                  className="text-[11px] font-bold text-[#1D56E2] hover:underline flex items-center gap-1 shrink-0"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  Sign in to save
                </button>
              )}
            </div>
          ) : isOwner ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Cloud className="w-4 h-4 text-[#1D56E2] shrink-0" />
                  <div className="text-xs font-bold text-[#18192B] truncate">
                    Owner Cloud ({currentUser?.email})
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="text-[11px] font-bold text-[#4B4D63] hover:text-[#18192B] flex items-center gap-1"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign out
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#3B3C4E]">
                  {cloudCount} in cloud • {localOnlyCount} device-only ready to publish
                </span>
                <button
                  type="button"
                  disabled={publishingCloud}
                  onClick={() => void handlePublishToCloud()}
                  className={`comic-btn px-3.5 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 min-h-[36px] ${
                    publishingCloud
                      ? 'bg-[#D6D8E4] text-[#4B4D63] cursor-wait'
                      : 'bg-[#1D56E2] text-white'
                  }`}
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  {publishingCloud
                    ? publishProgressText || 'Publishing...'
                    : 'Save My Audio to Cloud Defaults'}
                </button>
              </div>

              <label className="flex items-center gap-2 text-[11px] font-semibold text-[#18192B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncToCloudAsOwner}
                  onChange={(e) => setSyncToCloudAsOwner(e.target.checked)}
                  className="accent-[#1D56E2] w-3.5 h-3.5"
                />
                Auto-sync my new uploads, renames &amp; deletes to Cloud Defaults
              </label>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <Cloud className="w-4 h-4 text-[#1D56E2] shrink-0" />
                <span className="text-[11px] font-semibold text-[#18192B]">
                  {syncingCloud
                    ? 'Syncing your cloud sounds...'
                    : `Private Cloud (${currentUser?.email || 'Account'}) • ${cloudCount} default${
                        cloudCount === 1 ? '' : 's'
                      } + ${localOnlyCount} yours — saved only for you.`}
                </span>
              </div>
              {currentUser && (
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="text-[11px] font-bold text-[#1D56E2] hover:underline flex items-center gap-1 shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign out
                </button>
              )}
            </div>
          )}
        </div>

        {/* Master Audio Controls */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[#18192B] bg-[#F7F3E3] px-3.5 py-2.5">
          <button
            type="button"
            onClick={() => onUpdatePrefs({ ...prefs, muted: !prefs.muted })}
            className="flex items-center gap-2 text-xs font-bold text-[#18192B] min-h-[36px]"
          >
            {prefs.muted ? (
              <VolumeX className="w-4 h-4 text-[#E12D39]" />
            ) : (
              <Volume2 className="w-4 h-4 text-[#1D56E2]" />
            )}
            {prefs.muted ? 'Sound Muted' : 'Sound Active'}
          </button>

          <label className="flex items-center gap-2 text-xs font-semibold text-[#18192B] cursor-pointer">
            <input
              type="checkbox"
              checked={prefs.playBuiltInFallback}
              onChange={(e) =>
                onUpdatePrefs({ ...prefs, playBuiltInFallback: e.target.checked })
              }
              className="accent-[#18192B] w-4 h-4"
            />
            Built-in FX when slot empty
          </label>
        </div>

        {/* Category Tabs */}
        <div className="mt-4 grid grid-cols-3 gap-2">
          {CATEGORY_INFO.map((cat) => {
            const count = sounds.filter((s) => s.category === cat.id).length;
            const isSelected = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setActiveCategory(cat.id);
                  setEditingClipId(null);
                }}
                className={`px-2 sm:px-3 py-2 rounded-xl border-2 border-[#18192B] text-left transition-transform active:scale-[0.98] min-h-[44px] ${
                  isSelected
                    ? `${cat.accent} shadow-[0_3px_0_#18192B]`
                    : 'bg-white text-[#18192B] hover:bg-[#F7F3E3]'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] sm:text-xs font-bold leading-tight">{cat.label}</span>
                  <span className="text-[11px] font-extrabold tabular-nums opacity-80 shrink-0">
                    {count}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Category Upload / Record Bar */}
        <div className="mt-4 rounded-2xl border-2 border-[#18192B] bg-white p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#18192B]">{currentInfo.label}</h3>
              <p className="text-xs text-[#4B4D63]">{currentInfo.desc}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="comic-btn bg-[#F6CA38] text-[#18192B] px-3.5 py-2 rounded-full text-xs font-bold flex items-center gap-1.5 min-h-[40px]"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload Audio
              </button>
              {!recording ? (
                <button
                  type="button"
                  onClick={() => void handleStartRecording()}
                  className="comic-btn bg-[#E12D39] text-white px-3.5 py-2 rounded-full text-xs font-bold flex items-center gap-1.5 min-h-[40px]"
                >
                  <Mic className="w-3.5 h-3.5" />
                  Record
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStopRecording}
                  className="comic-btn bg-[#18192B] text-white px-3.5 py-2 rounded-full text-xs font-bold flex items-center gap-1.5 min-h-[40px]"
                >
                  <Square className="w-3.5 h-3.5 fill-current text-[#E12D39]" />
                  Stop ({recordSeconds}s)
                </button>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                multiple
                onChange={handleUploadFiles}
                className="hidden"
              />
            </div>
          </div>

          {statusError && (
            <p className="mt-2.5 text-xs font-bold text-[#E12D39]" role="alert">
              {statusError}
            </p>
          )}

          {/* Uploaded / Recorded Clips List */}
          <div className="mt-4 space-y-2 max-h-56 overflow-y-auto pr-1">
            {filteredSounds.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#B7B9C9] bg-[#FAF7EB] p-4 text-center">
                <p className="text-xs font-semibold text-[#4B4D63]">
                  No clips in {currentInfo.label} yet.
                </p>
                <p className="text-[11px] text-[#75778C] mt-0.5">
                  Upload your MP3/WAV/M4A files or record a funny voice line above.
                </p>
              </div>
            ) : (
              filteredSounds.map((clip) => {
                const isEditing = editingClipId === clip.id;
                return (
                  <div
                    key={clip.id}
                    className="flex items-center justify-between gap-2 rounded-xl border-2 border-[#18192B] bg-[#FFFDF6] px-3 py-2"
                  >
                    <button
                      type="button"
                      onClick={() => void soundEngine.playCustomSoundById(clip.id)}
                      aria-label={`Play ${clip.name}`}
                      className="w-9 h-9 shrink-0 rounded-full border-2 border-[#18192B] bg-[#F6CA38] flex items-center justify-center hover:scale-105 transition-transform"
                    >
                      <Play className="w-3.5 h-3.5 fill-current text-[#18192B] ml-0.5" />
                    </button>
                    <div className="flex-1 min-w-0">
                      {isEditing ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void commitRenameClip(clip);
                          }}
                          className="flex items-center gap-1.5"
                        >
                          <input
                            autoFocus
                            type="text"
                            maxLength={80}
                            value={editingClipName}
                            onChange={(e) => setEditingClipName(e.target.value)}
                            onBlur={() => void commitRenameClip(clip)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                setEditingClipId(null);
                              }
                            }}
                            aria-label={`New name for ${clip.name}`}
                            className="w-full min-w-0 rounded-lg border-2 border-[#18192B] bg-white px-2 py-1 text-xs font-bold text-[#18192B] focus:outline-none focus:ring-2 focus:ring-[#F6CA38]"
                          />
                          <button
                            type="submit"
                            onMouseDown={(e) => e.preventDefault()}
                            aria-label={`Save name for ${clip.name}`}
                            className="w-7 h-7 shrink-0 rounded-lg border-2 border-[#18192B] bg-[#F6CA38] text-[#18192B] flex items-center justify-center"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </form>
                      ) : (
                        <>
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-xs font-bold text-[#18192B] truncate">
                              {clip.name}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md shrink-0 ${
                                clip.isCloudDefault
                                  ? 'bg-[#E0ECFF] text-[#1D56E2]'
                                  : 'bg-[#EFECE0] text-[#4B4D63]'
                              }`}
                            >
                              {clip.isCloudDefault ? 'Cloud' : 'Yours'}
                            </span>
                          </div>
                          <select
                            value={clip.category}
                            onChange={(e) =>
                              void handleMoveCategory(clip.id, e.target.value as SoundCategory)
                            }
                            aria-label={`Category for ${clip.name}`}
                            className="mt-0.5 text-[11px] font-semibold text-[#4B4D63] bg-transparent border-none p-0 focus:outline-none cursor-pointer"
                          >
                            {CATEGORY_INFO.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                        </>
                      )}
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      {!isEditing && (
                        <button
                          type="button"
                          onClick={() => startRenameClip(clip)}
                          aria-label={`Rename ${clip.name}`}
                          title="Rename audio"
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#18192B] hover:bg-black/5"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleDelete(clip.id)}
                        aria-label={`Delete ${clip.name}`}
                        title="Delete audio"
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#E12D39] hover:bg-[#E12D39]/10"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {cloudNotice && (
          <p className="mt-3 text-xs font-bold text-[#1D56E2] px-1" role="status">
            {cloudNotice}
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={syncingCloud}
            onClick={() => void handleRestoreDefaults()}
            className="border-2 border-[#18192B] bg-[#FAF7EB] hover:bg-[#F6CA38]/30 text-[#18192B] px-3.5 py-2 rounded-full text-xs font-bold flex items-center gap-1.5 min-h-[40px] transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restore Cloud Defaults
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.stopEffectsOnly();
              onClose();
            }}
            className="comic-btn bg-[#18192B] text-white px-6 py-2.5 rounded-full text-sm font-bold min-h-[44px] ml-auto"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
