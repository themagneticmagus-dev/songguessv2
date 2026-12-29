import { useState } from 'react';
import type { AvatarId } from '../shared/types';
import { getAvatarOption } from '../lib/avatars';

interface PlayerAvatarProps {
  avatarId: AvatarId;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  ringColor?: string;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<PlayerAvatarProps['size']>, string> = {
  xs: 'w-6 h-6 text-[10px]',
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-14 h-14 text-lg',
  xl: 'w-20 h-20 text-2xl',
};

export function PlayerAvatar({
  avatarId,
  name,
  size = 'md',
  ringColor,
  className = '',
}: PlayerAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const opt = getAvatarOption(avatarId);
  const initial = (name || opt.symbol).trim().charAt(0).toUpperCase() || opt.symbol;

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-full flex items-center justify-center font-display font-bold select-none ${SIZE_CLASSES[size]} ${opt.bgClass} ${className}`}
      style={{
        boxShadow: ringColor ? `0 0 0 2px ${ringColor}` : '0 0 0 1px rgba(248,250,252,0.12)',
        color: opt.accentHex,
      }}
      title={name}
    >
      {opt.imageUrl && !imgFailed ? (
        <img
          src={opt.imageUrl}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <span aria-hidden="true">{initial}</span>
      )}
    </div>
  );
}
