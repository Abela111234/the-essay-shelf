// Controlled, editor-assigned metadata used by the essay-matching index.
// This vocabulary is shared by the editor UI, publish validation and embeddings.

const options = (entries) => Object.freeze(entries.map(([value, label]) => Object.freeze({ value, label })));

export const THEME_TAGS = options([
  ['immigration', 'Immigration'],
  ['family', 'Family'],
  ['academic_passion', 'Academic passion'],
  ['overcoming_adversity', 'Overcoming adversity'],
  ['identity_and_culture', 'Identity and culture'],
  ['community_and_service', 'Community and service'],
  ['sports_and_competition', 'Sports and competition'],
  ['creative_pursuits', 'Creative pursuits'],
  ['first_generation', 'First generation'],
  ['socioeconomic_background', 'Socioeconomic background'],
  ['health_or_disability', 'Health or disability'],
  ['leadership', 'Leadership'],
  ['failure_and_growth', 'Failure and growth'],
]);

export const BACKGROUND_CATEGORIES = options([
  ['first_generation_college', 'First-generation college student'],
  ['immigrant_family', 'Immigrant family'],
  ['low_income', 'Low-income background'],
  ['international_student', 'International student'],
  ['rural', 'Rural background'],
  ['urban', 'Urban background'],
  ['military_family', 'Military family'],
  ['other', 'Other or not stated'],
]);

const validThemes = new Set(THEME_TAGS.map((tag) => tag.value));
const legacyThemeMap = Object.freeze({
  identity_belonging: 'identity_and_culture',
  family_relationships: 'family',
  community_service: 'community_and_service',
  intellectual_curiosity: 'academic_passion',
  academic_interest: 'academic_passion',
  challenge_resilience: 'overcoming_adversity',
  change_transition: 'failure_and_growth',
  leadership_responsibility: 'leadership',
  creativity_expression: 'creative_pursuits',
  language_culture: 'identity_and_culture',
  self_discovery: 'failure_and_growth',
  ethical_choices: 'failure_and_growth',
  learning_growth: 'failure_and_growth',
});

const legacyBackgroundMap = Object.freeze({
  first_generation: 'first_generation_college',
  international_education: 'international_student',
  rural_small_town: 'rural',
  not_stated: 'other',
  school_resource_constraints: 'other',
  family_responsibilities: 'other',
  employment_responsibilities: 'other',
  language_school_transition: 'other',
  nontraditional_academic_path: 'other',
});

export function normalizeBackgroundCategory(value) {
  const candidate = String(value ?? '').trim();
  if (BACKGROUND_CATEGORIES.some((item) => item.value === candidate)) return candidate;
  return legacyBackgroundMap[candidate] || '';
}

export function normalizeIntendedMajor(value) {
  return String(value ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').slice(0, 80).toLocaleLowerCase('en');
}

export function parseThemeTags(value) {
  let parsed = value;
  if (typeof value === 'string') {
    try { parsed = JSON.parse(value); } catch { return []; }
  }
  if (!Array.isArray(parsed)) return [];
  const normalized = parsed.map((item) => legacyThemeMap[String(item)] || String(item));
  return [...new Set(normalized.filter((item) => validThemes.has(item)))];
}
