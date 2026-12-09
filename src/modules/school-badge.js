import {h} from './shared-ui.js';
import catalog from './school-catalog.js';

const schools = Object.freeze(catalog.map(row => Object.freeze(row)));
const byId = new Map(schools.map(school => [school.id, school]));
const sizes = {sm:24, md:32, lg:48};
const marks = [
  '<path d="M9 9h6m-3-3v6"/>',
  '<path d="M8 11l4-5 4 5M10 11l2-2 2 2"/>',
  '<path d="M8 7h8v4H8zm4 0v4"/>',
  '<path d="m8 10 4-3 4 3m-6 1h4"/>',
  '<path d="M8 8q4 5 8 0M9 6l3 2 3-2"/>',
  '<path d="m8 9 4-3 4 3-4 3z"/>'
];

export function findSchool(schoolId) {
  return byId.get(schoolId);
}

export function listSchools() {
  return schools;
}

export function renderSchoolBadge(creator, {size = 'sm', overlay = true} = {}) {
  const school = findSchool(creator?.schoolId);
  const name = school?.name || String(creator?.schoolName ?? '').trim();
  if (!name) return '';

  const dimension = Object.hasOwn(sizes, size) ? sizes[size] : sizes.sm;
  const className = overlay ? 'school-badge school-badge-overlay' : 'school-badge';
  const color = school?.color || '#36556B';
  const accent = school?.accent || '#79A8BC';
  const code = school ? school.abbr : Array.from(name)[0];
  const markIndex = school ? Array.from(school.id).reduce((sum, letter) => sum + letter.codePointAt(0), 0) : 0;
  const face = school && markIndex % 2 === 0
    ? '<path d="M4 4l8-2 8 2v7c0 5-3 8.5-8 11-5-2.5-8-6-8-11z"/>'
    : '<circle cx="12" cy="12" r="10"/>';
  const mark = school
    ? marks[markIndex % marks.length]
    : '<path d="m7 8 5-2.5L17 8l-5 2.5zM9 9.2v2l3 1.3 3-1.3v-2m2-1.2v3"/>';
  const fontSize = code.length > 4 ? 3 : school ? 3.8 : 5;

  return `<span class="${className}"><svg xmlns="http://www.w3.org/2000/svg" width="${dimension}" height="${dimension}" viewBox="0 0 24 24" role="img" aria-label="${h(name)}"><title>${h(name)}</title><g fill="${h(color)}" stroke="${h(accent)}" stroke-width="1.2">${face}</g><g fill="none" stroke="#fff" stroke-width="0.85" stroke-linecap="round" stroke-linejoin="round">${mark}</g><text x="12" y="17" text-anchor="middle" fill="#fff" font-family="sans-serif" font-size="${fontSize}" font-weight="700">${h(code)}</text></svg></span>`;
}
