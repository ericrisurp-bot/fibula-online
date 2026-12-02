import { useEffect } from 'react';
import { createPortal } from 'react-dom';

export type DuoNoticeAction = {
  label: string;
  onClick: () => void;
  variant?: 'primary' | 'secondary';
};

export type DuoNoticeItem = {
  id: string;
  message: string;
  actions?: DuoNoticeAction[];
};

type Props = {
  notices: DuoNoticeItem[];
  onDismiss: (id: string) => void;
};

export default function DuoNoticeCenter({ notices, onDismiss }: Props) {
  const current = notices[0] ?? null;

  useEffect(() => {
    if (!current || current.actions?.length) return;
    const timeout = window.setTimeout(() => onDismiss(current.id), 6000);
    return () => window.clearTimeout(timeout);
  }, [current?.id]);

  if (!current || typeof document === 'undefined') return null;
  const actionable = Boolean(current.actions?.length);

  return createPortal(
    <div className="duo-notice-backdrop" role="presentation"
      onClick={() => { if (!actionable) onDismiss(current.id); }}>
      <section className="duo-notice-dialog" role="dialog" aria-modal="true"
        aria-live="polite" aria-label="Notificação do Duo"
        onClick={event => event.stopPropagation()}>
        <p>{current.message}</p>
        <div className="duo-notice-actions">
          {actionable
            ? current.actions!.map((action, index) => (
              <button key={`${current.id}-${index}`} type="button"
                className={action.variant === 'secondary' ? 'secondary' : ''}
                onClick={() => { action.onClick(); onDismiss(current.id); }}>
                {action.label}
              </button>
            ))
            : <button type="button" onClick={() => onDismiss(current.id)}>OK</button>}
        </div>
      </section>
    </div>,
    document.body,
  );
}
