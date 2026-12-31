import type { OutfitVariant, Player } from '../types/game';

export const DEFAULT_CHARACTER_ID_PREFIX = 'def_char_';

export const DEFAULT_CHARACTERS: Player[] = [
  {
    id: 'def_char_1',
    name: 'Character 1',
    headImageDataUrl: './default-characters/char_1.png',
    outfitVariant: 0 as OutfitVariant,
    createdAt: 1700000000001,
  },
  {
    id: 'def_char_2',
    name: 'Character 2',
    headImageDataUrl: './default-characters/char_2.png',
    outfitVariant: 1 as OutfitVariant,
    createdAt: 1700000000002,
  },
  {
    id: 'def_char_3',
    name: 'Character 3',
    headImageDataUrl: './default-characters/char_3.png',
    outfitVariant: 2 as OutfitVariant,
    createdAt: 1700000000003,
  },
  {
    id: 'def_char_4',
    name: 'Character 4',
    headImageDataUrl: './default-characters/char_4.png',
    outfitVariant: 3 as OutfitVariant,
    createdAt: 1700000000004,
  },
  {
    id: 'def_char_5',
    name: 'Character 5',
    headImageDataUrl: './default-characters/char_5.png',
    outfitVariant: 4 as OutfitVariant,
    createdAt: 1700000000005,
  },
  {
    id: 'def_char_6',
    name: 'Character 6',
    headImageDataUrl: './default-characters/char_6.png',
    outfitVariant: 5 as OutfitVariant,
    createdAt: 1700000000006,
  },
  {
    id: 'def_char_7',
    name: 'Character 7',
    headImageDataUrl: './default-characters/char_7.png',
    outfitVariant: 6 as OutfitVariant,
    createdAt: 1700000000007,
  },
];

export function isDefaultCharacterId(id: string): boolean {
  return id.startsWith(DEFAULT_CHARACTER_ID_PREFIX);
}

/** Ensures legacy root-relative default-character paths work on GitHub Pages subpaths. */
export function normalizeHeadImageUrl(url?: string): string | undefined {
  if (!url) return undefined;
  if (url.startsWith('/default-characters/')) {
    return `.${url}`;
  }
  return url;
}
