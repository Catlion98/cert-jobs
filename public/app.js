{
  const $ = (id) => document.getElementById(id);
  const squash = (s) => s.replace(/\s+/g, '').toLowerCase();
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text; // 공고 내용은 항상 글자로만 넣는다
    return node;
  };
  const button = (className, text, onclick, label) => {
    const b = el('button', className, text);
    b.type = 'button';
    b.onclick = onclick;
    if (label) b.setAttribute('aria-label', label);
    return b;
  };

  // ── 저장: 이 브라우저의 localStorage에만 남는다 ──
  const HISTORY = 'my-certs'; // 이전 판에서 저장한 목록을 검색기록으로 이어 쓴다
  const CARDS = 'my-cards';
  const HISTORY_MAX = 10;
  const load = (key, ok) => {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      return Array.isArray(saved) ? saved.filter(ok) : [];
    } catch { return []; }
  };
  const save = (key, value) => {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
  };
  let history = load(HISTORY, (h) => typeof h === 'string').slice(0, HISTORY_MAX);
  let cards = load(CARDS, (c) => typeof c?.name === 'string' && typeof c?.date === 'string');
  let selected = null;
  const same = (a, b) => squash(a) === squash(b);

  // 입력한 이름을 다듬는다. 쓸 수 없는 이름이면 안내 문구를 보여 주고 null을 돌려준다.
  function readName(id) {
    const name = $(id).value.trim().replace(/\s+/g, ' ');
    const length = squash(name).length;
    const problem = length < 2 ? '자격증 이름을 두 글자 이상 입력해 주세요.'
      : length > 30 ? '자격증 이름은 30글자까지 입력할 수 있습니다.' : '';
    $(`${id}-hint`).textContent = problem;
    return problem ? null : name;
  }

  // ── 자동완성: 고르면 입력칸이 그 이름으로 채워진다 ──
  function suggest(typed) {
    const find = (q) => !q ? [] : (window.CERTS ?? [])
      .map((name) => ({ name, at: squash(name).indexOf(q) }))
      .filter(({ at }) => at >= 0)
      .sort((a, b) => (a.at > 0) - (b.at > 0) || a.name.length - b.name.length || a.name.localeCompare(b.name, 'ko'))
      .slice(0, 8)
      .map(({ name }) => name);
    // 한글을 치는 도중의 낱자(ㄱ, ㅏ)와 잠깐 붙는 받침("전깃")은 빼고 찾는다
    const q = squash(typed).replace(/[ㄱ-ㅣ]+$/, '');
    const found = find(q);
    return found.length || q.length < 2 ? found : find(q.slice(0, -1));
  }

  function autocomplete(id) {
    const input = $(id);
    const box = $(`${id}-options`);
    let options = [];
    let active = -1;
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', box.id);
    box.setAttribute('role', 'listbox');
    box.setAttribute('aria-label', '자격증 이름 제안');

    const draw = () => {
      box.replaceChildren(...options.map((name, i) => {
        const li = el('li', '', name);
        li.id = `${id}-option-${i}`;
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', i === active);
        li.onmousedown = (e) => e.preventDefault(); // 누르는 동안 입력칸의 초점을 유지한다
        li.onclick = () => complete(name);
        // 휴대폰에서는 click보다 먼저 초점이 빠질 수 있어, 손가락을 떼는 순간에 바로 고른다
        let from = null;
        li.ontouchstart = (e) => { from = e.touches.length === 1 ? e.touches[0] : null; };
        li.ontouchend = (e) => {
          const to = e.changedTouches[0];
          if (!from || Math.hypot(to.clientX - from.clientX, to.clientY - from.clientY) > 10) return; // 목록을 민 것
          e.preventDefault(); // 목록이 닫힌 자리의 다른 버튼이 눌리지 않게 한다
          complete(name);
        };
        return li;
      }));
      box.hidden = !options.length;
      input.setAttribute('aria-expanded', options.length > 0);
      if (active >= 0) {
        input.setAttribute('aria-activedescendant', `${id}-option-${active}`);
        box.children[active].scrollIntoView({ block: 'nearest' });
      } else input.removeAttribute('aria-activedescendant');
    };
    const close = () => { options = []; active = -1; draw(); };
    const complete = (name) => {
      input.blur(); // 조합 중이던 한글을 먼저 끝내야 고른 이름이 덮어써지지 않는다
      input.value = name;
      close();
      input.focus();
      input.setSelectionRange(name.length, name.length);
    };

    input.oninput = () => {
      $(`${id}-hint`).textContent = '';
      active = -1;
      options = suggest(input.value);
      draw();
    };
    // 바로 닫으면 추천을 누르는 도중에 목록이 사라질 수 있어 조금 기다린다
    input.onblur = () => setTimeout(() => { if (document.activeElement !== input) close(); }, 200);
    input.onkeydown = (e) => {
      if (e.isComposing || !options.length) return; // 한글 조합 중에는 글자 입력을 방해하지 않는다
      const n = options.length;
      if (e.key === 'ArrowDown') active = (active + 1) % n;
      else if (e.key === 'ArrowUp') active = (active <= 0 ? n : active) - 1;
      else if (e.key === 'Escape') return close();
      else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); return complete(options[active]); }
      else return;
      e.preventDefault();
      draw();
    };
    return close;
  }

  // ── 검색과 검색기록 ──
  const closeQuery = autocomplete('query');
  $('search').onsubmit = (e) => {
    e.preventDefault();
    closeQuery();
    const cert = readName('query');
    if (!cert) return;
    history = [cert, ...history.filter((h) => !same(h, cert))].slice(0, HISTORY_MAX);
    save(HISTORY, history);
    showJobs(cert);
  };

  function drawHistory() {
    $('history-box').hidden = !history.length;
    $('history').replaceChildren(...history.map((cert) => {
      const li = el('li', selected && same(cert, selected) ? 'on' : '');
      li.append(
        button('pick', cert, () => { $('query').value = cert; $('query-hint').textContent = ''; showJobs(cert); }),
        button('del', '×', () => {
          history = history.filter((h) => h !== cert);
          save(HISTORY, history);
          drawHistory();
        }, `검색기록에서 ${cert} 삭제`),
      );
      return li;
    }));
  }

  // ── 나의 자격증 카드 ──
  const closeName = autocomplete('name');
  $('add').onsubmit = (e) => {
    e.preventDefault();
    closeName();
    const name = readName('name');
    if (!name) return;
    if (cards.some((c) => same(c.name, name))) {
      $('name-hint').textContent = '이미 등록한 자격증입니다.';
      return;
    }
    const d = new Date();
    cards.push({ name, date: `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.` });
    $('name').value = '';
    $('name-hint').textContent = save(CARDS, cards)
      ? `${name} 카드를 등록했습니다.`
      : '이 브라우저에서는 저장할 수 없어, 창을 닫으면 카드가 사라집니다.';
    drawCards();
  };

  function drawCards() {
    $('cards').replaceChildren(...cards.map((card) => {
      const li = el('li', selected && same(card.name, selected) ? 'on' : '');
      const face = el('div', 'face');
      face.append(
        el('span', 'kind', '나의 자격증'),
        el('h3', '', card.name),
        el('span', 'date', `${card.date} 등록`),
        button('del', '×', () => {
          cards = cards.filter((c) => c !== card);
          save(CARDS, cards);
          $('name-hint').textContent = `${card.name} 카드를 삭제했습니다.`;
          drawCards();
        }, `${card.name} 카드 삭제`),
      );
      li.append(face, button('find', '일자리 찾기', () => showJobs(card.name), `${card.name} 일자리 찾기`));
      return li;
    }));
  }

  // ── 공고 목록 ──
  let turn = 0; // 여러 번 빠르게 눌러도 마지막에 누른 자격증의 결과만 보여 준다

  const fetchJobs = window.previewJobs ?? (async (cert) => {
    const res = await fetch(`/api/jobs?cert=${encodeURIComponent(cert)}`);
    const body = await res.json();
    if (!res.ok) throw new Error(body.error);
    return body;
  });

  function show(title, note = '', jobs = [], related = []) {
    $('title').textContent = title;
    $('note').textContent = note;
    $('jobs').replaceChildren(...jobs.map(jobRow));
    $('related').hidden = !related.length;
    $('related-title').textContent = `관련 공고 ${related.length}건`;
    $('related-jobs').replaceChildren(...related.map(jobRow));
  }

  async function showJobs(cert) {
    const mine = ++turn;
    selected = cert;
    drawHistory();
    drawCards();
    $('more').href = `https://www.work24.go.kr/wk/a/b/1200/retriveDtlEmpSrchList.do?srcKeyword=${encodeURIComponent(cert)}`;
    $('result').hidden = false;
    show(`${cert} 공고를 찾고 있습니다`);
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const goToResult = () => {
      $('title').focus({ preventScroll: true }); // 휴대폰 자판을 내리고 결과부터 읽게 한다
      $('result').scrollIntoView({ behavior: calm ? 'auto' : 'smooth' });
    };
    try {
      const { source, jobs, related = [] } = await fetchJobs(cert);
      if (mine !== turn) return;
      $('sample').hidden = source !== 'sample';
      if (jobs.length) show(`${cert} 공고 ${jobs.length}건`, '마감일이 가까운 순서입니다.', jobs, related);
      else show('찾은 공고가 없습니다', `접수 중인 공공기관 공고 가운데 "${cert}"이(가) 그대로 적힌 공고가 없습니다.`, [], related);
    } catch (err) {
      if (mine !== turn) return;
      $('sample').hidden = true;
      const known = err instanceof TypeError || err instanceof SyntaxError ? '' : err.message;
      show('공고를 불러오지 못했습니다', known || '인터넷 연결을 확인한 뒤 다시 검색해 주세요.');
    }
    goToResult();
  }

  function jobRow(job) {
    const li = el('li');
    const a = el('a');
    a.href = job.url;
    a.target = '_blank';
    a.rel = 'noopener';
    const d = job.deadline;
    const left = job.daysLeft === 0 ? '오늘 마감' : `${job.daysLeft}일 남음`;
    a.append(
      el('span', 'org', job.org),
      el('span', d && job.daysLeft <= 3 ? 'due hot' : 'due',
        d ? `${+d.slice(4, 6)}월 ${+d.slice(6, 8)}일 (${left})` : '마감일은 원문 확인'),
      el('span', 't', job.title),
      el('span', 'region', job.region),
    );
    for (const m of job.mentions) {
      const say = el('span', 'say');
      const line = el('span');
      line.append(m.before, el('mark', '', m.match), m.after);
      say.append(el('b', '', m.where), line);
      a.append(say);
    }
    li.append(a);
    return li;
  }

  drawHistory();
  drawCards();
}
