import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export type DuoNoticeAction = {
  label: string;
  onClick: () => void | Promise<void>;
  variant?: 'primary' | 'secondary';
};

export type DuoNotice = {
  id: string;
  message: string;
  kind: 'info' | 'action';
  actions?: DuoNoticeAction[];
  durationMs?: number;
};

type Props = {
  notices: DuoNotice[];
  onDismiss: (id: string) => void;
};

export default function DuoNoticeCenter({ notices, onDismiss }: Props) {
  const notice = notices[0] ?? null;
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    if (!notice || notice.kind !== 'info') return;
    const timeout = window.setTimeout(() => onDismissRef.current(notice.id), notice.durationMs ?? 6000);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  if (!notice || typeof document === 'undefined') return null;

  const dismissOnBackdrop = notice.kind === 'info';
  return createPortal(
    <div
      className="duo-notice-backdrop"
      role="presentation"
      onClick={() => { if (dismissOnBackdrop) onDismiss(notice.id); }}
    >
      <section
        className="duo-notice-dialog"
        role="dialog"
        aria-modal="true"
        aria-live={notice.kind === 'info' ? 'polite' : 'assertive'}
        aria-label="Notificação do Duo"
        onClick={event => event.stopPropagation()}
      >
        <p>{notice.message}</p>
        <div className="duo-notice-actions">
          {notice.kind === 'info'
            ? <button type="button" className="primary" onClick={() => onDismiss(notice.id)}>OK</button>
            : (notice.actions ?? []).map((action, index) => (
              <button
                type="button"
                key={notice.id + '-' + index}
                className={action.variant === 'secondary' ? 'secondary' : 'primary'}
                onClick={() => {
                  void action.onClick();
                  onDismiss(notice.id);
                }}
              >{action.label}</button>
            ))}
          {notice.kind === 'action' && !(notice.actions?.length)
            && <button type="button" className="secondary" onClick={() => onDismiss(notice.id)}>Fechar</button>}
        </div>
      </section>
    </div>,
    document.body,
  );
}
