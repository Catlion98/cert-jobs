// 자격증 이름으로 공고를 고르는 규칙 (PRD 3절 "검색 규칙")

export const squash = (text) => String(text ?? '').replace(/\s+/g, '').toLowerCase();

// "실내건축기사" 안의 "건축기사"처럼 다른 자격증 이름의 일부이면 제외한다.
// 다만 "또는전기기사"처럼 이어 주는 말이 붙은 경우는 인정한다.
const JOINERS = /(및|또는|혹은|이나|관련|이상|소지자|국가기술자격)$/;

// 줄임말과 정식 이름을 함께 찾는다
const SAME = [
  ['SQLD', 'SQL개발자'], ['SQLP', 'SQL전문가'],
  ['ADsP', '데이터분석준전문가'], ['ADP', '데이터분석전문가'],
  ['DAsP', '데이터아키텍처준전문가'], ['DAP', '데이터아키텍처전문가'],
  ['ITQ', '정보기술자격'], ['GTQ', '그래픽기술자격'], ['CPPG', '개인정보관리사'],
  ['CSLeaders', 'CS리더스관리사'], ['DIAT', '디지털정보활용능력'], ['SMAT', '서비스경영자격'],
].map((names) => names.map(squash));

function findAt(line, cert) {
  const names = SAME.find((group) => group.includes(squash(cert))) ?? [cert];
  return names.map((name) => findName(line, name)).filter(Boolean).sort((a, b) => a[0] - b[0])[0] ?? null;
}

function findName(line, cert) {
  const target = squash(cert);
  if (!target) return null;
  const at = []; // 공백을 뺀 글자마다 원래 위치를 기억한다
  let flat = '';
  [...line.matchAll(/\S/g)].forEach((m) => {
    flat += m[0].toLowerCase();
    at.push(m.index);
  });
  for (let i = flat.indexOf(target); i >= 0; i = flat.indexOf(target, i + 1)) {
    const start = at[i];
    const before = line.slice(0, start);
    if (/[가-힣a-z0-9]$/i.test(before) && !JOINERS.test(before)) continue;
    const end = at[i + target.length - 1] + 1;
    if (/[a-z]$/.test(target) && /^[a-z]/i.test(line.slice(end))) continue; // "ADP"가 "ADPX"에 걸리지 않게 한다
    return [start, end];
  }
  return null;
}

// ── 관련 공고: "전기 분야 기사"처럼 분야와 등급을 나누어 적은 경우 ──
const GRADES = ['기능사', '산업기사', '기사', '기능장', '기술사']; // 뒤로 갈수록 높은 등급으로 본다
const NEAR = 25; // 분야와 등급이 떨어져 있어도 되는 글자 수
const LINKS = '분야|관련|계열|직무|직렬|업무|및|또는|혹은|이나|등|의|이상';
const startsWord = (line, i) => !/[가-힣a-z0-9]$/i.test(line.slice(0, i)) || JOINERS.test(line.slice(0, i));

function findRelated(line, cert) {
  const [, field, grade] = squash(cert).replace(/\(.*?\)/g, '').match(/^(.{2,}?)(산업기사|기능사|기능장|기술사|기사)$/) ?? [];
  if (!field) return null;
  const at = [];
  let flat = '';
  [...line.matchAll(/\S/g)].forEach((m) => { flat += m[0].toLowerCase(); at.push(m.index); });

  // 분야 이름이 따로 쓰인 위치. "전기공사", "전기자동차"의 "전기"는 제외한다.
  const fields = [];
  const after = new RegExp(`^([^가-힣a-z0-9]|$|직(?!업)|${LINKS}|산업기사|기능사|기능장|기술사|기사)`);
  for (let i = flat.indexOf(field); i >= 0; i = flat.indexOf(field, i + 1)) {
    if (startsWord(line, at[i]) && after.test(flat.slice(i + field.length))) fields.push([i, i + field.length]);
  }
  if (!fields.length) return null;

  for (const m of flat.matchAll(/산업\)?기사|기능사|기능장|기술사|기사/g)) {
    const start = m.index;
    const end = start + m[0].length;
    const before = flat.slice(0, start);
    const rest = flat.slice(end);
    // "정보처리기사"처럼 다른 자격증 이름에 붙은 등급은 제외한다
    const alone = !/[가-힣a-z0-9]$/.test(before) || new RegExp(`(${LINKS})$`).test(before) || fields.some(([, e]) => e === start);
    if (!alone) continue;
    // "(산업)기사"는 산업기사와 기사를 함께 가리킨다. 낮은 등급도 "이상"이 붙으면 해당한다.
    const named = m[0] === '산업)기사' ? ['산업기사', '기사'] : [m[0]];
    const orHigher = /^(등급)?(자격증?)?(소지자)?이상/.test(rest);
    const fits = named.includes(grade) || (orHigher && named.some((g) => GRADES.indexOf(g) < GRADES.indexOf(grade)));
    if (!fits) continue;
    const list = rest.match(/^\([^)]*|^:.*/)?.[0].length ?? 0; // "기사(전기, 기계)", "기사: 전기·기계"
    const near = fields.find(([s, e]) => (e <= start && start - e <= NEAR) || (s >= end && s < end + list));
    if (near) return [at[Math.min(near[0], start)], at[Math.max(near[1], end) - 1] + 1];
  }
  return null;
}

const ROOM = 60; // 자격증 이름 앞뒤로 보여 줄 글자 수

export function mentionsIn(text, cert, where, find = findAt) {
  const found = [];
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    const hit = find(line, cert);
    if (!hit) continue;
    const [start, end] = hit;
    found.push({
      where,
      before: (start > ROOM ? '…' : '') + line.slice(Math.max(0, start - ROOM), start),
      match: line.slice(start, end),
      after: line.slice(end, end + ROOM) + (line.length > end + ROOM ? '…' : ''),
    });
    if (found.length === 2) break;
  }
  return found;
}

// 한국 날짜를 YYYYMMDD로 만든다
export const todayInKorea = (now = Date.now()) =>
  new Date(now + 9 * 3600e3).toISOString().slice(0, 10).replaceAll('-', '');

const asTime = (d) => Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8));

export const open = (postings, today = todayInKorea()) => postings.filter((p) => !p.deadline || p.deadline >= today);

function pick(postings, cert, today, find) {
  return open(postings, today)
    .map(({ qualification, preference, ...job }) => ({
      ...job,
      daysLeft: job.deadline ? Math.round((asTime(job.deadline) - asTime(today)) / 864e5) : null,
      mentions: [
        ...mentionsIn(qualification, cert, '지원자격', find),
        ...mentionsIn(preference, cert, '우대사항', find),
      ],
    }))
    .filter((job) => job.mentions.length)
    .sort((a, b) => (a.deadline || '99999999').localeCompare(b.deadline || '99999999'));
}

export const search = (postings, cert, today = todayInKorea()) => pick(postings, cert, today, findAt);

// 자격증 이름이 그대로 적힌 공고는 빼고 돌려준다
export function searchRelated(postings, cert, today = todayInKorea()) {
  const exact = new Set(search(postings, cert, today).map((job) => job.id));
  return pick(postings.filter((p) => !exact.has(p.id)), cert, today, findRelated);
}
