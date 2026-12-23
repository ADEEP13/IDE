// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { EditorManager } from './editor/EditorManager';
import { openProjectStore } from './storage/ProjectStore';
import { FileExplorer } from './ui/FileExplorer';
import { pickIndex } from './util/pickIndex';

const host = () => document.body.appendChild(document.createElement('div'));
const type = (ed: EditorManager, text: string) => {
  const view = (ed as unknown as { view: import('@codemirror/view').EditorView }).view;
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
};

describe('data loss', () => {
  it('keeps the latest text on a tab that is closed', () => {
    const ed = new EditorManager(host(), host());
    const tab = ed.open({ kind: 'local', path: 'a.py', projectId: 'p', content: 'old' });
    type(ed, 'new');
    let seen = '';
    ed.on('close', (t) => { seen = ed.getText(t); });
    ed.close(tab);
    expect(seen).toBe('new');
  });

  it('reopens a file with what is stored, not the listed copy', async () => {
    const store = await openProjectStore();
    const ed = new EditorManager(host(), host());
    const explorer = new FileExplorer(host(), store, ed);
    await explorer.init();
    const tab = ed.active!;
    const listed = (await store.listFiles(tab.projectId!))[0];
    const stale = { ...listed };
    ed.close(tab);
    await store.saveFile(stale.projectId, stale.path, 'saved later');
    await explorer.openLocal(stale);
    expect(ed.getText()).toBe('saved later');
  });

  it('does not treat the "Choose device" placeholder as the first port', () => {
    expect(pickIndex('', 2)).toBeNull();
    expect(pickIndex('1', 2)).toBe(1);
  });
});
