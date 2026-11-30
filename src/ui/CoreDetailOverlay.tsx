import { useEffect } from 'react';
import { createPortal } from 'react-dom';

type CoreDetailOverlayProps = {
  open: boolean;
  onClose: () => void;
  children: import('react').ReactNode;
};

export default function CoreDetailOverlay({ open, onClose, children }: CoreDetailOverlayProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div className="core-detail-overlay">
      <button
        type="button"
        className="core-detail-overlay-dismiss"
        aria-label="Fechar detalhes do núcleo"
        tabIndex={-1}
        onClick={onClose}
      />
      <section className="core-detail-overlay-card" role="dialog" aria-modal="true" aria-label="Detalhes do núcleo">
        <button type="button" className="core-detail-overlay-close" aria-label="Fechar detalhes do núcleo" onClick={onClose}>×</button>
        {children}
      </section>
    </div>,
    document.body,
  );
}
