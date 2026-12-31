import test from 'node:test';
import assert from 'node:assert/strict';
import { search, searchRelated, mentionsIn } from '../lib/match.js';
import { samplePostings } from '../lib/sample.js';
import { fetchPostings } from '../lib/alio.js';

const names = (cert) => search(samplePostings(), cert).map((j) => j.org);

test('띄어쓰기를 무시하고 찾으며, 마감된 공고를 빼고 마감일 순으로 정렬한다', () => {
  assert.deepEqual(names('전기기사'), ['예시전력공사', '예시시설관리공단']);
  assert.deepEqual(names('전기 기사'), names('전기기사'));
});
test('다른 자격증 이름의 일부는 제외한다', () => {
  assert.deepEqual(names('건축기사'), ['예시건설안전원']);
  assert.equal(mentionsIn('산업기사또는전기기사 소지자', '전기기사', '').length, 1);
});
test('지원자격과 우대사항을 구분한다', () => {
  assert.deepEqual(search(samplePostings(), '정보처리기사').map((j) => j.mentions[0].where), ['우대사항', '지원자격']);
});
test('줄임말과 정식 이름을 서로 찾고, 다른 영문 단어의 일부는 제외한다', () => {
  const hit = (line, cert) => mentionsIn(line, cert, '')[0]?.match;
  assert.equal(hit('우대: SQL 개발자, 정보처리기사', 'SQLD'), 'SQL 개발자');
  assert.equal(hit('SQLD 또는 ADsP 소지자', '데이터분석 준전문가'), 'ADsP');
  assert.equal(hit('데이터분석 전문가(ADP)', 'ADsP'), undefined);
  assert.equal(hit('ADPX 운영 경험', 'ADP'), undefined);
  assert.equal(hit('ITQ정보기술자격증(한글, 엑셀)', 'ITQ'), 'ITQ');
});
test('없는 자격증은 빈 목록이다', () => assert.deepEqual(names('가나다기사'), []));
test('오늘 마감하는 공고는 남긴다', () => {
  const p = [{ deadline: '20261231', qualification: '전기기사' }];
  assert.equal(search(p, '전기기사', '20261231')[0].daysLeft, 0);
  assert.equal(search(p, '전기기사', '20270101').length, 0);
});
test('여러 쪽을 모두 받아 중복을 없애고, 오류 응답이면 실패한다', async () => {
  const asked = [];
  const fake = async (url) => {
    const q = new URL(url).searchParams;
    asked.push(q.get('serviceKey'));
    const n = +q.get('pageNo');
    const result = [{ recrutPblntSn: n, instNm: '가', pbancEndYmd: '20270105', srcUrl: 'javascript:1', aplyQlfcCn: '전기기사' }, { recrutPblntSn: 1 }];
    return new Response(JSON.stringify({ resultCode: 200, totalCount: 450, result }));
  };
  const list = await fetchPostings('a%2Bb', fake);
  assert.equal(list.length, 5);
  assert.deepEqual([...new Set(asked)], ['a+b']);
  assert.match(list[1].url, /^https:\/\/job\.alio\.go\.kr/);
  await assert.rejects(fetchPostings('k', async () => new Response('<xml/>')));
});

test('거절 이유는 남기고 키는 남기지 않는다', async () => {
  const key = 'SERVICE_secretKEY123';
  const xml = `<e><errMsg>SERVICE ERROR</errMsg><returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg><returnReasonCode>30</returnReasonCode><k>${key}</k></e>`;
  await assert.rejects(fetchPostings(key, async () => new Response(xml, { status: 403 })), (err) => {
    assert.match(err.message, /403 \(SERVICE_KEY_IS_NOT_REGISTERED_ERROR, 코드 30\)/);
    assert.ok(!err.message.includes(key));
    return true;
  });
});

test('분야와 등급을 나누어 적은 공고를 관련 공고로 찾는다', () => {
  const mark = (line, cert) => searchRelated([{ id: 1, deadline: '', qualification: line }], cert)[0]?.mentions[0].match;
  const yes = [
    ['- [필수 자격] 기계 또는 전기 분야 기사 이상 자격 보유자(1개 이상)', '전기기사', '전기 분야 기사'],
    ['기사(기계, 전기) 소지자', '전기기사', '기사(기계, 전기'],
    ['② 기사:일반기계·건축설비·용접 분야', '건축설비기사', '기사:일반기계·건축설비'],
    ['전기(산업)기사 자격증 소지자', '전기기사', '전기(산업)기사'],
    ['전기(산업)기사 자격증 소지자', '전기산업기사', '전기(산업)기사'],
    ['전기산업기사 이상', '전기기사', '전기산업기사'],
    ['건축·전기 분야 기능사 자격', '건축기능사', '건축·전기 분야 기능사'],
  ];
  for (const [line, cert, want] of yes) assert.equal(mark(line, cert), want, `${cert}: ${line}`);
  const no = [
    ['전기 분야 기사 자격', '전기산업기사'], // 더 높은 등급만 인정한다
    ['전기산업기사 자격증 소지자', '전기기사'], // "이상"이 없다
    ['전기공사 분야 기사', '전기기사'],
    ['전기 업무 경력자, 정보처리기사 소지자', '전기기사'],
    ['전기자동차 운전기사', '전기기사'],
    ['해당 분야 기사 자격증 소지자', '전기기사'],
    ['간호 분야 경력자', '간호사'],
  ];
  for (const [line, cert] of no) assert.equal(mark(line, cert), undefined, `${cert}: ${line}`);
});
test('이름이 그대로 적힌 공고는 관련 공고에 다시 넣지 않는다', () => {
  assert.deepEqual(searchRelated(samplePostings(), '전기기사').map((j) => j.org), ['예시발전']);
});
