import React, { useEffect, useState } from 'react';
import { ArrowLeft, ChevronRight, Clock, Crown, Trash2, X } from 'lucide-react';
import type { MatchRecord, PlayerSnapshot, TeamId } from '../types/game';
import { normalizeHeadImageUrl } from '../utils/defaultCharacters';
import { DEFAULT_TEAM_NAMES } from '../utils/teamNames';

interface PastMatchesModalProps {
  isOpen: boolean;
  isGuest?: boolean;
  matches: MatchRecord[];
  onClose: () => void;
  onClearHistory: () => void;
  onDeleteMatch: (matchId: string) => void;
  onDeleteMatchEntry: (matchId: string, boardId: string) => void;
}

const TeamMiniPair: React.FC<{
  players: [PlayerSnapshot, PlayerSnapshot];
  teamId: TeamId;
  size?: 'sm' | 'md';
}> = ({ players, teamId, size = 'sm' }) => {
  const borderColor = teamId === 'lal' ? '#E12D39' : '#1D56E2';
  const dimClass = size === 'md' ? 'w-10 h-10 sm:w-11 sm:h-11' : 'w-9 h-9';
  return (
    <div className="flex items-center -space-x-2 shrink-0">
      {players.map((p, i) => {
        const imgUrl = normalizeHeadImageUrl(p.headImageDataUrl);
        return (
          <div
            key={`${p.id}_${i}`}
            className={`${dimClass} rounded-full border-2 bg-white flex items-center justify-center overflow-hidden shadow-xs`}
            style={{ borderColor, backgroundColor: '#FFFFFF' }}
          >
            {imgUrl ? (
              <img
                src={imgUrl}
                alt={p.name}
                className="w-full h-full object-contain"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className="text-xs font-extrabold text-[#18192B]">
                {(p.name[0] || 'P').toUpperCase()}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
};

export const PastMatchesModal: React.FC<PastMatchesModalProps> = ({
  isOpen,
  isGuest = false,
  matches,
  onClose,
  onClearHistory,
  onDeleteMatch,
  onDeleteMatchEntry,
}) => {
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setSelectedMatchId(null);
    }
  }, [isOpen]);

  const selectedMatch = matches.find((m) => m.id === selectedMatchId) ?? null;

  useEffect(() => {
    if (selectedMatchId && !selectedMatch) {
      setSelectedMatchId(null);
    }
  }, [selectedMatchId, selectedMatch]);

  if (!isOpen) return null;

  const formatDate = (iso: string) => {
    try {
      return new Date(iso).toLocaleString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  const formatPointTime = (ts: number) => {
    try {
      return new Date(ts).toLocaleTimeString(undefined, {
        hour: 'numeric',
        minute: '2-digit',
        second: '2-digit',
      });
    } catch {
      return '';
    }
  };

  const formatDelta = (prevTs: number | null, currTs: number) => {
    if (!prevTs || currTs <= prevTs) return null;
    const diffSec = Math.round((currTs - prevTs) / 1000);
    if (diffSec < 60) return `+${diffSec}s`;
    const mins = Math.floor(diffSec / 60);
    const secs = diffSec % 60;
    return secs > 0 ? `+${mins}m ${secs}s` : `+${mins}m`;
  };

  const formatDuration = (match: MatchRecord) => {
    if (!match.boards || match.boards.length < 2) return null;
    const first = match.boards[0].timestamp;
    const last = match.boards[match.boards.length - 1].timestamp;
    if (!first || !last || last <= first) return null;
    const totalSec = Math.round((last - first) / 1000);
    if (totalSec < 60) return `${totalSec}s match`;
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return secs > 0 ? `${mins}m ${secs}s match` : `${mins}m match`;
  };

  const getTeamDisplayName = (match: MatchRecord, teamId: TeamId) => {
    const raw = teamId === 'lal' ? match.lalTeamName : match.neelaTeamName;
    const stripped = (raw || '').replace(/^team\s+/i, '').trim();
    return stripped || DEFAULT_TEAM_NAMES[teamId];
  };

  // Precompute chronological running scores for selected match
  const timelineRows = (() => {
    if (!selectedMatch) return [];
    let runLal = 0;
    let runNeela = 0;
    let prevTs: number | null = null;
    return selectedMatch.boards.map((b, idx) => {
      if (b.teamId === 'lal') runLal += b.points;
      else runNeela += b.points;
      const delta = formatDelta(prevTs, b.timestamp);
      prevTs = b.timestamp;
      return {
        entry: b,
        displayNumber: idx + 1,
        runLal,
        runNeela,
        delta,
      };
    });
  })();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="past-matches-title"
    >
      <div className="comic-card relative w-full max-w-md sm:max-w-lg lg:max-w-2xl rounded-3xl p-5 sm:p-6 my-auto max-h-[88vh] flex flex-col">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close past matches"
          className="absolute top-4 right-4 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-[#18192B] hover:bg-black/5"
        >
          <X className="w-5 h-5" />
        </button>

        {selectedMatch ? (
          <>
            {/* Detail Header */}
            <div className="flex items-center gap-2 pr-10">
              <button
                type="button"
                onClick={() => setSelectedMatchId(null)}
                aria-label="Back to past matches"
                className="comic-btn bg-white text-[#18192B] w-9 h-9 rounded-full flex items-center justify-center shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <h2 id="past-matches-title" className="text-xl sm:text-2xl font-bold text-[#18192B] truncate">
                  {getTeamDisplayName(selectedMatch, 'lal')} vs{' '}
                  {getTeamDisplayName(selectedMatch, 'neela')}
                </h2>
                <p className="text-[11px] sm:text-xs font-semibold text-[#4B4D63] flex flex-wrap items-center gap-x-2">
                  <span>{formatDate(selectedMatch.dateIso)}</span>
                  {formatDuration(selectedMatch) && (
                    <span className="inline-flex items-center gap-1">
                      · <Clock className="w-3 h-3" /> {formatDuration(selectedMatch)}
                    </span>
                  )}
                </p>
              </div>
            </div>

            {/* Score Summary Card */}
            <div className="mt-3.5 rounded-2xl border-2 border-[#18192B] bg-[#FAF7EB] p-3 grid grid-cols-2 gap-2.5">
              {(['lal', 'neela'] as TeamId[]).map((tid) => {
                const isLal = tid === 'lal';
                const isWinner = selectedMatch.winner === tid;
                const players = isLal ? selectedMatch.lalPlayers : selectedMatch.neelaPlayers;
                const score = isLal ? selectedMatch.lalScore : selectedMatch.neelaScore;
                const name = getTeamDisplayName(selectedMatch, tid);

                return (
                  <div
                    key={tid}
                    style={{
                      backgroundColor: isWinner ? '#F6CA38' : '#FFFFFF',
                      backgroundImage: isWinner
                        ? 'linear-gradient(#F6CA38, #F6CA38)'
                        : 'linear-gradient(#FFFFFF, #FFFFFF)',
                    }}
                    className={`rounded-xl border-2 p-2.5 flex items-center justify-between gap-2 ${
                      isWinner
                        ? 'border-[#18192B]'
                        : 'border-[#18192B]/25'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2.5 min-w-0">
                      <TeamMiniPair players={players} teamId={tid} size="md" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          {isWinner && <Crown className="w-3.5 h-3.5 text-[#18192B] shrink-0" />}
                          <span
                            className="text-xs sm:text-sm font-bold truncate"
                            style={{ color: isLal ? '#E12D39' : '#1D56E2' }}
                          >
                            {name}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#4B4D63] truncate">
                          {players[0].name} &amp; {players[1].name}
                        </div>
                      </div>
                    </div>
                    <span className="font-display text-2xl font-bold text-[#18192B] tabular-nums shrink-0">
                      {score}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Point-by-Point Timeline */}
            <div className="mt-3 flex items-center justify-between">
              <h3 className="text-xs font-extrabold tracking-wider uppercase text-[#4B4D63]">
                Point-by-Point Timeline ({selectedMatch.boards.length})
              </h3>
              <span className="text-[11px] font-semibold text-[#4B4D63] tabular-nums">
                Target {selectedMatch.targetScore}
              </span>
            </div>

            <div className="mt-2 flex-1 overflow-y-auto space-y-2 pr-1">
              {timelineRows.length === 0 ? (
                <div className="rounded-2xl border-2 border-dashed border-[#B7B9C9] bg-[#FAF7EB] p-5 text-center text-xs font-semibold text-[#4B4D63]">
                  No point entries left in this match.
                </div>
              ) : (
                timelineRows.map(({ entry, displayNumber, runLal, runNeela, delta }) => {
                  const isLal = entry.teamId === 'lal';
                  const teamName = getTeamDisplayName(selectedMatch, entry.teamId);
                  return (
                    <div
                      key={entry.id}
                      className="rounded-2xl border-2 border-[#18192B]/85 bg-white px-3 py-2 flex items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-7 h-7 rounded-full border-2 border-[#18192B] text-white text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums"
                          style={{ backgroundColor: isLal ? '#E12D39' : '#1D56E2' }}
                        >
                          {displayNumber}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className="text-sm font-bold truncate"
                              style={{ color: isLal ? '#E12D39' : '#1D56E2' }}
                            >
                              {teamName} +{entry.points}
                            </span>
                            <span className="text-[11px] font-extrabold text-[#18192B] bg-[#F4F0DF] px-2 py-0.5 rounded-full tabular-nums">
                              {runLal} – {runNeela}
                            </span>
                          </div>
                          <div className="text-[11px] font-medium text-[#4B4D63] flex items-center gap-1.5 mt-0.5 tabular-nums">
                            <span>{formatPointTime(entry.timestamp)}</span>
                            {delta && <span className="text-[#18192B]/65">({delta})</span>}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onDeleteMatchEntry(selectedMatch.id, entry.id)}
                        aria-label={`Remove board ${displayNumber} entry`}
                        title="Remove this entry"
                        className="w-9 h-9 rounded-full border-2 border-[#18192B]/20 text-[#E12D39] hover:bg-[#FEE2E2] hover:border-[#E12D39] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {/* Detail Footer Actions */}
            <div className="mt-4 pt-2 flex items-center justify-between gap-2 border-t border-[#18192B]/10">
              <button
                type="button"
                onClick={() => setSelectedMatchId(null)}
                className="comic-btn bg-white text-[#18192B] px-4 py-2 rounded-full text-xs font-bold flex items-center gap-1.5 min-h-[40px]"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                All matches
              </button>
              <button
                type="button"
                onClick={() => {
                  const idToRemove = selectedMatch.id;
                  setSelectedMatchId(null);
                  onDeleteMatch(idToRemove);
                }}
                className="comic-btn bg-[#E12D39] text-white px-4 py-2 rounded-full text-xs font-bold flex items-center gap-1.5 min-h-[40px]"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete match
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 id="past-matches-title" className="text-2xl font-bold text-[#18192B]">
              Past matches
            </h2>
            <p className="text-xs font-medium text-[#4B4D63] mt-0.5">
              {isGuest
                ? `Guest session (${matches.length}) · scores are not saved after leaving`
                : `${matches.length} saved · tap any match for point timings & edit`}
            </p>

            <div className="mt-4 flex-1 overflow-y-auto space-y-3 pr-1">
              {matches.length === 0 ? (
                <div className="rounded-2xl border-2 border-dashed border-[#B7B9C9] bg-[#FAF7EB] p-6 text-center">
                  <p className="text-sm font-bold text-[#18192B]">No completed matches yet</p>
                  <p className="text-xs text-[#4B4D63] mt-1">
                    Finish a carrom match to see winners, scores, and point timelines here.
                  </p>
                </div>
              ) : (
                matches.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedMatchId(m.id)}
                    className="w-full text-left rounded-2xl border-2 border-[#18192B] bg-white hover:bg-[#FAF7EB] transition-colors p-3.5 space-y-2.5 cursor-pointer group"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-[#4B4D63]">
                      <span>{formatDate(m.dateIso)}</span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        To {m.targetScore} · {m.totalBoards}{' '}
                        {m.totalBoards === 1 ? 'board' : 'boards'}
                        <ChevronRight className="w-3.5 h-3.5 text-[#18192B] group-hover:translate-x-0.5 transition-transform" />
                      </span>
                    </div>

                    {/* Team Lal Row */}
                    <div
                      className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 ${
                        m.winner === 'lal' ? 'bg-[#F6CA38]/85 border border-[#18192B]' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <TeamMiniPair players={m.lalPlayers} teamId="lal" />
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#E12D39] truncate">
                            {getTeamDisplayName(m, 'lal')}
                          </div>
                          <div className="text-xs text-[#4B4D63] truncate">
                            {m.lalPlayers[0].name} &amp; {m.lalPlayers[1].name}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {m.winner === 'lal' && <Crown className="w-4 h-4 text-[#18192B]" />}
                        <span className="text-xl font-extrabold text-[#18192B] tabular-nums">
                          {m.lalScore}
                        </span>
                      </div>
                    </div>

                    {/* Team Neela Row */}
                    <div
                      className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 ${
                        m.winner === 'neela' ? 'bg-[#F6CA38]/85 border border-[#18192B]' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <TeamMiniPair players={m.neelaPlayers} teamId="neela" />
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#1D56E2] truncate">
                            {getTeamDisplayName(m, 'neela')}
                          </div>
                          <div className="text-xs text-[#4B4D63] truncate">
                            {m.neelaPlayers[0].name} &amp; {m.neelaPlayers[1].name}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {m.winner === 'neela' && <Crown className="w-4 h-4 text-[#18192B]" />}
                        <span className="text-xl font-extrabold text-[#18192B] tabular-nums">
                          {m.neelaScore}
                        </span>
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>

            {matches.length > 0 && (
              <div className="mt-4 pt-2 flex justify-start">
                <button
                  type="button"
                  onClick={onClearHistory}
                  className="comic-btn bg-white text-[#E12D39] px-4 py-2 rounded-full text-xs font-bold flex items-center gap-1.5 min-h-[40px]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear history
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
