import { useEffect, useState } from 'react';
import { EditorCanvas } from './components/Canvas/EditorCanvas';
import { Header } from './components/Header';
import { ExportModal } from './components/Panels/ExportModal';
import { Inspector } from './components/Panels/Inspector';
import { ToolBar } from './components/Panels/ToolBar';
import { useEditorStore } from './store/useEditorStore';

function handleShortcut(event: KeyboardEvent) {
  const store = useEditorStore.getState();
  const key = event.key.toLowerCase();
  if (event.ctrlKey || event.metaKey) {
    if (key !== 'z') return;
    event.preventDefault();
    if (event.shiftKey) store.redo();
    else store.undo();
    return;
  }
  if (key === 'escape') store.cancelDrawing();
  else if (key === '1') store.setNibType('M');
  else if (key === '2') store.setNibType('CM');
}

export function App() {
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (exporting) return; // ダイアログ表示中はエディタを操作させない
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [exporting]);

  return (
    <div className="flex h-dvh flex-col bg-stone-100 text-stone-800">
      <Header onExport={() => setExporting(true)} />
      <div className="flex min-h-0 flex-1">
        <ToolBar />
        <main className="min-w-0 flex-1 p-4">
          <EditorCanvas />
        </main>
        <Inspector />
      </div>
      {exporting && <ExportModal onClose={() => setExporting(false)} />}
    </div>
  );
}
