export type TeamId = 'lal' | 'neela';

export type OutfitVariant = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

export const OUTFIT_OPTIONS: Array<{ id: OutfitVariant; label: string }> = [
  { id: 0, label: 'Shalwar Kameez' },
  { id: 1, label: 'Waistcoat' },
  { id: 2, label: 'Patu Shawl' },
  { id: 3, label: 'Dhoti Kurta' },
  { id: 4, label: 'Pant Shirt' },
  { id: 5, label: 'Sports Wear' },
  { id: 6, label: 'Tracksuit' },
  { id: 7, label: 'Sherwani' },
];

export interface Player {
  id: string;
  name: string;
  /** Cropped, background-removed transparent PNG data URL */
  headImageDataUrl?: string;
  outfitVariant: OutfitVariant;
  createdAt: number;
}

export interface PlayerSnapshot {
  id: string;
  name: string;
  headImageDataUrl?: string;
  outfitVariant: OutfitVariant;
}

export interface BoardEntry {
  id: string;
  boardNumber: number;
  teamId: TeamId;
  points: number;
  timestamp: number;
}

export interface MatchRecord {
  id: string;
  dateIso: string;
  targetScore: number;
  totalBoards: number;
  winner: TeamId;
  lalTeamName?: string;
  neelaTeamName?: string;
  lalScore: number;
  neelaScore: number;
  lalPlayers: [PlayerSnapshot, PlayerSnapshot];
  neelaPlayers: [PlayerSnapshot, PlayerSnapshot];
  boards: BoardEntry[];
}

export interface DraftTeamSetup {
  lal: [string | null, string | null];
  neela: [string | null, string | null];
  teamNames: {
    lal: string;
    neela: string;
  };
  targetScore: number;
}

export type SoundCategory = 'mock_any' | 'cry' | 'win_music';

export interface CustomSoundMeta {
  id: string;
  name: string;
  category: SoundCategory;
  mimeType: string;
  createdAt: number;
  cloudId?: string;
  cloudUpdatedAtMs?: number;
  isCloudDefault?: boolean;
  userId?: string;
}

export interface CustomSoundRecord extends CustomSoundMeta {
  blob: Blob;
}

export interface SoundPrefs {
  muted: boolean;
  playBuiltInFallback: boolean;
  volume: number; // 0 to 1
}

export type PlayerMood = 'idle' | 'mocking' | 'crying' | 'attan' | 'taunt';

export type AttanDanceVariant = 'spin' | 'clap';

export type CryPose = 'default' | 'sitting_rub' | 'lying_wail';

export type IdleTrick = 'still' | 'nod' | 'tilt' | 'wobble' | 'look' | 'bounce' | 'sassy';

export type LookDirection = 'front' | 'left' | 'right' | 'up' | 'down' | 'nw' | 'ne' | 'sw' | 'se';

