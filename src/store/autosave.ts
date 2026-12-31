import { parseDocument, serializeDocument } from '../engine/documentIO';
import { useEditorStore } from './useEditorStore';

const KEY = 'dotnib:autosave';
/** 読み込めなかったデータの退避先 */
const BROKEN_KEY = `${KEY}:broken`;

/** 前回の内容を復元し、以降の変更を localStorage へ自動保存する */
export function startAutosave(): void {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved !== null) {
      try {
        useEditorStore.getState().loadDocument(parseDocument(saved));
      } catch (error) {
        console.warn('自動保存データを読み込めませんでした', error);
        localStorage.setItem(BROKEN_KEY, saved);
      }
    }
  } catch (error) {
    console.warn('自動保存を利用できません', error);
  }

  useEditorStore.subscribe((state, previous) => {
    if (state.doc === previous.doc) return;
    try {
      localStorage.setItem(KEY, serializeDocument(state.doc));
    } catch (error) {
      console.warn('自動保存に失敗しました', error);
    }
  });
}
