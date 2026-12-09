const { contextBridge, ipcRenderer, webUtils } = require('electron');

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
contextBridge.exposeInMainWorld('electron', {
  platform: process.platform,
  /** Prints the current page to a vector PDF at the given size (mm); resolves to the PDF bytes. */
  printToPDF: (opts: { widthMm: number; heightMm: number }): Promise<Uint8Array> => ipcRenderer.invoke('weave:print-pdf', opts),
  updater: {
    getStatus: (): Promise<unknown> => ipcRenderer.invoke('weave:update-status'),
    check: (): Promise<void> => ipcRenderer.invoke('weave:update-check'),
    download: (): Promise<void> => ipcRenderer.invoke('weave:update-download'),
    install: (): Promise<void> => ipcRenderer.invoke('weave:update-install'),
    onStatus: (cb: (s: unknown) => void) => {
      const h = (_e: unknown, s: unknown) => cb(s);
      ipcRenderer.on('weave:update-event', h);
      return () => ipcRenderer.removeListener('weave:update-event', h);
    },
  },
  cad: {
    /** SolidCraft (.sc) or Fusion (.f3d) file dropped on the window → its STEP bytes, or { error }. */
    convert: (file: File) => ipcRenderer.invoke('weave:cad-convert', webUtils.getPathForFile(file)),
  },
  inbox: {
    list: () => ipcRenderer.invoke('weave:inbox-list'),
    read: (file: string) => ipcRenderer.invoke('weave:inbox-read', file),
    finish: (file: string, ok: boolean, mtime: number) => ipcRenderer.invoke('weave:inbox-finish', file, ok, mtime),
    onChange: (cb: () => void) => {
      const h = () => cb();
      ipcRenderer.on('weave:inbox-change', h);
      return () => ipcRenderer.removeListener('weave:inbox-change', h);
    },
  },
  versions: {
    node: process.versions.node,
    chrome: process.versions.chrome,
    electron: process.versions.electron,
  },
});
