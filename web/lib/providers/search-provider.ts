export type SearchDocument = {
  id: string;
  ownerId: string;
  source: string;
  title: string;
  body: string;
  ref?: string;
  createdAt?: string;
};

export type SearchResult = {
  id: string;
  title: string;
  snippet: string;
  score: number;
  ref?: string;
};

export interface SearchProvider {
  index(document: SearchDocument): Promise<void>;
  search(query: { ownerId: string; text: string; limit?: number }): Promise<SearchResult[]>;
  remove(id: string): Promise<void>;
}
