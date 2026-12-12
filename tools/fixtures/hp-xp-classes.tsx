import { createRoot } from 'react-dom/client';
import ClassStatBars, { ClassFace } from '../../src/ui/ClassStatBars';
import '../../src/style.css';

const theme = {
  '--rl-bg': '#344d77',
  '--rl-panel': '#5d7fc8',
  '--rl-panel-soft': '#4a68a8',
  '--rl-card': '#eef5ff',
  '--rl-card-fg': '#14305f',
  '--rl-card-muted': '#4b628f',
  '--rl-border': '#1f3a6e',
  '--rl-text': '#ffffff',
  '--rl-muted': '#dce8ff',
  '--rl-head': '#8247ee',
  '--rl-head-fg': '#ffffff',
  '--rl-gold': '#f5b82e',
  '--rl-gold-fg': '#3a2600',
  '--rl-green': '#33c24d',
  '--rl-green-fg': '#08280f',
  '--lp-panel': '#fffaf1',
  '--lp-border-soft': '#e5e1d8',
  '--side-nav-clearance': '0px',
} as React.CSSProperties;

const classes = [
  ['guerreiro', 'Guerreiro'],
  ['mago', 'Mago'],
  ['arqueiro', 'Arqueiro'],
  ['druida', 'Druida'],
] as const;

function Fixture() {
  return (
    <main className="side-page classes-page" style={theme}>
      <div className="station-page-content side-page-content">
        <section className="lobby-profile-modal lobby-classes-page side-page-panel">
          <div className="lobby-profile-tabs classes-tabs" role="tablist" aria-label="Classes disponíveis">
            {classes.map(([id, label]) => (
              <button type="button" role="tab" aria-selected={id === 'guerreiro'} className={`profile-class-tab class-${id} ${id === 'guerreiro' ? 'active' : ''}`} key={id}>
                <ClassFace classId={id} size={36} />
                <strong>{label}</strong>
              </button>
            ))}
          </div>
          <div className="lobby-profile-content classes-content">
            <section className="profile-class-details class-guerreiro" aria-label="Comparação de atributos: Guerreiro">
              <ClassStatBars classId="guerreiro" preferences={['guerreiro', 'druida']} onPreferencesChange={() => {}} />
            </section>
          </div>
        </section>
      </div>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<Fixture />);
