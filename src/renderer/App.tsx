import React, { useState, useEffect } from 'react';
import { Search, Loader2, ExternalLink, BookOpen, Settings, X, Quote, ChevronDown } from 'lucide-react';
import { CitationResult, KeywordBag } from '../types/citation';

type LLMProvider = 'ollama' | 'openai';

// Extend Window interface for Electron
declare global {
  interface Window {
    electron: {
      extractKeywords: (text: string) => Promise<{ success: boolean; keywordBag?: KeywordBag; error?: string }>;
      searchWithQueries: (queries: string[]) => Promise<{ success: boolean; data?: CitationResult[]; error?: string }>;
      getSettings: () => Promise<{
        llmProvider: LLMProvider;
        ollamaBaseUrl: string;
        ollamaModel: string;
        openaiApiKey: string;
        openaiModel: string;
        enableLlmValidation: boolean;
        semanticScholarApiKey: string;
      }>;
      saveSettings: (settings: {
        llmProvider: LLMProvider;
        ollamaBaseUrl: string;
        ollamaModel: string;
        openaiApiKey: string;
        openaiModel: string;
        enableLlmValidation: boolean;
        semanticScholarApiKey: string;
      }) => Promise<{ success: boolean }>;
      checkOllamaConnection: () => Promise<{ connected: boolean; models: string[] }>;
      checkOpenaiConnection: (apiKey?: string) => Promise<{ connected: boolean }>;
      onProgress: (callback: (data: { status: string; progress: number }) => void) => () => void;
    };
  }
}

const OPENAI_MODELS = [
  'gpt-5.2',
  'gpt-5-mini',
  'gpt-5-nano',
];

const App: React.FC = () => {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<CitationResult[]>([]);
  const [keywordBag, setKeywordBag] = useState<KeywordBag | null>(null);
  const [selectedTerms, setSelectedTerms] = useState<Set<string>>(new Set());
  const [finalQuery, setFinalQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState({ status: '', progress: 0 });

  // Settings state
  const [showSettings, setShowSettings] = useState(false);
  const [llmProvider, setLlmProvider] = useState<LLMProvider>('ollama');
  const [ollamaBaseUrl, setOllamaBaseUrl] = useState('http://localhost:11434');
  const [ollamaModel, setOllamaModel] = useState('');
  const [openaiApiKey, setOpenaiApiKey] = useState('');
  const [openaiModel, setOpenaiModel] = useState('gpt-5.2');
  const [enableLlmValidation, setEnableLlmValidation] = useState(true);
  const [semanticScholarApiKey, setSemanticScholarApiKey] = useState('');

  // Connection status
  const [ollamaConnected, setOllamaConnected] = useState(false);
  const [ollamaModels, setOllamaModels] = useState<string[]>([]);
  const [openaiConnected, setOpenaiConnected] = useState(false);
  const [checkingConnection, setCheckingConnection] = useState(false);

  useEffect(() => {
    // Load initial settings
    window.electron.getSettings().then(settings => {
      setLlmProvider(settings.llmProvider);
      setOllamaBaseUrl(settings.ollamaBaseUrl);
      setOllamaModel(settings.ollamaModel);
      setOpenaiApiKey(settings.openaiApiKey);
      setOpenaiModel(settings.openaiModel);
      setEnableLlmValidation(settings.enableLlmValidation);
      setSemanticScholarApiKey(settings.semanticScholarApiKey);
    });

    return window.electron.onProgress((data: { status: string; progress: number }) => {
      setProgress(data);
    });
  }, []);

  // Check connections when settings open
  useEffect(() => {
    if (showSettings) {
      checkConnections();
    }
  }, [showSettings]);

  // Re-check Ollama when URL changes
  useEffect(() => {
    if (showSettings && llmProvider === 'ollama') {
      const timer = setTimeout(() => checkOllamaConnection(), 500);
      return () => clearTimeout(timer);
    }
  }, [ollamaBaseUrl]);

  // Re-check OpenAI when API key changes
  useEffect(() => {
    if (showSettings && llmProvider === 'openai' && openaiApiKey) {
      const timer = setTimeout(() => checkOpenaiConnection(), 500);
      return () => clearTimeout(timer);
    }
  }, [openaiApiKey]);

  const checkConnections = async () => {
    setCheckingConnection(true);
    await Promise.all([checkOllamaConnection(), checkOpenaiConnection()]);
    setCheckingConnection(false);
  };

  const checkOllamaConnection = async () => {
    try {
      const result = await window.electron.checkOllamaConnection();
      setOllamaConnected(result.connected);
      setOllamaModels(result.models);
      if (result.models.length > 0 && !result.models.includes(ollamaModel)) {
        setOllamaModel(result.models[0]);
      }
    } catch {
      setOllamaConnected(false);
      setOllamaModels([]);
    }
  };

  const checkOpenaiConnection = async () => {
    if (!openaiApiKey) {
      setOpenaiConnected(false);
      return;
    }
    try {
      const result = await window.electron.checkOpenaiConnection(openaiApiKey);
      setOpenaiConnected(result.connected);
    } catch {
      setOpenaiConnected(false);
    }
  };

  const handleSaveSettings = async () => {
    await window.electron.saveSettings({
      llmProvider,
      ollamaBaseUrl,
      ollamaModel,
      openaiApiKey,
      openaiModel,
      enableLlmValidation,
      semanticScholarApiKey,
    });
    setShowSettings(false);
  };

  const handleExtractKeywords = async () => {
    if (!input.trim()) return;

    setLoading(true);
    setError(null);
    setResults([]);
    setKeywordBag(null);
    setSelectedTerms(new Set());
    setFinalQuery('');
    setProgress({ status: 'Extracting keywords...', progress: 0 });

    try {
      const response = await window.electron.extractKeywords(input);
      if (response.success && response.keywordBag) {
        setKeywordBag(response.keywordBag);
        // Pre-select all terms
        const allTerms = new Set([
          ...response.keywordBag.core_terms,
          ...response.keywordBag.population_terms,
          ...response.keywordBag.methodology_terms,
        ]);
        setSelectedTerms(allTerms);
        setFinalQuery(buildQueryFromTerms(allTerms));
      } else {
        setError(response.error || 'Failed to extract keywords');
      }
    } catch (err: any) {
      setError(err.message || 'An unexpected error occurred');
    } finally {
      setLoading(false);
      setProgress({ status: '', progress: 0 });
    }
  };

  // Wrap multi-word terms in quotes
  const formatTerm = (term: string) => {
    return term.includes(' ') ? `"${term}"` : term;
  };

  const buildQueryFromTerms = (terms: Set<string>) => {
    return Array.from(terms).map(formatTerm).join(' ');
  };

  const toggleTerm = (term: string) => {
    const newSelected = new Set(selectedTerms);
    if (newSelected.has(term)) {
      newSelected.delete(term);
    } else {
      newSelected.add(term);
    }
    setSelectedTerms(newSelected);
    setFinalQuery(buildQueryFromTerms(newSelected));
  };

  const handleSearch = async () => {
    if (!finalQuery.trim()) return;

    setLoading(true);
    setError(null);
    setResults([]);
    setProgress({ status: 'Searching Semantic Scholar...', progress: 0 });

    try {
      const response = await window.electron.searchWithQueries([finalQuery.trim()]);
      if (response.success && response.data) {
        setResults(response.data);
      } else {
        setError(response.error || 'Search failed');
      }
    } catch (err: any) {
      setError(err.message || 'An unexpected error occurred');
    } finally {
      setLoading(false);
      setProgress({ status: '', progress: 0 });
    }
  };

  const isProviderReady = () => {
    if (!enableLlmValidation) return true;
    if (llmProvider === 'ollama') return ollamaConnected && ollamaModel;
    if (llmProvider === 'openai') return openaiApiKey;
    return false;
  };

  return (
    <div className="app-container">
      <header>
        <div style={{ display: 'flex', alignItems: 'center', width: '100%', paddingLeft: '70px' }}>
          <h1>Citerr</h1>
          <div style={{ flex: 1 }} />
          <button
            onClick={() => setShowSettings(!showSettings)}
            className="settings-toggle"
            title="Settings"
          >
            <Settings size={20} />
          </button>
        </div>
      </header>

      <div className="left-panel">
        <div className="input-container">
          <textarea
            placeholder="Paste your scientific paragraph here to find relevant citations..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={loading}
          />

          <div className="button-container">
            <button
              onClick={handleExtractKeywords}
              disabled={loading || !input.trim()}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
            >
              {loading && !keywordBag ? (
                <>
                  <Loader2 className="animate-spin" size={20} />
                  Extracting...
                </>
              ) : (
                <>
                  <Search size={20} />
                  Extract Keywords
                </>
              )}
            </button>
          </div>

          {loading && (
            <div className="progress-container">
              <span className="progress-label">{progress.status}</span>
              <div className="progress-bar-bg">
                <div
                  className="progress-bar-fill"
                  style={{ width: `${progress.progress}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <div style={{ color: '#f87171', marginTop: '20px', textAlign: 'center', padding: '12px', background: 'rgba(248, 113, 113, 0.1)', borderRadius: '8px', fontSize: '0.9rem' }}>
              {error}
            </div>
          )}

          {keywordBag && (
            <div className="keyword-bag-display">
              {/* Core Terms */}
              {keywordBag.core_terms.length > 0 && (
                <div className="term-section">
                  <div className="term-section-title">Core Terms</div>
                  <div className="term-chips">
                    {keywordBag.core_terms.map((term, idx) => (
                      <button
                        key={`core-${idx}`}
                        className={`term-chip ${selectedTerms.has(term) ? 'selected' : ''}`}
                        onClick={() => toggleTerm(term)}
                      >
                        {term}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Population Terms */}
              {keywordBag.population_terms.length > 0 && (
                <div className="term-section">
                  <div className="term-section-title">Population</div>
                  <div className="term-chips">
                    {keywordBag.population_terms.map((term, idx) => (
                      <button
                        key={`pop-${idx}`}
                        className={`term-chip ${selectedTerms.has(term) ? 'selected' : ''}`}
                        onClick={() => toggleTerm(term)}
                      >
                        {term}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Methodology Terms */}
              {keywordBag.methodology_terms.length > 0 && (
                <div className="term-section">
                  <div className="term-section-title">Methodology</div>
                  <div className="term-chips">
                    {keywordBag.methodology_terms.map((term, idx) => (
                      <button
                        key={`method-${idx}`}
                        className={`term-chip ${selectedTerms.has(term) ? 'selected' : ''}`}
                        onClick={() => toggleTerm(term)}
                      >
                        {term}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Final Query Editor */}
              <div className="final-query-section">
                <div className="term-section-title">Search Query</div>
                <textarea
                  value={finalQuery}
                  onChange={(e) => setFinalQuery(e.target.value)}
                  className="final-query-input"
                  rows={4}
                  placeholder="Selected terms will appear here. Edit as needed..."
                />
              </div>

              <button
                className="btn-search"
                onClick={handleSearch}
                disabled={loading || !finalQuery.trim()}
              >
                {loading ? (
                  <>
                    <Loader2 className="animate-spin" size={16} />
                    Searching...
                  </>
                ) : (
                  <>
                    <Search size={16} />
                    Search Semantic Scholar
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="right-panel">
        <div className="results-section">
          {results.length > 0 && (
            <div style={{ marginBottom: '16px', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
              Found {results.length} citations from Semantic Scholar
            </div>
          )}

          {results.map((res) => (
            <div key={res.semantic_scholar_id} className="citation-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', marginBottom: '12px' }}>
                <h3 style={{ margin: 0 }}>{res.title}</h3>
                <span className="score-badge">Score: {res.relevance_score.toFixed(0)}</span>
              </div>

              <div className="meta-info">
                {res.year && <span><BookOpen size={16} style={{ verticalAlign: 'middle', marginRight: '4px' }} />{res.year}</span>}
                {res.venue && <span>{res.venue}</span>}
                <span><Quote size={16} style={{ verticalAlign: 'middle', marginRight: '4px' }} />{res.citation_count.toLocaleString()} citations</span>
                {res.open_access && <span className="oa-badge">Open Access</span>}
              </div>

              {res.authors.length > 0 && (
                <div style={{ fontSize: '0.875rem', color: 'var(--text-muted)', marginBottom: '8px' }}>
                  {res.authors.join(', ')}
                </div>
              )}

              {res.doi && (
                <a
                  href={`https://doi.org/${res.doi}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ fontSize: '0.875rem', color: 'var(--primary)', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '4px' }}
                >
                  {res.doi} <ExternalLink size={14} />
                </a>
              )}

              {res.abstract && (
                <div className="abstract-box">
                  <strong>Abstract:</strong> {res.abstract.length > 300 ? res.abstract.substring(0, 300) + '...' : res.abstract}
                </div>
              )}

              {res.matched_query && (
                <div style={{ marginTop: '8px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  Matched: "{res.matched_query}"
                </div>
              )}
            </div>
          ))}

          {results.length === 0 && !loading && !error && (
            <div style={{ textAlign: 'center', color: 'var(--text-muted)', marginTop: '100px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' }}>
              <BookOpen size={48} opacity={0.3} />
              <p>Enter a paragraph on the left and click "Find Citations" to search Semantic Scholar.</p>
            </div>
          )}
        </div>
      </div>

      {showSettings && (
        <div className="settings-overlay">
          <div className="settings-modal">
            <div className="settings-header">
              <h2>Settings</h2>
              <button className="close-btn" onClick={() => setShowSettings(false)}>
                <X size={20} />
              </button>
            </div>

            {/* LLM Provider Selection */}
            <div className="settings-field">
              <label>LLM Provider</label>
              <div className="provider-tabs">
                <button
                  className={`provider-tab ${llmProvider === 'ollama' ? 'active' : ''}`}
                  onClick={() => setLlmProvider('ollama')}
                >
                  Ollama
                </button>
                <button
                  className={`provider-tab ${llmProvider === 'openai' ? 'active' : ''}`}
                  onClick={() => setLlmProvider('openai')}
                >
                  OpenAI
                </button>
              </div>
            </div>

            {/* Provider-specific settings */}
            {llmProvider === 'ollama' ? (
              <>
                {/* Ollama Connection Status */}
                <div className="settings-row connection-status">
                  <span>Ollama Connection</span>
                  <span className={`status-indicator ${ollamaConnected ? 'connected' : 'disconnected'}`}>
                    <span className="status-dot"></span>
                    {checkingConnection ? 'Checking...' : ollamaConnected ? 'Connected' : 'Disconnected'}
                  </span>
                </div>

                {/* Ollama Base URL */}
                <div className="settings-field">
                  <label>Ollama Base URL</label>
                  <input
                    type="text"
                    className="settings-input"
                    value={ollamaBaseUrl}
                    onChange={(e) => setOllamaBaseUrl(e.target.value)}
                    placeholder="http://localhost:11434"
                  />
                </div>

                {/* Ollama Model Selector */}
                <div className="settings-field">
                  <label>Model</label>
                  <div className="select-wrapper">
                    <select
                      className="settings-select"
                      value={ollamaModel}
                      onChange={(e) => setOllamaModel(e.target.value)}
                      disabled={!ollamaConnected || ollamaModels.length === 0}
                    >
                      {ollamaModels.length === 0 ? (
                        <option value="">No models available</option>
                      ) : (
                        ollamaModels.map((model) => (
                          <option key={model} value={model}>{model}</option>
                        ))
                      )}
                    </select>
                    <ChevronDown size={16} className="select-arrow" />
                  </div>
                </div>
              </>
            ) : (
              <>
                {/* OpenAI Connection Status */}
                <div className="settings-row connection-status">
                  <span>OpenAI Connection</span>
                  <span className={`status-indicator ${openaiConnected ? 'connected' : 'disconnected'}`}>
                    <span className="status-dot"></span>
                    {checkingConnection ? 'Checking...' : openaiConnected ? 'Connected' : openaiApiKey ? 'Invalid Key' : 'No API Key'}
                  </span>
                </div>

                {/* OpenAI API Key */}
                <div className="settings-field">
                  <label>OpenAI API Key</label>
                  <input
                    type="password"
                    className="settings-input"
                    value={openaiApiKey}
                    onChange={(e) => setOpenaiApiKey(e.target.value)}
                    placeholder="sk-..."
                  />
                </div>

                {/* OpenAI Model Selector */}
                <div className="settings-field">
                  <label>Model</label>
                  <div className="select-wrapper">
                    <select
                      className="settings-select"
                      value={openaiModel}
                      onChange={(e) => setOpenaiModel(e.target.value)}
                    >
                      {OPENAI_MODELS.map((model) => (
                        <option key={model} value={model}>{model}</option>
                      ))}
                    </select>
                    <ChevronDown size={16} className="select-arrow" />
                  </div>
                </div>
              </>
            )}

            {/* Enable LLM Toggle */}
            <div className="settings-row toggle-row">
              <span>Enable LLM Keyword Generation</span>
              <label className="toggle-switch">
                <input
                  type="checkbox"
                  checked={enableLlmValidation}
                  onChange={(e) => setEnableLlmValidation(e.target.checked)}
                />
                <span className="toggle-slider"></span>
              </label>
            </div>

            {/* API Keys Section */}
            <div className="settings-section-title">Semantic Scholar</div>

            <div className="settings-field">
              <label>API Key <span className="optional">(optional)</span></label>
              <input
                type="text"
                className="settings-input"
                value={semanticScholarApiKey}
                onChange={(e) => setSemanticScholarApiKey(e.target.value)}
                placeholder="Enter API key for higher rate limits"
              />
              <p className="field-hint">
                Get your key at <a href="https://www.semanticscholar.org/product/api" target="_blank" rel="noopener noreferrer">semanticscholar.org</a>
              </p>
            </div>

            {/* Action Buttons */}
            <div className="settings-actions">
              <button className="btn-cancel" onClick={() => setShowSettings(false)}>
                Cancel
              </button>
              <button className="btn-save" onClick={handleSaveSettings}>
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
