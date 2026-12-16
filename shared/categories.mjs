export const GROUPS = { engineering: 'Software Engineering & Full Stack', devops_cloud: 'DevOps & Cloud', ai_data: 'ML, AI & Data Science', security: 'Security' };
export const SOURCE_GROUPS = { software_engineering: 'engineering', fullstack: 'engineering', devops: 'devops_cloud', cloud: 'devops_cloud', ml_ai: 'ai_data', data_science: 'ai_data', security: 'security' };
export const categoryUrl = category => `https://eight5.lk/jobs?category=${category}&posted=week`;
const families = {
 engineering: /\b(?:software\s+(?:engineers?|developers?)|web\s+developers?|full[ -]?stack(?:\s+software)?\s+(?:developers?|engineers?)|(?:front[ -]?end|back[ -]?end|mobile(?: app)?|android|ios|application)(?:\s+software)?\s+(?:developers?|engineers?))\b/i,
 devops_cloud: /\b(?:devops|devsecops|sre|site reliability|platform|infrastructure|systems?|network|cloud|azure|aws|gcp|kubernetes)\b/i,
 ai_data: /\b(?:ai|ml|machine learning|genai|generative ai|data|analytics|business intelligence|bi|power bi)\b/i,
 security: /\b(?:cyber[ -]?security|security|soc|devsecops|appsec)\b/i,
};
export function categoryLevels(title, employmentType = '', group = 'engineering', seniority = '') {
 if (typeof title !== 'string' || !families[group]) return [];
 const text=title.normalize('NFKC').toLowerCase().replace(/\bfull\?stack\b/g,'full stack').replace(/[\u2010-\u2015]/g,'-').replace(/\b(?:sr|snr)\.?(?=\s|\/)/g,'senior');
 if (/\b(?:intern(?:ship)?s?|trainee|lead(?:er)?|staff|principal|architect|manager|director|head|chief|lecturer|teacher|instructor|demonstrator|recruiter|sales|guard|secretary|receptionist)\b/.test(text)
  || /\b(?:intern(?:ship)?s?|trainee)\b/i.test(employmentType)
  || /\b(?:lead|staff|principal|architect|manager|director|head|chief|executive)\b/i.test(seniority)) return [];
 if (!families[group].test(text)) return [];
 if (group!=='engineering' && !/\b(?:engineers?|developers?|administrators?|analysts?|scientists?|consultants?|specialists?|sre)\b/.test(text)) return [];
 if (group==='security' && /\b(?:physical|guard|watchman)\b/.test(text)) return [];
 const levels=['associate','junior','graduate'].filter(level=>new RegExp(`\\b${level}\\b`).test(text));
 const senior=/\bsenior\b/.test(text);
 if(senior && /\bregular\b/.test(text)) levels.push('regular');
 if (senior && !levels.length) {
  const segments=text.split(/\s*\/\s*|\s*\|\s*/);
  const fullRole=segment=>families[group].test(segment)&&/\b(?:engineers?|developers?|administrators?|analysts?|scientists?|consultants?|specialists?|sre)\b/.test(segment);
  if (segments.some(segment=>fullRole(segment)&&/\bsenior\b/.test(segment))&&segments.some(segment=>fullRole(segment)&&!/\bsenior\b/.test(segment))) levels.push('regular');
 }
 if (!senior && !levels.length) levels.push('regular');
 if (/\bsenior\b/i.test(seniority) && !senior) return [];
 return levels;
}
/** @returns {string[]} */
export function jobGroups(job) {
 return job.groups || ['engineering'];
}
/** @returns {string[]} */
export function jobLevels(job) {
 return [...new Set(jobGroups(job).flatMap(group=>categoryLevels(job.title,job.employmentType||'',group,job.seniority||'')))];
}
