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
  const SCRAPS = 'my-scraps';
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
  let cards = load(CARDS, (c) => typeof c?.name === 'string');
  const isScrap = (j) => typeof j?.id === 'string' && Array.isArray(j.mentions) && /^https?:\/\//i.test(j.url);
  let scraps = load(SCRAPS, isScrap);
  let selected = null;
  let db = null; // 로그인에 쓰는 연결
  let user = null; // 로그인한 사람
  const same = (a, b) => squash(a) === squash(b);

  const tidy = (name) => name.trim().replace(/\s+/g, ' ');
  function nameProblem(name) {
    const length = squash(name).length;
    return length && !/\p{L}/u.test(name) ? '올바른 자격증 명을 입력해 주세요' // 숫자나 특수기호만 있는 경우
      : length < 2 ? '자격증 이름을 두 글자 이상 입력해 주세요.'
      : length > 30 ? '자격증 이름은 30글자까지 입력할 수 있습니다.' : '';
  }

  // 입력한 이름을 다듬는다. 쓸 수 없는 이름이면 안내 문구를 보여 주고 null을 돌려준다.
  function readName(id) {
    const name = tidy($(id).value);
    const problem = nameProblem(name);
    $(`${id}-hint`).textContent = problem;
    return problem ? null : name;
  }

  // ── 자동완성: 고르면 입력칸이 그 이름으로 채워진다 ──
  function suggest(typed) {
    const find = (q) => !q ? [] : [...window.CERTS ?? [], ...window.PRIVATE_CERTS ?? []]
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
      else if (e.key === 'Escape') { e.preventDefault(); return close(); } // 팝업은 닫지 않고 목록만 닫는다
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
  $('open-add').onclick = () => {
    $('add').reset();
    $('name-hint').textContent = '';
    $('got').max = todayText();
    $('add-dialog').showModal();
    $('name').focus();
  };
  $('close-add').onclick = () => $('add-dialog').close();
  $('add-dialog').onclose = () => { closeName(); $('open-add').focus(); };
  $('add').onsubmit = (e) => {
    e.preventDefault();
    closeName();
    const name = tidy($('name').value);
    const problem = cardProblem(name, $('got'));
    $('name-hint').textContent = problem;
    if (problem) return;
    const card = { name, got: $('got').value };
    keep(e.target, $('name-hint'), () => db.from('cards').insert({ name, got: card.got || null }).select('id'), ([row]) => {
      cards.push({ ...card, id: row?.id });
      saveCards(`${name} 카드를 등록했습니다.`);
      drawCards();
      $('add-dialog').close();
    });
  };

  let draft = null; // 수정 중인 카드와 아직 저장하지 않은 값: { card, name, got, error }

  // "2024-09-15"를 날짜로 바꾼다. 없는 날짜이면 null을 돌려준다.
  function readDate(text) {
    const [, y, m, d] = /^(\d{4})-(\d\d)-(\d\d)$/.exec(text ?? '')?.map(Number) ?? [];
    const date = new Date(y, m - 1, d);
    return y >= 1900 && date.getMonth() === m - 1 && date.getDate() === d ? date : null;
  }
  const todayText = () => {
    const d = new Date();
    return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  };
  // 등록하거나 수정할 값에 문제가 있으면 안내 문구를 돌려준다. card는 수정 중인 카드이다.
  function cardProblem(name, dateInput, card) {
    const got = readDate(dateInput.value);
    return nameProblem(name)
      || (cards.some((c) => c !== card && same(c.name, name)) ? '이미 등록한 자격증입니다.' : '')
      || (dateInput.validity.badInput || (dateInput.value && !got) ? '취득일을 다시 확인해 주세요.' : '')
      || (got > new Date() ? '올바른 등록 날짜를 지정해 주세요' : '');
  }
  const dotted = (d) => `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`;

  function timeSince(from) {
    const now = new Date();
    const months = (now.getFullYear() - from.getFullYear()) * 12 + now.getMonth() - from.getMonth()
      - (now.getDate() < from.getDate() ? 1 : 0);
    if (months < 1) {
      const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - from) / 864e5);
      return days ? `취득한 지 ${days}일` : '오늘 취득';
    }
    const years = Math.floor(months / 12);
    return `취득한 지 ${[years && `${years}년`, months % 12 && `${months % 12}개월`].filter(Boolean).join(' ')}`;
  }

  // 로그인했으면 계정에 먼저 저장하고, 저장된 뒤에만 화면을 바꾼다. 로그인하지 않았으면 바로 바꾼다.
  const FAILED = '저장하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.';
  async function keep(box, hint, query, done) {
    if (!user) return done([]);
    if (box.dataset.busy) return; // 저장하는 동안 두 번 눌러도 한 번만 처리한다
    const mine = user;
    box.dataset.busy = 'true';
    const { data, error } = await query();
    delete box.dataset.busy;
    if (mine !== user) return;
    if (error) hint.textContent = error.code === '23505' ? '이미 등록한 자격증입니다.' : FAILED;
    else if (!data.length) hint.textContent = '다른 기기에서 이미 삭제한 카드입니다. 화면을 새로 고쳐 주세요.';
    else done(data);
  }

  function saveCards(message) {
    $('cards-status').textContent = user || save(CARDS, cards)
      ? message : '이 브라우저에서는 저장할 수 없어, 창을 닫으면 바뀐 내용이 사라집니다.';
  }

  function closeEditor(card) {
    draft = null;
    drawCards();
    $('cards').children[cards.indexOf(card)]?.querySelector('.edit').focus();
  }

  // 삭제하기 전에 한 번 더 묻는다. 취소하면 수정 중이던 화면으로 그대로 돌아간다.
  function askDelete(card) {
    $('delete-name').textContent = card.name;
    $('delete-yes').onclick = () => {
      keep($('delete-dialog'), $('delete-hint'), () => db.from('cards').delete().eq('id', card.id).select('id'), () => {
        $('delete-dialog').close();
        cards = cards.filter((c) => c !== card);
        draft = null;
        saveCards(`${card.name} 카드를 삭제했습니다.`);
        drawCards();
        $('open-add').focus({ preventScroll: true });
      });
    };
    $('delete-hint').textContent = '';
    $('delete-dialog').showModal();
  }
  $('delete-no').onclick = () => $('delete-dialog').close();

  function editor(card) {
    const form = el('form', 'face editor');
    form.noValidate = true;
    const field = (label, key, type) => {
      const box = el('label', '', label);
      const input = el('input');
      input.type = type;
      input.value = draft[key];
      input.oninput = () => { draft[key] = input.value; };
      box.append(input);
      return [box, input];
    };
    const [nameBox, nameInput] = field('자격증 이름', 'name', 'text');
    nameInput.maxLength = 40;
    nameInput.autocomplete = 'off';
    const [gotBox, gotInput] = field('취득일', 'got', 'date');
    gotInput.max = todayText();
    const error = el('p', 'error', draft.error);
    error.setAttribute('role', 'alert');
    const submit = el('button', 'save', '저장');
    submit.type = 'submit';
    const buttons = el('div', 'buttons');
    buttons.append(
      submit,
      button('', '취소', () => closeEditor(card)),
      button('remove', '삭제', () => askDelete(card), `${card.name} 카드 삭제`),
    );
    form.append(nameBox, gotBox, error, buttons);
    form.onsubmit = (e) => {
      e.preventDefault();
      const name = tidy(nameInput.value);
      draft.error = cardProblem(name, gotInput, card);
      error.textContent = draft.error;
      if (draft.error) return;
      const got = gotInput.value;
      keep(form, error, () => db.from('cards').update({ name, got: got || null }).eq('id', card.id).select('id'), () => {
        card.name = name;
        card.got = got;
        saveCards(`${name} 카드를 수정했습니다.`);
        closeEditor(card);
      });
    };
    return form;
  }

  // 국가자격으로 확인되는 이름인지 본다. "1급" 같은 급수와 괄호는 떼고 비교한다.
  const plain = (name) => squash(name).replace(/\(.*?\)/g, '').replace(/\d급$/, '');
  const privates = new Set((window.PRIVATE_CERTS ?? []).map(plain));
  const national = new Set((window.CERTS ?? []).map(plain));
  for (const name of window.NOT_NATIONAL ?? []) national.delete(plain(name));

  const PENCIL = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1-4.5L16.5 4a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L8.5 19z"/><path d="M14.5 6l3.5 3.5"/></svg>';

  function drawCards() {
    $('cards').replaceChildren(...cards.map((card) => {
      const li = el('li', selected && same(card.name, selected) ? 'on' : '');
      if (draft?.card === card) {
        li.append(editor(card));
        return li;
      }
      const got = readDate(card.got);
      const pencil = button('edit', '', () => {
        draft = { card, name: card.name, got: card.got ?? '', error: '' };
        drawCards();
        $('cards').children[cards.indexOf(card)].querySelector('input').focus();
      }, `${card.name} 카드 수정 또는 삭제`);
      pencil.innerHTML = PENCIL;
      const face = el('div', 'face');
      const isNational = national.has(plain(card.name));
      face.append(el('span', 'kind', isNational ? '국가자격' : privates.has(plain(card.name)) ? '민간자격' : '나의 자격증'), el('h3', '', card.name));
      if (isNational) {
        const logo = el('img', 'logo'); // 정부상징 원본. 모양과 색을 바꾸지 않고 흰 여백까지 함께 쓴다
        logo.src = 'gov-logo.png';
        logo.alt = '대한민국정부';
        logo.width = 95;
        logo.height = 33;
        face.append(logo);
      }
      if (got) face.append(el('span', 'since', timeSince(got)), el('span', 'date', `${dotted(got)} 취득`));
      else face.append(el('span', 'date', '취득일을 입력해 보세요'));
      face.append(pencil);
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

  const PER_PAGE = 10; // 한 페이지에 보여 줄 공고 수
  const PER_GROUP = 10; // 한 번에 보여 줄 페이지 번호 수

  function paged(id, jobs, page = 1) {
    const last = Math.ceil(jobs.length / PER_PAGE);
    const start = Math.floor((page - 1) / PER_GROUP) * PER_GROUP + 1;
    const end = Math.min(last, start + PER_GROUP - 1);
    const pages = $(`${id}-pages`);
    const go = (to) => () => {
      paged(id, jobs, to);
      pages.querySelector('[aria-current]').focus({ preventScroll: true });
      $(id).scrollIntoView();
    };
    $(id).replaceChildren(...jobs.slice((page - 1) * PER_PAGE, page * PER_PAGE).map(jobRow));
    pages.hidden = last < 2;
    pages.replaceChildren();
    if (last < 2) return;
    if (start > 1) pages.append(button('', '이전', go(start - 1), `이전 ${PER_GROUP}페이지`));
    for (let n = start; n <= end; n++) {
      const b = button('', n, go(n), `${n}페이지`);
      if (n === page) b.setAttribute('aria-current', 'page');
      pages.append(b);
    }
    if (end < last) pages.append(button('', '다음', go(end + 1), `다음 ${PER_GROUP}페이지`));
  }

  function show(title, note = '', jobs = [], related = []) {
    $('title').textContent = title;
    $('note').textContent = note;
    paged('jobs', jobs);
    $('related').hidden = !related.length;
    $('related-title').textContent = `관련 공고 ${related.length}건`;
    paged('related-jobs', related);
  }

  async function showJobs(cert) {
    const mine = ++turn;
    selected = cert;
    drawHistory();
    drawCards();
    $('more').href = `https://www.work24.go.kr/wk/a/b/1200/retriveDtlEmpSrchList.do?srcKeyword=${encodeURIComponent(cert)}`;
    $('result').hidden = false;
    $('more').hidden = false;
    clearNotice();
    setView('search');
    show(`${cert} 공고를 찾고 있습니다`);
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const goToResult = () => {
      $('title').focus({ preventScroll: true }); // 휴대폰 자판을 내리고 결과부터 읽게 한다
      $('result').scrollIntoView({ behavior: calm ? 'auto' : 'smooth' });
    };
    try {
      const { source, jobs, related = [], total } = await fetchJobs(cert);
      if (mine !== turn) return;
      $('sample').hidden = source !== 'sample';
      if (jobs.length) show(`${cert} 공고 ${jobs.length}건`, `접수 중인 공공기관 공고${total ? ` ${total.toLocaleString('ko')}건` : ''}에서 찾았고, 마감일이 가까운 순서입니다.`, jobs, related);
      else show('찾은 공고가 없습니다', `접수 중인 공공기관 공고${total ? ` ${total.toLocaleString('ko')}건` : ''} 가운데 "${cert}"이(가) 그대로 적힌 공고가 없습니다.`, [], related);
    } catch (err) {
      if (mine !== turn) return;
      $('sample').hidden = true;
      const known = err instanceof TypeError || err instanceof SyntaxError ? '' : err.message;
      show('공고를 불러오지 못했습니다', known || '인터넷 연결을 확인한 뒤 다시 검색해 주세요.');
    }
    goToResult();
  }

  const BOOKMARK = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M6 3.5h12V21l-6-4.5L6 21z"/></svg>';
  const isSaved = (id) => scraps.some((j) => j.id === id);

  function jobRow(job) {
    const li = el('li');
    const a = el('a');
    a.href = job.url;
    a.target = '_blank';
    a.rel = 'noopener';
    const d = job.deadline;
    const left = job.daysLeft < 0 ? '마감' : job.daysLeft === 0 ? '오늘 마감' : `${job.daysLeft}일 남음`;
    a.append(
      el('span', 'org', job.org),
      el('span', 't', job.title),
      el('span', 'region', job.region),
      el('span', d && job.daysLeft >= 0 && job.daysLeft <= 3 ? 'due hot' : 'due',
        d ? `${+d.slice(4, 6)}월 ${+d.slice(6, 8)}일 (${left})` : '마감일은 원문 확인'),
    );
    for (const m of job.mentions) {
      const say = el('span', 'say');
      const line = el('span');
      line.append(m.before, el('mark', '', m.match), m.after);
      say.append(el('b', '', m.where), line);
      a.append(say);
    }
    if (job.daysLeft < 0) a.className = 'over';
    const mark = button('scrap', '', () => toggleScrap(job), `${job.org} ${job.title} 스크랩`);
    mark.innerHTML = BOOKMARK;
    mark.append('스크랩');
    mark.dataset.id = job.id;
    mark.setAttribute('aria-pressed', isSaved(job.id));
    li.append(a, mark);
    return li;
  }

  // ── 스크랩: 공고 내용을 저장해 두어, 접수가 끝나 검색되지 않아도 볼 수 있다 ──
  function setView(view) {
    $('search-view').hidden = view !== 'search';
    $('scrap-view').hidden = view !== 'scraps';
    $('view-search').setAttribute('aria-pressed', view === 'search');
    $('view-scraps').setAttribute('aria-pressed', view === 'scraps');
  }
  $('view-search').onclick = () => { clearNotice(); setView('search'); };
  $('view-scraps').onclick = () => { clearNotice(); drawScraps(); setView('scraps'); };

  // 남은 날짜는 저장한 값을 쓰지 않고 오늘을 기준으로 다시 센다
  function withDaysLeft(job) {
    const end = readDate(String(job.deadline ?? '').replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3'));
    return { ...job, deadline: end ? job.deadline : '', daysLeft: end ? Math.round((end - readDate(todayText())) / 864e5) : null };
  }

  function drawScraps(page = 1) {
    const all = scraps.map(withDaysLeft);
    const over = all.filter((j) => j.daysLeft < 0).sort((a, b) => b.daysLeft - a.daysLeft);
    const open = all.filter((j) => !(j.daysLeft < 0)).sort((a, b) => (a.daysLeft ?? 1e9) - (b.daysLeft ?? 1e9));
    $('scrap-count').textContent = all.length;
    $('scrap-title').textContent = all.length ? `스크랩한 공고 ${all.length}건` : '스크랩한 공고가 없습니다';
    $('scrap-note').textContent = !all.length ? '검색 결과에서 공고 오른쪽 위의 "스크랩"을 누르면 여기에 모입니다.'
      : `${user ? '계정에 저장됩니다.' : '이 브라우저에만 저장됩니다.'}${over.length ? ` 마감된 공고 ${over.length}건은 맨 아래에 있습니다.` : ''}`;
    paged('scraps', [...open, ...over], Math.max(1, Math.min(page, Math.ceil(all.length / PER_PAGE))));
  }

  function clearNotice() {
    $('scrap-status').textContent = '';
    $('scrap-undo').hidden = true;
  }

  function setScraps(next, message, undo) {
    const page = Number($('scraps-pages').querySelector('[aria-current]')?.textContent ?? 1);
    const added = next.filter((j) => !isSaved(j.id));
    const removed = scraps.filter((j) => !next.some((n) => n.id === j.id));
    scraps = next;
    const saved = user ? saveScraps(added, removed) : save(SCRAPS, scraps);
    drawScraps(page);
    markSaved();
    $('scrap-status').textContent = saved ? message : '이 브라우저에서는 저장할 수 없어, 창을 닫으면 스크랩이 사라집니다.';
    $('scrap-undo').hidden = !undo;
    $('scrap-undo').onclick = undo ?? null;
  }

  // 스크랩은 화면을 먼저 바꾸고 계정에 차례대로 저장한다. 저장하지 못하면 그 공고만 원래대로 돌린다.
  let saving = Promise.resolve();
  function saveScraps(added, removed) {
    const mine = user;
    saving = saving.then(async () => {
      if (mine !== user) return;
      const results = await Promise.all([
        added.length && db.from('scraps').upsert(added.map((job) => ({ job_id: job.id, job })), { onConflict: 'user_id,job_id', ignoreDuplicates: true }),
        removed.length && db.from('scraps').delete().in('job_id', removed.map((j) => j.id)),
      ]);
      if (mine !== user || !results.some((r) => r?.error)) return;
      scraps = [...scraps.filter((j) => !added.some((a) => a.id === j.id)), ...removed.filter((j) => !isSaved(j.id))];
      drawScraps();
      markSaved();
      $('scrap-undo').hidden = true;
      $('scrap-status').textContent = FAILED;
    });
    return true;
  }
  function markSaved() {
    for (const b of document.querySelectorAll('#search-view .scrap')) b.setAttribute('aria-pressed', isSaved(b.dataset.id));
  }

  function toggleScrap(job) {
    const inScraps = !$('scrap-view').hidden;
    if (!isSaved(job.id)) return setScraps([...scraps, job], '');
    const before = scraps;
    // 스크랩 목록에서는 누르는 즉시 공고가 사라지므로 되돌릴 수 있게 한다
    setScraps(scraps.filter((j) => j.id !== job.id), inScraps ? '스크랩을 취소했습니다.' : '', inScraps && (() => {
      setScraps(before, '스크랩을 되돌렸습니다.');
      $('scrap-title').focus({ preventScroll: true });
    }));
    if (inScraps) $('scrap-undo').focus({ preventScroll: true });
  }

  // 다른 탭에서 바꾼 스크랩을 이 탭에도 반영한다
  addEventListener('storage', (e) => { if (!user && (e.key === SCRAPS || e.key === null)) setScraps(load(SCRAPS, isScrap), ''); });

  drawHistory();
  drawCards();
  drawScraps();
  show('아직 검색하지 않았습니다', '위에서 자격증을 검색하거나 카드의 "일자리 찾기"를 눌러 주세요.');
  openResult();
  startAccount();

  // 검색하기 전에는 스크랩한 공고가 있을 때만 결과 칸을 보여 준다
  function openResult() {
    if (selected) return;
    setView(scraps.length ? 'scraps' : 'search');
    $('result').hidden = !scraps.length;
  }

  // ── 계정: 로그인하면 카드와 스크랩을 데이터베이스에 저장한다 ──
  async function startAccount() {
    try {
      const { url, key } = await (await fetch('/api/config')).json();
      if (!url) return;
      await new Promise((resolve, reject) => {
        const script = el('script');
        script.src = 'supabase.js';
        script.onload = resolve;
        script.onerror = reject;
        document.head.append(script);
      });
      db = window.supabase.createClient(url, key);
    } catch { return; } // 로그인을 쓸 수 없어도 검색과 브라우저 저장은 그대로 된다
    $('account').hidden = false;
    db.auth.onAuthStateChange((event, session) => { setTimeout(() => setUser(session?.user ?? null)); });
    document.addEventListener('visibilitychange', () => {
      if (user && !document.hidden) refresh();
    });
    drawAccount();
  }

  function drawAccount() {
    $('open-login').hidden = Boolean(user);
    $('logout').hidden = !user;
    $('account-email').hidden = !user;
    $('account-email').textContent = user?.email ?? '';
    $('where').textContent = user ? '로그인한 계정에 저장되어 다른 기기에서도 볼 수 있습니다.'
      : '지금은 이 브라우저에만 저장되며, 로그인하면 다른 기기에서도 볼 수 있습니다.';
  }

  async function setUser(next) {
    if (next?.id === user?.id) return;
    user = next;
    draft = null;
    if ($('delete-dialog').open) $('delete-dialog').close();
    if ($('add-dialog').open) $('add-dialog').close();
    cards = user ? [] : load(CARDS, (c) => typeof c?.name === 'string');
    scraps = user ? [] : load(SCRAPS, isScrap);
    clearNotice();
    redraw();
    drawAccount();
    openResult();
    $('open-add').disabled = Boolean(user);
    $('cards-status').textContent = user ? '계정의 카드와 스크랩을 불러오고 있습니다.' : '';
    if (!user) return;
    const mine = user;
    const ready = await pull();
    if (mine !== user) return;
    if (!ready) {
      $('cards-status').textContent = '계정의 카드와 스크랩을 불러오지 못했습니다. 인터넷 연결을 확인한 뒤 새로 고쳐 주세요.';
      return;
    }
    const moved = await moveLocal();
    if (mine !== user) return;
    $('open-add').disabled = false;
    $('cards-status').textContent = moved;
    redraw();
    openResult();
  }

  function redraw() {
    drawCards();
    drawScraps();
    markSaved();
  }

  async function pull() {
    const mine = user;
    await saving;
    const [c, s] = await Promise.all([
      db.from('cards').select('id,name,got').order('id'),
      db.from('scraps').select('job').order('id'),
    ]);
    if (mine !== user || c.error || s.error) return false;
    cards = c.data.map((card) => ({ ...card, got: card.got ?? '' }));
    scraps = s.data.map(({ job }) => job).filter(isScrap);
    return true;
  }

  // 다른 기기에서 바꾼 내용을 불러온다. 입력하는 중이면 방해하지 않는다.
  async function refresh() {
    const busy = () => draft || document.querySelector('dialog[open]') || $('open-add').disabled;
    if (busy()) return;
    const before = [cards, scraps];
    if (!await pull()) return;
    if (busy()) [cards, scraps] = before;
    else { redraw(); openResult(); }
  }

  // 로그인하기 전에 이 브라우저에 저장한 카드와 스크랩을 계정으로 옮긴다. 옮긴 뒤에만 브라우저에서 지운다.
  async function moveLocal() {
    const oldCards = load(CARDS, (c) => typeof c?.name === 'string' && !nameProblem(tidy(c.name)));
    const oldScraps = load(SCRAPS, isScrap);
    if (!oldCards.length && !oldScraps.length) return '';
    const date = (c) => (readDate(c.got) && c.got <= todayText() ? c.got : null);
    const fresh = oldCards.filter((c, i) => ![...cards, ...oldCards.slice(0, i)].some((d) => same(d.name, c.name)));
    const freshScraps = oldScraps.filter((j) => !isSaved(j.id));
    const dates = cards.flatMap((card) => {
      const old = card.got ? null : oldCards.find((c) => same(c.name, card.name) && date(c));
      return old ? [db.from('cards').update({ got: date(old) }).eq('id', card.id)] : [];
    });
    const mine = user;
    const results = await Promise.all([
      ...dates,
      fresh.length && db.from('cards').upsert(fresh.map((c) => ({ name: tidy(c.name), got: date(c) })), { onConflict: 'user_id,name_key', ignoreDuplicates: true }),
      freshScraps.length && db.from('scraps').upsert(freshScraps.map((job) => ({ job_id: job.id, job })), { onConflict: 'user_id,job_id', ignoreDuplicates: true }),
    ]);
    if (mine !== user) return '';
    if (results.some((r) => r?.error) || !await pull()) return '이 브라우저에 있던 카드와 스크랩을 계정으로 옮기지 못했습니다. 다음에 앱을 열 때 다시 옮깁니다.';
    const left = load(CARDS, (c) => typeof c?.name === 'string' && nameProblem(tidy(c.name))); // 규칙에 맞지 않는 예전 이름
    if (left.length) save(CARDS, left);
    else localStorage.removeItem(CARDS);
    localStorage.removeItem(SCRAPS);
    const parts = [oldCards.length && `카드 ${oldCards.length}개`, oldScraps.length && `스크랩 ${oldScraps.length}건`].filter(Boolean);
    return `이 브라우저에 있던 ${parts.join('와 ')}${oldScraps.length ? '을' : '를'} 계정으로 옮겼습니다.`;
  }

  // ── 로그인 팝업 ──
  let joining = false;
  let checked = ''; // 중복확인을 마친 이메일. 고치면 다시 확인해야 한다
  const typedEmail = () => $('email').value.trim().toLowerCase();
  const EMAIL = /^[a-z0-9_+-]+(\.[a-z0-9_+-]+)*@([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;

  function popup(message) {
    $('alert-text').textContent = message;
    $('alert-dialog').showModal();
  }
  $('alert-ok').onclick = () => $('alert-dialog').close();
  $('alert-dialog').onclose = () => $('email').focus();

  $('email').oninput = () => {
    if (typedEmail() !== checked) checked = $('email-status').textContent = '';
  };
  $('check-email').onclick = async () => {
    const email = typedEmail();
    $('login-hint').textContent = $('email-status').textContent = checked = '';
    if (!EMAIL.test(email)) return popup('메일 계정을 확인해 주세요');
    $('check-email').disabled = true;
    const { data: taken, error, status } = await db.rpc('email_taken', { p_email: email });
    $('check-email').disabled = false;
    if (!joining || email !== typedEmail()) return; // 확인하는 동안 이메일을 고친 경우
    if (error) $('login-hint').textContent = status === 429 ? '중복확인을 너무 많이 했습니다. 10분 뒤에 다시 시도해 주세요.'
      : '중복확인을 하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.';
    else if (taken) $('login-hint').textContent = '이미 가입한 계정입니다. 로그인해 주세요.';
    else {
      checked = email;
      $('email-status').textContent = '사용할 수 있는 계정입니다.';
    }
  };

  function setJoining(value) {
    joining = value;
    checked = $('email-status').textContent = '';
    $('check-email').hidden = !joining;
    $('login-title').textContent = $('login-submit').textContent = joining ? '회원가입' : '로그인';
    $('login-text').textContent = joining
      ? '비밀번호를 잊으면 다시 찾을 수 없으니 꼭 기억해 주세요. 이메일은 로그인에만 씁니다.'
      : '로그인하면 휴대폰과 PC 어디에서나 내 자격증과 스크랩을 볼 수 있습니다.';
    $('login-switch').textContent = joining ? '이미 계정이 있습니다. 로그인하기' : '처음 오셨나요? 회원가입하기';
    $('password-rule').hidden = !joining;
    $('password').autocomplete = joining ? 'new-password' : 'current-password';
    $('login-hint').textContent = '';
  }
  $('open-login').onclick = () => {
    $('login').reset();
    setJoining(false);
    $('login-dialog').showModal();
    $('email').focus();
  };
  $('login-switch').onclick = () => setJoining(!joining);
  $('close-login').onclick = () => $('login-dialog').close();
  $('logout').onclick = async () => {
    await saving; // 저장 중인 스크랩을 마친 뒤에 나간다
    await db.auth.signOut({ scope: 'local' }); // 다른 기기의 로그인은 그대로 둔다
    $('open-login').focus({ preventScroll: true });
  };

  function loginProblem(error) {
    return {
      invalid_credentials: '이메일이나 비밀번호가 맞지 않습니다.',
      user_already_exists: '이미 가입한 이메일입니다. 로그인해 주세요.',
      email_exists: '이미 가입한 이메일입니다. 로그인해 주세요.',
      weak_password: '더 어려운 비밀번호를 입력해 주세요.',
      email_address_invalid: '사용할 수 없는 이메일입니다.',
      email_not_confirmed: '이메일 확인이 끝나지 않은 계정입니다.',
      email_address_not_authorized: '지금은 이 이메일로 가입할 수 없습니다.',
      over_email_send_rate_limit: '가입 요청이 많습니다. 한 시간 뒤에 다시 시도해 주세요.',
      over_request_rate_limit: '요청이 많습니다. 잠시 뒤에 다시 시도해 주세요.',
    }[error.code] ?? `${joining ? '가입' : '로그인'}하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.`;
  }

  $('login').onsubmit = async (e) => {
    e.preventDefault();
    const hint = $('login-hint');
    const email = typedEmail();
    if (joining && !EMAIL.test(email)) return popup('메일 계정을 확인해 주세요');
    const password = $('password').value;
    hint.textContent = !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? '이메일을 다시 확인해 주세요.'
      : joining && checked !== email ? '이메일 중복확인을 먼저 눌러 주세요.'
      : !password ? '비밀번호를 입력해 주세요.'
      : joining && password.length < 8 ? '비밀번호를 8글자 이상 입력해 주세요.' : '';
    if (hint.textContent) return;
    $('login-submit').disabled = true;
    const { data, error } = await (joining ? db.auth.signUp({ email, password }) : db.auth.signInWithPassword({ email, password }));
    $('login-submit').disabled = false;
    if (error) hint.textContent = loginProblem(error);
    else if (!data.session) hint.textContent = '가입 확인 메일을 보냈습니다. 메일의 링크를 누른 뒤 로그인해 주세요.';
    else $('login-dialog').close();
    $('password').value = '';
  };
}
