import axios from 'axios';
import { KeywordBag, CitationResult } from '../../types/citation';

export class CitationService {
  private readonly SEMANTIC_SCHOLAR_BASE = 'https://api.semanticscholar.org/graph/v1/paper/search';
  private readonly FIELDS = 'paperId,title,abstract,year,authors,venue,citationCount,isOpenAccess,externalIds';
  private apiKey: string;

  constructor(apiKey: string = '') {
    this.apiKey = apiKey;
  }

  /**
   * Parse LLM output into structured keyword bag.
   */
  public parseKeywordBag(text: string): KeywordBag {
    try {
      // Strip markdown code blocks if present
      let cleanedText = text.trim();

      // Remove ```json ... ``` or ``` ... ```
      const codeBlockMatch = cleanedText.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
      if (codeBlockMatch) {
        cleanedText = codeBlockMatch[1].trim();
      }

      console.log('[CitationService] Parsing cleaned text:', cleanedText.substring(0, 200));

      const data = JSON.parse(cleanedText);
      return {
        core_terms: data.core_terms || [],
        population_terms: data.population_terms || [],
        methodology_terms: data.methodology_terms || [],
        synonyms: data.synonyms || {},
        query_variants: data.query_variants || [],
      };
    } catch (e) {
      console.error('Failed to parse keyword bag JSON:', e);
      console.error('Raw text was:', text.substring(0, 500));
      return {
        core_terms: [],
        population_terms: [],
        methodology_terms: [],
        synonyms: {},
        query_variants: [],
      };
    }
  }

  /**
   * Simple keyword extraction without LLM - fallback method
   */
  public simpleKeywordExtract(text: string): KeywordBag {
    // Remove common stop words and extract significant terms
    const stopWords = new Set([
      'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for',
      'of', 'with', 'by', 'from', 'as', 'is', 'was', 'are', 'were', 'been',
      'be', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would',
      'could', 'should', 'may', 'might', 'must', 'shall', 'can', 'this',
      'that', 'these', 'those', 'it', 'its', 'they', 'them', 'their',
      'we', 'our', 'us', 'i', 'my', 'me', 'you', 'your', 'he', 'she',
      'his', 'her', 'which', 'who', 'whom', 'what', 'when', 'where',
      'why', 'how', 'all', 'each', 'every', 'both', 'few', 'more',
      'most', 'other', 'some', 'such', 'no', 'not', 'only', 'same',
      'so', 'than', 'too', 'very', 'just', 'also', 'now', 'here',
      'there', 'then', 'if', 'because', 'although', 'while', 'during'
    ]);

    // Extract words, filter stop words, keep significant terms
    const words = text.toLowerCase()
      .replace(/[^\w\s-]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length > 3 && !stopWords.has(w));

    // Count frequency
    const freq = new Map<string, number>();
    for (const word of words) {
      freq.set(word, (freq.get(word) || 0) + 1);
    }

    // Sort by frequency and take top terms
    const sortedTerms = [...freq.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 15)
      .map(([word]) => word);

    // Create query variants by combining top terms
    const query_variants: string[] = [];
    if (sortedTerms.length >= 4) {
      query_variants.push(sortedTerms.slice(0, 6).join(' '));
      query_variants.push(sortedTerms.slice(0, 4).join(' '));
      query_variants.push(sortedTerms.slice(2, 8).join(' '));
    } else if (sortedTerms.length > 0) {
      query_variants.push(sortedTerms.join(' '));
    }

    return {
      core_terms: sortedTerms.slice(0, 5),
      population_terms: [],
      methodology_terms: [],
      synonyms: {},
      query_variants,
    };
  }

  /**
   * Search Semantic Scholar with multiple query variants and deduplicate results.
   */
  public async searchCitations(
    keywordBag: KeywordBag,
    progressCallback?: (status: string, progress: number) => void
  ): Promise<CitationResult[]> {
    const allResults = new Map<string, CitationResult>();
    const queries = keywordBag.query_variants;
    const total = queries.length;

    for (let i = 0; i < total; i++) {
      const query = queries[i];
      if (progressCallback) {
        progressCallback(`Searching: "${query.substring(0, 40)}..."`, Math.round(((i) / total) * 100));
      }

      try {
        const results = await this.searchSingleQuery(query);
        for (const paper of results) {
          // Deduplicate by Semantic Scholar ID
          if (!allResults.has(paper.semantic_scholar_id)) {
            paper.matched_query = query;
            allResults.set(paper.semantic_scholar_id, paper);
          }
        }
      } catch (error) {
        console.error(`Error searching query "${query}":`, error);
      }

      // Rate limiting: small delay between requests
      if (i < total - 1) {
        await this.delay(200);
      }
    }

    if (progressCallback) {
      progressCallback('Search complete', 100);
    }

    // Sort by relevance score (citation count weighted)
    const results = Array.from(allResults.values());
    return results.sort((a, b) => b.relevance_score - a.relevance_score);
  }

  private async searchSingleQuery(query: string): Promise<CitationResult[]> {
    try {
      const headers: Record<string, string> = { 'Accept': 'application/json' };
      if (this.apiKey) {
        headers['x-api-key'] = this.apiKey;
      }

      const resp = await axios.get(this.SEMANTIC_SCHOLAR_BASE, {
        params: {
          query: query,
          fields: this.FIELDS,
          limit: 10,
        },
        headers,
      });

      const papers = resp.data.data || [];
      return papers.map((paper: any) => this.transformPaper(paper));
    } catch (e: any) {
      // Handle rate limiting
      if (e.response?.status === 429) {
        console.warn('Rate limited by Semantic Scholar, waiting...');
        await this.delay(1000);
      }
      return [];
    }
  }

  private transformPaper(paper: any): CitationResult {
    const authors = (paper.authors || [])
      .slice(0, 5)
      .map((a: any) => a.name)
      .filter(Boolean);

    const citationCount = paper.citationCount || 0;
    const year = paper.year || null;

    // Calculate relevance score
    const relevanceScore = this.calculateRelevanceScore(citationCount, year);

    return {
      title: paper.title || '',
      doi: paper.externalIds?.DOI || null,
      authors,
      year,
      venue: paper.venue || null,
      citation_count: citationCount,
      abstract: paper.abstract || null,
      open_access: paper.isOpenAccess || false,
      semantic_scholar_id: paper.paperId,
      relevance_score: relevanceScore,
    };
  }

  private calculateRelevanceScore(citationCount: number, year: number | null): number {
    let score = 0;

    // Citation count (max 70, log scale)
    if (citationCount > 0) {
      score += Math.min(70, Math.log10(citationCount + 1) * 20);
    }

    // Recency (max 20)
    if (year) {
      const currentYear = new Date().getFullYear();
      const age = currentYear - year;
      if (age <= 3) score += 20;
      else if (age <= 5) score += 15;
      else if (age <= 10) score += 10;
      else score += 5;
    }

    // Base score for being found (10)
    score += 10;

    return Math.min(100, score);
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
