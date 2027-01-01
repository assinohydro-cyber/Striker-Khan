import React, { useEffect, useRef, useState } from 'react';
import { Check, History, Music, Pencil, Plus, Undo2, Volume2, VolumeX, X } from 'lucide-react';
import type {
  BoardEntry,
  IdleTrick,
  LookDirection,
  Player,
  PlayerMood,
  SoundPrefs,
  TeamId,
} from '../types/game';
import { soundEngine } from '../utils/soundEngine';
import { BobbleheadAvatar } from './BobbleheadAvatar';
import strikerLogoImg from '../assets/images/striker_khan_crest_board_v4_1797426239271.jpg';

interface MatchArenaProps {
  teamNames: { lal: string; neela: string };
  lalPlayers: [Player, Player];
  neelaPlayers: [Player, Player];
  targetScore: number;
  boards: BoardEntry[];
  soundPrefs: SoundPrefs;
  onRenameTeam: (teamId: TeamId, name: string) => void;
  onAddBoard: (teamId: TeamId, points: number) => void;
  onUndoBoard: () => void;
  onToggleMute: () => void;
  onOpenPastMatches: () => void;
  onOpenSoundStudio: () => void;
  onExitMatch: () => void;
  shortcutsDisabled?: boolean;
}

const MOCK_PHRASES = [
  'Shabash!',
  'Da sa waye?!',
  'Khaista!',
  'Zorawar!',
  'Chai tayara ka!',
  'Haha! Easy!',
];

const CRY_PHRASES = [
  'Way Allah!',
  'Zma qismat!',
  '😭😭😭',
  'Na na na!',
  'Afsos!',
];

const IDLE_TRICKS: IdleTrick[] = ['nod', 'tilt', 'wobble', 'look', 'bounce', 'sassy'];
const LOOK_DIRECTIONS: LookDirection[] = ['left', 'right', 'up', 'down', 'nw', 'ne', 'sw', 'se'];

interface PlayerIdleState {
  trick: IdleTrick;
  look: LookDirection;
}

const RESTING_IDLE: PlayerIdleState = { trick: 'still', look: 'front' };

function formatTeamLabel(raw: string): string {
  const stripped = raw.replace(/^team\s+/i, '').trim();
  return stripped || raw.trim() || 'Squad';
}

interface ActiveReactionState {
  phase: 'mocking' | 'crying' | 'taunt';
  speakerIdx: 0 | 1 | 2 | 3;
  speechText: string;
}

export const MatchArena: React.FC<MatchArenaProps> = ({
  teamNames,
  lalPlayers,
  neelaPlayers,
  targetScore,
  boards,
  soundPrefs,
  onRenameTeam,
  onAddBoard,
  onUndoBoard,
  onToggleMute,
  onOpenPastMatches,
  onOpenSoundStudio,
  onExitMatch,
  shortcutsDisabled = false,
}) => {
  const [activeReaction, setActiveReaction] = useState<ActiveReactionState | null>(null);
  const [customTeamInput, setCustomTeamInput] = useState<TeamId | null>(null);
  const [customPoints, setCustomPoints] = useState('6');
  const [confirmExit, setConfirmExit] = useState(false);
  const [editingTeam, setEditingTeam] = useState<TeamId | null>(null);
  const [teamDraft, setTeamDraft] = useState('');
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 390,
    h: typeof window !== 'undefined' ? window.innerHeight : 844,
  }));

  useEffect(() => {
    const handleResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const startEditTeam = (teamId: TeamId) => {
    setEditingTeam(teamId);
    setTeamDraft(teamNames[teamId]);
  };

  const commitEditTeam = () => {
    if (!editingTeam) return;
    onRenameTeam(editingTeam, teamDraft);
    setEditingTeam(null);
  };

  // Sporadic random head-movement director: only 1-2 random players move at a time,
  // while the others rest calmly until their random turn arrives.
  const [idleStates, setIdleStates] = useState<
    [PlayerIdleState, PlayerIdleState, PlayerIdleState, PlayerIdleState]
  >([RESTING_IDLE, RESTING_IDLE, RESTING_IDLE, RESTING_IDLE]);

  const activeReactionRef = useRef<ActiveReactionState | null>(null);
  useEffect(() => {
    activeReactionRef.current = activeReaction;
  }, [activeReaction]);

  useEffect(() => {
    let active = true;
    const timeouts = new Set<number>();
    const activeSlots = [false, false, false, false];
    let lastPickedIdx = -1;

    const addTimer = (fn: () => void, ms: number) => {
      const id = window.setTimeout(() => {
        timeouts.delete(id);
        if (active) fn();
      }, ms);
      timeouts.add(id);
      return id;
    };

    const pickRandom = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

    const triggerRandomBurst = () => {
      if (activeReactionRef.current !== null) {
        addTimer(triggerRandomBurst, 1400);
        return;
      }

      const currentlyActive = activeSlots.filter(Boolean).length;
      // Randomly allow max 1 (~65%) or 2 (~25%) players moving, or brief quiet pause (~10%)
      const roll = Math.random();
      const maxConcurrent = roll < 0.12 ? 0 : roll < 0.72 ? 1 : 2;

      if (currentlyActive < maxConcurrent) {
        const restingIndices = [0, 1, 2, 3].filter((i) => !activeSlots[i]);
        if (restingIndices.length > 0) {
          const freshChoices = restingIndices.filter((i) => i !== lastPickedIdx);
          const pool = freshChoices.length > 0 ? freshChoices : restingIndices;
          const idx = pickRandom(pool);

          activeSlots[idx] = true;
          lastPickedIdx = idx;

          // Choose either an intentional 8-direction look or a head trick (often with a glance)
          const isPureLook = Math.random() < 0.58;
          const trick: IdleTrick = isPureLook
            ? 'look'
            : pickRandom(IDLE_TRICKS.filter((t) => t !== 'look'));
          const firstLook: LookDirection =
            isPureLook || Math.random() < 0.55 ? pickRandom(LOOK_DIRECTIONS) : 'front';
          const burstDuration = 1700 + Math.floor(Math.random() * 1700);

          setIdleStates((prev) => {
            const next = [...prev] as [
              PlayerIdleState,
              PlayerIdleState,
              PlayerIdleState,
              PlayerIdleState,
            ];
            next[idx] = { trick, look: firstLook };
            return next;
          });

          // Occasionally shift glance to a second compass direction mid-burst
          if (isPureLook && Math.random() < 0.48 && burstDuration > 2200) {
            const secondDirs = LOOK_DIRECTIONS.filter((d) => d !== firstLook);
            const secondLook = pickRandom(secondDirs);
            addTimer(() => {
              if (!activeSlots[idx]) return;
              setIdleStates((prev) => {
                const next = [...prev] as [
                  PlayerIdleState,
                  PlayerIdleState,
                  PlayerIdleState,
                  PlayerIdleState,
                ];
                next[idx] = { trick, look: secondLook };
                return next;
              });
            }, Math.floor(burstDuration * 0.48));
          }

          // Return this player calmly to still/front once the burst finishes
          addTimer(() => {
            activeSlots[idx] = false;
            setIdleStates((prev) => {
              const next = [...prev] as [
                PlayerIdleState,
                PlayerIdleState,
                PlayerIdleState,
                PlayerIdleState,
              ];
              next[idx] = RESTING_IDLE;
              return next;
            });
          }, burstDuration);
        }
      }

      const nextTickMs = 1900 + Math.floor(Math.random() * 2700);
      addTimer(triggerRandomBurst, nextTickMs);
    };

    // Initial short delay before first random head glance
    addTimer(triggerRandomBurst, 900 + Math.floor(Math.random() * 1100));

    return () => {
      active = false;
      timeouts.forEach((id) => window.clearTimeout(id));
      timeouts.clear();
    };
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    return () => {
      soundEngine.stopEffectsOnly();
    };
  }, []);

  const lalScore = boards
    .filter((b) => b.teamId === 'lal')
    .reduce((sum, b) => sum + b.points, 0);
  const neelaScore = boards
    .filter((b) => b.teamId === 'neela')
    .reduce((sum, b) => sum + b.points, 0);

  const triggerReaction = (scoringTeam: TeamId, points: number) => {
    const mockPhrase =
      points >= 4
        ? `${MOCK_PHRASES[Math.floor(Math.random() * MOCK_PHRASES.length)]} +${points}`
        : MOCK_PHRASES[Math.floor(Math.random() * MOCK_PHRASES.length)];
    const cryPhrase = CRY_PHRASES[Math.floor(Math.random() * CRY_PHRASES.length)];

    // Pick 1 random speaker from the scoring team, and 1 random responder from the losing team
    const mockSpeakerIdx: 0 | 1 | 2 | 3 =
      scoringTeam === 'lal'
        ? (Math.random() < 0.5 ? 0 : 1)
        : (Math.random() < 0.5 ? 2 : 3);
    const crySpeakerIdx: 0 | 1 | 2 | 3 =
      scoringTeam === 'lal'
        ? (Math.random() < 0.5 ? 2 : 3)
        : (Math.random() < 0.5 ? 0 : 1);

    void soundEngine.playScoreReaction(scoringTeam, {
      onMockStart: () => {
        setActiveReaction({
          phase: 'mocking',
          speakerIdx: mockSpeakerIdx,
          speechText: mockPhrase,
        });
      },
      onCryStart: () => {
        setActiveReaction({
          phase: 'crying',
          speakerIdx: crySpeakerIdx,
          speechText: cryPhrase,
        });
      },
      onComplete: () => {
        setActiveReaction(null);
      },
    });
  };

  const handleScoreTap = (teamId: TeamId, points: number) => {
    if (points <= 0 || Number.isNaN(points)) return;
    setCustomTeamInput(null);
    triggerReaction(teamId, points);
    onAddBoard(teamId, points);
  };

  const getSlotMotionProps = (idx: 0 | 1 | 2 | 3) => {
    const isReacting = activeReaction !== null;
    const isSpeaker = activeReaction?.speakerIdx === idx;
    return {
      mood: isSpeaker ? activeReaction.phase : ('idle' as PlayerMood),
      idleTrick: isReacting ? ('still' as IdleTrick) : idleStates[idx].trick,
      lookDirection: isReacting ? ('front' as LookDirection) : idleStates[idx].look,
      suppressIdleMotion: isReacting && !isSpeaker,
      speechText: isSpeaker ? activeReaction.speechText : undefined,
    };
  };

  const lalLabel = formatTeamLabel(teamNames.lal);
  const neelaLabel = formatTeamLabel(teamNames.neela);

  const getStatusHeadline = () => {
    const nextBoard = boards.length + 1;
    if (lalScore === neelaScore) {
      return `All square · Board ${nextBoard}`;
    }
    const leader = lalScore > neelaScore ? lalLabel : neelaLabel;
    const diff = Math.abs(lalScore - neelaScore);
    return `${leader} leads by ${diff} · Board ${nextBoard}`;
  };

  const lastBoard = boards[boards.length - 1];

  const isWidescreen = viewport.w >= 900 && viewport.w > viewport.h;
  const nextRemoteTeam: TeamId | null = lastBoard
    ? lastBoard.teamId === 'lal'
      ? 'neela'
      : 'lal'
    : null;

  const handleScoreTapRef = useRef(handleScoreTap);
  useEffect(() => {
    handleScoreTapRef.current = handleScoreTap;
  });

  // TV-only remote number keys (1–9): automatically score for the alternating next team
  useEffect(() => {
    if (!isWidescreen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        !nextRemoteTeam ||
        shortcutsDisabled ||
        confirmExit ||
        editingTeam !== null ||
        customTeamInput !== null ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.repeat
      ) {
        return;
      }

      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
          return;
        }
      }

      let digit = 0;
      if (e.key >= '1' && e.key <= '9') {
        digit = parseInt(e.key, 10);
      } else if (/^(Digit|Numpad)[1-9]$/.test(e.code)) {
        digit = parseInt(e.code.slice(-1), 10);
      } else if (e.keyCode >= 49 && e.keyCode <= 57) {
        digit = e.keyCode - 48;
      } else if (e.keyCode >= 97 && e.keyCode <= 105) {
        digit = e.keyCode - 96;
      }

      if (digit >= 1 && digit <= 9) {
        e.preventDefault();
        handleScoreTapRef.current(nextRemoteTeam, digit);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isWidescreen, nextRemoteTeam, shortcutsDisabled, confirmExit, editingTeam, customTeamInput]);

  const clampNum = (min: number, val: number, max: number) => Math.max(min, Math.min(max, val));

  const tvHeaderReserve = clampNum(44, viewport.h * 0.068, 54);
  const tvStatusReserve = clampNum(44, viewport.h * 0.068, 54);
  const tvAvailH = Math.max(360, viewport.h - tvHeaderReserve - tvStatusReserve - 8);
  const tvWingWidth = Math.round(clampNum(116, viewport.w * 0.135, 200));
  const tvHorizAvail = Math.max(460, viewport.w - tvWingWidth * 2 - 28);
  // Board + hugging top/bottom bobbleheads total height ≈ 1.42 * board; width ≈ 1.56 * board
  const tvBoardSize = Math.round(
    clampNum(280, Math.min(tvAvailH / 1.42, tvHorizAvail / 1.56), 780)
  );
  const tvAvatarScale = Number(clampNum(0.95, tvBoardSize / 305, 2.05).toFixed(2));
  const tvTopPad = Math.round(60 * tvAvatarScale);
  const tvBottomPad = Math.round(68 * tvAvatarScale);
  const tvSidePad = Math.round(82 * tvAvatarScale);
  const tvLargeScale = tvBoardSize >= 415;

  const renderTeamScoreCard = (teamId: TeamId, mode: 'compact' | 'wide') => {
    const isLal = teamId === 'lal';
    const label = isLal ? lalLabel : neelaLabel;
    const rawName = isLal ? teamNames.lal : teamNames.neela;
    const bgHex = isLal ? '#E12D39' : '#1D56E2';
    const isWide = mode === 'wide';
    const isNextRemote = isWide && nextRemoteTeam === teamId;

    return (
      <div
        className={`${
          isWide
            ? `w-full rounded-3xl ${
                isNextRemote
                  ? 'border-4 border-[#F6CA38] ring-4 ring-[#18192B]'
                  : 'border-3 border-[#18192B]'
              } ${
                tvLargeScale ? 'p-3.5' : 'p-2.5'
              } shadow-[0_5px_0_#18192B] transition-transform duration-150 ${
                isNextRemote ? 'scale-[1.03]' : ''
              }`
            : 'rounded-2xl sm:rounded-3xl border-3 border-[#18192B] p-1.5 sm:p-2.5 shadow-[0_4px_0_#18192B]'
        }`}
        style={{ backgroundColor: bgHex }}
      >
        {isWide && (
          <div className="flex justify-center mb-1.5 min-h-[20px]">
            <span
              style={{ backgroundColor: '#F6CA38', backgroundImage: 'linear-gradient(#F6CA38, #F6CA38)', color: '#18192B' }}
              className={`rounded-full border-2 border-[#18192B] px-2.5 py-0.5 text-[10px] font-black tracking-wider uppercase whitespace-nowrap shadow-[0_2px_0_#18192B] transition-opacity duration-150 ${
                isNextRemote ? 'opacity-100' : 'opacity-0 pointer-events-none select-none'
              }`}
              aria-hidden={!isNextRemote}
            >
              Next · 1–9
            </span>
          </div>
        )}
        <div
          className={`flex items-center ${
            isWide ? 'justify-center mb-3 min-h-[30px]' : 'justify-between mb-1.5 min-h-[24px] sm:min-h-[26px]'
          }`}
        >
          {editingTeam === teamId ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                commitEditTeam();
              }}
              className="flex items-center gap-1 w-full"
            >
              <input
                autoFocus
                type="text"
                maxLength={20}
                value={teamDraft}
                onChange={(e) => setTeamDraft(e.target.value)}
                onBlur={commitEditTeam}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setEditingTeam(null);
                }}
                style={{ backgroundColor: '#FFFFFF', color: '#18192B' }}
                className={`w-full min-w-0 rounded-lg border-2 border-[#18192B] bg-white px-2 py-0.5 ${
                  isWide ? 'text-sm' : 'text-xs'
                } font-bold text-[#18192B] focus:outline-none`}
              />
              <button
                type="submit"
                aria-label="Save team name"
                className="w-6 h-6 rounded-full bg-[#F6CA38] border-2 border-[#18192B] flex items-center justify-center shrink-0"
              >
                <Check className="w-3 h-3 text-[#18192B]" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => startEditTeam(teamId)}
              title="Click to rename team"
              className={`group flex items-center gap-1.5 min-w-0 cursor-pointer ${
                isWide ? 'justify-center text-center' : 'text-left'
              }`}
            >
              <h2
                className={`font-display font-bold text-white leading-tight truncate group-hover:underline ${
                  isWide
                    ? tvLargeScale
                      ? 'text-xl lg:text-2xl'
                      : 'text-lg'
                    : 'text-xs sm:text-sm'
                }`}
              >
                {label}
              </h2>
              <Pencil
                className={`${
                  isWide ? 'w-3.5 h-3.5' : 'w-3 h-3'
                } text-white/85 shrink-0`}
              />
            </button>
          )}
        </div>
        {isWide ? (
          <div className="flex flex-col gap-3">
            {[1, 5].map((pts) => (
              <button
                key={pts}
                type="button"
                onClick={() => handleScoreTap(teamId, pts)}
                style={{ backgroundColor: '#FFFDF6', backgroundImage: 'linear-gradient(#FFFDF6, #FFFDF6)', color: '#18192B' }}
                className={`comic-btn w-full bg-[#FFFDF6] text-[#18192B] rounded-2xl font-extrabold tabular-nums flex items-center justify-center ${
                  tvLargeScale ? 'h-16 text-2xl lg:text-3xl' : 'h-13 text-xl'
                }`}
              >
                +{pts}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setCustomTeamInput(customTeamInput === teamId ? null : teamId);
                setCustomPoints('6');
              }}
              aria-label={`Custom points for ${rawName}`}
              style={{ backgroundColor: '#F6CA38', backgroundImage: 'linear-gradient(#F6CA38, #F6CA38)', color: '#18192B' }}
              className={`comic-btn w-full bg-[#F6CA38] text-[#18192B] rounded-2xl flex items-center justify-center ${
                tvLargeScale ? 'h-16' : 'h-13'
              }`}
            >
              <Plus className={`${tvLargeScale ? 'w-8 h-8' : 'w-6 h-6'} stroke-[2.8]`} />
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-1 sm:gap-1.5">
            {[1, 2, 3, 4, 5].map((pts) => (
              <button
                key={pts}
                type="button"
                onClick={() => handleScoreTap(teamId, pts)}
                style={{ backgroundColor: '#FFFDF6', backgroundImage: 'linear-gradient(#FFFDF6, #FFFDF6)', color: '#18192B' }}
                className="comic-btn bg-[#FFFDF6] text-[#18192B] rounded-full font-extrabold tabular-nums flex items-center justify-center h-8 sm:h-9 text-xs sm:text-sm"
              >
                +{pts}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setCustomTeamInput(customTeamInput === teamId ? null : teamId);
                setCustomPoints('6');
              }}
              aria-label={`Custom points for ${rawName}`}
              style={{ backgroundColor: '#F6CA38', backgroundImage: 'linear-gradient(#F6CA38, #F6CA38)', color: '#18192B' }}
              className="comic-btn bg-[#F6CA38] text-[#18192B] rounded-full flex items-center justify-center h-8 sm:h-9"
            >
              <Plus className="w-4 h-4 stroke-[2.6]" />
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderCarromBoard = (wideMode: boolean) => (
    <div
      className={`relative aspect-square w-full ${
        wideMode
          ? tvLargeScale
            ? 'rounded-[38px] p-5'
            : 'rounded-[30px] p-3.5'
          : 'rounded-[26px] sm:rounded-[32px] p-2.5 sm:p-4'
      } border-3 border-[#18192B] bg-[#7D4726] shadow-[0_6px_0_#18192B]`}
    >
      {/* Inner Wooden Playing Surface */}
      <div
        style={{ backgroundColor: '#EFE0C1', backgroundImage: 'linear-gradient(#EFE0C1, #EFE0C1)' }}
        className={`relative w-full h-full ${
          wideMode
            ? tvLargeScale
              ? 'rounded-[24px]'
              : 'rounded-[18px]'
            : 'rounded-[16px] sm:rounded-[20px]'
        } border-2 border-[#18192B] bg-[#EFE0C1] overflow-hidden flex items-center justify-center`}
      >
        {/* Traditional Carrom Board SVG Markings */}
        <svg
          viewBox="0 0 200 200"
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          {/* Subtle wood grain lines */}
          <line x1="0" y1="40" x2="200" y2="40" stroke="#E4D1AE" strokeWidth="1" />
          <line x1="0" y1="95" x2="200" y2="95" stroke="#E4D1AE" strokeWidth="1" />
          <line x1="0" y1="150" x2="200" y2="150" stroke="#E4D1AE" strokeWidth="1" />

          {/* 4 Corner Pockets */}
          <circle cx="14" cy="14" r="9.5" fill="#18192B" />
          <circle cx="186" cy="14" r="9.5" fill="#18192B" />
          <circle cx="14" cy="186" r="9.5" fill="#18192B" />
          <circle cx="186" cy="186" r="9.5" fill="#18192B" />

          {/* 4 Baselines */}
          <line x1="42" y1="26" x2="158" y2="26" stroke="#18192B" strokeWidth="1.6" />
          <line x1="42" y1="33" x2="158" y2="33" stroke="#18192B" strokeWidth="1" />
          <circle cx="42" cy="29.5" r="4" fill="#E12D39" stroke="#18192B" strokeWidth="1.2" />
          <circle cx="158" cy="29.5" r="4" fill="#E12D39" stroke="#18192B" strokeWidth="1.2" />

          <line x1="42" y1="167" x2="158" y2="167" stroke="#18192B" strokeWidth="1" />
          <line x1="42" y1="174" x2="158" y2="174" stroke="#18192B" strokeWidth="1.6" />
          <circle cx="42" cy="170.5" r="4" fill="#E12D39" stroke="#18192B" strokeWidth="1.2" />
          <circle cx="158" cy="170.5" r="4" fill="#E12D39" stroke="#18192B" strokeWidth="1.2" />

          <line x1="26" y1="42" x2="26" y2="158" stroke="#18192B" strokeWidth="1.6" />
          <line x1="33" y1="42" x2="33" y2="158" stroke="#18192B" strokeWidth="1" />
          <circle cx="29.5" cy="42" r="4" fill="#E12D39" stroke="#18192B" strokeWidth="1.2" />
          <circle cx="29.5" cy="158" r="4" fill="#E12D39" stroke="#18192B" strokeWidth="1.2" />

          <line x1="167" y1="42" x2="167" y2="158" stroke="#18192B" strokeWidth="1" />
          <line x1="174" y1="42" x2="174" y2="158" stroke="#18192B" strokeWidth="1.6" />
          <circle cx="170.5" cy="42" r="4" fill="#E12D39" stroke="#18192B" strokeWidth="1.2" />
          <circle cx="170.5" cy="158" r="4" fill="#E12D39" stroke="#18192B" strokeWidth="1.2" />

          {/* 4 Diagonal Foul Arrows */}
          <line x1="28" y1="28" x2="62" y2="62" stroke="#5E4D3B" strokeWidth="1.2" />
          <circle cx="63" cy="63" r="3" fill="none" stroke="#5E4D3B" strokeWidth="1.1" />
          <line x1="172" y1="28" x2="138" y2="62" stroke="#5E4D3B" strokeWidth="1.2" />
          <circle cx="137" cy="63" r="3" fill="none" stroke="#5E4D3B" strokeWidth="1.1" />
          <line x1="28" y1="172" x2="62" y2="138" stroke="#5E4D3B" strokeWidth="1.2" />
          <circle cx="63" cy="137" r="3" fill="none" stroke="#5E4D3B" strokeWidth="1.1" />
          <line x1="172" y1="172" x2="138" y2="138" stroke="#5E4D3B" strokeWidth="1.2" />
          <circle cx="137" cy="137" r="3" fill="none" stroke="#5E4D3B" strokeWidth="1.1" />

          {/* Center Queen Circle */}
          <circle cx="100" cy="100" r="28" fill="none" stroke="#18192B" strokeWidth="1.5" />
          <circle cx="100" cy="100" r="24" fill="none" stroke="#E12D39" strokeWidth="1.8" />
        </svg>

        {/* Center Scoreboard Widget */}
        <div
          className={`relative z-10 ${
            wideMode ? 'w-[58%] max-w-[270px]' : 'w-[78%] max-w-[244px]'
          }`}
        >
          <div
            style={{ backgroundColor: '#FFFDF6', backgroundImage: 'linear-gradient(#FFFDF6, #FFFDF6)' }}
            className="rounded-2xl border-2 border-[#18192B] bg-[#FFFDF6] shadow-[0_4px_0_#18192B] grid grid-cols-2 divide-x-2 divide-[#18192B] overflow-hidden"
          >
            <div className={wideMode && tvLargeScale ? 'py-2.5 px-2.5 text-center' : 'py-2 px-1.5 sm:py-2.5 sm:px-2 text-center'}>
              <button
                type="button"
                onClick={() => startEditTeam('lal')}
                title="Click to rename team"
                className={`w-full font-extrabold tracking-wide text-[#4B4D63] uppercase hover:text-[#E12D39] cursor-pointer leading-tight break-words line-clamp-2 ${
                  wideMode && tvLargeScale ? 'text-xs lg:text-sm' : 'text-[10px] sm:text-xs'
                }`}
              >
                {lalLabel}
              </button>
              <div
                className={`font-display font-bold text-[#E12D39] tabular-nums leading-tight ${
                  wideMode && tvLargeScale ? 'text-3xl lg:text-4xl' : 'text-2xl sm:text-4xl'
                }`}
              >
                {lalScore}
              </div>
            </div>
            <div className={wideMode && tvLargeScale ? 'py-2.5 px-2.5 text-center' : 'py-2 px-1.5 sm:py-2.5 sm:px-2 text-center'}>
              <button
                type="button"
                onClick={() => startEditTeam('neela')}
                title="Click to rename team"
                className={`w-full font-extrabold tracking-wide text-[#4B4D63] uppercase hover:text-[#1D56E2] cursor-pointer leading-tight break-words line-clamp-2 ${
                  wideMode && tvLargeScale ? 'text-xs lg:text-sm' : 'text-[10px] sm:text-xs'
                }`}
              >
                {neelaLabel}
              </button>
              <div
                className={`font-display font-bold text-[#1D56E2] tabular-nums leading-tight ${
                  wideMode && tvLargeScale ? 'text-3xl lg:text-4xl' : 'text-2xl sm:text-4xl'
                }`}
              >
                {neelaScore}
              </div>
            </div>
          </div>
          <div className="flex justify-center -mt-2">
            <span
              className={`rounded-full border-2 border-[#18192B] bg-[#18192B] font-extrabold tracking-wider text-white uppercase tabular-nums ${
                wideMode && tvLargeScale ? 'px-3 py-0.5 text-[11px]' : 'px-2.5 sm:px-3 py-0.5 text-[9px] sm:text-[10px]'
              }`}
            >
              First to {targetScore}
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div
      className={`relative ${
        isWidescreen ? 'h-dvh overflow-hidden' : 'min-h-screen overflow-x-hidden'
      } bg-carrom-dots flex flex-col`}
    >
      {/* Street Fighter Arcade-Style Background Artwork */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 z-0 overflow-hidden"
      >
        <div
          className={`absolute left-1/2 -translate-x-1/2 -rotate-2 ${
            isWidescreen
              ? 'top-2 w-[48vw] max-w-[720px] opacity-[0.22]'
              : 'top-[44px] sm:top-9 w-[98%] max-w-[440px] sm:max-w-[700px] lg:max-w-[880px] opacity-[0.82]'
          }`}
        >
          <svg viewBox="0 0 860 270" className="w-full h-auto overflow-visible">
            <defs>
              {/* Fiery Street Fighter metallic gold-orange-crimson bevel */}
              <linearGradient id="sf-striker-grad" x1="0" y1="0" x2="0.08" y2="1">
                <stop offset="0%" stopColor="#FFFDF5" />
                <stop offset="22%" stopColor="#FFE44D" />
                <stop offset="52%" stopColor="#FF8800" />
                <stop offset="82%" stopColor="#E12D39" />
                <stop offset="100%" stopColor="#9B111E" />
              </linearGradient>

              {/* Electric blue arcade chrome bevel */}
              <linearGradient id="sf-khan-grad" x1="0" y1="0" x2="0.08" y2="1">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="28%" stopColor="#93C5FD" />
                <stop offset="58%" stopColor="#2563EB" />
                <stop offset="100%" stopColor="#0F2D7A" />
              </linearGradient>

              {/* Specular slash sheen */}
              <linearGradient id="sf-slash-red" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#E12D39" stopOpacity="0" />
                <stop offset="20%" stopColor="#E12D39" stopOpacity="0.45" />
                <stop offset="50%" stopColor="#FF7A00" stopOpacity="0.6" />
                <stop offset="80%" stopColor="#E12D39" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#E12D39" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="sf-slash-blue" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#1D56E2" stopOpacity="0" />
                <stop offset="25%" stopColor="#1D56E2" stopOpacity="0.42" />
                <stop offset="55%" stopColor="#38BDF8" stopOpacity="0.52" />
                <stop offset="85%" stopColor="#1D56E2" stopOpacity="0.4" />
                <stop offset="100%" stopColor="#1D56E2" stopOpacity="0" />
              </linearGradient>
            </defs>

            {/* Radial Arcade Impact Rays */}
            <g opacity="0.22">
              <polygon points="430,130 20,25 65,0" fill="#FFFDF6" />
              <polygon points="430,130 145,-15 215,-20" fill="#E12D39" />
              <polygon points="430,130 645,-20 715,-12" fill="#E12D39" />
              <polygon points="430,130 790,5 845,35" fill="#FFFDF6" />
              <polygon points="430,130 -10,165 10,205" fill="#1D56E2" />
              <polygon points="430,130 850,155 870,195" fill="#1D56E2" />
              <polygon points="430,130 130,255 195,270" fill="#FFFDF6" />
              <polygon points="430,130 665,270 735,252" fill="#FFFDF6" />
            </g>

            {/* Dynamic Energy Slashes & Speed Streaks */}
            <polygon points="24,108 846,56 806,138 4,158" fill="url(#sf-slash-red)" />
            <polygon points="62,188 852,140 822,208 38,230" fill="url(#sf-slash-blue)" />
            <polygon points="10,74 210,60 185,72 4,84" fill="#FFFDF6" opacity="0.55" />
            <polygon points="675,186 855,172 835,184 655,196" fill="#FFFDF6" opacity="0.55" />
            <polygon points="40,210 190,198 175,207 28,218" fill="#18192B" opacity="0.35" />

            {/* STRIKER — Deep 3D Extruded Block + Chrome Rim + Fiery Gradient */}
            <g transform="skewX(-12)">
              {/* Deep ink drop shadow */}
              <text
                x="442"
                y="112"
                textAnchor="middle"
                fontFamily="'Russo One', Impact, sans-serif"
                fontSize="112"
                letterSpacing="5"
                fill="#18192B"
                stroke="#18192B"
                strokeWidth="12"
                paintOrder="stroke fill"
                transform="translate(10, 11)"
              >
                STRIKER
              </text>
              {/* Mid crimson-brown 3D extrusion */}
              <text
                x="442"
                y="112"
                textAnchor="middle"
                fontFamily="'Russo One', Impact, sans-serif"
                fontSize="112"
                letterSpacing="5"
                fill="#7D101B"
                stroke="#18192B"
                strokeWidth="11"
                paintOrder="stroke fill"
                transform="translate(5, 6)"
              >
                STRIKER
              </text>
              {/* Outer dark arcade outline */}
              <text
                x="442"
                y="112"
                textAnchor="middle"
                fontFamily="'Russo One', Impact, sans-serif"
                fontSize="112"
                letterSpacing="5"
                fill="none"
                stroke="#18192B"
                strokeWidth="12"
                strokeLinejoin="round"
              >
                STRIKER
              </text>
              {/* Bright inner bevel rim + main fiery fill */}
              <text
                x="442"
                y="112"
                textAnchor="middle"
                fontFamily="'Russo One', Impact, sans-serif"
                fontSize="112"
                letterSpacing="5"
                fill="url(#sf-striker-grad)"
                stroke="#FFF7CC"
                strokeWidth="3"
                paintOrder="stroke fill"
              >
                STRIKER
              </text>

              {/* KHAN — Offset Right with Electric Blue 3D Bevel */}
              <text
                x="484"
                y="214"
                textAnchor="middle"
                fontFamily="'Russo One', Impact, sans-serif"
                fontSize="106"
                letterSpacing="8"
                fill="#18192B"
                stroke="#18192B"
                strokeWidth="12"
                paintOrder="stroke fill"
                transform="translate(10, 11)"
              >
                KHAN
              </text>
              <text
                x="484"
                y="214"
                textAnchor="middle"
                fontFamily="'Russo One', Impact, sans-serif"
                fontSize="106"
                letterSpacing="8"
                fill="#0D2569"
                stroke="#18192B"
                strokeWidth="11"
                paintOrder="stroke fill"
                transform="translate(5, 6)"
              >
                KHAN
              </text>
              <text
                x="484"
                y="214"
                textAnchor="middle"
                fontFamily="'Russo One', Impact, sans-serif"
                fontSize="106"
                letterSpacing="8"
                fill="none"
                stroke="#18192B"
                strokeWidth="12"
                strokeLinejoin="round"
              >
                KHAN
              </text>
              <text
                x="484"
                y="214"
                textAnchor="middle"
                fontFamily="'Russo One', Impact, sans-serif"
                fontSize="106"
                letterSpacing="8"
                fill="url(#sf-khan-grad)"
                stroke="#FFFFFF"
                strokeWidth="3"
                paintOrder="stroke fill"
              >
                KHAN
              </text>
            </g>

            {/* Arcade 4-Point Spark Glints */}
            <path
              d="M96 42 L101 56 L115 61 L101 66 L96 80 L91 66 L77 61 L91 56 Z"
              fill="#FFFDF6"
              stroke="#18192B"
              strokeWidth="2.5"
            />
            <path
              d="M776 112 L781 124 L793 129 L781 134 L776 146 L771 134 L759 129 L771 124 Z"
              fill="#FFE44D"
              stroke="#18192B"
              strokeWidth="2.5"
            />
            <path
              d="M150 184 L154 193 L163 197 L154 201 L150 210 L146 201 L137 197 L146 193 Z"
              fill="#93C5FD"
              stroke="#18192B"
              strokeWidth="2.2"
            />
          </svg>
        </div>

        {/* Lower corner arcade badge echo (hidden on TV widescreen) */}
        {!isWidescreen && (
          <div className="hidden sm:block absolute bottom-6 right-8 w-[340px] opacity-[0.34] -rotate-6">
            <svg viewBox="0 0 460 120" className="w-full h-auto overflow-visible">
              <g transform="skewX(-12)">
                <text
                  x="235"
                  y="78"
                  textAnchor="middle"
                  fontFamily="'Russo One', Impact, sans-serif"
                  fontSize="56"
                  letterSpacing="3"
                  fill="#18192B"
                  transform="translate(5, 6)"
                >
                  STRIKER KHAN
                </text>
                <text
                  x="235"
                  y="78"
                  textAnchor="middle"
                  fontFamily="'Russo One', Impact, sans-serif"
                  fontSize="56"
                  letterSpacing="3"
                  fill="#E12D39"
                  stroke="#18192B"
                  strokeWidth="7"
                  paintOrder="stroke fill"
                >
                  STRIKER KHAN
                </text>
              </g>
            </svg>
          </div>
        )}
      </div>

      {/* Compact Top Bar */}
      <header
        className={`relative z-10 w-full max-w-[1800px] mx-auto px-2.5 sm:px-6 lg:px-10 ${
          isWidescreen ? 'pt-1.5 pb-0.5' : 'pt-2 sm:pt-3 pb-1'
        } flex items-center justify-between gap-2`}
      >
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => {
              if (boards.length === 0) {
                onExitMatch();
              } else {
                setConfirmExit(true);
              }
            }}
            aria-label="Leave match"
            className="comic-btn bg-white text-[#18192B] w-9 h-9 sm:w-11 sm:h-11 2xl:w-12 2xl:h-12 rounded-full flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
          <div className="w-8 h-8 sm:w-11 sm:h-11 2xl:w-12 2xl:h-12 rounded-xl border-2 border-[#18192B] bg-[#18192B] shadow-[0_3px_0_#18192B] overflow-hidden shrink-0">
            <img
              src={strikerLogoImg}
              alt="Striker Khan"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <span className="font-display text-lg sm:text-3xl 2xl:text-4xl font-bold tracking-tight whitespace-nowrap truncate">
            <span className="text-[#18192B]">Striker </span>
            <span className="text-[#E12D39]">Khan</span>
          </span>
        </div>

        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenSoundStudio}
            aria-label="Open Sound Effects & Music"
            className="comic-btn bg-white text-[#18192B] px-2 sm:px-3.5 2xl:px-5 h-9 sm:h-11 2xl:h-12 rounded-full text-xs sm:text-sm 2xl:text-base font-bold flex items-center gap-1.5 whitespace-nowrap"
          >
            <Music className="w-4 h-4 text-[#E12D39]" />
            <span className="hidden sm:inline">Sound &amp; Music</span>
          </button>
          <button
            type="button"
            onClick={onOpenPastMatches}
            aria-label="Past matches"
            className="comic-btn bg-white text-[#18192B] w-9 h-9 sm:w-11 sm:h-11 2xl:w-12 2xl:h-12 rounded-full flex items-center justify-center"
          >
            <History className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={soundPrefs.muted ? 'Unmute sounds' : 'Mute sounds'}
            className="comic-btn bg-white text-[#18192B] w-9 h-9 sm:w-11 sm:h-11 2xl:w-12 2xl:h-12 rounded-full flex items-center justify-center"
          >
            {soundPrefs.muted ? (
              <VolumeX className="w-4 h-4 sm:w-5 sm:h-5 text-[#E12D39]" />
            ) : (
              <Volume2 className="w-4 h-4 sm:w-5 sm:h-5" />
            )}
          </button>
        </div>
      </header>

      {/* Responsive Arena: TV/Desktop Widescreen Stage vs Mobile/Portrait Single-Screen Stage */}
      <main
        className={`relative z-10 w-full mx-auto ${
          isWidescreen
            ? 'px-3 lg:px-5 pb-1 pt-0'
            : 'max-w-[1800px] px-2 sm:px-4 pb-4 pt-1'
        } flex-1 flex flex-col items-center justify-center min-h-0`}
      >
        {isWidescreen ? (
          /* TV / WIDESCREEN LAYOUT: Vertical Red Strip (Left Edge) | Huge Board + 4 Big Players (Center) | Vertical Blue Strip (Right Edge) */
          <div className="w-full flex-1 min-h-0 flex items-center justify-between gap-2 lg:gap-4">
            <div style={{ width: tvWingWidth }} className="shrink-0">
              {renderTeamScoreCard('lal', 'wide')}
            </div>

            <div className="flex-1 flex items-center justify-center min-w-0">
              <div
                className="relative shrink-0"
                style={{
                  paddingTop: tvTopPad,
                  paddingBottom: tvBottomPad,
                  paddingLeft: tvSidePad,
                  paddingRight: tvSidePad,
                }}
              >
                <div className="relative" style={{ width: tvBoardSize, height: tvBoardSize }}>
                  {/* Top Player hugging board */}
                  <div
                    className="absolute left-1/2 z-20 origin-bottom"
                    style={{
                      bottom: '100%',
                      marginBottom: Math.round(-74 * tvAvatarScale),
                      transform: `translateX(-50%) scale(${tvAvatarScale})`,
                    }}
                  >
                    <BobbleheadAvatar
                      name={lalPlayers[0].name}
                      headImageDataUrl={lalPlayers[0].headImageDataUrl}
                      teamId="lal"
                      outfitVariant={lalPlayers[0].outfitVariant}
                      {...getSlotMotionProps(0)}
                      animDelayMs={0}
                      size="sm"
                    />
                  </div>

                  {/* Left Player hugging board */}
                  <div
                    className="absolute top-1/2 z-20 origin-right"
                    style={{
                      right: '100%',
                      marginRight: Math.round(-20 * tvAvatarScale),
                      transform: `translateY(-50%) scale(${tvAvatarScale})`,
                    }}
                  >
                    <BobbleheadAvatar
                      name={neelaPlayers[0].name}
                      headImageDataUrl={neelaPlayers[0].headImageDataUrl}
                      teamId="neela"
                      outfitVariant={neelaPlayers[0].outfitVariant}
                      {...getSlotMotionProps(2)}
                      animDelayMs={650}
                      size="sm"
                    />
                  </div>

                  {/* Right Player hugging board */}
                  <div
                    className="absolute top-1/2 z-20 origin-left"
                    style={{
                      left: '100%',
                      marginLeft: Math.round(-20 * tvAvatarScale),
                      transform: `translateY(-50%) scale(${tvAvatarScale})`,
                    }}
                  >
                    <BobbleheadAvatar
                      name={neelaPlayers[1].name}
                      headImageDataUrl={neelaPlayers[1].headImageDataUrl}
                      teamId="neela"
                      outfitVariant={neelaPlayers[1].outfitVariant}
                      {...getSlotMotionProps(3)}
                      animDelayMs={980}
                      size="sm"
                    />
                  </div>

                  {renderCarromBoard(true)}

                  {/* Bottom Player hugging board */}
                  <div
                    className="absolute left-1/2 z-20 origin-top"
                    style={{
                      top: '100%',
                      marginTop: Math.round(-66 * tvAvatarScale),
                      transform: `translateX(-50%) scale(${tvAvatarScale})`,
                    }}
                  >
                    <BobbleheadAvatar
                      name={lalPlayers[1].name}
                      headImageDataUrl={lalPlayers[1].headImageDataUrl}
                      teamId="lal"
                      outfitVariant={lalPlayers[1].outfitVariant}
                      {...getSlotMotionProps(1)}
                      animDelayMs={320}
                      size="sm"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div style={{ width: tvWingWidth }} className="shrink-0">
              {renderTeamScoreCard('neela', 'wide')}
            </div>
          </div>
        ) : (
          /* MOBILE / PORTRAIT LAYOUT: Preserves crisp mobile proportions + bottom player raised near board */
          <div className="relative w-full max-w-[540px] md:max-w-[600px] pt-[82px] sm:pt-[104px] pb-[136px] sm:pb-[156px]">
            {/* Top Player: Team Lal P1 */}
            <div className="absolute top-0 left-1/2 -translate-x-1/2 z-20 scale-[0.84] sm:scale-100 origin-top">
              <BobbleheadAvatar
                name={lalPlayers[0].name}
                headImageDataUrl={lalPlayers[0].headImageDataUrl}
                teamId="lal"
                outfitVariant={lalPlayers[0].outfitVariant}
                {...getSlotMotionProps(0)}
                animDelayMs={0}
                size="sm"
              />
            </div>

            {/* Board + Left/Right/Bottom Players Wrapper */}
            <div className="relative mx-[40px] sm:mx-[64px]">
              {/* Left Player: Team Neela P1 */}
              <div className="absolute -left-[44px] sm:-left-[64px] top-1/2 -translate-y-1/2 z-20 scale-[0.84] sm:scale-100">
                <BobbleheadAvatar
                  name={neelaPlayers[0].name}
                  headImageDataUrl={neelaPlayers[0].headImageDataUrl}
                  teamId="neela"
                  outfitVariant={neelaPlayers[0].outfitVariant}
                  {...getSlotMotionProps(2)}
                  animDelayMs={650}
                  size="sm"
                />
              </div>

              {/* Right Player: Team Neela P2 */}
              <div className="absolute -right-[44px] sm:-right-[64px] top-1/2 -translate-y-1/2 z-20 scale-[0.84] sm:scale-100">
                <BobbleheadAvatar
                  name={neelaPlayers[1].name}
                  headImageDataUrl={neelaPlayers[1].headImageDataUrl}
                  teamId="neela"
                  outfitVariant={neelaPlayers[1].outfitVariant}
                  {...getSlotMotionProps(3)}
                  animDelayMs={980}
                  size="sm"
                />
              </div>

              {renderCarromBoard(false)}

              {/* Bottom Player: Raised up near the bottom rim of the board just like other players */}
              <div className="absolute -bottom-[104px] sm:-bottom-[118px] left-1/2 -translate-x-1/2 z-20 scale-[0.84] sm:scale-100 origin-bottom">
                <BobbleheadAvatar
                  name={lalPlayers[1].name}
                  headImageDataUrl={lalPlayers[1].headImageDataUrl}
                  teamId="lal"
                  outfitVariant={lalPlayers[1].outfitVariant}
                  {...getSlotMotionProps(1)}
                  animDelayMs={320}
                  size="sm"
                />
              </div>
            </div>

            {/* Team Lal Scoring Card — anchored bottom-left flanking bottom player */}
            <div className="absolute left-0 bottom-0 z-30 w-[33%] min-w-[104px] max-w-[154px]">
              {renderTeamScoreCard('lal', 'compact')}
            </div>

            {/* Team Neela Scoring Card — anchored bottom-right flanking bottom player */}
            <div className="absolute right-0 bottom-0 z-30 w-[33%] min-w-[104px] max-w-[154px]">
              {renderTeamScoreCard('neela', 'compact')}
            </div>
          </div>
        )}

        {/* Custom Points Entry Inline Drawer */}
        {customTeamInput && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const val = parseInt(customPoints, 10);
              if (val > 0 && val <= 99) {
                handleScoreTap(customTeamInput, val);
              }
            }}
            className={`${
              isWidescreen
                ? 'fixed bottom-16 left-1/2 -translate-x-1/2 z-40 w-[92vw] max-w-[540px]'
                : 'mt-2 w-full max-w-[540px] lg:max-w-[640px]'
            } comic-card rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2.5`}
          >
            <span className="text-xs sm:text-sm font-bold text-[#18192B]">
              Add custom points to{' '}
              <strong
                className={
                  customTeamInput === 'lal' ? 'text-[#E12D39]' : 'text-[#1D56E2]'
                }
              >
                {customTeamInput === 'lal' ? lalLabel : neelaLabel}
              </strong>
              :
            </span>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={99}
                value={customPoints}
                onChange={(e) => setCustomPoints(e.target.value)}
                className="w-16 rounded-full border-2 border-[#18192B] bg-white px-2.5 py-1 text-center text-sm font-extrabold tabular-nums focus:outline-none"
              />
              <button
                type="submit"
                className="comic-btn bg-[#18192B] text-white px-4 py-1.5 rounded-full text-xs font-bold min-h-[36px]"
              >
                Add
              </button>
            </div>
          </form>
        )}

        {/* Compact Combined Status + Undo Bar */}
        <div
          className={`${isWidescreen ? 'mt-1' : 'mt-2'} w-full ${
            isWidescreen ? 'max-w-[680px] 2xl:max-w-[780px] px-4 py-1.5 2xl:px-6 2xl:py-2.5' : 'max-w-[540px] px-3.5 py-2'
          } comic-card rounded-full flex items-center justify-between gap-2.5`}
        >
          <div
            className={`min-w-0 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-bold text-[#18192B] tabular-nums ${
              isWidescreen && tvLargeScale ? 'text-sm lg:text-base' : 'text-xs sm:text-sm'
            }`}
          >
            <span className="truncate">{getStatusHeadline()}</span>
            {lastBoard && (
              <span className="text-[11px] sm:text-xs font-semibold text-[#4B4D63] truncate">
                · Last:{' '}
                <strong
                  className={
                    lastBoard.teamId === 'lal' ? 'text-[#E12D39]' : 'text-[#1D56E2]'
                  }
                >
                  {lastBoard.teamId === 'lal' ? lalLabel : neelaLabel} +{lastBoard.points}
                </strong>
              </span>
            )}
            {isWidescreen && (
              <span className="text-[11px] sm:text-xs font-bold text-[#4B4D63] whitespace-nowrap">
                ·{' '}
                {nextRemoteTeam ? (
                  <>
                    Remote 1–9 →{' '}
                    <strong
                      className={
                        nextRemoteTeam === 'lal' ? 'text-[#E12D39]' : 'text-[#1D56E2]'
                      }
                    >
                      {nextRemoteTeam === 'lal' ? lalLabel : neelaLabel}
                    </strong>
                  </>
                ) : (
                  'Tap first team to start 1–9'
                )}
              </span>
            )}
          </div>
          <button
            type="button"
            disabled={boards.length === 0}
            onClick={() => {
              soundEngine.stopEffectsOnly();
              setActiveReaction(null);
              onUndoBoard();
            }}
            className={`comic-btn px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-bold flex items-center gap-1.5 shrink-0 min-h-[36px] ${
              boards.length === 0
                ? 'bg-[#C4C6D2] text-[#6B6D7E] border-[#6B6D7E] cursor-not-allowed'
                : 'bg-[#FFFDF6] text-[#18192B]'
            }`}
          >
            <Undo2 className="w-3.5 h-3.5" />
            Undo
          </button>
        </div>

        {/* Optional Board Log (only shown once boards are recorded, kept off compact mobile & small TVs unless scrolled) */}
        {boards.length > 0 && !isWidescreen && (
          <div className="mt-3 w-full max-w-[540px] comic-card rounded-3xl p-3.5 hidden sm:block">
            <div className="flex items-center justify-between mb-1.5">
              <h3 className="text-xs font-bold text-[#18192B] uppercase tracking-wider">
                Board Log
              </h3>
              <span className="text-xs font-semibold text-[#4B4D63] tabular-nums">
                {boards.length} {boards.length === 1 ? 'board' : 'boards'}
              </span>
            </div>
            <div className="max-h-32 overflow-y-auto divide-y divide-[#18192B]/10">
              {[...boards].reverse().map((b) => (
                <div
                  key={b.id}
                  className="py-1 flex items-center justify-between text-xs font-semibold"
                >
                  <span className="text-[#4B4D63] tabular-nums">Board {b.boardNumber}</span>
                  <span
                    className={
                      b.teamId === 'lal' ? 'text-[#E12D39] font-bold' : 'text-[#1D56E2] font-bold'
                    }
                  >
                    {b.teamId === 'lal' ? lalLabel : neelaLabel} +{b.points}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Confirm Exit Match Dialog */}
      {confirmExit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="comic-card w-full max-w-sm rounded-3xl p-5">
            <h3 className="text-xl font-bold text-[#18192B]">Leave current match?</h3>
            <p className="text-sm text-[#4B4D63] mt-1">
              This match has {boards.length} {boards.length === 1 ? 'board' : 'boards'} recorded and is not finished yet.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmExit(false)}
                className="comic-btn bg-white text-[#18192B] px-4 py-2 rounded-full text-sm font-bold min-h-[42px]"
              >
                Keep playing
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.stopAllAudio();
                  onExitMatch();
                }}
                className="comic-btn bg-[#E12D39] text-white px-4 py-2 rounded-full text-sm font-bold min-h-[42px]"
              >
                Leave match
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
