// Controlled, editor-assigned metadata used for anonymous essay matching.
// Keep this taxonomy limited to essay-relevant themes and optional educational context.
// Never infer a background category that the essay does not clearly support.

const options = (entries) => Object.freeze(entries.map(([value, label]) => Object.freeze({ value, label })));

export const THEME_TAGS = options([
  ['identity_belonging', 'Identity and belonging'],
  ['family_relationships', 'Family and relationships'],
  ['community_service', 'Community and service'],
  ['intellectual_curiosity', 'Intellectual curiosity'],
  ['academic_interest', 'Academic interests'],
  ['challenge_resilience', 'Challenge and resilience'],
  ['change_transition', 'Change and transition'],
  ['leadership_responsibility', 'Leadership and responsibility'],
  ['creativity_expression', 'Creativity and expression'],
  ['language_culture', 'Language and culture'],
  ['ambition_purpose', 'Ambition and purpose'],
  ['self_discovery', 'Self-discovery'],
  ['ethical_choices', 'Ethical choices'],
  ['learning_growth', 'Learning and growth'],
]);

export const BACKGROUND_CATEGORIES = options([
  ['not_stated', 'Not stated or not central'],
  ['first_generation', 'First-generation educational path'],
  ['international_education', 'International educational context'],
  ['rural_small_town', 'Rural or small-town schooling'],
  ['school_resource_constraints', 'Limited school resources'],
  ['family_responsibilities', 'Family or caregiving responsibilities'],
  ['employment_responsibilities', 'Work or employment responsibilities'],
  ['language_school_transition', 'Language or school transition'],
  ['nontraditional_academic_path', 'Nontraditional academic path'],
]);

export const INTENDED_MAJORS = options([
  ['computer_science', 'Computer science'],
  ['engineering', 'Engineering'],
  ['mathematics', 'Mathematics'],
  ['physics', 'Physics'],
  ['biology', 'Biology'],
  ['chemistry', 'Chemistry'],
  ['environmental_science', 'Environmental science'],
  ['medicine_health', 'Medicine and health'],
  ['economics', 'Economics'],
  ['business', 'Business'],
  ['psychology', 'Psychology'],
  ['political_science', 'Political science'],
  ['history', 'History'],
  ['literature_language', 'Literature and languages'],
  ['education', 'Education'],
  ['arts_design', 'Arts and design'],
  ['law_policy', 'Law and public policy'],
  ['interdisciplinary', 'Interdisciplinary or undecided'],
]);

export function parseThemeTags(value) {
  if (Array.isArray(value)) return value.filter((item) => THEME_TAGS.some((tag) => tag.value === item));
  if (typeof value !== 'string' || !value) return [];
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => THEME_TAGS.some((tag) => tag.value === item));
  } catch {
    return [];
  }
}
