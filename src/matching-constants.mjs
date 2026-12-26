// Keep model, vector and live-feature limits in one place.
export const MATCHING_MODEL_ID = '@cf/baai/bge-base-en-v1.5';
export const MATCHING_VECTOR_DIMENSIONS = 768;
export const MATCHING_VECTOR_METRIC = 'cosine';
export const MATCHING_MAX_INPUT_TOKENS = 512;
export const MATCHING_MAX_THEME_TAGS = 13;
export const MATCHING_MIN_PUBLISHED_ESSAYS = 40;
export const MATCHING_MIN_SIMILARITY = 0.55;
export const MATCHING_MAX_EMBEDDING_CHARS = 1400;
export const MATCHING_MAX_EMBEDDING_ATTEMPTS = 3;
export const MATCHING_EMBEDDING_BATCH_SIZE = 5;
export const MATCHING_EMBEDDING_LEASE_MS = 2 * 60 * 1000;
export const MATCHING_MAX_QUERY_CHARS = 1000;
export const MATCHING_RESULT_LIMIT = 5;
