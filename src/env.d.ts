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

interface Env {
  DB: D1Database;
  ASSETS?: { fetch(request: Request): Promise<Response> };
  PUBLIC_BASE_URL: string;
  PUBLIC_INDEXING_ENABLED: string;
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
