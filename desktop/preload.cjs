const { contextBridge, ipcRenderer, webUtils } = require("electron");
contextBridge.exposeInMainWorld("knowledgeDesktop", Object.freeze({
  request: value => ipcRenderer.invoke("knowledge:request", value),
  cancel: id => ipcRenderer.send("knowledge:cancel", id),
  status: () => ipcRenderer.invoke("knowledge:status"),
  version: () => ipcRenderer.invoke("knowledge:version"),
  backup: () => ipcRenderer.invoke("knowledge:backup"),
  inspectBackup: () => ipcRenderer.invoke("knowledge:inspectBackup"),
  restoreBackup: token => ipcRenderer.invoke("knowledge:restoreBackup", token),
  diagnostics: () => ipcRenderer.invoke("knowledge:diagnostics"),
  service: (action, enableImport) => ipcRenderer.invoke("knowledge:service", action, enableImport),
  select: (kind, recentToken) => ipcRenderer.invoke("knowledge:select", kind, recentToken),
  recent: () => ipcRenderer.invoke("knowledge:recent"),
  readFile: token => ipcRenderer.invoke("knowledge:file", token),
  copyText: text => ipcRenderer.invoke("knowledge:copy", text),
  drop: files => {
    if (!Array.isArray(files) || files.length > 100) return Promise.reject(Error("selection_rejected"));
    const paths = files.map(file => webUtils.getPathForFile(file));
    if (paths.some(path => !path)) return Promise.reject(Error("selection_rejected"));
    return ipcRenderer.invoke("knowledge:drop", paths);
  },
}));
