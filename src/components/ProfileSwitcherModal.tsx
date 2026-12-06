import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  buildProfileTiles,
  getProfileModalActions,
  transitionProfileDeleteConfirmation,
  transitionProfileModalSelection,
  type ProfileDeleteConfirmationState,
  type ProfileModalSelectionState,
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

const EMPTY_SELECTION: ProfileModalSelectionState = {
  selectedSlot: null,
  confirmation: { step: 'idle' },
};

export default function ProfileSwitcherModal({
  open, onClose, slots, busy, blockedReason, onSelect, onRequestCreate, onDelete, errorMessage,
}: Props) {
  const dialogRef = useRef<HTMLElement>(null);
  const [selection, setSelection] = useState<ProfileModalSelectionState>(EMPTY_SELECTION);
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) {
      setSelection(EMPTY_SELECTION);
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
        if (selectionRef.current.confirmation.step === 'confirm') {
          setSelection(current => ({
            ...current,
            confirmation: transitionProfileDeleteConfirmation(current.confirmation, 'cancel'),
          }));
        } else {
          onCloseRef.current();
        }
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

  const tiles = buildProfileTiles(slots);
  const actions = getProfileModalActions(selection.selectedSlot, slots, busy, blockedReason);
  const selectedProfile = selection.selectedSlot === null
    ? null
    : slots.find(slot => slot.slot === selection.selectedSlot && slot.exists) ?? null;
  const visibleReason = blockedReason || (busy ? 'Aguarde a operação de perfil terminar para continuar.' : null);

  const selectProfile = (slot: ProfileSlotId) => {
    setSelection(current => transitionProfileModalSelection(current, 'select', slot));
  };
  const playSelected = () => {
    if (!selectedProfile || !actions.canPlay) return;
    if (actions.playClosesModal) onClose();
    else onSelect(selectedProfile.slot);
  };
  const requestDelete = () => {
    if (!selectedProfile || !actions.canDelete || !actions.showDelete) return;
    setSelection(current => ({
      ...current,
      confirmation: transitionProfileDeleteConfirmation(current.confirmation, 'request', selectedProfile.slot),
    }));
  };
  const confirmDelete = () => {
    if (
      !selectedProfile ||
      selection.confirmation.step !== 'confirm' ||
      selection.confirmation.slot !== selectedProfile.slot ||
      !actions.canDelete
    ) return;
    const slot = selection.confirmation.slot;
    setSelection(current => ({
      ...current,
      confirmation: transitionProfileDeleteConfirmation(current.confirmation, 'confirm'),
    }));
    onDelete(slot);
  };
  const cancelDelete = () => {
    setSelection(current => ({
      ...current,
      confirmation: transitionProfileDeleteConfirmation(current.confirmation, 'cancel'),
    }));
  };
  const handleDialogKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Enter' && (event.target as HTMLElement).tagName === 'BUTTON') event.stopPropagation();
  };

  return createPortal(
    <div className="profile-switcher-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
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

        {visibleReason && <p className="profile-switcher-blocked" role="status">{visibleReason}</p>}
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
                      onClick={() => {
                        setSelection(current => transitionProfileModalSelection(current, 'create'));
                        onRequestCreate(tile.slot);
                      }}
                    >
                      <span aria-hidden="true">+</span>
                    </button>
                    <span className="profile-switcher-tile-caption">NOVO</span>
                  </div>;
                }
                const className = tile.primary ? CLASS_LABELS[tile.primary] : 'Classe não definida';
                const selected = selection.selectedSlot === tile.slot;
                return <div className="profile-switcher-tile" key={`profile-${tile.slot}`}>
                  <button
                    type="button"
                    className={`profile-switcher-avatar player-profile-avatar${selected ? ' is-selected' : ''}${tile.active ? ' is-active' : ''}`}
                    aria-label={`Perfil ${tile.slot}, ${className}, PD ${tile.highestPd.toLocaleString('pt-BR')}. Selecionar`}
                    aria-pressed={selected}
                    aria-current={tile.active ? 'true' : undefined}
                    onClick={() => selectProfile(tile.slot)}
                  >
                    {tile.primary && <ProfileClassAvatar classId={tile.primary} />}
                    {tile.active && <span className="profile-switcher-active-badge">ATIVO</span>}
                  </button>
                  <span className="profile-switcher-tile-pd">PD: {tile.highestPd.toLocaleString('pt-BR')}</span>
                </div>;
              })}
            </div>

            {selectedProfile && (
              <div className="profile-switcher-actions" role="group" aria-label={`Ações do Perfil ${selectedProfile.slot}`}>
                {selection.confirmation.step === 'confirm' && selection.confirmation.slot === selectedProfile.slot ? (
                  <div className="profile-switcher-confirm">
                    <p>Excluir o Perfil {selectedProfile.slot}? Apaga proficiências, nível e classes deste perfil. Baú e arsenal não são afetados.</p>
                    <div className="profile-switcher-confirm-actions">
                      <button type="button" className="danger" disabled={!actions.canDelete} onClick={confirmDelete}>Confirmar exclusão</button>
                      <button type="button" className="secondary" onClick={cancelDelete}>Cancelar</button>
                    </div>
                  </div>
                ) : (
                  <div className="profile-switcher-action-buttons">
                    {actions.showPlay && <button type="button" className="play" data-profile-initial-focus disabled={!actions.canPlay} onClick={playSelected}>Jogar</button>}
                    {actions.showDelete && <button type="button" className="delete" disabled={!actions.canDelete} onClick={requestDelete}>Excluir</button>}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </section>
    </div>,
    document.body,
  );
}
