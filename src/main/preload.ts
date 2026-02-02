import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electron', {
  extractKeywords: (text: string) => ipcRenderer.invoke('extract-keywords', text),
  searchWithQueries: (queries: string[]) => ipcRenderer.invoke('search-with-queries', queries),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  saveSettings: (settings: {
    llmProvider: 'ollama' | 'openai';
    ollamaBaseUrl: string;
    ollamaModel: string;
    openaiApiKey: string;
    openaiModel: string;
    enableLlmValidation: boolean;
    semanticScholarApiKey: string;
  }) => ipcRenderer.invoke('save-settings', settings),
  checkOllamaConnection: () => ipcRenderer.invoke('check-ollama-connection'),
  checkOpenaiConnection: (apiKey?: string) => ipcRenderer.invoke('check-openai-connection', apiKey),
  onProgress: (callback: (data: { status: string; progress: number }) => void) => {
    const handler = (_event: any, data: { status: string; progress: number }) => callback(data);
    ipcRenderer.on('recommendation-progress', handler);
    return () => ipcRenderer.removeListener('recommendation-progress', handler);
  },
});
