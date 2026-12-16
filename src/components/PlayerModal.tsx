import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Eraser,
  ImagePlus,
  Paintbrush,
  RotateCcw,
  Sparkles,
  SwitchCamera,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { OUTFIT_OPTIONS, type OutfitVariant, type Player, type TeamId } from '../types/game';
import {
  computeAiHeadMask,
  DEFAULT_HEAD_FRAMING,
  detectInitialHeadFraming,
  floodEraseRegionAt,
  loadImageElement,
  renderHeadCutout,
  type HeadFraming,
} from '../utils/headProcessor';
import { BobbleheadAvatar } from './BobbleheadAvatar';

interface PlayerModalProps {
  isOpen: boolean;
  defaultTeam?: TeamId;
  editingPlayer?: Player | null;
  onClose: () => void;
  onSave: (player: Player) => void;
  onDelete?: (playerId: string) => void;
}

type BrushMode = 'pan' | 'wand' | 'erase' | 'restore';

export const PlayerModal: React.FC<PlayerModalProps> = ({
  isOpen,
  defaultTeam = 'lal',
  editingPlayer = null,
  onClose,
  onSave,
  onDelete,
}) => {
  const [name, setName] = useState('');
  const [outfitVariant, setOutfitVariant] = useState<OutfitVariant>(0);
  const [headImageDataUrl, setHeadImageDataUrl] = useState<string | undefined>(undefined);
  const [editorPreviewUrl, setEditorPreviewUrl] = useState<string | undefined>(undefined);
  const [isSegmenting, setIsSegmenting] = useState(false);

  // Raw photo editing state
  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(null);
  const [framing, setFraming] = useState<HeadFraming>({ ...DEFAULT_HEAD_FRAMING });
  const [brushMode, setBrushMode] = useState<BrushMode>('pan');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Camera state
  const [cameraActive, setCameraActive] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // AI segmentation mask & manual touch-up mask (280x280)
  const aiMaskRef = useRef<Float32Array | null>(null);
  const manualMaskRef = useRef<Int8Array | null>(null);
  const editorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setName(editingPlayer?.name ?? '');
      setOutfitVariant(editingPlayer?.outfitVariant ?? 0);
      setHeadImageDataUrl(editingPlayer?.headImageDataUrl);
      setEditorPreviewUrl(undefined);
      setSourceImg(null);
      setFraming({ ...DEFAULT_HEAD_FRAMING });
      setBrushMode('pan');
      aiMaskRef.current = null;
      manualMaskRef.current = null;
      setIsSegmenting(false);
      setErrorMsg(null);
      stopCamera();
    } else {
      stopCamera();
    }
  }, [isOpen, editingPlayer, stopCamera]);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  // Fast synchronous re-render using cached AI mask + manual brush
  const regenerateCutout = useCallback(
    (img: HTMLImageElement, nextFraming: HeadFraming) => {
      const result = renderHeadCutout(
        img,
        nextFraming,
        manualMaskRef.current,
        aiMaskRef.current
      );
      if (result) {
        setHeadImageDataUrl(result.headDataUrl);
        setEditorPreviewUrl(result.editorPreviewDataUrl);
      }
    },
    []
  );

  // Re-run neural AI head segmentation when image or pan/zoom framing changes
  useEffect(() => {
    if (!sourceImg) return;
    let cancelled = false;
    setIsSegmenting(true);

    // Immediate quick preview while AI mask computes
    regenerateCutout(sourceImg, framing);

    const timer = window.setTimeout(async () => {
      const aiMask = await computeAiHeadMask(sourceImg, framing);
      if (cancelled) return;
      aiMaskRef.current = aiMask;
      setIsSegmenting(false);
      regenerateCutout(sourceImg, framing);
    }, 90);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // Only rerun AI inference when photo or spatial framing changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceImg, framing.offsetX, framing.offsetY, framing.zoom, regenerateCutout]);

  // Instant re-render when sensitivity or white outline toggles
  useEffect(() => {
    if (sourceImg) {
      regenerateCutout(sourceImg, framing);
    }
  }, [
    sourceImg,
    framing.bgSensitivity,
    framing.autoRemoveBg,
    framing.stickerRim,
    framing,
    regenerateCutout,
  ]);

  // Draw live editor preview canvas when sourceImg is loaded
  useEffect(() => {
    const canvas = editorCanvasRef.current;
    if (!canvas || !editorPreviewUrl || !sourceImg) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const previewImg = new Image();
    previewImg.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      // Checkerboard transparency backdrop
      const cell = 12;
      for (let y = 0; y < canvas.height; y += cell) {
        for (let x = 0; x < canvas.width; x += cell) {
          ctx.fillStyle = ((x / cell + y / cell) & 1) === 0 ? '#F3EFE0' : '#E5DFC8';
          ctx.fillRect(x, y, cell, cell);
        }
      }
      ctx.drawImage(previewImg, 0, 0, canvas.width, canvas.height);
    };
    previewImg.src = editorPreviewUrl;
  }, [editorPreviewUrl, sourceImg]);

  const startCamera = async (mode: 'user' | 'environment' = facingMode) => {
    setErrorMsg(null);
    stopCamera();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg('Camera is unavailable here. Use Upload photo instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: mode, width: { ideal: 720 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });
    } catch {
      setErrorMsg('Could not access camera. Please allow camera permission or upload a photo.');
      setCameraActive(false);
    }
  };

  const handleFlipCamera = () => {
    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextMode);
    void startCamera(nextMode);
  };

  const handleCaptureSelfie = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;

    const snap = document.createElement('canvas');
    snap.width = video.videoWidth;
    snap.height = video.videoHeight;
    const ctx = snap.getContext('2d');
    if (!ctx) return;

    if (facingMode === 'user') {
      ctx.translate(snap.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, snap.width, snap.height);
    const rawUrl = snap.toDataURL('image/jpeg', 0.92);
    stopCamera();

    try {
      const img = await loadImageElement(rawUrl);
      aiMaskRef.current = null;
      manualMaskRef.current = null;
      const autoFraming = await detectInitialHeadFraming(img);
      setFraming(autoFraming);
      setSourceImg(img);
    } catch {
      setErrorMsg('Could not process selfie. Try again.');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    stopCamera();

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const dataUrl = String(reader.result);
        const img = await loadImageElement(dataUrl);
        aiMaskRef.current = null;
        manualMaskRef.current = null;
        const autoFraming = await detectInitialHeadFraming(img);
        setFraming(autoFraming);
        setSourceImg(img);
      } catch {
        setErrorMsg('Could not read that image file.');
      }
    };
    reader.readAsDataURL(file);
  };

  const mapClientToWorkNorm = (clientX: number, clientY: number) => {
    const canvas = editorCanvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const outX = ((clientX - rect.left) / rect.width) * 320;
    const outY = ((clientY - rect.top) / rect.height) * 320;
    return {
      normX: Math.max(0, Math.min(1, (outX - 20) / 280)),
      normY: Math.max(0, Math.min(1, (outY - 20) / 280)),
    };
  };

  const applyBrushAt = (clientX: number, clientY: number) => {
    const canvas = editorCanvasRef.current;
    if (!canvas || !sourceImg || brushMode === 'pan' || brushMode === 'wand') return;
    const { normX, normY } = mapClientToWorkNorm(clientX, clientY);
    const maskSize = 280;
    const cx = Math.round(normX * maskSize);
    const cy = Math.round(normY * maskSize);
    const radius = 14;

    if (!manualMaskRef.current) {
      manualMaskRef.current = new Int8Array(maskSize * maskSize);
    }
    const val = brushMode === 'erase' ? -1 : 1;
    for (let y = Math.max(0, cy - radius); y < Math.min(maskSize, cy + radius); y++) {
      for (let x = Math.max(0, cx - radius); x < Math.min(maskSize, cx + radius); x++) {
        if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= radius * radius) {
          manualMaskRef.current[y * maskSize + x] = val;
        }
      }
    }
    regenerateCutout(sourceImg, framing);
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
    if (brushMode === 'wand' && sourceImg) {
      const { normX, normY } = mapClientToWorkNorm(e.clientX, e.clientY);
      if (!manualMaskRef.current) {
        manualMaskRef.current = new Int8Array(280 * 280);
      }
      floodEraseRegionAt(sourceImg, framing, normX, normY, manualMaskRef.current);
      regenerateCutout(sourceImg, framing);
      return;
    }
    if (brushMode !== 'pan') {
      applyBrushAt(e.clientX, e.clientY);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draggingRef.current.active) return;
    if (brushMode === 'pan') {
      const dx = e.clientX - draggingRef.current.lastX;
      const dy = e.clientY - draggingRef.current.lastY;
      draggingRef.current.lastX = e.clientX;
      draggingRef.current.lastY = e.clientY;
      setFraming((prev) => ({
        ...prev,
        offsetX: Math.max(-1, Math.min(1, prev.offsetX + dx / 130)),
        offsetY: Math.max(-1, Math.min(1, prev.offsetY + dy / 130)),
      }));
    } else if (brushMode === 'erase' || brushMode === 'restore') {
      applyBrushAt(e.clientX, e.clientY);
    }
  };

  const handleCanvasPointerUp = () => {
    draggingRef.current.active = false;
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setErrorMsg('Please enter a player name.');
      return;
    }
    const player: Player = {
      id: editingPlayer?.id ?? `ply_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: trimmed,
      headImageDataUrl,
      outfitVariant,
      createdAt: editingPlayer?.createdAt ?? Date.now(),
    };
    onSave(player);
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="player-modal-title"
    >
      <div className="comic-card relative w-full max-w-md rounded-3xl p-5 sm:p-6 my-auto max-h-[94vh] overflow-y-auto">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close player modal"
          className="absolute top-4 right-4 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-[#18192B] hover:bg-black/5 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <h2 id="player-modal-title" className="text-2xl font-bold text-[#18192B] pr-10">
          {editingPlayer ? 'Edit player' : 'New player'}
        </h2>
        <p className="text-sm text-[#4B4D63] mt-1">
          Snap a selfie or pick a photo — we automatically crop the head and remove the background for your bobblehead.
        </p>

        {/* Live Camera Viewfinder */}
        {cameraActive ? (
          <div className="mt-4 rounded-2xl border-2 border-[#18192B] bg-[#18192B] overflow-hidden">
            <div className="relative aspect-square w-full overflow-hidden">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover ${
                  facingMode === 'user' ? '-scale-x-100' : ''
                }`}
              />
              {/* Head positioning guide */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-[58%] h-[66%] rounded-[50%] border-3 border-dashed border-[#F6CA38] shadow-[0_0_0_999px_rgba(24,25,43,0.38)]" />
              </div>
              <span className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-[#18192B]/80 px-3 py-1 text-xs font-semibold text-white whitespace-nowrap">
                Center head inside the ring
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 p-3 bg-[#FFFDF6] border-t-2 border-[#18192B]">
              <button
                type="button"
                onClick={stopCamera}
                className="comic-btn bg-white text-[#18192B] px-3.5 py-2 rounded-full text-xs font-bold min-h-[42px]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCaptureSelfie}
                className="comic-btn bg-[#F6CA38] text-[#18192B] px-5 py-2 rounded-full text-sm font-bold flex items-center gap-2 min-h-[44px]"
              >
                <Camera className="w-4 h-4" />
                Snap Head
              </button>
              <button
                type="button"
                onClick={handleFlipCamera}
                aria-label="Switch camera"
                className="comic-btn bg-white text-[#18192B] p-2.5 rounded-full min-h-[42px] min-w-[42px] flex items-center justify-center"
              >
                <SwitchCamera className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : (
          /* Live Bobblehead Preview */
          <div className="mt-6 flex flex-col items-center">
            <BobbleheadAvatar
              name={name.trim() || 'Player'}
              headImageDataUrl={headImageDataUrl}
              teamId={defaultTeam}
              outfitVariant={outfitVariant}
              mood="idle"
              size="lg"
            />

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => void startCamera()}
                className="comic-btn bg-[#F6CA38] text-[#18192B] px-4 py-2.5 rounded-full text-sm font-bold flex items-center gap-2 min-h-[44px]"
              >
                <Camera className="w-4 h-4" />
                Take selfie
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="comic-btn bg-white text-[#18192B] px-4 py-2.5 rounded-full text-sm font-bold flex items-center gap-2 min-h-[44px]"
              >
                <ImagePlus className="w-4 h-4" />
                Upload photo
              </button>
              {headImageDataUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setHeadImageDataUrl(undefined);
                    setEditorPreviewUrl(undefined);
                    setSourceImg(null);
                    aiMaskRef.current = null;
                    manualMaskRef.current = null;
                  }}
                  title="Remove photo"
                  className="comic-btn bg-white text-[#E12D39] px-3 py-2.5 rounded-full text-xs font-bold flex items-center gap-1.5 min-h-[44px]"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Clear
                </button>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>
          </div>
        )}

        {/* Interactive Head Cutout & Background Removal Fine-Tuner */}
        {sourceImg && !cameraActive && (
          <div className="mt-4 rounded-2xl border-2 border-[#18192B] bg-[#F7F3E3] p-3.5">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <span className="text-xs font-bold text-[#18192B] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#E12D39]" />
                Head Cutout Studio
              </span>
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setBrushMode('pan')}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold border border-[#18192B] transition-colors ${
                    brushMode === 'pan' ? 'bg-[#18192B] text-white' : 'bg-white text-[#18192B]'
                  }`}
                >
                  Move
                </button>
                <button
                  type="button"
                  onClick={() => setBrushMode('wand')}
                  title="Tap any background spot to erase it"
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold border border-[#18192B] flex items-center gap-1 transition-colors ${
                    brushMode === 'wand' ? 'bg-[#F6CA38] text-[#18192B]' : 'bg-white text-[#18192B]'
                  }`}
                >
                  <Wand2 className="w-3 h-3" />
                  Tap BG
                </button>
                <button
                  type="button"
                  onClick={() => setBrushMode('erase')}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold border border-[#18192B] flex items-center gap-1 transition-colors ${
                    brushMode === 'erase' ? 'bg-[#E12D39] text-white' : 'bg-white text-[#18192B]'
                  }`}
                >
                  <Eraser className="w-3 h-3" />
                  Erase
                </button>
                <button
                  type="button"
                  onClick={() => setBrushMode('restore')}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold border border-[#18192B] flex items-center gap-1 transition-colors ${
                    brushMode === 'restore' ? 'bg-[#1D56E2] text-white' : 'bg-white text-[#18192B]'
                  }`}
                >
                  <Paintbrush className="w-3 h-3" />
                  Keep
                </button>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="relative w-[104px] h-[104px] shrink-0">
                <canvas
                  ref={editorCanvasRef}
                  width={120}
                  height={120}
                  onPointerDown={handleCanvasPointerDown}
                  onPointerMove={handleCanvasPointerMove}
                  onPointerUp={handleCanvasPointerUp}
                  onPointerCancel={handleCanvasPointerUp}
                  className="w-full h-full rounded-2xl border-2 border-[#18192B] touch-none cursor-crosshair bg-white"
                />
                {isSegmenting && (
                  <div className="pointer-events-none absolute inset-0 rounded-2xl bg-[#18192B]/55 flex items-center justify-center text-[10px] font-bold text-white text-center px-2">
                    Cutting head...
                  </div>
                )}
              </div>
              <div className="flex-1 space-y-2.5 min-w-0">
                <div>
                  <div className="flex justify-between text-[11px] font-bold text-[#18192B]">
                    <span>Zoom head</span>
                    <span className="tabular-nums">{framing.zoom.toFixed(1)}x</span>
                  </div>
                  <input
                    type="range"
                    min="0.9"
                    max="3.2"
                    step="0.05"
                    value={framing.zoom}
                    onChange={(e) =>
                      setFraming((p) => ({ ...p, zoom: parseFloat(e.target.value) }))
                    }
                    className="w-full accent-[#18192B]"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] font-bold text-[#18192B]">
                    <span>BG removal</span>
                    <span className="tabular-nums">{framing.bgSensitivity}%</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="95"
                    step="2"
                    value={framing.bgSensitivity}
                    onChange={(e) =>
                      setFraming((p) => ({
                        ...p,
                        autoRemoveBg: parseInt(e.target.value, 10) > 0,
                        bgSensitivity: parseInt(e.target.value, 10),
                      }))
                    }
                    className="w-full accent-[#E12D39]"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-[11px] font-bold text-[#18192B] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={framing.stickerRim}
                      onChange={(e) =>
                        setFraming((p) => ({ ...p, stickerRim: e.target.checked }))
                      }
                      className="accent-[#18192B] w-3.5 h-3.5"
                    />
                    White cutout line
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      manualMaskRef.current = null;
                      if (sourceImg) regenerateCutout(sourceImg, framing);
                    }}
                    className="text-[11px] font-bold text-[#1D56E2] hover:underline"
                  >
                    Reset brush
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Form Fields */}
        <form onSubmit={handleSave} className="mt-4 space-y-4">
          {/* Outfit Selector */}
          <div>
            <span className="block text-xs font-bold text-[#18192B] mb-1.5">
              Clothes &amp; Outfit style
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {OUTFIT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setOutfitVariant(opt.id)}
                  className={`py-2 px-2 rounded-xl border-2 border-[#18192B] text-[11px] font-bold transition-colors min-h-[40px] leading-tight ${
                    outfitVariant === opt.id
                      ? 'bg-[#18192B] text-white'
                      : 'bg-white text-[#18192B] hover:bg-[#F6CA38]/25'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="player-name-input" className="block text-xs font-bold text-[#18192B] mb-1.5">
              Name
            </label>
            <input
              id="player-name-input"
              type="text"
              maxLength={18}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="e.g. Bilal"
              className="w-full rounded-full border-2 border-[#18192B] bg-white px-4 py-2.5 text-base font-semibold text-[#18192B] placeholder:text-[#8E90A2] focus:outline-none focus:ring-2 focus:ring-[#F6CA38]"
            />
          </div>

          {errorMsg && (
            <p className="text-xs font-bold text-[#E12D39]" role="alert">
              {errorMsg}
            </p>
          )}

          <div className="flex items-center justify-between gap-2.5 pt-1">
            {editingPlayer && onDelete ? (
              <button
                type="button"
                onClick={() => onDelete(editingPlayer.id)}
                aria-label={`Delete ${editingPlayer.name}`}
                className="comic-btn bg-white text-[#E12D39] px-3.5 py-2.5 rounded-full text-sm font-bold flex items-center gap-1.5 min-h-[44px]"
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2.5 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="comic-btn bg-white text-[#18192B] px-5 py-2.5 rounded-full text-sm font-bold min-h-[44px]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="comic-btn bg-[#18192B] text-white px-5 py-2.5 rounded-full text-sm font-bold min-h-[44px]"
              >
                Save player
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
