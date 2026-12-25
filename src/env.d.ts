/// <reference types="astro/client" />

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(columnName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[]; success: boolean; meta: Record<string, unknown> }>;
  run<T = Record<string, unknown>>(): Promise<{ success: boolean; meta: Record<string, unknown>; results?: T[] }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface WorkersAiEmbeddingResult {
  data?: number[][];
  shape?: number[];
}

interface WorkersAiBinding {
  run(model: string, input: { text: string | string[]; pooling?: 'mean' | 'cls' }): Promise<WorkersAiEmbeddingResult>;
}

interface VectorizeVector {
  id: string;
  values: number[];
  metadata?: Record<string, string | number | boolean | string[]>;
}

interface VectorizeMatch {
  id: string;
  score: number;
  metadata?: Record<string, string | number | boolean | string[]>;
}

interface VectorizeIndex {
  upsert(vectors: VectorizeVector[]): Promise<{ mutationId?: string }>;
  query(vector: number[], options?: {
    topK?: number;
    returnMetadata?: 'none' | 'indexed' | 'all';
    filter?: Record<string, unknown>;
  }): Promise<{ matches?: VectorizeMatch[] }>;
  deleteByIds(ids: string[]): Promise<{ mutationId?: string }>;
  describe(): Promise<{ dimensions: number; metric: string }>;
}

interface WorkersRateLimitBinding {
  limit(input: { key: string }): Promise<{ success: boolean }>;
}

interface Env {
  DB: D1Database;
  SUBMISSION_RATE_LIMITER?: WorkersRateLimitBinding;
  MATCHING_RATE_LIMITER?: WorkersRateLimitBinding;
  RATE_LIMIT_REQUIRED: string;
  ASSETS?: { fetch(request: Request): Promise<Response> };
  PUBLIC_BASE_URL: string;
  PUBLIC_INDEXING_ENABLED: string;
  ESSAY_MATCHING_ENABLED: string;
  ESSAY_EMBEDDING_ENABLED: string;
  AI?: WorkersAiBinding;
  ESSAY_VECTORS?: VectorizeIndex;
  ACCESS_TEAM_DOMAIN: string;
  ACCESS_AUD: string;
  TURNSTILE_SITE_KEY: string;
  TURNSTILE_SECRET_KEY: string;
  DATA_ENCRYPTION_KEY: string;
  DATA_ENCRYPTION_KEY_PREVIOUS?: string;
  EMAIL_HASH_KEY: string;
  RESEND_API_KEY: string;
  EMAIL_FROM: string;
  BOOTSTRAP_ADMIN_EMAIL?: string;
}

declare module 'cloudflare:workers' {
  export const env: Env;
}

declare namespace App {
  interface Locals {
    cspNonce: string;
    cfContext: ExecutionContext;
  }
}
