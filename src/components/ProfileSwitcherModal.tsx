import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { CLASSES, type ClassId } from '../game/config';
import {
  getProfileSlotActions,
  isValidClassPair,
  profileClassesSummary,
  profileLabel,
  transitionProfileDeleteConfirmation,
  type ProfileDeleteConfirmationState,
  type ProfileSlot,
  type ProfileSlotId,
} from '../game/profiles';
import { ClassFace } from '../ui/ClassStatBars';

type Props = {
  open: boolean;
  onClose: () => void;
  slots: ProfileSlot[];
  busy: boolean;
  blockedReason: string | null;
  onSelect: (slot: ProfileSlotId) => void;
  onCreate: (slot: ProfileSlotId, primary: ClassId, secondary: ClassId) => void;
  onDelete: (slot: ProfileSlotId) => void;
  errorMessage: string;
};

const CLASS_IDS: ClassId[] = ['guerreiro', 'mago', 'arqueiro', 'druida'];

export default function ProfileSwitcherModal({
  open, onClose, slots, busy, blockedReason, onSelect, onCreate, onDelete, errorMessage,
}: Props) {
  const dialogRef = useRef<HTMLElement>(null);
  const [creatingSlot, setCreatingSlot] = useState<ProfileSlotId | null>(null);
  const [primary, setPrimary] = useState<ClassId | null>(null);
  const [secondary, setSecondary] = useState<ClassId | null>(null);
  const [deleteConfirmation, setDeleteConfirmation] = useState<ProfileDeleteConfirmationState>({ step: 'idle' });
  const busyRef = useRef(busy);
  const onCloseRef = useRef(onClose);
  busyRef.current = busy;
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) {
      setCreatingSlot(null);
      setPrimary(null);
      setSecondary(null);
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
      if (event.key === 'Escape' && !busyRef.current) {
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

  const startCreate = (slot: ProfileSlotId) => {
    setCreatingSlot(slot);
    setPrimary(null);
    setSecondary(null);
    setDeleteConfirmation({ step: 'idle' });
  };
  const chooseClass = (classId: ClassId, role: 'primary' | 'secondary') => {
    if (role === 'primary') {
      setPrimary(current => current === classId ? null : classId);
      if (secondary === classId) setSecondary(null);
    } else {
      setSecondary(current => current === classId ? null : classId);
      if (primary === classId) setPrimary(null);
    }
  };
  const confirmDelete = (slot: ProfileSlotId) => {
    const next = transitionProfileDeleteConfirmation(deleteConfirmation, 'confirm');
    if (deleteConfirmation.step !== 'confirm' || deleteConfirmation.slot !== slot) return;
    setDeleteConfirmation(next);
    onDelete(slot);
  };
  const handleDialogKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Enter' && (event.target as HTMLElement).tagName === 'BUTTON') event.stopPropagation();
  };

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
          <div><span>CONTA DO JOGADOR</span><h2 id="profile-switcher-title">Trocar perfil</h2></div>
          <button type="button" className="profile-switcher-close" data-profile-initial-focus aria-label="Fechar troca de perfil" disabled={busy} onClick={onClose}>×</button>
        </header>

        {blockedReason && <p className="profile-switcher-blocked" role="status">{blockedReason}</p>}
        {errorMessage && <p className="profile-switcher-error" role="alert">{errorMessage}</p>}

        {slots.length !== 3 ? (
          <div className="profile-switcher-loading" role="status">{busy ? 'Carregando perfis…' : 'Não foi possível carregar os perfis.'}</div>
        ) : (
          <div className="profile-switcher-slots">
            {slots.map(slot => {
              const actions = getProfileSlotActions(slot.slot, slots, busy, blockedReason);
              const confirmingDelete = deleteConfirmation.step === 'confirm' && deleteConfirmation.slot === slot.slot;
              const isCreating = creatingSlot === slot.slot;
              return <article className={`profile-switcher-card${slot.active ? ' is-active' : ''}`} key={slot.slot}>
                <div className="profile-switcher-card-heading">
                  <h3>{profileLabel(slot.slot)}</h3>
                  {slot.active && <span className="profile-switcher-active">Ativo</span>}
                </div>
                {slot.exists ? (
                  <>
                    <p className="profile-switcher-classes">{profileClassesSummary(slot.primary, slot.secondary)}</p>
                    <div className="profile-switcher-stats">
                      <div><span>NÍVEL</span><strong>{slot.level.toLocaleString('pt-BR')}</strong></div>
                      <div><span>PD RECORDE</span><strong>{slot.highestPd.toLocaleString('pt-BR')}</strong></div>
                      <div><span>SOBREVIVÊNCIA</span><strong>{slot.highestSurvivalLevel.toLocaleString('pt-BR')}</strong></div>
                    </div>
                    {!slot.active && !confirmingDelete && <div className="profile-switcher-actions">
                      <button type="button" disabled={!actions.canSelect || busy} onClick={() => onSelect(slot.slot)}>Selecionar</button>
                      <button type="button" className="danger" disabled={!actions.canDelete || busy} onClick={() => setDeleteConfirmation(transitionProfileDeleteConfirmation(deleteConfirmation, 'request', slot.slot))}>Excluir</button>
                    </div>}
                    {!slot.active && actions.disabledReason && <p className="profile-switcher-hint">{actions.disabledReason}</p>}
                    {confirmingDelete && <div className="profile-switcher-confirm">
                      <strong>Excluir {profileLabel(slot.slot)}?</strong>
                      <p>Excluir apaga proficiências, nível e classes deste perfil. Baú e arsenal não são afetados.</p>
                      <div className="profile-switcher-actions">
                        <button type="button" disabled={busy} onClick={() => setDeleteConfirmation(transitionProfileDeleteConfirmation(deleteConfirmation, 'cancel'))}>Cancelar</button>
                        <button type="button" className="danger" disabled={busy || !!blockedReason} onClick={() => confirmDelete(slot.slot)}>Confirmar exclusão</button>
                      </div>
                    </div>}
                  </>
                ) : (
                  <>
                    <p className="profile-switcher-empty">Espaço disponível para um novo personagem.</p>
                    {!isCreating ? (
                      <button type="button" className="profile-switcher-create" data-profile-initial-focus={slot.slot === 1 ? true : undefined} disabled={!actions.canCreate || busy} onClick={() => startCreate(slot.slot)}>Criar perfil</button>
                    ) : (
                      <div className="profile-switcher-create-form">
                        <p>Escolha uma classe principal e uma secundária.</p>
                        <div className="profile-switcher-class-options">
                          {CLASS_IDS.map(classId => <div className={`profile-switcher-class-option class-${classId}`} key={classId}>
                            <ClassFace classId={classId} size={40} />
                            <strong>{CLASSES[classId].label}</strong>
                            <div>
                              <button type="button" className={`class-preference-star primary${primary === classId ? ' is-active' : ''}`} aria-label={`Definir ${CLASSES[classId].label} como principal`} aria-pressed={primary === classId} disabled={busy} onClick={() => chooseClass(classId, 'primary')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.8 2.8 5.7 6.3.9-4.55 4.43 1.08 6.27L12 17.14l-5.63 2.96 1.08-6.27L2.9 9.4l6.3-.9L12 2.8Z" /></svg></button>
                              <span>Principal</span>
                              <button type="button" className={`class-preference-star secondary${secondary === classId ? ' is-active' : ''}`} aria-label={`Definir ${CLASSES[classId].label} como secundária`} aria-pressed={secondary === classId} disabled={busy} onClick={() => chooseClass(classId, 'secondary')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.8 2.8 5.7 6.3.9-4.55 4.43 1.08 6.27L12 17.14l-5.63 2.96 1.08-6.27L2.9 9.4l6.3-.9L12 2.8Z" /></svg></button>
                              <span>Secundária</span>
                            </div>
                          </div>)}
                        </div>
                        <p className="profile-switcher-selection">{primary ? `Principal: ${CLASSES[primary].label}` : 'Principal: —'} · {secondary ? `Secundária: ${CLASSES[secondary].label}` : 'Secundária: —'}</p>
                        {!isValidClassPair(primary, secondary) && <p className="profile-switcher-hint">Selecione duas classes diferentes.</p>}
                        <div className="profile-switcher-actions">
                          <button type="button" disabled={busy} onClick={() => setCreatingSlot(null)}>Cancelar</button>
                          <button type="button" disabled={busy || !!blockedReason || !isValidClassPair(primary, secondary)} onClick={() => { if (primary && secondary && isValidClassPair(primary, secondary)) onCreate(slot.slot, primary, secondary); }}>Confirmar</button>
                        </div>
                      </div>
                    )}
                    {actions.disabledReason && <p className="profile-switcher-hint">{actions.disabledReason}</p>}
                  </>
                )}
              </article>;
            })}
          </div>
        )}
        <footer className="profile-switcher-footer"><span>Os dados dos outros perfis não são carregados nesta etapa.</span><button type="button" disabled={busy} onClick={onClose}>Fechar</button></footer>
      </section>
    </div>,
    document.body,
  );
}
