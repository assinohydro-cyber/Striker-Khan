import type { TeamId } from '../types/game';

export const TEAM_NAME_PRESETS = ['PTI', 'JUI-F', 'PML-N', 'PPP', 'ANP'] as const;

export const DEFAULT_TEAM_NAMES: { lal: string; neela: string } = {
  lal: 'JUI-F',
  neela: 'ANP',
};

export const CUSTOM_TEAM_NAME_VALUE = '__custom__';

export function isPresetTeamName(name: string): boolean {
  return (TEAM_NAME_PRESETS as readonly string[]).includes(name);
}

/** Upgrade untouched legacy 'Lal'/'Neela' draft defaults to the new defaults while preserving custom names. */
export function resolveDraftTeamName(raw: unknown, teamId: TeamId): string {
  const fallback = DEFAULT_TEAM_NAMES[teamId];
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  const stripped = raw.replace(/^team\s+/i, '').trim();
  if (!stripped) return fallback;
  if (teamId === 'lal' && stripped.toLowerCase() === 'lal') return fallback;
  if (teamId === 'neela' && stripped.toLowerCase() === 'neela') return fallback;
  return stripped;
}
