import { useState } from 'react';
import { Film, ImageIcon, MapPin, Package, User } from 'lucide-react';

interface MediaThumbProps {
  src?: string;
  alt: string;
  kind?: 'character' | 'location' | 'prop' | 'shot' | 'video';
  className?: string;
  imgClassName?: string;
  label?: string;
}

export function MediaThumb({
  src,
  alt,
  kind = 'shot',
  className = '',
  imgClassName = '',
  label,
}: MediaThumbProps) {
  const [failed, setFailed] = useState(false);

  const Icon =
    kind === 'character'
      ? User
      : kind === 'location'
        ? MapPin
        : kind === 'prop'
          ? Package
          : kind === 'video'
            ? Film
            : ImageIcon;

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-slate-100 via-slate-50 to-slate-200/70 text-slate-500 dark:from-[#171B24] dark:via-[#12161D] dark:to-[#0D1015] ${className}`}
      >
        <Icon className="h-6 w-6 stroke-[1.5] text-slate-500" />
        <span className="max-w-[85%] truncate text-xs text-slate-500">
          {label || alt || '尚未綁定影像'}
        </span>
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-slate-100 dark:bg-[#0D1015] ${className}`}>
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`h-full w-full object-cover ${imgClassName}`}
      />
    </div>
  );
}
