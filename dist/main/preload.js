"use strict";
const electron = require("electron");
electron.contextBridge.exposeInMainWorld("electron", {
  extractKeywords: (text) => electron.ipcRenderer.invoke("extract-keywords", text),
  searchWithQueries: (queries) => electron.ipcRenderer.invoke("search-with-queries", queries),
  getSettings: () => electron.ipcRenderer.invoke("get-settings"),
  saveSettings: (settings) => electron.ipcRenderer.invoke("save-settings", settings),
  checkOllamaConnection: () => electron.ipcRenderer.invoke("check-ollama-connection"),
  checkOpenaiConnection: (apiKey) => electron.ipcRenderer.invoke("check-openai-connection", apiKey),
  onProgress: (callback) => {
    const handler = (_event, data) => callback(data);
    electron.ipcRenderer.on("recommendation-progress", handler);
    return () => electron.ipcRenderer.removeListener("recommendation-progress", handler);
  }
});
