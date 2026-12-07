import { describe, it, expect } from 'vitest';
import { classifyRole } from '../shared/roles.mjs';

describe('original-title role eligibility', () => {
  it.each([
    ['Associate Software Engineer', ['associate']],
    ['Software Engineer', ['regular']],
    ['Senior Software Engineer', ['senior']],
    ['Junior Software Engineer', ['junior']],
    ['Graduate Software Engineer', ['graduate']],
    ['Software Engineer / Associate Software Engineer', ['associate', 'regular']],
    ['Software Engineer/ Senior Software Engineer (Java & React)', ['regular', 'senior']],
    ['Associate / Senior Software Engineer', ['associate', 'senior']],
    ['Software Engineer – Associate / Senior', ['associate', 'senior']],
    ['Software Engineer (Java / Spring Boot)', ['regular']],
    ['Full Stack Software Engineer', ['regular']],
    ['Senior Full Stack Software Engineer', ['senior']],
    ['Junior Backend Software Engineer', ['junior']],
    ['Sr. Software Engineer', ['senior']],
    ['SENIOR SOFTWARE ENGINEER - .NET (Contract)', ['senior']],
    ['Software Engineer - Frontend (React.js / Next.js)', ['regular']],
  ])('%s', (title, roles) => expect(classifyRole(title)).toEqual(roles));
  it.each(['Software Engineer – Associate / Intern', 'Software Engineer (Intern)', 'Intern Software Engineer', 'Technical Lead', 'Tech Lead', 'Lead Software Engineer', 'Staff Software Engineer', 'Principal Software Engineer', 'Software Architect', 'Engineering Manager', 'Senior Software Engineer / Technical Lead', 'Demonstrator - Software Engineering', 'QA Engineer', 'Software Engineer / QA Engineer', 'Trainee Software Engineer'])('excludes %s', title => expect(classifyRole(title)).toEqual([]));
  it('uses structured employment type as an internship veto', () => expect(classifyRole('Software Engineer', 'Internship')).toEqual([]));
  it('does not take descriptions as eligibility input', () => {
    expect(classifyRole('Associate Software Engineer', 'Full-time')).toEqual(['associate']);
    expect(classifyRole('QA Engineer', 'Full-time')).toEqual([]);
  });
});
