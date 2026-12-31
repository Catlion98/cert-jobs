// 자격증 이름으로 공고를 고르는 규칙 (PRD 3절 "검색 규칙")

export const squash = (text) => String(text ?? '').replace(/\s+/g, '').toLowerCase();

// "실내건축기사" 안의 "건축기사"처럼 다른 자격증 이름의 일부이면 제외한다.
// 다만 "또는전기기사"처럼 이어 주는 말이 붙은 경우는 인정한다.
const JOINERS = /(및|또는|혹은|이나|관련|이상|소지자|국가기술자격)$/;

function findAt(line, cert) {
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
    return [start, at[i + target.length - 1] + 1];
  }
  return null;
}

const ROOM = 60; // 자격증 이름 앞뒤로 보여 줄 글자 수

export function mentionsIn(text, cert, where) {
  const found = [];
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    const hit = findAt(line, cert);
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

export function search(postings, cert, today = todayInKorea()) {
  return postings
    .filter((p) => !p.deadline || p.deadline >= today)
    .map(({ qualification, preference, ...job }) => ({
      ...job,
      daysLeft: job.deadline ? Math.round((asTime(job.deadline) - asTime(today)) / 864e5) : null,
      mentions: [
        ...mentionsIn(qualification, cert, '지원자격'),
        ...mentionsIn(preference, cert, '우대사항'),
      ],
    }))
    .filter((job) => job.mentions.length)
    .sort((a, b) => (a.deadline || '99999999').localeCompare(b.deadline || '99999999'));
}
