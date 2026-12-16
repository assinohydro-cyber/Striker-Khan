import React, { useEffect, useState } from 'react';
import { Check, ImagePlus, Pencil, RotateCcw, Trash2, UserPlus, X } from 'lucide-react';
import { OUTFIT_OPTIONS, type Player } from '../types/game';
import { DEFAULT_CHARACTERS, isDefaultCharacterId } from '../utils/defaultCharacters';
import { BobbleheadAvatar } from './BobbleheadAvatar';

interface CharactersModalProps {
  isOpen: boolean;
  players: Player[];
  onClose: () => void;
  onAddNew: () => void;
  onEditFull: (player: Player) => void;
  onQuickRename: (playerId: string, nextName: string) => void;
  onDelete: (playerId: string) => void;
  onRestoreDefaults: () => void;
}

export const CharactersModal: React.FC<CharactersModalProps> = ({
  isOpen,
  players,
  onClose,
  onAddNew,
  onEditFull,
  onQuickRename,
  onDelete,
  onRestoreDefaults,
}) => {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');

  useEffect(() => {
    if (!isOpen) {
      setRenamingId(null);
      setNameDraft('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const missingDefaultsCount = DEFAULT_CHARACTERS.filter(
    (dc) => !players.some((p) => p.id === dc.id)
  ).length;

  const startRename = (player: Player) => {
    setRenamingId(player.id);
    setNameDraft(player.name);
  };

  const commitRename = (playerId: string) => {
    const trimmed = nameDraft.trim().slice(0, 18);
    if (trimmed) {
      onQuickRename(playerId, trimmed);
    }
    setRenamingId(null);
    setNameDraft('');
  };

  const getOutfitLabel = (variant: Player['outfitVariant']) =>
    OUTFIT_OPTIONS.find((opt) => opt.id === variant)?.label || 'Shalwar Kameez';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Manage Characters"
    >
      <div className="comic-card w-full max-w-xl 2xl:max-w-2xl rounded-[28px] p-4 sm:p-6 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#18192B] leading-tight">
              Characters ({players.length})
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm font-medium text-[#4B4D63]">
              Rename, customize outfit/selfie, or delete any character.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close characters manager"
            className="comic-btn bg-white text-[#18192B] w-10 h-10 rounded-full flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Action Toolbar */}
        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onAddNew();
            }}
            className="comic-btn bg-[#F6CA38] text-[#18192B] px-4 py-2 rounded-full text-xs sm:text-sm font-bold flex items-center gap-1.5 min-h-[40px]"
          >
            <UserPlus className="w-4 h-4" />
            <span>Add New Character</span>
          </button>

          {missingDefaultsCount > 0 && (
            <button
              type="button"
              onClick={onRestoreDefaults}
              className="comic-btn bg-white text-[#18192B] px-3.5 py-2 rounded-full text-xs sm:text-sm font-bold flex items-center gap-1.5 min-h-[40px]"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#1D56E2]" />
              <span>Restore Defaults ({missingDefaultsCount})</span>
            </button>
          )}
        </div>

        {/* Character Roster List */}
        <div className="mt-4 flex-1 overflow-y-auto space-y-2.5 pr-1">
          {players.length === 0 ? (
            <div className="rounded-2xl border-2 border-dashed border-[#18192B]/25 bg-[#F4F0DF] px-4 py-8 text-center">
              <p className="text-sm font-bold text-[#18192B]">No characters yet.</p>
              <p className="mt-1 text-xs text-[#4B4D63]">
                Add a new character or restore the 7 default characters above.
              </p>
            </div>
          ) : (
            players.map((player) => {
              const isRenaming = renamingId === player.id;
              const isDefault = isDefaultCharacterId(player.id);

              return (
                <div
                  key={player.id}
                  className="rounded-2xl border-2 border-[#18192B]/15 bg-[#F4F0DF] px-3 py-2.5 flex items-center gap-3"
                >
                  <BobbleheadAvatar
                    name={player.name}
                    headImageDataUrl={player.headImageDataUrl}
                    teamId={isDefault ? 'neela' : 'lal'}
                    outfitVariant={player.outfitVariant}
                    showNameBadge={false}
                    size="sm"
                    className="shrink-0 scale-90"
                  />

                  <div className="flex-1 min-w-0">
                    {isRenaming ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          commitRename(player.id);
                        }}
                        className="flex items-center gap-1.5"
                      >
                        <input
                          autoFocus
                          type="text"
                          maxLength={18}
                          value={nameDraft}
                          onChange={(e) => setNameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              setRenamingId(null);
                              setNameDraft('');
                            }
                          }}
                          aria-label={`Rename ${player.name}`}
                          className="w-full min-w-0 rounded-full border-2 border-[#18192B] bg-white px-3 py-1.5 text-sm font-bold text-[#18192B] focus:outline-none focus:ring-2 focus:ring-[#F6CA38]"
                        />
                        <button
                          type="submit"
                          aria-label="Save name"
                          className="comic-btn bg-[#F6CA38] text-[#18192B] w-9 h-9 rounded-full flex items-center justify-center shrink-0"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                      </form>
                    ) : (
                      <>
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-display text-base sm:text-lg font-bold text-[#18192B] truncate">
                            {player.name}
                          </span>
                          {isDefault && (
                            <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white border border-[#18192B]/20 text-[#1D56E2] shrink-0">
                              Default
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-semibold text-[#585A70] truncate">
                          {getOutfitLabel(player.outfitVariant)}
                        </p>
                      </>
                    )}
                  </div>

                  {!isRenaming && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => startRename(player)}
                        aria-label={`Rename ${player.name}`}
                        title="Rename character"
                        className="comic-btn bg-white text-[#18192B] px-2.5 sm:px-3 h-9 rounded-full text-xs font-bold flex items-center gap-1"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Rename</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onEditFull(player);
                        }}
                        aria-label={`Edit photo or outfit for ${player.name}`}
                        title="Edit photo & outfit"
                        className="comic-btn bg-white text-[#18192B] w-9 h-9 rounded-full flex items-center justify-center"
                      >
                        <ImagePlus className="w-4 h-4 text-[#1D56E2]" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onDelete(player.id)}
                        aria-label={`Delete ${player.name}`}
                        title="Delete character"
                        className="comic-btn bg-white text-[#E12D39] w-9 h-9 rounded-full flex items-center justify-center"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
