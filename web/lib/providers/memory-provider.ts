export type MemoryEntry = {
  id: string;
  ownerId: string;
  kind: string;
  text: string;
  source: "user" | "agent" | "system";
  createdAt: string;
};

export type MemoryQuery = {
  ownerId: string;
  kind?: string;
  text?: string;
  limit?: number;
};

export interface MemoryProvider {
  list(query: MemoryQuery): Promise<MemoryEntry[]>;
  upsert(entry: Omit<MemoryEntry, "id" | "createdAt"> & { id?: string }): Promise<MemoryEntry>;
  remove(id: string): Promise<void>;
}
