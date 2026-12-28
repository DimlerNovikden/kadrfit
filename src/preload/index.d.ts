import type { KadrFitApi } from '../shared/ipc';

declare global {
  interface Window {
    kadrFit: KadrFitApi;
  }
}

export {};
