import { useEffect, type ReactNode } from 'react';

type CoreDetailOverlayProps = {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
};

export default function CoreDetailOverlay({ open, onClose, children }: CoreDetailOverlayProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;
  return <div className="core-detail-overlay" onClick={onClose}>
    <div className="core-detail-overlay-card" onClick={event => event.stopPropagation()}>
      <button type="button" className="core-detail-overlay-close" aria-label="Fechar detalhes do núcleo" onClick={onClose}>×</button>
      {children}
    </div>
  </div>;
}
