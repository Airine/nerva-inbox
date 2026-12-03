import type { ActionLedgerEntry } from "../types";

export type AuditEntryInput = Omit<ActionLedgerEntry, "id" | "createdAt"> & {
  id?: string;
  createdAt?: string;
};

export type AuditQuery = {
  decisionItemId?: string;
  runtimeRunId?: string;
  action?: string;
  limit?: number;
};

export interface AuditProvider {
  append(entry: AuditEntryInput): Promise<ActionLedgerEntry>;
  list(query?: AuditQuery): Promise<ActionLedgerEntry[]>;
}

export class SnapshotAuditProvider implements AuditProvider {
  constructor(
    private readonly appendEntry: (entry: AuditEntryInput) => ActionLedgerEntry,
    private readonly listEntries: (query?: AuditQuery) => ActionLedgerEntry[]
  ) {}

  async append(entry: AuditEntryInput): Promise<ActionLedgerEntry> {
    return this.appendEntry(entry);
  }

  async list(query?: AuditQuery): Promise<ActionLedgerEntry[]> {
    return this.listEntries(query);
  }
}
