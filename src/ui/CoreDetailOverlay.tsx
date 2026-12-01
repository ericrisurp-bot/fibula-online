import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

type CoreDetailOverlayProps = {
  open: boolean;
  onClose: () => void;
  children: import('react').ReactNode;
};

export default function CoreDetailOverlay({ open, onClose, children }: CoreDetailOverlayProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const dialog = closeButtonRef.current?.closest('[role="dialog"]');
      if (!(dialog instanceof HTMLElement)) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )).filter(element => element.offsetParent !== null);
      if (focusable.length === 0) {
        event.preventDefault();
        closeButtonRef.current?.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
  }, [open]);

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
        <button ref={closeButtonRef} type="button" className="core-detail-overlay-close" aria-label="Fechar detalhes do núcleo" onClick={onClose}>×</button>
        {children}
      </section>
    </div>,
    document.body,
  );
}
