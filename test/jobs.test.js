import test from 'node:test';
import assert from 'node:assert/strict';
import { search, mentionsIn } from '../lib/match.js';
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
