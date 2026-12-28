export type ResizeMode = 'pixels' | 'percent';
export type OutputFormat = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/bmp' | 'image/gif';
export type OutputFormatChoice = 'original' | 'png' | 'jpeg' | 'webp' | 'bmp';
export type LastEdited = 'width' | 'height';

export interface ResizeSettings {
  mode: ResizeMode;
  width: number;
  height: number;
  lockAspect: boolean;
  lastEdited: LastEdited;
  percent: number;
  quality: number;
  presetId: string | null;
  outputFormat: OutputFormatChoice;
}

export interface Size {
  width: number;
  height: number;
}

export type SourceStatus = 'ready' | 'processing' | 'done' | 'error';

export interface DetectedFormat {
  kind: 'png' | 'jpeg' | 'webp' | 'bmp' | 'gif';
  inputMime: string;
  outputMime: OutputFormat;
  outputExt: string;
  label: string;
  lossy: boolean;
}

export interface TargetFormat {
  mime: OutputFormat;
  ext: string;
  lossy: boolean;
}

export interface ResizeResult {
  blob: Blob;
  width: number;
  height: number;
  size: number;
  fileName: string;
  savedPath?: string;
}

export interface SourceFile {
  id: string;
  file: File;
  name: string;
  format: DetectedFormat;
  size: number;
  width: number;
  height: number;
  previewUrl: string;
  status: SourceStatus;
  error?: string;
  notice?: string;
  result?: ResizeResult;
}

export type ToastKind = 'success' | 'error' | 'info';

export interface Toast {
  id: number;
  kind: ToastKind;
  text: string;
}
