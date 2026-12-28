import { contextBridge, ipcRenderer } from 'electron';
import type { KadrFitApi } from '../shared/ipc';

const api: KadrFitApi = {
  chooseOutputDir: () => ipcRenderer.invoke('dialog:chooseOutputDir'),
  pickFolderImages: () => ipcRenderer.invoke('folder:pickImages'),
  saveMany: (request) => ipcRenderer.invoke('files:saveMany', request),
  openPath: (targetPath) => ipcRenderer.invoke('shell:openPath', targetPath),
  showItemInFolder: (targetPath) => ipcRenderer.invoke('shell:showItemInFolder', targetPath),
};

contextBridge.exposeInMainWorld('kadrFit', api);
