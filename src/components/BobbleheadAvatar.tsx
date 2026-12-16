import React, { useEffect, useMemo, useState } from 'react';
import type {
  AttanDanceVariant,
  CryPose,
  IdleTrick,
  LookDirection,
  OutfitVariant,
  PlayerMood,
  TeamId,
} from '../types/game';
import { getHeadProfiles, type HeadProfileSet } from '../utils/headProcessor';

interface BobbleheadAvatarProps {
  name?: string;
  headImageDataUrl?: string;
  teamId: TeamId;
  outfitVariant?: OutfitVariant;
  mood?: PlayerMood;
  danceVariant?: AttanDanceVariant;
  cryPose?: CryPose;
  idleTrick?: IdleTrick;
  lookDirection?: LookDirection;
  suppressIdleMotion?: boolean;
  animDelayMs?: number;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  speechText?: string;
  showNameBadge?: boolean;
  emptyPlaceholder?: boolean;
  className?: string;
}

const TEAM_COLORS: Record<
  TeamId,
  { main: string; dark: string; accent: string; trim: string }
> = {
  lal: {
    main: '#E12D39',
    dark: '#A81C26',
    accent: '#F6CA38',
    trim: '#FFFDF6',
  },
  neela: {
    main: '#1D56E2',
    dark: '#143CA3',
    accent: '#F6CA38',
    trim: '#FFFDF6',
  },
};

const SIZE_DIMENSIONS = {
  xs: { width: 72, height: 96, badge: 'text-[10px] px-2 py-0.5' },
  sm: { width: 100, height: 132, badge: 'text-[11px] px-2.5 py-0.5' },
  md: { width: 124, height: 162, badge: 'text-xs px-3 py-0.5' },
  lg: { width: 160, height: 208, badge: 'text-xs px-3.5 py-1' },
  xl: { width: 192, height: 250, badge: 'text-sm px-4 py-1' },
};

export const BobbleheadAvatar: React.FC<BobbleheadAvatarProps> = ({
  name = 'Player',
  headImageDataUrl,
  teamId,
  outfitVariant = 0,
  mood = 'idle',
  danceVariant = 'spin',
  cryPose = 'default',
  idleTrick = 'still',
  lookDirection = 'front',
  suppressIdleMotion = false,
  animDelayMs = 0,
  size = 'md',
  speechText,
  showNameBadge = true,
  emptyPlaceholder = false,
  className = '',
}) => {
  const palette = TEAM_COLORS[teamId];
  const dims = SIZE_DIMENSIONS[size];
  const [profiles, setProfiles] = useState<HeadProfileSet | null>(null);

  useEffect(() => {
    if (!headImageDataUrl) {
      setProfiles(null);
      return;
    }
    let cancelled = false;
    setProfiles({ front: headImageDataUrl, left: headImageDataUrl, right: headImageDataUrl });
    void getHeadProfiles(headImageDataUrl).then((res) => {
      if (!cancelled) {
        setProfiles(res);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [headImageDataUrl]);

  const activeLook: LookDirection =
    mood === 'idle' && !emptyPlaceholder ? lookDirection : 'front';

  const activeHeadUrl = useMemo(() => {
    if (!profiles) return undefined;
    if (activeLook === 'left' || activeLook === 'nw' || activeLook === 'sw') {
      return profiles.left;
    }
    if (activeLook === 'right' || activeLook === 'ne' || activeLook === 'se') {
      return profiles.right;
    }
    return profiles.front;
  }, [profiles, activeLook]);

  const initialChar = useMemo(() => {
    if (emptyPlaceholder) return '?';
    const trimmed = name.trim();
    return trimmed ? trimmed[0].toUpperCase() : 'P';
  }, [name, emptyPlaceholder]);

  const bodyAnimClass = useMemo(() => {
    if (mood === 'mocking' || mood === 'taunt') return 'anim-mock-body';
    if (mood === 'crying') {
      if (cryPose === 'sitting_rub') return 'anim-cry-sit-body';
      if (cryPose === 'lying_wail') return 'anim-cry-lying-body';
      return 'anim-cry-body';
    }
    if (mood === 'attan') {
      return danceVariant === 'clap' ? 'anim-attan-clap-body' : 'anim-attan-body';
    }
    if (suppressIdleMotion) return '';
    if (idleTrick === 'tilt' || idleTrick === 'sassy') return 'anim-idle-shimmy';
    if (idleTrick === 'bounce') return 'anim-idle-bounce';
    return '';
  }, [mood, cryPose, danceVariant, idleTrick, suppressIdleMotion]);

  const headAnimClass = useMemo(() => {
    if (mood === 'mocking' || mood === 'taunt') return 'anim-mock-head';
    if (mood === 'crying') {
      return cryPose === 'lying_wail' ? 'anim-cry-lying-head' : 'anim-cry-head';
    }
    if (mood === 'attan') {
      return danceVariant === 'clap' ? 'anim-attan-clap-head' : 'anim-attan-head';
    }
    if (suppressIdleMotion) return '';
    switch (idleTrick) {
      case 'still':
        return '';
      case 'nod':
        return 'anim-head-nod';
      case 'tilt':
        return 'anim-head-tilt';
      case 'wobble':
        return 'anim-head-wobble';
      case 'look':
        return activeLook === 'front' ? 'anim-head-look' : '';
      case 'bounce':
        return 'anim-head-bounce';
      case 'sassy':
        return 'anim-head-sassy';
      default:
        return '';
    }
  }, [mood, cryPose, danceVariant, idleTrick, activeLook, suppressIdleMotion]);

  const leftArmAnim = useMemo(() => {
    if (mood === 'mocking' || mood === 'taunt') return 'anim-arm-pump-l';
    if (mood === 'crying') return 'anim-cry-arm-l';
    if (mood === 'attan') {
      return danceVariant === 'clap' ? 'anim-attan-clap-arm-l' : 'anim-attan-arm-l';
    }
    if (mood === 'idle' && !emptyPlaceholder && !suppressIdleMotion) {
      return idleTrick === 'bounce' || idleTrick === 'sassy' || idleTrick === 'look'
        ? 'anim-idle-gesture-l'
        : 'anim-idle-arm-l';
    }
    return '';
  }, [mood, danceVariant, idleTrick, emptyPlaceholder, suppressIdleMotion]);

  const rightArmAnim = useMemo(() => {
    if (mood === 'mocking' || mood === 'taunt') return 'anim-arm-pump-r';
    if (mood === 'crying') return 'anim-cry-arm-r';
    if (mood === 'attan') {
      return danceVariant === 'clap' ? 'anim-attan-clap-arm-r' : 'anim-attan-arm-r';
    }
    if (mood === 'idle' && !emptyPlaceholder && !suppressIdleMotion) {
      return idleTrick === 'tilt' || idleTrick === 'sassy' || idleTrick === 'wobble'
        ? 'anim-idle-gesture-r'
        : 'anim-idle-arm-r';
    }
    return '';
  }, [mood, danceVariant, idleTrick, emptyPlaceholder, suppressIdleMotion]);

  const leftFootAnim = useMemo(() => {
    if (mood === 'attan') {
      return danceVariant === 'clap' ? 'anim-attan-kick-l' : 'anim-attan-foot-l';
    }
    return '';
  }, [mood, danceVariant]);

  const rightFootAnim = useMemo(() => {
    if (mood === 'attan') {
      return danceVariant === 'clap' ? 'anim-attan-kick-r' : 'anim-attan-foot-r';
    }
    return '';
  }, [mood, danceVariant]);

  const renderHeadVisual = (xOffset = 0, yOffset = 0) => {
    let gazeShiftX = 0;
    let gazeShiftY = 0;
    let gazeTurnDeg = 0;

    if (activeLook !== 'front') {
      switch (activeLook) {
        case 'left':
          gazeShiftX = -3.2;
          gazeTurnDeg = -3.5;
          break;
        case 'right':
          gazeShiftX = 3.2;
          gazeTurnDeg = 3.5;
          break;
        case 'up':
          gazeShiftY = -3.4;
          break;
        case 'down':
          gazeShiftY = 3.2;
          break;
        case 'nw':
          gazeShiftX = -2.6;
          gazeShiftY = -2.6;
          gazeTurnDeg = -3.5;
          break;
        case 'ne':
          gazeShiftX = 2.6;
          gazeShiftY = -2.6;
          gazeTurnDeg = 3.5;
          break;
        case 'sw':
          gazeShiftX = -2.6;
          gazeShiftY = 2.6;
          gazeTurnDeg = -3.5;
          break;
        case 'se':
          gazeShiftX = 2.6;
          gazeShiftY = 2.6;
          gazeTurnDeg = 3.5;
          break;
      }
    }

    return (
      <g
        style={{
          transform: `translate(${gazeShiftX}px, ${gazeShiftY}px) rotate(${gazeTurnDeg}deg)`,
          transformOrigin: '50px 58px',
          transition: 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {activeHeadUrl ? (
          <image
            href={activeHeadUrl}
            x={-16 + xOffset}
            y={-78 + yOffset}
            width="132"
            height="138"
            preserveAspectRatio="xMidYMax meet"
          />
        ) : (
          <g transform={`translate(${xOffset}, ${yOffset})`}>
            <circle
              cx="50"
              cy="8"
              r="50"
              fill={palette.main}
              stroke="#FFFFFF"
              strokeWidth="4.5"
            />
            <circle
              cx="50"
              cy="8"
              r="43"
              fill={palette.main}
              stroke="#18192B"
              strokeWidth="3"
            />
            <circle
              cx="50"
              cy="8"
              r="36"
              fill="#FFFDF6"
              stroke="#18192B"
              strokeWidth="2.2"
            />
            <text
              x={50 + gazeShiftX * 1.5}
              y={22 + gazeShiftY * 1.5}
              textAnchor="middle"
              fill="#18192B"
              fontSize="38"
              fontWeight="800"
              fontFamily="Fredoka, sans-serif"
            >
              {initialChar}
            </text>
          </g>
        )}
      </g>
    );
  };

  const renderCartoonTearFountains = (
    lx: number,
    ly: number,
    rx: number,
    ry: number,
    groundY: number
  ) => {
    const leftArcPrimary = `M ${lx} ${ly} C ${lx - 10} ${ly - 48}, ${lx - 42} ${ly - 44}, ${lx - 44} ${groundY}`;
    const leftArcWide = `M ${lx} ${ly} C ${lx - 14} ${ly - 58}, ${lx - 50} ${ly - 50}, ${lx - 52} ${groundY}`;
    const rightArcPrimary = `M ${rx} ${ry} C ${rx + 10} ${ry - 48}, ${rx + 42} ${ry - 44}, ${rx + 44} ${groundY}`;
    const rightArcWide = `M ${rx} ${ry} C ${rx + 14} ${ry - 58}, ${rx + 50} ${ry - 50}, ${rx + 52} ${groundY}`;
    const dropDur = '1.75s';
    const leftBegins = ['0s', '-0.35s', '-0.70s', '-1.05s', '-1.40s'];
    const rightBegins = ['-0.17s', '-0.52s', '-0.87s', '-1.22s', '-1.57s'];

    const renderFatDrop = (arcPath: string, begin: string, key: string) => (
      <g key={key}>
        <animateMotion
          dur={dropDur}
          begin={begin}
          repeatCount="indefinite"
          rotate="auto"
          path={arcPath}
        />
        <animate
          attributeName="opacity"
          values="0;1;1;0.95;0"
          keyTimes="0;0.08;0.78;0.93;1"
          dur={dropDur}
          begin={begin}
          repeatCount="indefinite"
        />
        {/* Plump separated cartoon teardrop */}
        <path
          d="M -7.5 0 C -3.2 -4.8, 1.8 -6.8, 5.2 -4 C 7.5 -1.8, 7.5 1.8, 5.2 4 C 1.8 6.8, -3.2 4.8, -7.5 0 Z"
          fill="#38BDF8"
          stroke="#18192B"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <ellipse cx="2" cy="-1.5" rx="2.6" ry="1.4" fill="#BAE6FD" />
        <circle cx="3.8" cy="-1.9" r="1.1" fill="#FFFFFF" />
      </g>
    );

    return (
      <g>
        {/* More separated fat teardrops arcing up and down without sitting on the eyes */}
        {leftBegins.map((b, i) =>
          renderFatDrop(i % 2 === 0 ? leftArcPrimary : leftArcWide, b, `l-${i}`)
        )}
        {rightBegins.map((b, i) =>
          renderFatDrop(i % 2 === 0 ? rightArcPrimary : rightArcWide, b, `r-${i}`)
        )}

        {/* Puddle splash droplets where falling teardrops hit the ground */}
        <g className="anim-tear-splash-l">
          <circle cx={lx - 48} cy={groundY - 3} r="2.8" fill="#38BDF8" stroke="#18192B" strokeWidth="1.4" />
          <circle cx={lx - 39} cy={groundY - 5} r="2.2" fill="#BAE6FD" stroke="#18192B" strokeWidth="1.2" />
        </g>
        <g className="anim-tear-splash-r">
          <circle cx={rx + 48} cy={groundY - 3} r="2.8" fill="#38BDF8" stroke="#18192B" strokeWidth="1.4" />
          <circle cx={rx + 39} cy={groundY - 5} r="2.2" fill="#BAE6FD" stroke="#18192B" strokeWidth="1.2" />
        </g>
      </g>
    );
  };

  const lowerColor = useMemo(() => {
    if (outfitVariant === 4 || outfitVariant === 6) return '#23263B';
    if (outfitVariant === 5) return '#E9B896';
    return palette.trim;
  }, [outfitVariant, palette.trim]);

  const torsoColor = useMemo(() => {
    if (outfitVariant === 7) return palette.dark;
    return palette.main;
  }, [outfitVariant, palette.dark, palette.main]);

  return (
    <div
      className={`relative inline-flex flex-col items-center select-none ${className}`}
      style={{ width: dims.width }}
    >
      {/* Floating comic speech bubble */}
      {speechText && (
        <div
          className={`anim-speech absolute -top-6 left-1/2 -translate-x-1/2 z-20 whitespace-nowrap rounded-xl border-2 border-[#18192B] px-2.5 py-1 text-[11px] font-bold shadow-[0_3px_0_#18192B] ${
            mood === 'crying'
              ? 'bg-[#E0F2FE] text-[#0C4A6E]'
              : 'bg-[#FFFDF6] text-[#18192B]'
          }`}
        >
          {speechText}
          <span
            aria-hidden="true"
            className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rotate-45 border-r-2 border-b-2 border-[#18192B] bg-inherit"
          />
        </div>
      )}

      {/* Random idle spark */}
      {mood === 'idle' && idleTrick === 'sassy' && !emptyPlaceholder && (
        <span
          aria-hidden="true"
          className="absolute top-0 right-1 z-10 text-xs font-bold text-[#18192B] animate-bounce"
        >
          ✨
        </span>
      )}

      {/* Bobblehead composite SVG + 3x Giant Cutout Head Attached to Neck */}
      <div
        className={`relative w-full ${bodyAnimClass}`}
        style={{
          height: dims.height - (showNameBadge ? 18 : 0),
          ...(animDelayMs ? { animationDelay: `${animDelayMs}ms` } : {}),
        }}
      >
        <svg
          viewBox="-34 -90 168 214"
          className="w-full h-full overflow-visible"
          aria-hidden="true"
        >
          {mood === 'crying' && cryPose === 'sitting_rub' ? (
            /* POSE A: Sitting on ground + Both hands rubbing eyes while crying */
            <g>
              <ellipse
                cx="50"
                cy="118"
                rx="46"
                ry="8.5"
                fill="#60A5FA"
                stroke="#18192B"
                strokeWidth="2"
                opacity="0.88"
              />

              {/* Bent seated legs & shoes */}
              <path
                d="M36 96 L14 103 L20 113 L45 106 Z"
                fill={lowerColor}
                stroke="#18192B"
                strokeWidth="2.6"
                strokeLinejoin="round"
              />
              <ellipse
                cx="14"
                cy="110"
                rx="7"
                ry="4.5"
                fill={outfitVariant === 4 ? '#18192B' : outfitVariant >= 5 && outfitVariant <= 6 ? '#FFFDF6' : palette.accent}
                stroke="#18192B"
                strokeWidth="2.2"
              />
              <path
                d="M64 96 L86 103 L80 113 L55 106 Z"
                fill={lowerColor}
                stroke="#18192B"
                strokeWidth="2.6"
                strokeLinejoin="round"
              />
              <ellipse
                cx="86"
                cy="110"
                rx="7"
                ry="4.5"
                fill={outfitVariant === 4 ? '#18192B' : outfitVariant >= 5 && outfitVariant <= 6 ? '#FFFDF6' : palette.accent}
                stroke="#18192B"
                strokeWidth="2.2"
              />

              {/* Seated slumped torso + neck + 3x head */}
              <g transform="translate(0, 12)">
                <path
                  d="M34 62 L66 62 L70 94 L30 94 Z"
                  fill={torsoColor}
                  stroke="#18192B"
                  strokeWidth="2.8"
                  strokeLinejoin="round"
                />
                <line x1="50" y1="62" x2="50" y2="78" stroke="#18192B" strokeWidth="1.8" />
                <circle cx="50" cy="66" r="1.7" fill={palette.accent} />
                <circle cx="50" cy="71" r="1.7" fill={palette.accent} />

                {/* Neck attached to chin */}
                <rect
                  x="43"
                  y="46"
                  width="14"
                  height="18"
                  rx="4"
                  fill="#E9B896"
                  stroke="#18192B"
                  strokeWidth="2.4"
                />

                <g className={headAnimClass}>
                  {renderHeadVisual(0, 0)}
                  {renderCartoonTearFountains(32, -2, 68, -2, 100)}
                </g>

                {/* Both arms lifted UP in front of face rubbing eyes */}
                <g className="anim-cry-rub-l">
                  <path
                    d="M35 68 C10 54, 12 24, 30 14"
                    fill="none"
                    stroke="#18192B"
                    strokeWidth="10"
                    strokeLinecap="round"
                  />
                  <path
                    d="M35 68 C10 54, 12 24, 30 14"
                    fill="none"
                    stroke={outfitVariant === 5 ? '#E9B896' : torsoColor}
                    strokeWidth="6"
                    strokeLinecap="round"
                  />
                  <circle cx="31" cy="13" r="5.5" fill="#E9B896" stroke="#18192B" strokeWidth="2.2" />
                </g>
                <g className="anim-cry-rub-r">
                  <path
                    d="M65 68 C90 54, 88 24, 70 14"
                    fill="none"
                    stroke="#18192B"
                    strokeWidth="10"
                    strokeLinecap="round"
                  />
                  <path
                    d="M65 68 C90 54, 88 24, 70 14"
                    fill="none"
                    stroke={outfitVariant === 5 ? '#E9B896' : torsoColor}
                    strokeWidth="6"
                    strokeLinecap="round"
                  />
                  <circle cx="69" cy="13" r="5.5" fill="#E9B896" stroke="#18192B" strokeWidth="2.2" />
                </g>
              </g>
            </g>
          ) : mood === 'crying' && cryPose === 'lying_wail' ? (
            /* POSE B: Laying flat on the ground + Mouth wide open wailing while crying */
            <g>
              <ellipse
                cx="52"
                cy="116"
                rx="64"
                ry="9"
                fill="#60A5FA"
                stroke="#18192B"
                strokeWidth="2"
                opacity="0.88"
              />

              {/* Kicking horizontal legs on the ground */}
              <g className="anim-cry-kick-leg">
                <rect
                  x="76"
                  y="90"
                  width="26"
                  height="11"
                  rx="4"
                  fill={lowerColor}
                  stroke="#18192B"
                  strokeWidth="2.5"
                />
                <ellipse
                  cx="104"
                  cy="94"
                  rx="6"
                  ry="7.5"
                  fill={outfitVariant === 4 ? '#18192B' : outfitVariant >= 5 && outfitVariant <= 6 ? '#FFFDF6' : palette.accent}
                  stroke="#18192B"
                  strokeWidth="2.3"
                />
              </g>
              <rect
                x="74"
                y="101"
                width="26"
                height="11"
                rx="4"
                fill={lowerColor}
                stroke="#18192B"
                strokeWidth="2.5"
              />
              <ellipse
                cx="102"
                cy="107"
                rx="6"
                ry="7"
                fill={outfitVariant === 4 ? '#18192B' : outfitVariant >= 5 && outfitVariant <= 6 ? '#FFFDF6' : palette.accent}
                stroke="#18192B"
                strokeWidth="2.3"
              />

              {/* Horizontal Torso laying on ground */}
              <path
                d="M36 86 L78 86 L78 112 L34 110 Z"
                fill={torsoColor}
                stroke="#18192B"
                strokeWidth="2.8"
                strokeLinejoin="round"
              />
              <line x1="40" y1="98" x2="54" y2="98" stroke="#18192B" strokeWidth="1.8" />
              <circle cx="44" cy="98" r="1.7" fill={palette.accent} />
              <circle cx="50" cy="98" r="1.7" fill={palette.accent} />

              {/* Flailing arm pounding the floor */}
              <g className="anim-cry-flail-arm">
                <path
                  d="M52 94 C58 76, 70 72, 76 80"
                  fill="none"
                  stroke="#18192B"
                  strokeWidth="9.5"
                  strokeLinecap="round"
                />
                <path
                  d="M52 94 C58 76, 70 72, 76 80"
                  fill="none"
                  stroke={outfitVariant === 5 ? '#E9B896' : torsoColor}
                  strokeWidth="5.5"
                  strokeLinecap="round"
                />
                <circle cx="77" cy="81" r="4.8" fill="#E9B896" stroke="#18192B" strokeWidth="2.2" />
              </g>

              {/* Neck connecting chest to head on the ground */}
              <rect
                x="24"
                y="74"
                width="14"
                height="18"
                rx="4"
                transform="rotate(-22 31 83)"
                fill="#E9B896"
                stroke="#18192B"
                strokeWidth="2.4"
              />

              {/* Tilted oversized head on floor with big teary eyes & arcing fat teardrops */}
              <g className={headAnimClass}>
                <g transform="rotate(-12 30 82)">
                  {renderHeadVisual(-20, 22)}
                  {renderCartoonTearFountains(16, 18, 44, 18, 92)}
                </g>
              </g>
            </g>
          ) : (
            /* STANDARD UPRIGHT / DANCING / MOCKING / DEFAULT CRYING POSE */
            <>
              {/* Floor shadow or crying tear puddle */}
              {mood === 'crying' ? (
                <ellipse
                  cx="50"
                  cy="118"
                  rx="42"
                  ry="8"
                  fill="#60A5FA"
                  stroke="#18192B"
                  strokeWidth="2"
                  opacity="0.85"
                />
              ) : (
                <ellipse cx="50" cy="117" rx="24" ry="4.5" fill="#18192B" opacity="0.22" />
              )}

              {/* Lower Outfit: Legs & Footwear customized by OutfitVariant */}
              {outfitVariant === 3 ? (
                /* Dhoti Kurta: Flowing pleated white dhoti wrap + gold border + curled golden mojaris */
                <>
                  <g
                    className={leftFootAnim}
                    style={animDelayMs ? { animationDelay: `${animDelayMs}ms` } : undefined}
                  >
                    <path
                      d="M34 103 L44 103 L44 111 L32 111 Z"
                      fill="#E9B896"
                      stroke="#18192B"
                      strokeWidth="2.2"
                    />
                    <path
                      d="M30 112 C30 107, 45 107, 46 113 L30 113 Q26 110 29 107 Z"
                      fill={palette.accent}
                      stroke="#18192B"
                      strokeWidth="2.3"
                      strokeLinejoin="round"
                    />
                  </g>
                  <g
                    className={rightFootAnim}
                    style={animDelayMs ? { animationDelay: `${animDelayMs}ms` } : undefined}
                  >
                    <path
                      d="M56 103 L66 103 L68 111 L56 111 Z"
                      fill="#E9B896"
                      stroke="#18192B"
                      strokeWidth="2.2"
                    />
                    <path
                      d="M54 113 C55 107, 70 107, 70 112 L71 107 Q74 110 70 113 Z"
                      fill={palette.accent}
                      stroke="#18192B"
                      strokeWidth="2.3"
                      strokeLinejoin="round"
                    />
                  </g>
                  <path
                    d="M32 82 L68 82 L73 105 Q60 110 50 102 Q40 110 27 105 Z"
                    fill="#FFFDF6"
                    stroke="#18192B"
                    strokeWidth="2.7"
                    strokeLinejoin="round"
                  />
                  {/* Dhoti pleats & festive border */}
                  <path d="M44 84 Q48 96 42 105" fill="none" stroke="#18192B" strokeWidth="1.6" opacity="0.55" />
                  <path d="M56 84 Q52 96 58 105" fill="none" stroke="#18192B" strokeWidth="1.6" opacity="0.55" />
                  <path
                    d="M29 101 Q40 106 50 99 Q60 106 71 101"
                    fill="none"
                    stroke={palette.accent}
                    strokeWidth="2.8"
                  />
                </>
              ) : outfitVariant === 5 ? (
                /* Sports Wear: Athletic shorts + bare calves + high striped socks + sneakers */
                <>
                  <g
                    className={leftFootAnim}
                    style={animDelayMs ? { animationDelay: `${animDelayMs}ms` } : undefined}
                  >
                    <rect x="37" y="96" width="10" height="12" fill="#E9B896" stroke="#18192B" strokeWidth="2.3" />
                    <rect x="37" y="101" width="10" height="7" fill="#FFFDF6" stroke="#18192B" strokeWidth="2.2" />
                    <line x1="38" y1="103" x2="46" y2="103" stroke={palette.main} strokeWidth="2" />
                    <path
                      d="M33 111 C33 107, 48 107, 48 112 L33 112 Z"
                      fill="#FFFDF6"
                      stroke="#18192B"
                      strokeWidth="2.4"
                    />
                    <line x1="34" y1="112" x2="47" y2="112" stroke={palette.main} strokeWidth="2" />
                  </g>
                  <g
                    className={rightFootAnim}
                    style={animDelayMs ? { animationDelay: `${animDelayMs}ms` } : undefined}
                  >
                    <rect x="53" y="96" width="10" height="12" fill="#E9B896" stroke="#18192B" strokeWidth="2.3" />
                    <rect x="53" y="101" width="10" height="7" fill="#FFFDF6" stroke="#18192B" strokeWidth="2.2" />
                    <line x1="54" y1="103" x2="62" y2="103" stroke={palette.main} strokeWidth="2" />
                    <path
                      d="M52 112 C52 107, 67 107, 67 111 L67 112 Z"
                      fill="#FFFDF6"
                      stroke="#18192B"
                      strokeWidth="2.4"
                    />
                    <line x1="53" y1="112" x2="66" y2="112" stroke={palette.main} strokeWidth="2" />
                  </g>
                  {/* Athletic shorts */}
                  <path
                    d="M33 84 L67 84 L70 98 L52 98 L50 91 L48 98 L30 98 Z"
                    fill="#1F2336"
                    stroke="#18192B"
                    strokeWidth="2.6"
                    strokeLinejoin="round"
                  />
                  <line x1="33" y1="86" x2="31" y2="96" stroke="#FFFDF6" strokeWidth="2" />
                  <line x1="67" y1="86" x2="69" y2="96" stroke="#FFFDF6" strokeWidth="2" />
                </>
              ) : (
                /* Shalwar / Pants / Tracksuit Joggers / Churidar */
                <>
                  <g
                    className={leftFootAnim}
                    style={animDelayMs ? { animationDelay: `${animDelayMs}ms` } : undefined}
                  >
                    <rect
                      x="36"
                      y="86"
                      width="12"
                      height="24"
                      rx="3"
                      fill={lowerColor}
                      stroke="#18192B"
                      strokeWidth="2.6"
                    />
                    {outfitVariant === 6 && (
                      <line x1="39" y1="88" x2="39" y2="108" stroke={palette.accent} strokeWidth="2.2" />
                    )}
                    <path
                      d="M34 110 C34 107, 48 107, 48 112 L34 112 Z"
                      fill={outfitVariant === 4 ? '#18192B' : outfitVariant === 6 ? '#FFFDF6' : palette.accent}
                      stroke="#18192B"
                      strokeWidth="2.4"
                      strokeLinejoin="round"
                    />
                  </g>
                  <g
                    className={rightFootAnim}
                    style={animDelayMs ? { animationDelay: `${animDelayMs}ms` } : undefined}
                  >
                    <rect
                      x="52"
                      y="86"
                      width="12"
                      height="24"
                      rx="3"
                      fill={lowerColor}
                      stroke="#18192B"
                      strokeWidth="2.6"
                    />
                    {outfitVariant === 6 && (
                      <line x1="61" y1="88" x2="61" y2="108" stroke={palette.accent} strokeWidth="2.2" />
                    )}
                    <path
                      d="M52 112 C52 107, 66 107, 66 110 L66 112 Z"
                      fill={outfitVariant === 4 ? '#18192B' : outfitVariant === 6 ? '#FFFDF6' : palette.accent}
                      stroke="#18192B"
                      strokeWidth="2.4"
                      strokeLinejoin="round"
                    />
                  </g>
                </>
              )}

              {/* Upper Body / Shirt / Kurta / Jersey / Track Jacket / Sherwani */}
              {outfitVariant === 4 ? (
                /* Pant Shirt: Tucked dress shirt + white collar + tie + waist belt */
                <g>
                  <path
                    d="M34 62 L66 62 L65 87 L35 87 Z"
                    fill={palette.main}
                    stroke="#18192B"
                    strokeWidth="2.8"
                    strokeLinejoin="round"
                  />
                  {/* Pointed white dress collar */}
                  <path d="M41 62 L49 69 L45 62 Z" fill="#FFFDF6" stroke="#18192B" strokeWidth="1.6" />
                  <path d="M59 62 L51 69 L55 62 Z" fill="#FFFDF6" stroke="#18192B" strokeWidth="1.6" />
                  {/* Necktie */}
                  <path d="M48 64 L52 64 L53 81 L50 84 L47 81 Z" fill={palette.accent} stroke="#18192B" strokeWidth="1.6" />
                  {/* Leather Belt & Gold Buckle */}
                  <rect x="34" y="84" width="32" height="5" rx="1" fill="#18192B" />
                  <rect x="47" y="83.5" width="6" height="6" rx="1" fill={palette.accent} stroke="#18192B" strokeWidth="1.3" />
                </g>
              ) : outfitVariant === 5 ? (
                /* Sports Wear: Team jersey + V-neck + racing stripes + #10 */
                <g>
                  <path
                    d="M34 62 L66 62 L67 86 L33 86 Z"
                    fill={palette.main}
                    stroke="#18192B"
                    strokeWidth="2.8"
                    strokeLinejoin="round"
                  />
                  <path d="M43 62 L50 69 L57 62" fill="none" stroke="#FFFDF6" strokeWidth="2.4" strokeLinejoin="round" />
                  <line x1="37" y1="63" x2="37" y2="85" stroke="#FFFDF6" strokeWidth="2.2" />
                  <line x1="63" y1="63" x2="63" y2="85" stroke="#FFFDF6" strokeWidth="2.2" />
                  <text
                    x="50"
                    y="80"
                    textAnchor="middle"
                    fill="#FFFDF6"
                    fontSize="10"
                    fontWeight="900"
                    fontFamily="Fredoka, sans-serif"
                  >
                    10
                  </text>
                </g>
              ) : outfitVariant === 6 ? (
                /* Tracksuit: Sporty zip jacket with chest stripe & pocket */
                <g>
                  <path
                    d="M34 62 L66 62 L67 88 L33 88 Z"
                    fill={palette.main}
                    stroke="#18192B"
                    strokeWidth="2.8"
                    strokeLinejoin="round"
                  />
                  <rect x="34.5" y="71" width="31" height="4.5" fill="#FFFDF6" stroke="#18192B" strokeWidth="1.2" />
                  <line x1="50" y1="62" x2="50" y2="88" stroke="#18192B" strokeWidth="2" />
                  <rect x="38" y="79" width="9" height="6" rx="1.5" fill={palette.dark} stroke="#18192B" strokeWidth="1.3" />
                  <rect x="53" y="79" width="9" height="6" rx="1.5" fill={palette.dark} stroke="#18192B" strokeWidth="1.3" />
                </g>
              ) : outfitVariant === 7 ? (
                /* Sherwani: Royal festive long coat with Nehru collar & diagonal gold buttons */
                <g>
                  <path
                    d="M34 62 L66 62 L71 100 L29 100 Z"
                    fill={palette.dark}
                    stroke="#18192B"
                    strokeWidth="2.8"
                    strokeLinejoin="round"
                  />
                  {/* Gold Nehru collar & diagonal placket */}
                  <rect x="42" y="59" width="16" height="5" rx="2" fill={palette.accent} stroke="#18192B" strokeWidth="1.8" />
                  <path d="M46 64 L54 75 L54 99" fill="none" stroke={palette.accent} strokeWidth="2.2" />
                  <circle cx="52" cy="72" r="1.8" fill="#FFFDF6" />
                  <circle cx="52" cy="79" r="1.8" fill="#FFFDF6" />
                  <circle cx="52" cy="86" r="1.8" fill="#FFFDF6" />
                  <circle cx="52" cy="93" r="1.8" fill="#FFFDF6" />
                  <path d="M56 70 L62 70 L60 74 L58 74 Z" fill={palette.accent} />
                </g>
              ) : (
                /* Shalwar Kameez (0), Waistcoat (1), Patu Shawl (2), Dhoti Kurta top (3) */
                <g>
                  <path
                    d={
                      outfitVariant === 3
                        ? 'M34 62 L66 62 L68 86 L32 86 Z'
                        : 'M34 62 L66 62 L70 96 L30 96 Z'
                    }
                    fill={palette.main}
                    stroke="#18192B"
                    strokeWidth="2.8"
                    strokeLinejoin="round"
                  />

                  {outfitVariant === 1 && (
                    <g>
                      <path d="M36 62 L49 62 L49 87 L33 87 Z" fill="#18192B" opacity="0.9" />
                      <path d="M51 62 L64 62 L67 87 L51 87 Z" fill="#18192B" opacity="0.9" />
                      <line x1="56" y1="69" x2="62" y2="69" stroke={palette.accent} strokeWidth="2.2" />
                    </g>
                  )}
                  {outfitVariant === 2 && (
                    <path
                      d="M34 62 L46 62 L68 94 L58 96 L32 72 Z"
                      fill={palette.dark}
                      stroke="#18192B"
                      strokeWidth="2"
                      strokeLinejoin="round"
                    />
                  )}

                  {/* Kurta Placket & Gold Buttons */}
                  <line x1="50" y1="62" x2="50" y2="78" stroke="#18192B" strokeWidth="1.8" />
                  <circle cx="50" cy="66" r="1.7" fill={palette.accent} />
                  <circle cx="50" cy="71" r="1.7" fill={palette.accent} />
                  <circle cx="50" cy="76" r="1.7" fill={palette.accent} />

                  {/* Gold Hem Embroidery */}
                  <line
                    x1="33"
                    y1={outfitVariant === 3 ? 82.5 : 91.5}
                    x2="67"
                    y2={outfitVariant === 3 ? 82.5 : 91.5}
                    stroke={palette.accent}
                    strokeWidth="2.5"
                    strokeDasharray="3 3"
                  />
                </g>
              )}

              {/* Left & Right Arms Rendered IN FRONT of Torso so hands stay on the front side */}
              <g
                className={leftArmAnim}
                style={animDelayMs ? { animationDelay: `${animDelayMs}ms` } : undefined}
              >
                {outfitVariant === 5 ? (
                  <>
                    <path
                      d="M35 66 C28 70, 25 80, 26 89"
                      fill="none"
                      stroke="#18192B"
                      strokeWidth="9.5"
                      strokeLinecap="round"
                    />
                    <path
                      d="M35 66 C28 70, 25 80, 26 89"
                      fill="none"
                      stroke="#E9B896"
                      strokeWidth="5.8"
                      strokeLinecap="round"
                    />
                    <path
                      d="M35 66 C30 68, 28 73, 27 76"
                      fill="none"
                      stroke={palette.main}
                      strokeWidth="6.4"
                      strokeLinecap="round"
                    />
                    <rect x="22" y="83" width="7" height="3" rx="1" fill="#FFFDF6" stroke="#18192B" strokeWidth="1.2" />
                    <circle cx="26" cy="91" r="4.5" fill="#E9B896" stroke="#18192B" strokeWidth="2" />
                  </>
                ) : (
                  <>
                    <path
                      d="M35 66 C26 70, 23 82, 26 90"
                      fill="none"
                      stroke="#18192B"
                      strokeWidth="10"
                      strokeLinecap="round"
                    />
                    <path
                      d="M35 66 C26 70, 23 82, 26 90"
                      fill="none"
                      stroke={torsoColor}
                      strokeWidth="6"
                      strokeLinecap="round"
                    />
                    <circle cx="26" cy="91" r="4.5" fill="#E9B896" stroke="#18192B" strokeWidth="2" />
                    <rect
                      x="22"
                      y="85"
                      width="7"
                      height="2.5"
                      rx="1"
                      fill={outfitVariant === 4 || outfitVariant === 6 ? '#FFFDF6' : palette.accent}
                    />
                  </>
                )}
              </g>

              <g
                className={rightArmAnim}
                style={
                  animDelayMs
                    ? { animationDelay: `${mood === 'attan' ? animDelayMs : animDelayMs + 140}ms` }
                    : undefined
                }
              >
                {outfitVariant === 5 ? (
                  <>
                    <path
                      d="M65 66 C72 70, 75 80, 74 89"
                      fill="none"
                      stroke="#18192B"
                      strokeWidth="9.5"
                      strokeLinecap="round"
                    />
                    <path
                      d="M65 66 C72 70, 75 80, 74 89"
                      fill="none"
                      stroke="#E9B896"
                      strokeWidth="5.8"
                      strokeLinecap="round"
                    />
                    <path
                      d="M65 66 C70 68, 72 73, 73 76"
                      fill="none"
                      stroke={palette.main}
                      strokeWidth="6.4"
                      strokeLinecap="round"
                    />
                    <rect x="71" y="83" width="7" height="3" rx="1" fill="#FFFDF6" stroke="#18192B" strokeWidth="1.2" />
                    <circle cx="74" cy="91" r="4.5" fill="#E9B896" stroke="#18192B" strokeWidth="2" />
                  </>
                ) : (
                  <>
                    <path
                      d="M65 66 C74 70, 77 82, 74 90"
                      fill="none"
                      stroke="#18192B"
                      strokeWidth="10"
                      strokeLinecap="round"
                    />
                    <path
                      d="M65 66 C74 70, 77 82, 74 90"
                      fill="none"
                      stroke={torsoColor}
                      strokeWidth="6"
                      strokeLinecap="round"
                    />
                    <circle cx="74" cy="91" r="4.5" fill="#E9B896" stroke="#18192B" strokeWidth="2" />
                    <rect
                      x="71"
                      y="85"
                      width="7"
                      height="2.5"
                      rx="1"
                      fill={outfitVariant === 4 || outfitVariant === 6 ? '#FFFDF6' : palette.accent}
                    />
                  </>
                )}
              </g>

              {/* Sturdy Neck Attached to Chin & Collar */}
              <rect
                x="43"
                y="46"
                width="14"
                height="18"
                rx="4"
                fill="#E9B896"
                stroke="#18192B"
                strokeWidth="2.4"
              />
              <path
                d="M44 59 Q50 62 56 59"
                fill="none"
                stroke="#18192B"
                strokeWidth="1.4"
                opacity="0.35"
              />

              {/* Oversized Bobblehead Group — bottom of chin rests right on neck (y=60) */}
              <g
                className={headAnimClass}
                style={animDelayMs ? { animationDelay: `${animDelayMs}ms` } : undefined}
              >
                {renderHeadVisual(0, 0)}

                {mood === 'crying' && renderCartoonTearFountains(32, -2, 68, -2, 112)}
              </g>
            </>
          )}
        </svg>
      </div>

      {/* Player Name Badge */}
      {showNameBadge && (
        <div
          className={`relative z-10 -mt-1 max-w-full truncate rounded-full border-2 border-[#18192B] font-bold text-white shadow-[0_3px_0_#18192B] ${dims.badge}`}
          style={{ backgroundColor: palette.main }}
          title={name}
        >
          {name}
        </div>
      )}
    </div>
  );
};
