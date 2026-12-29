import type { AvatarId } from '../shared/types';

export interface AvatarOption {
  id: AvatarId;
  label: string;
  imageUrl?: string;
  bgClass: string;
  accentHex: string;
  symbol: string;
}

export const AVATAR_OPTIONS: AvatarOption[] = [];

export const HERO_STAGE_IMAGE = '/src/assets/images/hero_vinyl_stage_1798528110099.jpg';

export function getAvatarOption(id: string): AvatarOption {
  if (id && (id.startsWith('data:') || id.startsWith('http://') || id.startsWith('https://') || id.startsWith('/'))) {
    return {
      id: id as AvatarId,
      label: 'Custom Avatar',
      imageUrl: id,
      bgClass: 'bg-[#121622]',
      accentHex: '#A3E635',
      symbol: 'U',
    };
  }
  return {
    id: (id || 'player') as AvatarId,
    label: 'Player',
    bgClass: 'bg-[#121622]',
    accentHex: '#A3E635',
    symbol: 'P',
  };
}
