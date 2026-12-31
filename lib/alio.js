// 공공데이터포털 "재정경제부_공공기관 채용정보 조회서비스"에서 접수 중인 공고를 모두 받아 온다.
const ENDPOINT = 'https://apis.data.go.kr/1051000/recruitment/list';
const PAGE_SIZE = 100;
const MAX_PAGES = 30;
const KEEP_MS = 60 * 60 * 1000; // 받아 온 공고를 1시간 동안 다시 쓴다

// 오류 응답에서 정해진 오류 이름과 번호만 골라낸다. 본문에 키가 섞여 있을 수 있어 그대로 남기지 않는다.
function reasonOf(text) {
  const names = text.match(/\b(?:SERVICE|LIMITED|UNREGISTERED|BLACKLIST|DEADLINE|TEMPORARILY|INVALID|NO|HTTP|DB|APPLICATION|UNKNOWN)_[A-Z_]{3,60}\b/g) ?? [];
  const code = text.match(/returnReasonCode\W{1,5}(\d{1,3})\b/)?.[1];
  const plain = text.match(/^\s*(Forbidden|Unauthorized|Unexpected errors?|API not found|API rate limit exceeded)\b/i)?.[1];
  return [...new Set(names), code && `코드 ${code}`, plain].filter(Boolean).join(', ') || '이유를 알 수 없음';
}

async function getPage(key, pageNo, fetcher) {
  const query = new URLSearchParams({
    serviceKey: key, resultType: 'json', ongoingYn: 'Y', numOfRows: PAGE_SIZE, pageNo,
  });
  const res = await fetcher(`${ENDPOINT}?${query}`, { signal: AbortSignal.timeout(10000) });
  const text = await res.text();
  if (!res.ok) throw new Error(`공공데이터포털 응답 ${res.status} (${reasonOf(text)})`);
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error(`공공데이터포털 응답을 읽지 못함 (${reasonOf(text)})`);
  }
  if (Number(body.resultCode) !== 200 || !Array.isArray(body.result)) {
    throw new Error(`공공데이터포털 결과 코드 ${body.resultCode}`);
  }
  return body;
}

const safeUrl = (url, id) =>
  /^https?:\/\//i.test(url ?? '') ? url : `https://job.alio.go.kr/recruitview.do?idx=${encodeURIComponent(id)}`;

const toPosting = (r) => ({
  id: String(r.recrutPblntSn),
  title: r.recrutPbancTtl ?? '',
  org: r.instNm ?? '',
  region: String(r.workRgnNmLst ?? '').split(',').join(', '),
  deadline: String(r.pbancEndYmd ?? '').replace(/\D/g, ''),
  url: safeUrl(r.srcUrl, r.recrutPblntSn),
  qualification: r.aplyQlfcCn ?? '',
  preference: [...new Set([r.prefCondCn, r.prefCn].filter(Boolean))].join('\n'),
});

export async function fetchPostings(rawKey, fetcher = fetch) {
  // 포털은 같은 키를 두 가지 모양으로 준다. 이미 변환된 키(%가 있는 것)는 원래대로 되돌린다.
  const key = rawKey.includes('%') ? decodeURIComponent(rawKey) : rawKey;
  const first = await getPage(key, 1, fetcher);
  const pages = Math.min(MAX_PAGES, Math.ceil(Number(first.totalCount) / PAGE_SIZE));
  const rows = [...first.result];
  for (let p = 2; p <= pages; p += 3) {
    const nums = [p, p + 1, p + 2].filter((n) => n <= pages);
    const bodies = await Promise.all(nums.map((n) => getPage(key, n, fetcher)));
    bodies.forEach((b) => rows.push(...b.result));
  }
  const list = [...new Map(rows.map((r) => [r.recrutPblntSn, toPosting(r)])).values()];
  if (list.length < Number(first.totalCount)) console.warn(`공고 ${first.totalCount}건 가운데 ${list.length}건만 받았습니다.`);
  return list;
}

let kept = null;
export function getPostings(key) {
  if (!kept || Date.now() - kept.at > KEEP_MS) {
    const mine = { at: Date.now(), list: fetchPostings(key) };
    kept = mine;
    mine.list.catch(() => { if (kept === mine) kept = null; }); // 실패한 결과는 다시 쓰지 않는다
  }
  return kept.list;
}
