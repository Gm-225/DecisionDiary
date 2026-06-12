const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  loadData: () => ipcRenderer.invoke("load-data"),
  saveData: (payload) => ipcRenderer.invoke("save-data", payload),
  exportHtml: (html) => ipcRenderer.invoke("export-html", html),
  chooseAndExportText: (content) => ipcRenderer.invoke("choose-and-export-text", content),
  chooseAndExportPdf: (html) => ipcRenderer.invoke("choose-and-export-pdf", html),
  exportDataJson: (content) => ipcRenderer.invoke("export-data-json", content),
  importDataJson: () => ipcRenderer.invoke("import-data-json"),
});
