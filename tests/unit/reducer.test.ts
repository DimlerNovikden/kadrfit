import { describe, expect, it } from 'vitest';
import { appReducer, initialState, type AppState } from '../../src/renderer/state/appReducer';
import { DEFAULT_SETTINGS } from '../../src/renderer/lib/resize';
import type { DetectedFormat, ResizeResult, SourceFile } from '../../src/renderer/lib/types';

const format: DetectedFormat = {
  kind: 'png', inputMime: 'image/png', outputMime: 'image/png', outputExt: 'png',
  label: 'PNG', lossy: false,
};

function src(id: string, name: string, width: number, height: number): SourceFile {
  return {
    id, name, file: new File([new Uint8Array([1, 2, 3])], name, { type: 'image/png' }),
    format, size: 3, width, height, previewUrl: `blob:${id}`, status: 'ready',
  };
}

function withFiles(...files: SourceFile[]): AppState {
  return { ...initialState, settings: { ...DEFAULT_SETTINGS }, files };
}

describe('appReducer: настройки и пропорции', () => {
  it('по умолчанию режим «Проценты» 50% и качество 92', () => {
    expect(initialState.settings.mode).toBe('percent');
    expect(initialState.settings.percent).toBe(50);
    expect(initialState.settings.quality).toBe(92);
    expect(initialState.settings.lockAspect).toBe(true);
  });

  it('при добавлении первого файла пересчитывает высоту под его пропорции', () => {
    const s = appReducer(
      { ...initialState, settings: { ...DEFAULT_SETTINGS, mode: 'pixels', width: 800, height: 1 } },
      { type: 'ADD_FILES', files: [src('1', 'a.png', 1600, 1200)] }
    );
    expect(s.settings.height).toBe(600);
    expect(s.files).toHaveLength(1);
  });

  it('SET_WIDTH пересчитывает высоту по первому файлу', () => {
    const base = withFiles(src('1', 'a.png', 1600, 1200));
    const s = appReducer(base, { type: 'SET_WIDTH', value: 1000 });
    expect(s.settings.mode).toBe('pixels');
    expect(s.settings.width).toBe(1000);
    expect(s.settings.height).toBe(750);
    expect(s.settings.lastEdited).toBe('width');
    expect(s.settings.presetId).toBeNull();
  });

  it('SET_HEIGHT пересчитывает ширину по первому файлу', () => {
    const base = withFiles(src('1', 'a.png', 1600, 1200));
    const s = appReducer(base, { type: 'SET_HEIGHT', value: 300 });
    expect(s.settings.height).toBe(300);
    expect(s.settings.width).toBe(400);
    expect(s.settings.lastEdited).toBe('height');
  });

  it('выключенные пропорции не пересчитывают вторую сторону', () => {
    const base = withFiles(src('1', 'a.png', 1600, 1200));
    const unlocked = appReducer(base, { type: 'SET_LOCK', value: false });
    const s = appReducer(unlocked, { type: 'SET_WIDTH', value: 1000 });
    expect(s.settings.height).toBe(unlocked.settings.height);
  });

  it('включение пропорций выравнивает вторую сторону', () => {
    const base: AppState = {
      ...withFiles(src('1', 'a.png', 1600, 1200)),
      settings: {
        ...DEFAULT_SETTINGS, mode: 'pixels', width: 1000, height: 999,
        lockAspect: false, lastEdited: 'width',
      },
    };
    const s = appReducer(base, { type: 'SET_LOCK', value: true });
    expect(s.settings.height).toBe(750);
  });

  it('SET_PERCENT включает режим процентов и клампит', () => {
    const s = appReducer(initialState, { type: 'SET_PERCENT', value: 5000 });
    expect(s.settings.mode).toBe('percent');
    expect(s.settings.percent).toBe(1000);
    expect(appReducer(initialState, { type: 'SET_PERCENT', value: 0 }).settings.percent).toBe(1);
  });

  it('SET_QUALITY клампит 10..100', () => {
    expect(appReducer(initialState, { type: 'SET_QUALITY', value: 5 }).settings.quality).toBe(10);
    expect(appReducer(initialState, { type: 'SET_QUALITY', value: 101 }).settings.quality).toBe(100);
  });

  it('пресет «Статья» задаёт ширину и пропорции', () => {
    const base = withFiles(src('1', 'a.png', 1600, 1200));
    const s = appReducer(base, { type: 'APPLY_PRESET', presetId: 'article' });
    expect(s.settings.mode).toBe('pixels');
    expect(s.settings.width).toBe(1200);
    expect(s.settings.height).toBe(900);
    expect(s.settings.lockAspect).toBe(true);
    expect(s.settings.presetId).toBe('article');
  });

  it('фиксированный пресет «Обложка» выключает пропорции', () => {
    const base = withFiles(src('1', 'a.png', 1600, 1200));
    const s = appReducer(base, { type: 'APPLY_PRESET', presetId: 'cover' });
    expect(s.settings.width).toBe(1200);
    expect(s.settings.height).toBe(630);
    expect(s.settings.lockAspect).toBe(false);
  });

  it('SET_OUTPUT_FORMAT меняет формат результата, сброс возвращает original', () => {
    const s = appReducer(initialState, { type: 'SET_OUTPUT_FORMAT', value: 'webp' });
    expect(s.settings.outputFormat).toBe('webp');
    expect(DEFAULT_SETTINGS.outputFormat).toBe('original');
    const reset = appReducer(s, { type: 'RESET_SETTINGS' });
    expect(reset.settings.outputFormat).toBe('original');
  });

  it('RESET_SETTINGS возвращает дефолты', () => {
    const changed = appReducer(initialState, { type: 'SET_QUALITY', value: 40 });
    const s = appReducer(changed, { type: 'RESET_SETTINGS' });
    expect(s.settings).toEqual(DEFAULT_SETTINGS);
  });
});

describe('appReducer: файлы и обработка', () => {
  it('удаление и очистка файлов', () => {
    const base = withFiles(src('1', 'a.png', 100, 100), src('2', 'b.png', 100, 100));
    const removed = appReducer(base, { type: 'REMOVE_FILE', id: '1' });
    expect(removed.files.map((f) => f.id)).toEqual(['2']);
    const cleared = appReducer(removed, { type: 'CLEAR_FILES' });
    expect(cleared.files).toEqual([]);
  });

  it('жизненный цикл обработки и сохранения', () => {
    let s = withFiles(src('1', 'a.png', 1600, 1200));
    s = appReducer(s, { type: 'PROCESS_START' });
    expect(s.processing).toBe(true);
    expect(s.files[0].status).toBe('processing');
    s = appReducer(s, { type: 'PROCESS_PROGRESS', current: 1 });
    expect(s.progress).toEqual({ current: 1, total: 1 });
    const result: ResizeResult = {
      blob: new Blob(['x']), width: 800, height: 600, size: 1, fileName: 'a_800x600.png',
    };
    s = appReducer(s, { type: 'FILE_DONE', id: '1', result });
    expect(s.files[0].status).toBe('done');
    expect(s.files[0].result?.fileName).toBe('a_800x600.png');
    s = appReducer(s, { type: 'PROCESS_END' });
    expect(s.processing).toBe(false);
    s = appReducer(s, { type: 'MARK_SAVED', saved: { '1': 'C:\\out\\a_800x600.png' } });
    expect(s.files[0].result?.savedPath).toBe('C:\\out\\a_800x600.png');
  });

  it('ошибка файла не ломает состояние', () => {
    let s = appReducer(withFiles(src('1', 'a.png', 100, 100)), { type: 'PROCESS_START' });
    s = appReducer(s, { type: 'FILE_ERROR', id: '1', error: 'повреждён' });
    expect(s.files[0].status).toBe('error');
    expect(s.files[0].error).toBe('повреждён');
    expect(s.files[0].result).toBeUndefined();
  });

  it('во время обработки мутации игнорируются', () => {
    let s = appReducer(withFiles(src('1', 'a.png', 100, 100)), { type: 'PROCESS_START' });
    const before = s;
    s = appReducer(s, { type: 'CLEAR_FILES' });
    expect(s).toBe(before);
    s = appReducer(s, { type: 'SET_WIDTH', value: 500 });
    expect(s).toBe(before);
    expect(appReducer(s, { type: 'REMOVE_FILE', id: '1' })).toBe(before);
  });
});
