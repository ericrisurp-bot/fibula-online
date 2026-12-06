import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  buildProfileTiles,
  transitionProfileDeleteConfirmation,
  type ProfileDeleteConfirmationState,
  type ProfileSlot,
  type ProfileSlotId,
} from '../game/profiles';
import type { ClassId } from '../game/config';
import ProfileClassAvatar from '../ui/ProfileClassAvatar';

type Props = {
  open: boolean;
  onClose: () => void;
  slots: ProfileSlot[];
  busy: boolean;
  blockedReason: string | null;
  onSelect: (slot: ProfileSlotId) => void;
  onRequestCreate: (slot: ProfileSlotId) => void;
  onDelete: (slot: ProfileSlotId) => void;
  errorMessage: string;
};

const CLASS_LABELS: Record<ClassId, string> = {
  guerreiro: 'Guerreiro',
  mago: 'Mago',
  arqueiro: 'Arqueiro',
  druida: 'Druida',
};

export default function ProfileSwitcherModal({
  open, onClose, slots, busy, blockedReason, onSelect, onRequestCreate, onDelete, errorMessage,
}: Props) {
  const dialogRef = useRef<HTMLElement>(null);
  const [deleteConfirmation, setDeleteConfirmation] = useState<ProfileDeleteConfirmationState>({ step: 'idle' });
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) {
      setDeleteConfirmation({ step: 'idle' });
      return;
    }
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusInitial = () => {
      const initial = dialogRef.current?.querySelector<HTMLElement>('[data-profile-initial-focus]');
      if (initial && !('disabled' in initial && initial.disabled)) initial.focus();
      else dialogRef.current?.focus();
    };
    const frame = window.requestAnimationFrame(focusInitial);
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )).filter(element => element.getAttribute('aria-hidden') !== 'true');
      if (!focusable.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('keydown', handleKeyDown);
      previousFocus?.focus();
    };
  }, [open]);

  if (!open) return null;

  const confirmDelete = (slot: ProfileSlotId) => {
    if (deleteConfirmation.step !== 'confirm' || deleteConfirmation.slot !== slot) return;
    setDeleteConfirmation(transitionProfileDeleteConfirmation(deleteConfirmation, 'confirm'));
    onDelete(slot);
  };
  const handleDialogKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Enter' && (event.target as HTMLElement).tagName === 'BUTTON') event.stopPropagation();
  };
  const tiles = buildProfileTiles(slots);

  return createPortal(
    <div className="profile-switcher-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <section
        ref={dialogRef}
        className="profile-switcher-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-switcher-title"
        tabIndex={-1}
        onKeyDown={handleDialogKeyDown}
      >
        <header className="profile-switcher-header">
          <h2 id="profile-switcher-title">Trocar perfil</h2>
          <button type="button" className="profile-switcher-close" data-profile-initial-focus aria-label="Fechar troca de perfil" onClick={onClose}>×</button>
        </header>

        {blockedReason && <p className="profile-switcher-blocked" role="status">{blockedReason}</p>}
        {errorMessage && <p className="profile-switcher-error" role="alert">{errorMessage}</p>}

        {slots.length !== 3 ? (
          <div className="profile-switcher-loading" role="status">Carregando perfis…</div>
        ) : (
          <>
            <div className="profile-switcher-slots">
              {tiles.map(tile => {
                if (tile.kind === 'create') {
                  return <div className="profile-switcher-tile" key={`create-${tile.slot}`}>
                    <button
                      type="button"
                      className="profile-switcher-avatar player-profile-avatar is-create"
                      aria-label="Novo perfil"
                      disabled={busy || !!blockedReason}
                      onClick={() => onRequestCreate(tile.slot)}
                    >
                      <span aria-hidden="true">+</span>
                    </button>
                    <span className="profile-switcher-tile-caption">NOVO</span>
                  </div>;
                }
                const className = tile.primary ? CLASS_LABELS[tile.primary] : 'Classe não definida';
                const confirmingDelete = deleteConfirmation.step === 'confirm' && deleteConfirmation.slot === tile.slot;
                return <div className="profile-switcher-tile" key={`profile-${tile.slot}`}>
                  <button
                    type="button"
                    className={`profile-switcher-avatar player-profile-avatar${tile.active ? ' is-active' : ''}`}
                    aria-label={`Perfil ${tile.slot}, ${className}, PD ${tile.highestPd.toLocaleString('pt-BR')}.${tile.active ? ' Ativo' : ' Selecionar'}`}
                    aria-current={tile.active ? 'true' : undefined}
                    disabled={busy || !!blockedReason}
                    onClick={() => tile.active ? onClose() : onSelect(tile.slot)}
                  >
                    {tile.primary && <ProfileClassAvatar classId={tile.primary} />}
                  </button>
                  <span className="profile-switcher-tile-pd">PD: {tile.highestPd.toLocaleString('pt-BR')}</span>
                  {!tile.active && <button
                    type="button"
                    className="profile-switcher-delete"
                    disabled={busy || !!blockedReason}
                    onClick={() => setDeleteConfirmation(transitionProfileDeleteConfirmation(deleteConfirmation, 'request', tile.slot))}
                  >Excluir</button>}
                  {confirmingDelete && <span className="profile-switcher-delete-pending" aria-hidden="true" />}
                </div>;
              })}
            </div>
            {deleteConfirmation.step === 'confirm' && <div className="profile-switcher-confirm" role="group" aria-label={`Confirmar exclusão do Perfil ${deleteConfirmation.slot}`}>
              <p>Excluir o Perfil {deleteConfirmation.slot}? Apaga proficiências, nível e classes deste perfil. Baú e arsenal não são afetados.</p>
              <div className="profile-switcher-confirm-actions">
                <button type="button" className="danger" disabled={busy || !!blockedReason} onClick={() => confirmDelete(deleteConfirmation.slot)}>Excluir</button>
                <button type="button" disabled={busy} onClick={() => setDeleteConfirmation(transitionProfileDeleteConfirmation(deleteConfirmation, 'cancel'))}>Cancelar</button>
              </div>
            </div>}
          </>
        )}
      </section>
    </div>,
    document.body,
  );
}
