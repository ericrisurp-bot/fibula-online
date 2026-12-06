import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { classifyDuoChatBatch, mergeDuoChatMessages } from '../game/duoChatLogic.js';
import { getDuoChatPanelGeometry } from '../game/duoChatViewport.js';
import { sendDuoChatMessage, watchDuoChatMessages, type DuoChatMessage } from '../game/duoChat';

type Props = {
  roomId: string;
  userId: string;
  peerId: string;
  peerName: string;
};

type Bubble = { side: 'self' | 'peer'; body: string };

function shortBubbleText(value: string) {
  return value.length > 40 ? value.slice(0, 39) + '…' : value;
}

export default function DuoChat({ roomId, userId, peerId, peerName }: Props) {
  const [messages, setMessages] = useState<DuoChatMessage[]>([]);
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [bubble, setBubble] = useState<Bubble | null>(null);
  const [panelGeometry, setPanelGeometry] = useState(() => getDuoChatPanelGeometry({
    layoutHeight: typeof document !== 'undefined' ? document.documentElement.clientHeight : 640,
  }));
  const layoutHeightRef = useRef(typeof document !== 'undefined' ? document.documentElement.clientHeight : 640);
  const viewportWidthRef = useRef(typeof window !== 'undefined' ? window.innerWidth : 0);
  const messagesRef = useRef<DuoChatMessage[]>([]);
  const openRef = useRef(open);
  const listRef = useRef<HTMLDivElement>(null);
  const atBottomRef = useRef(true);
  const bubbleTimerRef = useRef<number | null>(null);
  const focusScrollTimersRef = useRef<number[]>([]);

  openRef.current = open;

  const updateBubble = useCallback((side: 'self' | 'peer', body: string) => {
    if (openRef.current) return;
    setBubble({ side, body: shortBubbleText(body) });
    if (bubbleTimerRef.current !== null) window.clearTimeout(bubbleTimerRef.current);
    bubbleTimerRef.current = window.setTimeout(() => setBubble(null), 5000);
  }, []);

  const acceptBatch = useCallback((rows: DuoChatMessage[], initial: boolean) => {
    const allowed = rows.filter(message => message.senderId === userId || message.senderId === peerId);
    const batch = classifyDuoChatBatch(messagesRef.current, allowed, !initial);
    const merged = mergeDuoChatMessages(messagesRef.current, allowed);
    messagesRef.current = merged;
    setMessages(merged);
    for (const message of batch.notifications) {
      if (openRef.current) continue;
      updateBubble(message.senderId === userId ? 'self' : 'peer', message.body);
    }
    if (!openRef.current && batch.notifications.length) {
      setUnread(current => current + batch.notifications.filter(message => message.senderId === peerId).length);
    }
  }, [peerId, updateBubble, userId]);

  useEffect(() => {
    setMessages([]);
    messagesRef.current = [];
    setUnread(0);
    setDraft('');
    setError('');
    setBubble(null);
    setOpen(false);
    openRef.current = false;
    let active = true;
    const stopPolling = watchDuoChatMessages(
      roomId,
      (rows, initial) => {
        if (active) acceptBatch(rows, initial);
      },
      cause => {
        if (active) setError(cause?.message ?? '');
      },
    );
    return () => {
      active = false;
      stopPolling();
      if (bubbleTimerRef.current !== null) window.clearTimeout(bubbleTimerRef.current);
      for (const timer of focusScrollTimersRef.current) window.clearTimeout(timer);
      focusScrollTimersRef.current = [];
      messagesRef.current = [];
    };
  }, [roomId, userId, peerId, acceptBatch]);

  useEffect(() => {
    const updateForOrientation = () => {
      layoutHeightRef.current = document.documentElement.clientHeight;
      viewportWidthRef.current = window.innerWidth;
      setPanelGeometry(getDuoChatPanelGeometry({ layoutHeight: layoutHeightRef.current }));
    };
    const updateForWidthChange = () => {
      if (window.innerWidth === viewportWidthRef.current) return;
      updateForOrientation();
    };
    window.addEventListener('orientationchange', updateForOrientation);
    window.addEventListener('resize', updateForWidthChange);
    return () => {
      window.removeEventListener('orientationchange', updateForOrientation);
      window.removeEventListener('resize', updateForWidthChange);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !listRef.current || !atBottomRef.current) return;
    listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, open, panelGeometry.maxHeight]);

  const openPanel = () => {
    layoutHeightRef.current = document.documentElement.clientHeight;
    viewportWidthRef.current = window.innerWidth;
    setPanelGeometry(getDuoChatPanelGeometry({ layoutHeight: layoutHeightRef.current }));
    setOpen(true);
    openRef.current = true;
    setUnread(0);
    setBubble(null);
    atBottomRef.current = true;
  };
  const closePanel = () => {
    setOpen(false);
    openRef.current = false;
    for (const timer of focusScrollTimersRef.current) window.clearTimeout(timer);
    focusScrollTimersRef.current = [];
  };

  const handleInputFocus = () => {
    atBottomRef.current = true;
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
    for (const timer of focusScrollTimersRef.current) window.clearTimeout(timer);
    focusScrollTimersRef.current = [
      window.setTimeout(() => window.scrollTo(0, 0), 50),
      window.setTimeout(() => window.scrollTo(0, 0), 300),
    ];
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setError('');
    try {
      const message = await sendDuoChatMessage(roomId, body);
      if (message.senderId === userId || message.senderId === peerId) {
        const merged = mergeDuoChatMessages(messagesRef.current, [message]);
        messagesRef.current = merged;
        setMessages(merged);
      }
      setDraft('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível enviar a mensagem.');
    } finally {
      setSending(false);
    }
  };

  const panelStyle: CSSProperties = {
    top: 'max(12px, env(safe-area-inset-top))',
    height: panelGeometry.maxHeight,
    maxHeight: panelGeometry.maxHeight,
  };

  const getBubbleStyle = (side: 'self' | 'peer'): CSSProperties => {
    const screen = document.querySelector<HTMLElement>('.lobby-screen:not(.is-page-backdrop)');
    if (!screen) return { display: 'none' };
    if (side === 'peer') {
      const x = Number.parseFloat(screen.style.getPropertyValue('--duo-peer-x')) || window.innerWidth * 0.68;
      const feet = Number.parseFloat(screen.style.getPropertyValue('--duo-peer-feet-y')) || window.innerHeight * 0.65;
      return { left: x, top: Math.max(8, feet - 150) };
    }
    const canvas = screen.querySelector<HTMLElement>('.lobby-character-wrap > .lobby-character-canvas');
    if (!canvas) return { display: 'none' };
    const rect = canvas.getBoundingClientRect();
    return { left: rect.left + rect.width / 2, top: Math.max(8, rect.top + rect.height * 0.82 - 150) };
  };

  return <div className="duo-chat-layer">
    <button type="button" className="lobby-duo-chat-trigger" aria-label="Abrir chat do Duo" title="Chat do Duo" aria-expanded={open} onClick={openPanel}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-5 4v-4.2a2.5 2.5 0 0 1-1-2V5.5Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/><path d="M8 8h8M8 12h5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/></svg>
      <span>CHAT</span>
      {unread > 0 && !open && <b className="duo-chat-unread" aria-label={unread + ' mensagens não lidas'}>{unread > 99 ? '99+' : unread}</b>}
    </button>

    {!open && bubble && <div className="duo-chat-bubble" style={getBubbleStyle(bubble.side)} aria-live="polite">{bubble.body}</div>}

    {open && <section className="duo-chat-panel" style={panelStyle} role="dialog" aria-modal="false" aria-label={'Chat com ' + peerName}>
      <header className="duo-chat-header">
        <div><span>LOBBY DUO</span><strong>Chat com {peerName}</strong></div>
        <button type="button" aria-label="Fechar chat" onClick={closePanel}>×</button>
      </header>
      <div className="duo-chat-history" ref={listRef} onScroll={event => {
        const element = event.currentTarget;
        atBottomRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 36;
      }}>
        {messages.length === 0 && <p className="duo-chat-empty">Converse com seu parceiro enquanto aguardam a partida.</p>}
        {messages.map(message => {
          const own = message.senderId === userId;
          return <article className={own ? 'duo-chat-message own' : 'duo-chat-message'} key={message.id}>
            <strong>{own ? 'Você' : displayNameForPeer(peerName)}</strong>
            <p>{message.body}</p>
            <time>{new Date(message.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</time>
          </article>;
        })}
      </div>
      {error && <p className="duo-chat-error" role="status">{error}</p>}
      <form className="duo-chat-compose" onSubmit={event => void submit(event)}>
        <div className="duo-chat-input-wrap">
          <input value={draft} onFocus={handleInputFocus} onChange={event => setDraft(event.currentTarget.value.slice(0, 120))} maxLength={120} placeholder="Digite uma mensagem…" aria-label="Mensagem" />
          <small>{draft.length}/120</small>
        </div>
        <button type="submit" disabled={!draft.trim() || sending}>{sending ? '…' : 'Enviar'}</button>
      </form>
    </section>}
  </div>;
}

function displayNameForPeer(name: string) {
  return name || 'Amigo';
}
