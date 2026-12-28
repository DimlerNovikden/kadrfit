import { PRESETS, applyPreset } from '../lib/presets';
import {
  DEFAULT_SETTINGS,
  clampDimension,
  clampPercent,
  clampQuality,
  linkedCounterpart,
} from '../lib/resize';
import type {
  OutputFormatChoice,
  ResizeMode,
  ResizeResult,
  ResizeSettings,
  SourceFile,
} from '../lib/types';

export interface Progress {
  current: number;
  total: number;
}

export interface AppState {
  settings: ResizeSettings;
  files: SourceFile[];
  processing: boolean;
  progress: Progress | null;
}

export const initialState: AppState = {
  settings: { ...DEFAULT_SETTINGS },
  files: [],
  processing: false,
  progress: null,
};

export type AppAction =
  | { type: 'ADD_FILES'; files: SourceFile[] }
  | { type: 'REMOVE_FILE'; id: string }
  | { type: 'CLEAR_FILES' }
  | { type: 'SET_MODE'; mode: ResizeMode }
  | { type: 'SET_WIDTH'; value: number }
  | { type: 'SET_HEIGHT'; value: number }
  | { type: 'SET_PERCENT'; value: number }
  | { type: 'SET_QUALITY'; value: number }
  | { type: 'SET_OUTPUT_FORMAT'; value: OutputFormatChoice }
  | { type: 'SET_LOCK'; value: boolean }
  | { type: 'APPLY_PRESET'; presetId: string }
  | { type: 'RESET_SETTINGS' }
  | { type: 'PROCESS_START' }
  | { type: 'PROCESS_PROGRESS'; current: number }
  | { type: 'FILE_DONE'; id: string; result: ResizeResult }
  | { type: 'FILE_ERROR'; id: string; error: string }
  | { type: 'PROCESS_END' }
  | { type: 'MARK_SAVED'; saved: Record<string, string> };

function recalcForFirstFile(settings: ResizeSettings, files: SourceFile[]): ResizeSettings {
  const first = files[0];
  if (!first || settings.mode !== 'pixels' || !settings.lockAspect) return settings;
  if (settings.lastEdited === 'height') {
    return {
      ...settings,
      width: linkedCounterpart(first.width, first.height, 'height', settings.height),
    };
  }
  return {
    ...settings,
    height: linkedCounterpart(first.width, first.height, 'width', settings.width),
  };
}

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'ADD_FILES': {
      if (!action.files.length) return state;
      if (state.processing) return state;
      const files = [...state.files, ...action.files];
      const settings = recalcForFirstFile(
        state.files.length ? state.settings : { ...state.settings, presetId: null },
        files
      );
      return { ...state, files, settings };
    }
    case 'REMOVE_FILE': {
      if (state.processing) return state;
      const files = state.files.filter((f) => f.id !== action.id);
      return { ...state, files, settings: recalcForFirstFile(state.settings, files) };
    }
    case 'CLEAR_FILES': {
      if (state.processing) return state;
      return { ...state, files: [], progress: null };
    }
    case 'SET_MODE': {
      if (state.processing) return state;
      const settings = recalcForFirstFile(
        { ...state.settings, mode: action.mode, presetId: null },
        state.files
      );
      return { ...state, settings };
    }
    case 'SET_WIDTH': {
      if (state.processing) return state;
      const width = clampDimension(action.value);
      let settings: ResizeSettings = {
        ...state.settings, mode: 'pixels', width, lastEdited: 'width', presetId: null,
      };
      if (settings.lockAspect && state.files[0]) {
        settings = {
          ...settings,
          height: linkedCounterpart(state.files[0].width, state.files[0].height, 'width', width),
        };
      }
      return { ...state, settings };
    }
    case 'SET_HEIGHT': {
      if (state.processing) return state;
      const height = clampDimension(action.value);
      let settings: ResizeSettings = {
        ...state.settings, mode: 'pixels', height, lastEdited: 'height', presetId: null,
      };
      if (settings.lockAspect && state.files[0]) {
        settings = {
          ...settings,
          width: linkedCounterpart(state.files[0].width, state.files[0].height, 'height', height),
        };
      }
      return { ...state, settings };
    }
    case 'SET_PERCENT': {
      if (state.processing) return state;
      return {
        ...state,
        settings: {
          ...state.settings,
          mode: 'percent',
          percent: clampPercent(action.value),
          presetId: null,
        },
      };
    }
    case 'SET_QUALITY': {
      if (state.processing) return state;
      return {
        ...state,
        settings: { ...state.settings, quality: clampQuality(action.value) },
      };
    }
    case 'SET_OUTPUT_FORMAT': {
      if (state.processing) return state;
      return {
        ...state,
        settings: { ...state.settings, outputFormat: action.value },
      };
    }
    case 'SET_LOCK': {
      if (state.processing) return state;
      let settings: ResizeSettings = { ...state.settings, lockAspect: action.value };
      if (action.value && state.files[0]) {
        const first = state.files[0];
        if (settings.lastEdited === 'height') {
          settings = {
            ...settings,
            width: linkedCounterpart(first.width, first.height, 'height', settings.height),
          };
        } else {
          settings = {
            ...settings,
            height: linkedCounterpart(first.width, first.height, 'width', settings.width),
          };
        }
      }
      return { ...state, settings };
    }
    case 'APPLY_PRESET': {
      if (state.processing) return state;
      const preset = PRESETS.find((p) => p.id === action.presetId);
      if (!preset) return state;
      const first = state.files[0];
      const dims = applyPreset(preset, first ? { width: first.width, height: first.height } : undefined);
      return {
        ...state,
        settings: {
          ...state.settings,
          mode: 'pixels',
          width: dims.width,
          height: dims.height,
          lockAspect: preset.lockAspect,
          lastEdited: 'width',
          presetId: preset.id,
        },
      };
    }
    case 'RESET_SETTINGS': {
      if (state.processing) return state;
      return { ...state, settings: { ...DEFAULT_SETTINGS } };
    }
    case 'PROCESS_START': {
      if (state.processing || !state.files.length) return state;
      return {
        ...state,
        processing: true,
        progress: { current: 0, total: state.files.length },
        files: state.files.map((f) => ({
          ...f,
          status: 'processing' as const,
          error: undefined,
          result: undefined,
        })),
      };
    }
    case 'PROCESS_PROGRESS': {
      if (!state.processing || !state.progress) return state;
      return {
        ...state,
        progress: {
          ...state.progress,
          current: Math.max(0, Math.min(state.progress.total, action.current)),
        },
      };
    }
    case 'FILE_DONE': {
      return {
        ...state,
        files: state.files.map((f) =>
          f.id === action.id
            ? { ...f, status: 'done' as const, result: action.result, error: undefined }
            : f
        ),
      };
    }
    case 'FILE_ERROR': {
      return {
        ...state,
        files: state.files.map((f) =>
          f.id === action.id
            ? { ...f, status: 'error' as const, error: action.error, result: undefined }
            : f
        ),
      };
    }
    case 'PROCESS_END': {
      return { ...state, processing: false, progress: null };
    }
    case 'MARK_SAVED': {
      return {
        ...state,
        files: state.files.map((f) => {
          const savedPath = action.saved[f.id];
          if (!savedPath || !f.result) return f;
          return { ...f, result: { ...f.result, savedPath } };
        }),
      };
    }
    default:
      return state;
  }
}
