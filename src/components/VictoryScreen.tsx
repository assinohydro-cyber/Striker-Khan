import React, { useEffect, useRef } from 'react';
import { Music, RotateCcw, Trophy, Users, Volume2, VolumeX } from 'lucide-react';
import type { Player, SoundPrefs, TeamId } from '../types/game';
import { soundEngine } from '../utils/soundEngine';
import { BobbleheadAvatar } from './BobbleheadAvatar';

interface VictoryScreenProps {
  winner: TeamId;
  teamNames: { lal: string; neela: string };
  lalPlayers: [Player, Player];
  neelaPlayers: [Player, Player];
  lalScore: number;
  neelaScore: number;
  totalBoards: number;
  soundPrefs: SoundPrefs;
  onToggleMute: () => void;
  onOpenSoundStudio: () => void;
  onRematch: () => void;
  onNewTeams: () => void;
}

export const VictoryScreen: React.FC<VictoryScreenProps> = ({
  winner,
  teamNames,
  lalPlayers,
  neelaPlayers,
  lalScore,
  neelaScore,
  totalBoards,
  soundPrefs,
  onToggleMute,
  onOpenSoundStudio,
  onRematch,
  onNewTeams,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const winners = winner === 'lal' ? lalPlayers : neelaPlayers;
  const losers = winner === 'lal' ? neelaPlayers : lalPlayers;
  const loserTeam: TeamId = winner === 'lal' ? 'neela' : 'lal';
  const winScore = winner === 'lal' ? lalScore : neelaScore;
  const loseScore = winner === 'lal' ? neelaScore : lalScore;

  const bgMain = winner === 'lal' ? '#E12D39' : '#1D56E2';
  const bgBeam = winner === 'lal' ? '#C5222D' : '#1746BE';

  // Play traditional Pashto Attan celebration music on mount
  useEffect(() => {
    void soundEngine.playWinAttanMusic();
    return () => {
      soundEngine.stopWinMusic();
    };
  }, []);

  // Crisp confetti rain canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const colors = ['#F6CA38', '#FFFDF6', '#E12D39', '#38BDF8', '#10B981'];
    const particles = Array.from({ length: 85 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height - canvas.height,
      w: 7 + Math.random() * 7,
      h: 5 + Math.random() * 8,
      vy: 2 + Math.random() * 3.2,
      vx: (Math.random() - 0.5) * 1.8,
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.14,
      color: colors[Math.floor(Math.random() * colors.length)],
    }));

    const tick = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vRot;
        if (p.y > canvas.height + 20) {
          p.y = -20;
          p.x = Math.random() * canvas.width;
        }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      animId = requestAnimationFrame(tick);
    };
    animId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <div
      className="relative min-h-screen lg:h-dvh overflow-hidden flex flex-col items-center justify-between lg:justify-center px-4 py-3.5 sm:py-5 lg:py-2.5"
      style={{ backgroundColor: bgMain }}
    >
      {/* Rotating Sunburst Rays */}
      <div
        aria-hidden="true"
        className="anim-spin-slow pointer-events-none fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[220vmax] h-[220vmax] opacity-65"
        style={{
          background: `repeating-conic-gradient(from 0deg, ${bgMain} 0deg 12deg, ${bgBeam} 12deg 24deg)`,
        }}
      />

      {/* Live Confetti Layer */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-10"
      />

      {/* Top Audio Controls */}
      <div className="relative lg:absolute lg:top-3 lg:right-5 z-20 w-full max-w-5xl lg:w-auto flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onOpenSoundStudio}
          style={{ backgroundColor: '#FFFFFF', backgroundImage: 'linear-gradient(#FFFFFF, #FFFFFF)', color: '#18192B' }}
          className="comic-btn bg-white text-[#18192B] px-3.5 h-10 rounded-full text-xs font-bold flex items-center gap-1.5"
        >
          <Music className="w-3.5 h-3.5 text-[#E12D39]" />
          Winning Song
        </button>
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={soundPrefs.muted ? 'Unmute victory music' : 'Mute victory music'}
          style={{ backgroundColor: '#FFFFFF', backgroundImage: 'linear-gradient(#FFFFFF, #FFFFFF)', color: '#18192B' }}
          className="comic-btn bg-white text-[#18192B] w-10 h-10 rounded-full flex items-center justify-center"
        >
          {soundPrefs.muted ? (
            <VolumeX className="w-4 h-4 text-[#E12D39]" />
          ) : (
            <Volume2 className="w-4 h-4" />
          )}
        </button>
      </div>

      {/* Main Celebration Centerpiece */}
      <main className="relative z-20 w-full max-w-2xl lg:max-w-5xl flex flex-col items-center text-center my-auto lg:my-0 py-2 lg:py-0">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-center lg:gap-4">
          <div className="comic-btn bg-[#F6CA38] text-[#18192B] w-16 h-11 sm:w-20 sm:h-14 lg:w-16 lg:h-12 rounded-full flex items-center justify-center mb-2.5 sm:mb-3 lg:mb-0 mx-auto lg:mx-0 shrink-0">
            <Trophy className="w-6 h-6 sm:w-8 sm:h-8 lg:w-7 lg:h-7 stroke-[2.5]" />
          </div>

          <div className="lg:text-left">
            <p className="text-[11px] sm:text-sm lg:text-xs font-extrabold tracking-[0.2em] text-white/95 uppercase">
              Champions · Pashto Attan Dance
            </p>

            <h1 className="font-display text-3xl sm:text-5xl lg:text-5xl font-bold text-white drop-shadow-[0_4px_0_#18192B] mt-0.5 lg:mt-0 leading-tight">
              {teamNames[winner]} win!
            </h1>
          </div>
        </div>

        {/* 2.5D Depth Stage: Far Background Crying Losers + Central Campfire + Winners Dancing Attan Around Fire */}
        <div className="relative w-full max-w-lg sm:max-w-xl lg:max-w-4xl h-[265px] sm:h-[315px] lg:h-[clamp(260px,54vh,390px)] mt-2 sm:mt-4 lg:mt-2 attan-stage">
          {/* Far Background Plane: Losing Team Crying in the Distance Behind the Fire Circle */}
          <div className="absolute inset-x-0 bottom-[45%] sm:bottom-[46%] lg:bottom-[44%] z-10 flex flex-col items-center pointer-events-none">
            <div className="flex items-end justify-center gap-1 sm:gap-7 lg:gap-14 opacity-90 scale-[0.68] sm:scale-[0.8] lg:scale-[0.86] xl:scale-[0.95] origin-bottom">
              <BobbleheadAvatar
                name={losers[0].name}
                headImageDataUrl={losers[0].headImageDataUrl}
                teamId={loserTeam}
                outfitVariant={losers[0].outfitVariant}
                mood="crying"
                cryPose="sitting_rub"
                size="sm"
              />
              <BobbleheadAvatar
                name={losers[1].name}
                headImageDataUrl={losers[1].headImageDataUrl}
                teamId={loserTeam}
                outfitVariant={losers[1].outfitVariant}
                mood="crying"
                cryPose="lying_wail"
                size="sm"
              />
            </div>
            <div
              aria-hidden="true"
              className="w-44 sm:w-64 lg:w-80 h-2.5 rounded-full bg-[#18192B]/25 blur-[1px] -mt-1.5"
            />
          </div>

          {/* Center Campfire: Wooden Logs with Animated Flames */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 bottom-4 sm:bottom-5 lg:bottom-7 -translate-x-1/2 z-20 flex flex-col items-center"
          >
            <div className="anim-fire-glow absolute -bottom-1 w-24 sm:w-28 lg:w-36 h-8 sm:h-10 rounded-full bg-[#FBBF24]/45 blur-md" />
            <svg
              viewBox="0 0 120 110"
              className="relative w-20 h-20 sm:w-24 sm:h-24 lg:w-28 lg:h-28 overflow-visible"
            >
              {/* Ground shadow & ember pit */}
              <ellipse cx="60" cy="96" rx="44" ry="9" fill="#18192B" opacity="0.28" />
              <ellipse cx="60" cy="92" rx="34" ry="7" fill="#5C2D16" stroke="#18192B" strokeWidth="2.4" />

              {/* Rising glowing embers */}
              <circle cx="46" cy="40" r="2.6" fill="#FDE047" className="anim-fire-ember-1" />
              <circle cx="62" cy="30" r="2.3" fill="#FB923C" className="anim-fire-ember-2" />
              <circle cx="74" cy="42" r="2.2" fill="#FEF08A" className="anim-fire-ember-3" />

              {/* Outer orange-red flame */}
              <g className="anim-fire-outer">
                <path
                  d="M60 12 C71 27, 86 38, 84 61 C83 76, 73 84, 60 84 C47 84, 37 76, 36 61 C34 38, 49 27, 60 12 Z"
                  fill="#F97316"
                  stroke="#18192B"
                  strokeWidth="2.8"
                  strokeLinejoin="round"
                />
                <path
                  d="M42 48 C34 55, 33 67, 40 75"
                  fill="#EA580C"
                  stroke="#18192B"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <path
                  d="M78 46 C86 54, 87 67, 80 75"
                  fill="#EA580C"
                  stroke="#18192B"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              </g>

              {/* Inner golden & bright yellow flames */}
              <g className="anim-fire-inner">
                <path
                  d="M60 28 C68 40, 76 49, 74 65 C73 76, 67 82, 60 82 C53 82, 47 76, 46 65 C44 49, 52 40, 60 28 Z"
                  fill="#FBBF24"
                  stroke="#18192B"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                />
                <path
                  d="M60 44 C65 52, 69 59, 67 69 C66 76, 63 80, 60 80 C57 80, 54 76, 53 69 C51 59, 55 52, 60 44 Z"
                  fill="#FEF08A"
                />
              </g>

              {/* Crossed Wooden Campfire Logs */}
              <g>
                {/* Back center log */}
                <rect
                  x="30"
                  y="76"
                  width="60"
                  height="13"
                  rx="6"
                  fill="#6B3E21"
                  stroke="#18192B"
                  strokeWidth="2.6"
                />
                {/* Left angled log */}
                <g transform="rotate(17 60 86)">
                  <rect
                    x="18"
                    y="78"
                    width="82"
                    height="14"
                    rx="6.5"
                    fill="#8B522B"
                    stroke="#18192B"
                    strokeWidth="2.7"
                  />
                  <line x1="32" y1="83" x2="62" y2="83" stroke="#5C3419" strokeWidth="2" strokeLinecap="round" />
                  <line x1="54" y1="87" x2="80" y2="87" stroke="#5C3419" strokeWidth="2" strokeLinecap="round" />
                  <ellipse cx="22" cy="85" rx="4" ry="5.8" fill="#D49A6A" stroke="#18192B" strokeWidth="2.2" />
                </g>
                {/* Right angled log */}
                <g transform="rotate(-17 60 86)">
                  <rect
                    x="20"
                    y="78"
                    width="82"
                    height="14"
                    rx="6.5"
                    fill="#9C5D33"
                    stroke="#18192B"
                    strokeWidth="2.7"
                  />
                  <line x1="38" y1="83" x2="68" y2="83" stroke="#5C3419" strokeWidth="2" strokeLinecap="round" />
                  <line x1="56" y1="87" x2="84" y2="87" stroke="#5C3419" strokeWidth="2" strokeLinecap="round" />
                  <ellipse cx="98" cy="85" rx="4" ry="5.8" fill="#D49A6A" stroke="#18192B" strokeWidth="2.2" />
                </g>
              </g>
            </svg>
          </div>

          {/* Orbiting Winning Champions Dancing Pashto Attan Together Around the Fire */}
          <div className="anim-attan-orbit-a absolute bottom-0 left-1/2 origin-bottom">
            <BobbleheadAvatar
              name={winners[0].name}
              headImageDataUrl={winners[0].headImageDataUrl}
              teamId={winner}
              outfitVariant={winners[0].outfitVariant}
              mood="attan"
              danceVariant="spin"
              size="lg"
            />
          </div>
          <div className="anim-attan-orbit-b absolute bottom-0 left-1/2 origin-bottom">
            <BobbleheadAvatar
              name={winners[1].name}
              headImageDataUrl={winners[1].headImageDataUrl}
              teamId={winner}
              outfitVariant={winners[1].outfitVariant}
              mood="attan"
              danceVariant="spin"
              size="lg"
            />
          </div>
        </div>

        {/* Score Summary Pill & Action Buttons (side-by-side on TV widescreen, stacked on mobile) */}
        <div className="mt-4 sm:mt-6 lg:mt-3 w-full flex flex-col lg:flex-row items-center justify-center gap-4 sm:gap-5 lg:gap-4">
          <div
            style={{ backgroundColor: '#FFFDF6', backgroundImage: 'linear-gradient(#FFFDF6, #FFFDF6)', color: '#18192B' }}
            className="inline-flex items-center gap-3 rounded-full border-3 border-[#18192B] bg-[#FFFDF6] px-6 py-2 lg:px-7 lg:py-1.5 shadow-[0_5px_0_#18192B] shrink-0"
          >
            <span
              className={`font-display text-2xl sm:text-3xl lg:text-3xl font-bold tabular-nums ${
                winner === 'lal' ? 'text-[#E12D39]' : 'text-[#1D56E2]'
              }`}
            >
              {winScore}
            </span>
            <span className="text-sm lg:text-base font-bold text-[#4B4D63]">to</span>
            <span
              className={`font-display text-2xl sm:text-3xl lg:text-3xl font-bold tabular-nums ${
                winner === 'lal' ? 'text-[#1D56E2]' : 'text-[#E12D39]'
              }`}
            >
              {loseScore}
            </span>
            <span className="text-sm lg:text-base font-semibold text-[#4B4D63] tabular-nums pl-1 whitespace-nowrap">
              {totalBoards} {totalBoards === 1 ? 'board' : 'boards'}
            </span>
          </div>

          {/* Action Buttons */}
          <div className="w-full max-w-md lg:w-auto lg:max-w-none flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                soundEngine.stopWinMusic();
                onRematch();
              }}
              style={{ backgroundColor: '#F6CA38', backgroundImage: 'linear-gradient(#F6CA38, #F6CA38)', color: '#18192B' }}
              className="comic-btn flex-1 lg:flex-none lg:min-w-[175px] bg-[#F6CA38] text-[#18192B] py-3 lg:py-2 px-5 rounded-full text-base sm:text-lg font-bold flex items-center justify-center gap-2 min-h-[50px] lg:min-h-[48px]"
            >
              <RotateCcw className="w-5 h-5 stroke-[2.5]" />
              Rematch
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.stopWinMusic();
                onNewTeams();
              }}
              style={{ backgroundColor: '#FFFFFF', backgroundImage: 'linear-gradient(#FFFFFF, #FFFFFF)', color: '#18192B' }}
              className="comic-btn bg-white text-[#18192B] py-3 lg:py-2 px-4 sm:px-6 rounded-full text-sm sm:text-base font-bold flex items-center justify-center gap-2 whitespace-nowrap min-h-[50px] lg:min-h-[48px]"
            >
              <Users className="w-4 h-4 sm:w-5 sm:h-5" />
              New teams
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};
