/**
 * 식단 플래너 AI 중계소
 * 구매자 앱(ampmstory.com/meal-ai)이 보낸 영수증 사진과 냉장고 재료를 클로드(Haiku)에게 전해요.
 * 구매 확인이 된 주문번호만 쓸 수 있고, 주문번호마다 한 달 횟수가 정해져 있어요.
 * 사진과 재료는 저장하지 않아요. 저장하는 것은 주문번호별 사용 횟수뿐이에요.
 *
 * API 키는 이 코드에 적지 않아요.
 * 왼쪽 톱니바퀴(프로젝트 설정) > 스크립트 속성에 이름 CLAUDE_API_KEY 로 넣어요.
 */

// ▼ 바꿔도 되는 숫자
const MONTHLY_RECEIPTS = 30;  // 주문번호 1개가 한 달에 읽을 수 있는 영수증 수
const MONTHLY_MENUS = 30;     // 주문번호 1개가 한 달에 받을 수 있는 추천 수 (메뉴 추천 + 주간 식단)
const DAILY_TOTAL = 500;      // 모든 구매자를 합쳐 하루에 클로드를 부를 수 있는 수
// ▲ 여기까지

const MODEL = 'claude-haiku-5-5';
const LICENSE_URL = 'https://script.google.com/macros/s/AKfycbzSjSGSihjjCkr9ilojBWMf_DxY9gGKHAtXGGxN1YyGU7Yn6b9-4iJPasjFjLl6f5sPcA/exec';
const MAX_IMAGES = 10;
const MAX_IMAGE_CHARS = 15000000;

const TEXT = { type: 'string' };
const TEXTS = { type: 'array', items: { type: 'string' } };
const CATS = { type: 'string', enum: ['한식', '중식', '일식', '양식', '간식'] };

const RECEIPT_SCHEMA = shape_({
  store: TEXT,
  date: TEXT,
  total: { type: 'integer' },
  pay: { type: 'string', enum: ['카드', '현금', '상품권', '기타'] },
  kind: { type: 'string', enum: ['장보기', '외식'] },
  items: TEXTS
});
const MENU_SCHEMA = shape_({ menus: { type: 'array', items: shape_({
  name: TEXT, cat: CATS, time: TEXT, level: { type: 'integer' }, uses: TEXTS, need: TEXTS, ing: TEXTS, steps: TEXTS
}) } });
const WEEK_SCHEMA = shape_({
  plan: { type: 'array', items: shape_({ cell: TEXT, menu: TEXT }) },
  recipes: { type: 'array', items: shape_({ name: TEXT, cat: CATS, time: TEXT, level: { type: 'integer' }, ing: TEXTS, steps: TEXTS }) }
});

const READ_RULES = [
  '- date: 구매한 날짜 YYYY-MM-DD. 읽을 수 없으면 빈 문자열로 두고 추측하지 마.',
  '- total: 할인까지 반영한 최종 결제금액 숫자. 글자가 흐리면 품목 금액의 합과 맞는지 확인해. 읽을 수 없으면 0.',
  '- pay: 결제 방법. 모르면 카드.',
  '- items: 실제로 산 상품만. 브랜드와 용량을 빼고 집에서 부르는 짧은 이름으로 적어. 예: CJ 햇반 210g은 햇반, 국산 깐마늘 300g은 마늘.',
  '- 정육 품목의 돈은 돼지고기, 우는 소고기야. 예: 돈잡채는 돼지고기 잡채용, 돈카레는 돼지고기 카레용.',
  '- 봉투, 할인, 포인트, 배송비는 items에서 빼.'
];
const RECEIPT_PROMPT = [
  '이 사진은 한국 영수증이야. 내용을 읽어서 정해진 형식으로 답해.',
  '- store: 가게 이름을 짧게.',
  '- kind: 식당이나 카페에서 먹은 영수증이면 외식, 재료나 포장된 상품을 산 영수증이면 장보기.'
].concat(READ_RULES, '사진 가장자리에 다른 영수증이 보여도 가운데 영수증만 읽어.').join('\n');
const ORDER_PROMPT = [
  '이 사진들은 한국 온라인 쇼핑 주문내역 화면을 캡처한 거야. 위에서 아래로 이어진 한 주문으로 보고, 겹쳐 찍힌 상품은 한 번만 세.',
  '- store: 쇼핑몰 이름을 짧게. 예: 쿠팡, 컬리.',
  '- kind: 재료나 상품을 산 주문이면 장보기, 음식 배달이면 외식.'
].concat(READ_RULES, '- 최종 결제금액이 안 보이면 total은 상품 금액의 합으로 적어.', '- 취소하거나 반품한 상품, 추천 상품과 광고는 빼.').join('\n');
const COOK_RULES = [
  '- 메뉴 이름은 한국 집에서 실제로 부르는 짧은 요리 이름으로 적어. 예: 돼지고기 두부찌개, 버섯볶음. 재료를 줄줄이 이어 붙이지 마.',
  '- 못 먹는 것과 알레르기 재료, 그 재료가 들어간 양념이나 가공식품은 절대 넣지 마.',
  '- 간장, 소금, 설탕, 참기름 같은 기본 양념은 집에 있다고 봐.',
  '- time은 20분처럼, level은 쉬움 1부터 어려움 5까지 숫자로.',
  '- ing는 우리집 인원에 맞춘 재료와 분량을 한 줄에 하나씩, steps는 만드는 법을 짧게 한 줄씩.'
];

/** 주소를 브라우저로 열었을 때 보이는 글. 켜졌는지 확인하는 용도예요. */
function doGet() {
  return ContentService.createTextOutput(key_()
    ? '식단 플래너 중계소가 켜져 있어요. 이 화면의 주소를 클로드에게 알려주세요.'
    : '중계소는 켜졌지만 키가 없어요. 프로젝트 설정의 스크립트 속성에 CLAUDE_API_KEY를 넣어주세요.');
}

/** 구매자 앱이 부르는 곳 */
function doPost(e) {
  let out;
  try { out = handle_(JSON.parse(e.postData.contents)); }
  catch (err) {
    console.error('처리 실패: ' + (err && err.stack || err));
    out = fail_('error', '잠시 문제가 생겼어요.');
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function handle_(req) {
  const order = String(req && req.order || '');
  const device = String(req && req.device || '');
  if (!/^\d{8,30}$/.test(order) || !/^[\w-]{8,64}$/.test(device)) return fail_('license', '구매 확인이 필요해요.');

  const job = makeJob_(req);
  if (!job) return fail_('bad_request', '보낸 내용을 읽을 수 없어요.');
  const license = checkLicense_(order, device);
  if (license) return license;

  const turn = takeTurn_(order, job.group);
  if (turn.fail) return turn.fail;
  const answer = askClaude_(job);
  if (answer.fail) { giveBack_(turn, job.group); return answer.fail; }
  return { ok: true, data: answer.data, left: turn.left };
}

/** 앱이 보낸 값으로 질문을 만들어요. 질문 문장은 여기서만 정해요. */
function makeJob_(req) {
  if (req.kind === 'receipt' || req.kind === 'order') {
    const images = req.images;
    if (!Array.isArray(images) || !images.length || images.length > MAX_IMAGES) return null;
    if (!images.every(function (x) { return typeof x === 'string' && /^\/9j\/[A-Za-z0-9+\/]+=*$/.test(x); })) return null;
    if (images.reduce(function (n, x) { return n + x.length; }, 0) > MAX_IMAGE_CHARS) return null;
    return { group: 'receipt', schema: RECEIPT_SCHEMA, maxTokens: 8000,
      content: images.map(function (x) {
        return { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: x } };
      }).concat({ type: 'text', text: req.kind === 'order' ? ORDER_PROMPT : RECEIPT_PROMPT }) };
  }

  const home = [
    '냉장고: ' + (cut_(req.fridge, 2000) || '비어 있음'),
    '우리집: ' + (cut_(req.home, 500) || '정보 없음'),
    '이미 저장한 레시피: ' + (cut_(req.recipes, 2000) || '없음')
  ];
  if (req.kind === 'menu') {
    return textJob_(MENU_SCHEMA, ['너는 한국 가정의 식비절약 요리 도우미야. 아래 냉장고 재료로 만들 수 있는 집밥 메뉴 5개를 추천해.'].concat(home, '규칙:', COOK_RULES, [
      '- 먼저 먹기, 기한임박 표시가 있는 재료를 우선 써. 새로 살 재료는 메뉴마다 2개 이하.',
      '- 5개 메뉴의 주재료와 조리법이 서로 겹치지 않게 다양하게 골라.',
      '- uses는 냉장고에서 쓰는 재료 이름, need는 새로 사야 할 재료 이름.'
    ]));
  }
  if (req.kind === 'week') {
    const cells = req.cells;
    if (!Array.isArray(cells) || !cells.length || cells.length > 21) return null;
    if (!cells.every(function (x) { return /^\d{4}-\d{2}-\d{2}\|[bld]$/.test(x); })) return null;
    return textJob_(WEEK_SCHEMA, ['너는 한국 가정의 식비절약 식단 도우미야. 아래 빈 칸에 들어갈 메뉴를 하나씩 짜줘.'].concat(home, [
      '빈 칸(날짜|b=아침, l=점심, d=저녁): ' + cells.join(', '),
      '앞뒤로 이미 정한 식단: ' + (cut_(req.planned, 2000) || '없음'),
      '이번 주 컨셉: ' + (cut_(req.theme, 300) || '없음'),
      '규칙:'
    ], COOK_RULES, [
      '- 빈 칸마다 메뉴 하나. cell은 위에 적힌 글자를 그대로 써.',
      '- 컨셉이 있으면 대부분의 끼니를 컨셉에 맞춰.',
      '- 먼저 먹기, 기한임박 표시가 있는 재료를 앞쪽 날에 써. 냉장고 재료와 저장한 레시피를 우선 활용해.',
      '- 같은 메뉴가 연달아 나오지 않게 하고 아침은 간단하게.',
      '- 저장한 레시피에 없는 메뉴만 recipes에 넣어. ing는 6줄 이하, steps는 3줄 이하로 짧게.'
    ]));
  }
  return null;
}

function textJob_(schema, lines) {
  return { group: 'menu', schema: schema, maxTokens: 16000, content: [{ type: 'text', text: lines.join('\n') }] };
}

/** 구매 확인. 괜찮으면 null, 아니면 앱에 보낼 답을 돌려줘요. 확인된 결과는 10분 동안 기억해요. */
function checkLicense_(order, device) {
  const cache = CacheService.getScriptCache();
  const id = 'L_' + order + '_' + device;
  if (cache.get(id) === 'ok') return null;
  let r;
  try {
    const res = UrlFetchApp.fetch(LICENSE_URL + '?action=check&order=' + encodeURIComponent(order) + '&device=' + encodeURIComponent(device), { muteHttpExceptions: true });
    r = JSON.parse(res.getContentText());
  } catch (err) {
    console.error('구매 확인 연결 실패: ' + err);
    return fail_('busy', '구매 확인에 연결하지 못했어요.');
  }
  if (!r || !r.ok) return fail_('license', '구매 확인이 필요해요.');
  cache.put(id, 'ok', 600);
  return null;
}

/** 사용 횟수를 하나 올려요. 한도를 넘으면 fail이 담겨요. */
function takeTurn_(order, group) {
  return locked_(function (props) {
    const now = new Date();
    const day = Utilities.formatDate(now, 'Asia/Seoul', 'yyyy-MM-dd');
    const month = day.slice(0, 7);
    if (props.getProperty('MONTH') !== month) {
      props.getKeys().forEach(function (k) { if (k.indexOf('U_') === 0 && k.indexOf('U_' + month) !== 0) props.deleteProperty(k); });
      props.setProperty('MONTH', month);
    }
    const saved = (props.getProperty('TODAY') || '').split('|');
    const today = saved[0] === day ? Number(saved[1]) || 0 : 0;
    if (today >= DAILY_TOTAL) {
      console.error('하루 전체 한도 ' + DAILY_TOTAL + '번을 다 썼어요.');
      return { fail: fail_('limit_day', '오늘은 AI 사용이 많아 쉬고 있어요. 내일 다시 쓸 수 있어요.') };
    }
    const id = 'U_' + month + '_' + order;
    const used = readUse_(props, id);
    const max = group === 'receipt' ? MONTHLY_RECEIPTS : MONTHLY_MENUS;
    if (used[group] >= max) {
      return { fail: fail_('limit_month', '이번 달 ' + (group === 'receipt' ? '영수증 읽기 ' : 'AI 추천 ') + max + '번을 다 썼어요. 다음 달 1일에 다시 채워져요.') };
    }
    used[group]++;
    props.setProperty(id, used.receipt + '|' + used.menu);
    props.setProperty('TODAY', day + '|' + (today + 1));
    return { id: id, left: max - used[group] };
  });
}

/** 답을 못 받았을 때 구매자의 월 횟수를 돌려줘요. 하루 전체 횟수는 비용 보호를 위해 그대로 둬요. */
function giveBack_(turn, group) {
  locked_(function (props) {
    const used = readUse_(props, turn.id);
    used[group] = Math.max(0, used[group] - 1);
    props.setProperty(turn.id, used.receipt + '|' + used.menu);
  });
}

function readUse_(props, id) {
  const v = (props.getProperty(id) || '').split('|');
  return { receipt: Number(v[0]) || 0, menu: Number(v[1]) || 0 };
}

function locked_(work) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return work(PropertiesService.getScriptProperties()); } finally { lock.releaseLock(); }
}

function askClaude_(job) {
  let res, body;
  try {
    res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
      method: 'post',
      contentType: 'application/json',
      headers: { 'x-api-key': key_(), 'anthropic-version': '2026-10-21' },
      payload: JSON.stringify({
        model: MODEL,
        max_tokens: job.maxTokens,
        output_config: { effort: 'low', format: { type: 'json_schema', schema: job.schema } },
        messages: [{ role: 'user', content: job.content }]
      }),
      muteHttpExceptions: true
    });
    body = JSON.parse(res.getContentText());
  } catch (err) {
    console.error('클로드 연결 실패: ' + err);
    return { fail: fail_('busy', 'AI에 연결하지 못했어요.') };
  }

  const status = res.getResponseCode();
  if (status !== 200) {
    // 키나 충전 문제는 구매자에게 자세히 보이지 않고, 실행 기록에만 남겨요.
    console.error('클로드 오류 ' + status + ': ' + JSON.stringify(body && body.error || {}).slice(0, 500));
    return { fail: fail_('busy', status === 429 || status >= 500 ? 'AI가 잠깐 바빠요.' : 'AI 연결을 점검하고 있어요.') };
  }
  // 거절, 길이 초과, 형식 실패도 200으로 오기 때문에 끝까지 정상으로 온 답만 써요.
  if (body.stop_reason !== 'end_turn') {
    console.error('답이 끝까지 오지 않음: ' + body.stop_reason);
    return { fail: fail_('unread', 'AI가 답을 끝내지 못했어요.') };
  }
  const block = (body.content || []).filter(function (b) { return b.type === 'text'; })[0];
  try { return { data: JSON.parse(block.text) }; }
  catch (err) {
    console.error('답 형식 오류');
    return { fail: fail_('unread', 'AI가 답을 끝내지 못했어요.') };
  }
}

function key_() { return (PropertiesService.getScriptProperties().getProperty('CLAUDE_API_KEY') || '').trim(); }
function fail_(code, msg) { return { ok: false, code: code, msg: msg }; }
function cut_(v, max) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max); }
function shape_(properties) {
  return { type: 'object', additionalProperties: false, required: Object.keys(properties), properties: properties };
}
