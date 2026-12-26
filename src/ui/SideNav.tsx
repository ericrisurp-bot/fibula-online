export type SideNavId = 'classes' | 'status' | 'arsenal' | 'amigos' | 'bau';

type SideNavProps = {
  current: SideNavId | null;
  onLobby: () => void;
  onOpenPage: (id: SideNavId) => void;
};

const SIDE_NAV_ITEMS: { id: SideNavId; label: string }[] = [
  { id: 'status', label: 'Status' },
  { id: 'arsenal', label: 'Arsenal' },
  { id: 'amigos', label: 'Amigos' },
  { id: 'bau', label: 'Baú' },
];

export default function SideNav({ current, onLobby, onOpenPage }: SideNavProps) {
  return <nav
    className="side-nav"
    aria-label="Navegação das páginas"
    style={current === null ? {
      position: 'fixed',
      right: 'max(12px, env(safe-area-inset-right))',
      bottom: 'max(12px, env(safe-area-inset-bottom))',
      zIndex: 1200,
    } : undefined}
  >
    {current !== null && SIDE_NAV_ITEMS.map(({ id, label }) => {
      const isActive = id === current;
      return <button
        key={id}
        type="button"
        className={`side-nav-button${isActive ? ' is-active' : ' is-inactive'}`}
        aria-label={`Abrir página ${label}`}
        aria-current={isActive ? 'page' : undefined}
        onClick={() => { if (!isActive) onOpenPage(id); }}
      >{label}</button>;
    })}
    <button type="button" className={`side-nav-button side-nav-lobby${current === null ? ' is-inactive' : ''}`} aria-label="Voltar ao Lobby" onClick={onLobby}>Lobby</button>
  </nav>;
}
