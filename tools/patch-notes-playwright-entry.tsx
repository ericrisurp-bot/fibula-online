import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import PatchNotesModal from '../src/ui/PatchNotesModal';
import { PATCH_NOTES, getPatchNotesUpTo } from '../src/data/patchNotes';
import '../src/style.css';

function PatchNotesHarness() {
  const [open, setOpen] = useState(true);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const note = PATCH_NOTES[0];
  if (!note) return <main>Sem nota de exemplo.</main>;
  return <>
    <main style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', background: '#222322' }}>
      <button ref={triggerRef} type="button" onClick={() => setOpen(true)}>Abrir Novidades</button>
    </main>
    {open && <PatchNotesModal
      note={note}
      previousNotes={getPatchNotesUpTo(note.version).filter(item => item.version !== note.version)}
      onClose={() => setOpen(false)}
      triggerRef={triggerRef}
    />}
  </>;
}

createRoot(document.getElementById('root')!).render(<PatchNotesHarness />);
