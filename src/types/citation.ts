export interface KeywordBag {
  core_terms: string[];
  population_terms: string[];
  methodology_terms: string[];
  synonyms: Record<string, string>;
  query_variants: string[];
}

export interface CitationResult {
  title: string;
  doi?: string | null;
  authors: string[];
  year?: number | null;
  venue?: string | null;
  citation_count: number;
  abstract?: string | null;
  open_access: boolean;
  semantic_scholar_id: string;
  relevance_score: number;
  // Which query variant found this paper
  matched_query?: string;
}
