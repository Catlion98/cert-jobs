import { open, search, searchRelated, squash } from '../lib/match.js';
import { samplePostings } from '../lib/sample.js';
import { getPostings } from '../lib/alio.js';

export default async function handler(req, res) {
  const send = (status, body) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(body));
  };

  const cert = new URL(req.url, 'http://localhost').searchParams.get('cert') ?? '';
  const length = squash(cert).length;
  if (length < 2 || length > 30) return send(400, { error: '자격증 이름은 2~30글자로 입력해 주세요.' });

  const key = process.env.DATA_GO_KR_KEY?.trim();
  try {
    const postings = key ? await getPostings(key) : samplePostings();
    return send(200, { source: key ? 'live' : 'sample', jobs: search(postings, cert), related: searchRelated(postings, cert), total: open(postings).length });
  } catch (err) {
    console.error('공고를 받아 오지 못했습니다:', err.message);
    return send(502, { error: '공고를 받아 오지 못했습니다. 잠시 뒤에 다시 눌러 주세요.' });
  }
}
