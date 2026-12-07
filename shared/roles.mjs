export const ROLE_LABELS = {
  associate: 'Associate', junior: 'Junior', graduate: 'Graduate', regular: 'Software Engineer', senior: 'Senior',
};

// Never pass descriptions here. A forbidden role anywhere in a mixed title vetoes it.
export function classifyRole(title, employmentType = '') {
  if (typeof title !== 'string' || typeof employmentType !== 'string') return [];
  const text = title.normalize('NFKC').toLowerCase().replace(/[–—−]/g, '-').replace(/\bsr\.?\s+(?=software)/g, 'senior ');
  if (/\b(intern(?:ship)?s?|trainee|technical\s+lead|tech\s+lead|lead|staff|principal|architect|engineering\s+manager)\b/i.test(text)
    || /\b(intern(?:ship)?s?|trainee)\b/i.test(employmentType)) return [];
  if (!/\bsoftware\s+engineers?\b/.test(text)) return [];
  if (/\b(?:qa|data|devops|support|test)\s+engineer\b/.test(text.replace(/software\s+engineers?/g, ''))) return [];
  const roles = new Set();
  // Shared levels: "Associate / Senior Software Engineer", "Software Engineer - Associate / Senior".
  for (const level of ['associate', 'junior', 'graduate', 'senior']) {
    if (new RegExp(`\\b${level}\\b`).test(text)) roles.add(level);
  }
  // An unqualified full role is regular, except when preceded by a shared-level list.
  for (const match of text.matchAll(/\bsoftware\s+engineers?\b/g)) {
    const prefix = text.slice(0, match.index);
    const segment = prefix.split(/[|;]/).at(-1) || '';
    const directlyQualified = /\b(?:associate|junior|graduate|senior)(?:\s*[/&,]\s*(?:associate|junior|graduate|senior))*\s+(?:(?:full[ -]?stack|front[ -]?end|back[ -]?end|mobile|cloud|platform|embedded)\s+)*$/.test(segment);
    const suffix = text.slice(match.index + match[0].length);
    const suffixLevels = /^\s*[-:(]\s*(?:associate|junior|graduate|senior)\b/.test(suffix);
    if (!directlyQualified && !suffixLevels) roles.add('regular');
  }
  return Object.keys(ROLE_LABELS).filter(role => roles.has(role));
}
