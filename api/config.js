// 화면이 데이터베이스에 접속할 때 쓰는 주소와 공개용 키를 알려 준다. 비밀 키는 다루지 않는다.
export default function handler(req, res) {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  // 비밀 키를 잘못 넣었을 때 화면으로 나가지 않도록 공개용 키 모양만 내보낸다
  res.end(JSON.stringify(url && key?.startsWith('sb_publishable_') ? { url, key } : {}));
}
