'use client';

import { useEffect, useState } from 'react';

export function StorageImage({ src, alt, variant = 'card', decorative = false }: { src: string | null; alt: string; variant?: 'card'|'detail'|'thumb'|'admin'|'cart'; decorative?: boolean }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (!src || failed) return <div className={`storage-image-fallback fallback-${variant}`} role={decorative ? undefined : 'img'} aria-label={decorative ? undefined : `${alt}, ilustración de catálogo`} aria-hidden={decorative}><span className="fallback-sun"/><span className="fallback-horizon"/><span className="fallback-wordmark">RAÍZ<br/>LLANERA</span></div>;
  return <img className={`storage-image storage-${variant}`} src={src} alt={decorative ? '' : alt} loading={variant==='detail'?'eager':'lazy'} onError={() => setFailed(true)} />;
}
