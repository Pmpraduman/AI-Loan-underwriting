import fs from 'fs';
import path from 'path';
import type {
  AuditEvent,
  BatchIngestRun,
  DataConnectorConfig,
  DataSyncLog,
  LoanApplication,
  PolicyDocument,
  PolicyRule,
} from '../src/types/underwriting.ts';

export interface UnderwriteDatabase {
  applications: LoanApplication[];
  policies: PolicyDocument[];
  rules: PolicyRule[];
  auditEvents: AuditEvent[];
  batchRuns?: BatchIngestRun[];
  connectors?: DataConnectorConfig[];
  syncLogs?: DataSyncLog[];
  settings: {
    institutionName: string;
    baselineTatMinutes: number;
    targetTatReductionPercent: number;
    defaultInterestRate: number;
    awsTextractStatus: 'Not Connected (Using Gemini Multimodal Document Understanding)';
    creditBureauMode: 'Simulated Mock Adapter';
  };
}

export interface StorageAdapter {
  readDb(): UnderwriteDatabase;
  writeDb(db: UnderwriteDatabase): void;
  getUploadsDir(): string;
  isInitialized(): boolean;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const DB_FILE = path.resolve(DATA_DIR, 'underwriteai-db.json');

export class JsonFileStorageAdapter implements StorageAdapter {
  private cache: UnderwriteDatabase | null = null;

  constructor() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }

  isInitialized(): boolean {
    return fs.existsSync(DB_FILE);
  }

  getUploadsDir(): string {
    return UPLOADS_DIR;
  }

  readDb(): UnderwriteDatabase {
    if (this.cache) {
      return this.cache;
    }
    if (!fs.existsSync(DB_FILE)) {
      const empty: UnderwriteDatabase = {
        applications: [],
        policies: [],
        rules: [],
        auditEvents: [],
        batchRuns: [],
        connectors: [],
        syncLogs: [],
        settings: {
          institutionName: 'Demo Finance Ltd.',
          baselineTatMinutes: 145,
          targetTatReductionPercent: 40,
          defaultInterestRate: 11.75,
          awsTextractStatus: 'Not Connected (Using Gemini Multimodal Document Understanding)',
          creditBureauMode: 'Simulated Mock Adapter',
        },
      };
      this.writeDb(empty);
      return empty;
    }
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as UnderwriteDatabase;
    if (!Array.isArray(parsed.batchRuns)) {
      parsed.batchRuns = [];
    }
    if (!Array.isArray(parsed.connectors)) {
      parsed.connectors = [];
    }
    if (!Array.isArray(parsed.syncLogs)) {
      parsed.syncLogs = [];
    }
    this.cache = parsed;
    return this.cache;
  }

  writeDb(db: UnderwriteDatabase): void {
    this.cache = db;
    const tmpPath = `${DB_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf-8');
    fs.renameSync(tmpPath, DB_FILE);
  }
}

export const storage: StorageAdapter = new JsonFileStorageAdapter();
