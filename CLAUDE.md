# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Citerr is an Electron desktop app that helps researchers find relevant academic citations. Users paste a scientific paragraph, the app extracts search keywords using LLM, and users can refine these keywords before searching Semantic Scholar.

## Development Commands

```bash
npm run dev      # Start development server with hot reload
npm run build    # Build for production (Vite + electron-builder)
npm run preview  # Preview production build
```

## Architecture

### Electron Structure (src/main/)
- **main.ts**: Electron main process - window management, IPC handlers, LLM integration (Ollama/OpenAI)
- **preload.ts**: Exposes `window.electron` API to renderer (contextIsolation enabled)
- **services/CitationService.ts**: Keyword parsing, Semantic Scholar API search, relevance scoring

### React Frontend (src/renderer/)
- **App.tsx**: Main UI with keyword selection, query editing, and citation results
- **index.css**: Custom CSS (Tailwind-style variables)

### Type Definitions (src/types/)
- **citation.ts**: `KeywordBag` (extracted terms) and `CitationResult` (search results)

## IPC Channels

| Channel | Description |
|---------|-------------|
| `extract-keywords` | LLM extracts keywords from text (no auto-search) |
| `search-with-queries` | Search Semantic Scholar with user-edited query |
| `check-ollama-connection` | Verify Ollama connection, get available models |
| `check-openai-connection` | Verify OpenAI API key |
| `get-settings` / `save-settings` | Persist user settings |
| `recommendation-progress` | Progress updates (main → renderer) |

## Citation Workflow

1. **Extract Keywords**: User pastes paragraph → LLM generates structured keyword bag:
   - `core_terms`: Main concepts, interventions, phenomena
   - `population_terms`: Study subjects, patient groups
   - `methodology_terms`: Research methods, techniques

2. **Select & Edit**: User selects/deselects terms (displayed as clickable chips)
   - Multi-word terms auto-wrapped in quotes: `"state space attractors"`
   - Final query editable in textarea

3. **Search**: Single Semantic Scholar API call with user's final query
   - Results sorted by relevance score (citation count + recency)

## LLM Providers

Configurable via Settings modal:

| Provider | Models | Configuration |
|----------|--------|---------------|
| **Ollama** | Auto-detected from local instance | Base URL (default: `http://localhost:11434`) |
| **OpenAI** | gpt-5.2, gpt-5-mini, gpt-5-nano | API Key required |

Toggle "Enable LLM Keyword Generation" to use simple extraction (no LLM).

## Settings (electron-store)

```typescript
{
  llmProvider: 'ollama' | 'openai',
  ollamaBaseUrl: string,
  ollamaModel: string,
  openaiApiKey: string,
  openaiModel: string,
  enableLlmValidation: boolean,
  semanticScholarApiKey: string,  // Optional, for higher rate limits
}
```

## Key Implementation Details

### Keyword Extraction Prompt
Located in `main.ts` (`KEYWORD_BAG_PROMPT`). Instructs LLM to:
- Extract noun phrases only (no verbs/hedging)
- Convert abbreviations to canonical academic forms
- Return structured JSON with term categories

### Semantic Scholar API
- Endpoint: `https://api.semanticscholar.org/graph/v1/paper/search`
- Fields: paperId, title, abstract, year, authors, venue, citationCount, isOpenAccess, externalIds
- Optional API key header: `x-api-key` (for higher rate limits)

### Relevance Score (0-100)
- Citation count: max 70 pts (log scale)
- Recency: max 20 pts (≤3 years: 20, ≤5: 15, ≤10: 10, else: 5)
- Base: 10 pts

### LLM Response Parsing
`CitationService.parseKeywordBag()` handles:
- Direct JSON parsing
- Markdown code block stripping (` ```json ... ``` `)

## External Links

- External URLs (DOI links) open in system default browser via `shell.openExternal()`
- Configured in `main.ts` using `setWindowOpenHandler`

## Path Alias

`@/*` maps to `src/*` (configured in tsconfig.json and vite.config.ts)
