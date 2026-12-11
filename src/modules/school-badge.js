import {h} from './shared-ui.js';
import catalog from './school-catalog.js';

const schools = Object.freeze(catalog.map(row => Object.freeze(row)));
const byId = new Map(schools.map(school => [school.id, school]));
const sizes = {sm:24, md:32, lg:48};

export function findSchool(schoolId) {
  return byId.get(schoolId);
}

export function listSchools() {
  return schools;
}

export function renderSchoolBadge(creator, {size = 'sm', overlay = true} = {}) {
  const school = findSchool(creator?.schoolId);
  if (!school?.verified || !school.emblemUrl) return '';

  const dimension = Object.hasOwn(sizes, size) ? sizes[size] : sizes.sm;
  const className = overlay ? 'school-badge school-badge-overlay' : 'school-badge';
  return `<span class="${className}" title="${h(school.name)}"><img src="${h(school.emblemUrl)}" alt="${h(school.name)}校徽" width="${dimension}" height="${dimension}" loading="lazy" decoding="async"></span>`;
}
