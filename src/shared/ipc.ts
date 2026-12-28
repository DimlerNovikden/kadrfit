/** Типы IPC-контракта между main и renderer. */

export interface ChooseDirResult {
  canceled: boolean;
  path?: string;
}

export interface SaveFilePayload {
  fileName: string;
  data: ArrayBuffer;
}

export interface SaveManyRequest {
  dir: string;
  files: SaveFilePayload[];
}

export interface SavedFileInfo {
  index: number;
  fileName: string;
  path: string;
}

export interface SaveErrorInfo {
  index: number;
  fileName: string;
  message: string;
}

export interface SaveManyResponse {
  saved: SavedFileInfo[];
  errors: SaveErrorInfo[];
  /** Общая ошибка запроса (например, неверная папка). */
  fatal?: string;
}

export interface FolderImagePayload {
  name: string;
  data: ArrayBuffer;
  size: number;
}

export interface FolderSkippedInfo {
  name: string;
  reason: string;
}

export interface PickFolderImagesResult {
  canceled: boolean;
  dir?: string;
  files?: FolderImagePayload[];
  skipped?: FolderSkippedInfo[];
  fatal?: string;
}

export interface KadrFitApi {
  chooseOutputDir(): Promise<ChooseDirResult>;
  pickFolderImages(): Promise<PickFolderImagesResult>;
  saveMany(request: SaveManyRequest): Promise<SaveManyResponse>;
  openPath(targetPath: string): Promise<string>;
  showItemInFolder(targetPath: string): Promise<boolean>;
}
