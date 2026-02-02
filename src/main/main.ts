import { app, BrowserWindow, ipcMain, shell } from 'electron';
import path from 'path';
import { CitationService } from './services/CitationService';
import axios from 'axios';
import OpenAI from 'openai';
import dotenv from 'dotenv';
import Store from 'electron-store';

// Load environment variables
dotenv.config();

// Settings Store
const store = new Store({
  defaults: {
    llmProvider: 'ollama' as 'ollama' | 'openai',
    ollamaBaseUrl: 'http://localhost:11434',
    ollamaModel: '',
    openaiApiKey: '',
    openaiModel: 'gpt-5.2',
    enableLlmValidation: true,
    semanticScholarApiKey: '',
  }
});

let mainWindow: BrowserWindow | null = null;
let citationService: CitationService;
let openai: OpenAI | null = null;

function initializeServices() {
  const semanticScholarApiKey = store.get('semanticScholarApiKey') as string;
  citationService = new CitationService(semanticScholarApiKey);

  const openaiApiKey = store.get('openaiApiKey') as string;
  if (openaiApiKey) {
    openai = new OpenAI({ apiKey: openaiApiKey });
  }
}

// Initial initialization
initializeServices();

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1000,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    titleBarStyle: 'hiddenInset',
    vibrancy: 'under-window',
    visualEffectState: 'active'
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../index.html'));
  }

  // Open external links in system default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

// Disable hardware acceleration to resolve GPU process crashes in some environments
app.disableHardwareAcceleration();

// IPC Handlers for Settings
ipcMain.handle('get-settings', () => {
  return {
    llmProvider: store.get('llmProvider'),
    ollamaBaseUrl: store.get('ollamaBaseUrl'),
    ollamaModel: store.get('ollamaModel'),
    openaiApiKey: store.get('openaiApiKey'),
    openaiModel: store.get('openaiModel'),
    enableLlmValidation: store.get('enableLlmValidation'),
    semanticScholarApiKey: store.get('semanticScholarApiKey'),
  };
});

ipcMain.handle('save-settings', (event, settings: {
  llmProvider: 'ollama' | 'openai';
  ollamaBaseUrl: string;
  ollamaModel: string;
  openaiApiKey: string;
  openaiModel: string;
  enableLlmValidation: boolean;
  semanticScholarApiKey: string;
}) => {
  store.set('llmProvider', settings.llmProvider);
  store.set('ollamaBaseUrl', settings.ollamaBaseUrl);
  store.set('ollamaModel', settings.ollamaModel);
  store.set('openaiApiKey', settings.openaiApiKey);
  store.set('openaiModel', settings.openaiModel);
  store.set('enableLlmValidation', settings.enableLlmValidation);
  store.set('semanticScholarApiKey', settings.semanticScholarApiKey);
  initializeServices();
  return { success: true };
});

// Check Ollama connection
ipcMain.handle('check-ollama-connection', async () => {
  const baseUrl = store.get('ollamaBaseUrl') as string;
  try {
    const response = await axios.get(`${baseUrl}/api/tags`, { timeout: 5000 });
    const models = response.data.models || [];
    return {
      connected: true,
      models: models.map((m: any) => m.name),
    };
  } catch (error) {
    return { connected: false, models: [] };
  }
});

// Check OpenAI connection
ipcMain.handle('check-openai-connection', async (event, apiKey?: string) => {
  const key = apiKey || store.get('openaiApiKey') as string;
  if (!key) {
    return { connected: false };
  }
  try {
    const client = new OpenAI({ apiKey: key });
    // Just try a simple request - list models
    await client.models.list();
    return { connected: true };
  } catch (error: any) {
    console.error('[OpenAI] Connection check failed:', error.message);
    return { connected: false };
  }
});

const KEYWORD_BAG_PROMPT = `You are an academic information-retrieval assistant.

Given one scientific paragraph, do NOT summarize it.
Do NOT suggest specific papers or citations.

Your task is to transform the paragraph into search-engine-ready keyword bags suitable for academic databases (e.g., Semantic Scholar).

Step 1: Extract semantic roles
- core_terms: main concepts, interventions, phenomena
- population_terms: study subjects, patient groups, organisms
- methodology_terms: research methods, techniques, measurements

Step 2: Apply canonicalization rules
- Use noun phrases only
- Remove verbs, modality, and hedging language
- Convert abbreviations to canonical academic forms
- Prefer terminology used in paper titles and abstracts

Step 3: Generate query variants
- Create 4-6 different query strings (6-12 tokens each)
- Mix core terms with population/methodology terms
- Include both expanded and abbreviated forms

Return JSON only with this structure:
{
  "core_terms": ["term1", "term2", ...],
  "population_terms": ["term1", ...],
  "methodology_terms": ["term1", ...],
  "synonyms": {"abbreviation": "expanded form", ...},
  "query_variants": ["query string 1", "query string 2", ...]
}`;

async function generateKeywordsWithOllama(text: string): Promise<string> {
  const baseUrl = store.get('ollamaBaseUrl') as string;
  const model = store.get('ollamaModel') as string;

  console.log('[Ollama] Sending request to:', `${baseUrl}/api/chat`);
  console.log('[Ollama] Model:', model);

  try {
    const response = await axios.post(`${baseUrl}/api/chat`, {
      model: model,
      messages: [
        { role: 'system', content: KEYWORD_BAG_PROMPT },
        { role: 'user', content: text }
      ],
      format: 'json',
      stream: false,
      options: {
        temperature: 0.3,
      }
    }, { timeout: 120000 });

    console.log('[Ollama] Response received');
    const content = response.data.message?.content || '';
    return content;
  } catch (error: any) {
    console.error('[Ollama] Request failed:', error.message);
    throw error;
  }
}

async function generateKeywordsWithOpenAI(text: string): Promise<string> {
  const model = store.get('openaiModel') as string;

  if (!openai) {
    throw new Error('OpenAI API key not configured');
  }

  console.log('[OpenAI] Sending request, model:', model);

  try {
    const response = await openai.chat.completions.create({
      model: model,
      messages: [
        { role: 'system', content: KEYWORD_BAG_PROMPT },
        { role: 'user', content: text }
      ],
      response_format: { type: 'json_object' },
      temperature: 0.3,
    });

    console.log('[OpenAI] Response received');
    const content = response.choices[0].message.content || '';
    return content;
  } catch (error: any) {
    console.error('[OpenAI] Request failed:', error.message);
    throw error;
  }
}

// Search with custom queries (without LLM)
ipcMain.handle('search-with-queries', async (event, queries: string[]) => {
  console.log('[Citations] Searching with custom queries:', queries.length);

  try {
    const keywordBag = {
      core_terms: [],
      population_terms: [],
      methodology_terms: [],
      synonyms: {},
      query_variants: queries.filter(q => q.trim()),
    };

    const results = await citationService.searchCitations(keywordBag, (status, progress) => {
      mainWindow?.webContents.send('recommendation-progress', { status, progress });
    });

    console.log('[Citations] Found', results.length, 'results');
    return { success: true, data: results };
  } catch (error: any) {
    console.error('[Citations] Search error:', error.message);
    return { success: false, error: error.message };
  }
});

// Extract keywords only (no search)
ipcMain.handle('extract-keywords', async (event, text: string) => {
  const enableLlm = store.get('enableLlmValidation') as boolean;
  const llmProvider = store.get('llmProvider') as string;

  console.log('[Keywords] Extracting keywords, enableLlm:', enableLlm, 'provider:', llmProvider);

  try {
    let keywordBag;

    if (enableLlm) {
      const providerName = llmProvider === 'openai' ? 'OpenAI' : 'Ollama';
      mainWindow?.webContents.send('recommendation-progress', {
        status: `Extracting keywords with ${providerName}...`,
        progress: 50
      });

      let llmOutput: string;
      if (llmProvider === 'openai') {
        llmOutput = await generateKeywordsWithOpenAI(text);
      } else {
        llmOutput = await generateKeywordsWithOllama(text);
      }

      console.log('[Keywords] LLM output received');
      keywordBag = citationService.parseKeywordBag(llmOutput);
      console.log('[Keywords] Parsed:', keywordBag.core_terms.length, 'core,',
        keywordBag.population_terms.length, 'population,',
        keywordBag.methodology_terms.length, 'methodology terms');

    } else {
      mainWindow?.webContents.send('recommendation-progress', { status: 'Extracting keywords...', progress: 50 });
      keywordBag = citationService.simpleKeywordExtract(text);
    }

    mainWindow?.webContents.send('recommendation-progress', { status: 'Done', progress: 100 });
    return { success: true, keywordBag };
  } catch (error: any) {
    console.error('[Keywords] Error:', error.message);
    return { success: false, error: error.message };
  }
});
