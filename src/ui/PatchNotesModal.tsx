import { useEffect, useRef, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { PatchNote } from '../data/patchNotes';

type Props = {
  note: PatchNote;
  previousNotes: PatchNote[];
  onClose: () => void;
  triggerRef?: RefObject<HTMLButtonElement | null>;
};

function formatDate(value: string): string {
  const date = new Date(value + 'T00:00:00');
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium' }).format(date);
}

export default function PatchNotesModal({ note, previousNotes, onClose, triggerRef }: Props) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const dialog = document.querySelector<HTMLElement>('.patch-notes-dialog');
    dialog?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], summary, [tabindex]:not([tabindex="-1"])',
      ));
      if (!focusable.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      triggerRef?.current?.focus();
    };
  }, [triggerRef]);

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="patch-notes-backdrop" role="presentation" onMouseDown={event => {
      if (event.target === event.currentTarget) onCloseRef.current();
    }}>
      <section className="patch-notes-dialog" role="dialog" aria-modal="true"
        aria-labelledby="patch-notes-title" tabIndex={-1}>
        <header className="patch-notes-header">
          <div className="patch-notes-heading">
            <span className="patch-notes-eyebrow">FÍBULA ONLINE</span>
            <h2 id="patch-notes-title">Notas de atualização da versão {note.version}</h2>
            <p>Acompanhe o que há de novo e o que mudou no Fíbula Online!</p>
            <time dateTime={note.date}>{formatDate(note.date)}</time>
          </div>
          <button type="button" className="patch-notes-close" onClick={onClose} aria-label="Fechar notas de atualização">×</button>
        </header>
        <div className="patch-notes-content">
          {note.sections.map((section, index) => (
            <section className="patch-notes-section" key={section.title + index}>
              <h3>{section.title}</h3>
              <ul>{section.items.map((item, itemIndex) => <li key={itemIndex}>{item}</li>)}</ul>
            </section>
          ))}
          <details className="patch-notes-previous">
            <summary>Versões anteriores</summary>
            <div className="patch-notes-previous-list">
              {previousNotes.length === 0
                ? <p className="patch-notes-empty">Ainda não há versões anteriores.</p>
                : previousNotes.map(previous => <article key={previous.version}>
                  <h3>Versão {previous.version} <time dateTime={previous.date}>{formatDate(previous.date)}</time></h3>
                  {previous.sections.map((section, index) => <section key={section.title + index}>
                    <h4>{section.title}</h4>
                    <ul>{section.items.map((item, itemIndex) => <li key={itemIndex}>{item}</li>)}</ul>
                  </section>)}
                </article>)}
            </div>
          </details>
        </div>
        <footer className="patch-notes-footer"><button type="button" className="patch-notes-primary" onClick={onClose}>Fechar</button></footer>
      </section>
    </div>,
    document.body,
  );
}
