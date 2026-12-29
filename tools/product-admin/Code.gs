/**
 * AMPM STORY 상품 입력 웹앱 (구글 Apps Script)
 * 시트 「AMPM STORY 홈페이지 상품 목록」의 '상품' 탭에 상품을 추가·수정해요.
 *
 * 사진: 드라이브 ampmstorysite › 상품 이미지 폴더에 저장 (올리는 사람은 이 폴더 편집 권한 필요)
 *
 * 배포: 배포 → 새 배포 → 유형 '웹 앱'
 *   - 다음 사용자 인증 정보로 실행: 웹 앱에 액세스하는 사용자
 *   - 액세스 권한이 있는 사용자: Google 계정이 있는 모든 사용자
 *   → 시트 편집 권한이 있는 사람(본인·아내분)만 저장할 수 있어요.
 */
const SHEET_ID = '1CppU3KpHWrqLSe0a4dD1V7XUI7ZFDgv2O-E2IZDUQ98';
const TAB = '상품';
const CATS = ['플래너', '쓰기 노트', '캔바 템플릿', 'PPT 서식', '스티커'];
const FIELDS = { show: '표시', name: '상품명', category: '카테고리', price: '가격', sale: '할인가', desc: '소개글',
  image: '썸네일 이미지', smartstore: '스마트스토어 링크', kmong: '크몽 링크', example: '예시 상품' };
// 사진은 드라이브 ampmstorysite 폴더 안 '상품 이미지' 폴더에 모여요(누가 올려도 같은 곳).
const IMG_FOLDER_ID = '1b4cIDWKyANEqNj50n_eWvPIUHnWepmpR';

function doGet() {
  return HtmlService.createHtmlOutput(PAGE_HTML)
    .setTitle('AMPM 상품 입력')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function sheet_() {
  const sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName(TAB);
  if (!sh) throw new Error("'상품' 탭을 찾지 못했어요.");
  return sh;
}

function colMap_(sh) {
  const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0].map(h => String(h).trim());
  const map = {};
  Object.keys(FIELDS).forEach(k => { map[k] = head.indexOf(FIELDS[k]); });
  if (map.name < 0) throw new Error("'상품명' 열을 찾지 못했어요.");
  return { map, width: head.length };
}

const isYes_ = v => v === true || /^(true|y|yes|o|1|예)$/i.test(String(v).trim());

function getProducts() {
  const sh = sheet_();
  const { map } = colMap_(sh);
  const last = sh.getLastRow();
  if (last < 2) return { cats: CATS, items: [] };
  const vals = sh.getRange(2, 1, last - 1, sh.getLastColumn()).getValues();
  const items = vals.map((r, i) => {
    const p = { row: i + 2 };
    Object.keys(FIELDS).forEach(k => { p[k] = map[k] >= 0 ? r[map[k]] : ''; });
    p.show = map.show < 0 || r[map.show] === '' ? true : isYes_(r[map.show]);
    p.example = isYes_(p.example);
    ['name', 'category', 'price', 'sale', 'desc', 'image', 'smartstore', 'kmong'].forEach(k => { p[k] = String(p[k] == null ? '' : p[k]); });
    return p;
  }).filter(p => p.name.trim());
  return { cats: CATS, items };
}

function clean_(p) {
  const s = v => String(v == null ? '' : v).trim();
  const out = {
    name: s(p.name), category: s(p.category), price: s(p.price), sale: s(p.sale), desc: s(p.desc).replace(/\r\n/g, '\n'),
    image: s(p.image), smartstore: s(p.smartstore), kmong: s(p.kmong),
    show: p.show !== false, example: p.example === true
  };
  if (!out.name) throw new Error('상품명을 적어 주세요.');
  const n = v => { const t = v.replace(/[\s,원]/g, ''); return /^\d+$/.test(t) ? Number(t) : 0; };
  if (out.sale && !(n(out.sale) > 0 && n(out.sale) < n(out.price))) throw new Error('할인가는 가격보다 낮은 숫자로 적어 주세요. 할인이 없으면 비워 두세요.');
  if (CATS.indexOf(out.category) < 0) throw new Error('카테고리를 골라 주세요.');
  ['smartstore', 'kmong'].forEach(k => {
    if (out[k] && !/^https?:\/\//i.test(out[k])) throw new Error('링크는 https:// 로 시작해야 해요.');
  });
  if (out.image && !/^https?:\/\//i.test(out.image) && !/^images\//.test(out.image)) {
    throw new Error('이미지는 구글 드라이브 링크나 https:// 주소로 넣어 주세요.');
  }
  return out;
}

function saveProduct(p) {
  const data = clean_(p);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_();
    const { map, width } = colMap_(sh);
    let row, arr;
    if (p.row) {
      row = Number(p.row);
      arr = sh.getRange(row, 1, 1, width).getValues()[0];
      if (String(arr[map.name]).trim() !== String(p.origName || '').trim()) {
        throw new Error('그 사이 시트가 바뀌었어요. 목록을 새로 불러온 뒤 다시 저장해 주세요.');
      }
    } else {
      arr = new Array(width).fill('');
    }
    Object.keys(FIELDS).forEach(k => { if (map[k] >= 0) arr[map[k]] = data[k]; });
    if (row) {
      sh.getRange(row, 1, 1, width).setValues([arr]);
    } else {
      // 체크박스 때문에 빈 줄도 '값 있음'으로 잡혀서, 상품명이 있는 마지막 줄 다음에 넣어요.
      const names = sh.getRange(1, map.name + 1, sh.getMaxRows(), 1).getValues();
      let last = 1;
      names.forEach((r, i) => { if (String(r[0]).trim()) last = i + 1; });
      row = last + 1;
      if (row > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 50);
      sh.getRange(row, 1, 1, width).setValues([arr]);
    }
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return getProducts();
}

function setShown(row, origName, show) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_();
    const { map } = colMap_(sh);
    if (map.show < 0) throw new Error("'표시' 열이 없어요.");
    const name = String(sh.getRange(row, map.name + 1).getValue()).trim();
    if (name !== String(origName || '').trim()) throw new Error('그 사이 시트가 바뀌었어요. 목록을 새로 불러와 주세요.');
    sh.getRange(row, map.show + 1).setValue(show === true);
  } finally {
    lock.releaseLock();
  }
  return getProducts();
}

/** 상품 줄을 시트에서 지워요. 사진 파일은 드라이브에 그대로 남겨요(다른 곳에서 쓸 수도 있어서). */
function deleteProduct(row, origName) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_();
    const { map } = colMap_(sh);
    row = Number(row);
    if (!(row >= 2)) throw new Error('지울 상품을 찾지 못했어요.');
    const name = String(sh.getRange(row, map.name + 1).getValue()).trim();
    if (!name || name !== String(origName || '').trim()) throw new Error('그 사이 시트가 바뀌었어요. 목록을 새로 불러와 주세요.');
    sh.deleteRow(row);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return getProducts();
}

function imgFolder_() {
  try {
    return DriveApp.getFolderById(IMG_FOLDER_ID);
  } catch (e) {
    throw new Error("ampmstorysite 폴더의 '상품 이미지' 폴더에 사진을 넣을 권한이 없어요. 폴더 편집 권한을 받아 주세요.");
  }
}

/** 사진을 드라이브 폴더에 올리고, 홈페이지에서 보이도록 '링크가 있는 모든 사용자 보기'로 공유해요. */
function uploadImage(dataUrl, fileName) {
  const m = String(dataUrl).match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
  if (!m) throw new Error('jpg·png·webp 사진만 올릴 수 있어요.');
  const bytes = Utilities.base64Decode(m[2]);
  if (bytes.length > 4 * 1024 * 1024) throw new Error('사진이 너무 커요(4MB 이하).');
  const safe = String(fileName || 'product').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80);
  const file = imgFolder_().createFile(Utilities.newBlob(bytes, m[1], safe));
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return 'https://drive.google.com/file/d/' + file.getId() + '/view';
}

const PAGE_HTML = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<style>
:root{--bg:#FCFAFE;--sf:#fff;--line:#E6DFF0;--ink:#2A2438;--mu:#6E6680;--ac:#7A64B0;--soft:#EDE6F8;--bad:#B4434F}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.6 "Noto Sans KR","Apple SD Gothic Neo",system-ui,sans-serif}
header{position:sticky;top:0;z-index:5;background:var(--sf);border-bottom:1px solid var(--line)}
h1{font-size:16px;margin:0;padding:12px 16px 4px;font-weight:600;color:var(--ac)}
nav{display:flex;overflow-x:auto;gap:4px;padding:6px 10px 10px}
nav button{flex:0 0 auto;border:1px solid var(--line);background:var(--sf);color:var(--mu);border-radius:999px;padding:7px 13px;font:inherit;font-size:14px}
nav button[aria-selected=true]{background:var(--ac);border-color:var(--ac);color:#fff}
main{max-width:640px;margin:0 auto;padding:16px 16px 110px}
section{display:none}section.on{display:block}
label{display:block;font-weight:600;margin:16px 0 6px;font-size:14px}
.hint{color:var(--mu);font-size:12.5px;font-weight:400;margin-top:4px}
input[type=text],input[type=url],textarea,select{width:100%;border:1px solid var(--line);border-radius:10px;padding:12px;font:inherit;background:var(--sf);color:var(--ink)}
textarea{min-height:110px;resize:vertical}
.cats{display:flex;flex-wrap:wrap;gap:8px}.cats button{border:1px solid var(--line);background:var(--sf);border-radius:10px;padding:10px 14px;font:inherit}
.cats button[aria-pressed=true]{background:var(--soft);border-color:var(--ac);color:var(--ac);font-weight:600}
.row{display:flex;gap:10px;align-items:center;margin-top:14px}.row input{width:22px;height:22px}
.thumb{width:160px;height:160px;border-radius:12px;border:1px dashed var(--line);background:var(--soft);display:flex;align-items:center;justify-content:center;color:var(--mu);font-size:13px;overflow:hidden;margin-top:8px}
.thumb img{width:100%;height:100%;object-fit:cover}
.btn{display:inline-block;border:1px solid var(--ac);background:var(--sf);color:var(--ac);border-radius:10px;padding:11px 16px;font:inherit;font-weight:600}
.btn.pri{background:var(--ac);color:#fff}.btn:disabled{opacity:.5}
.item{display:flex;gap:12px;align-items:center;padding:12px;border:1px solid var(--line);border-radius:12px;background:var(--sf);margin-bottom:10px}
.item img,.item .ph{width:56px;height:56px;border-radius:8px;object-fit:cover;background:var(--soft);flex:0 0 auto}
.item .t{flex:1;min-width:0}.item .t b{display:block;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.item .t small{color:var(--mu)}.off{opacity:.55}
.btn.del{border-color:var(--bad);color:var(--bad)}.btn.del.sure{background:var(--bad);color:#fff}
.item .act{display:flex;flex-direction:column;gap:6px}.item .act button{font-size:12.5px;padding:6px 10px}
.sum{border:1px solid var(--line);border-radius:12px;background:var(--sf);padding:14px}
.sum dt{font-size:12.5px;color:var(--mu);margin-top:8px}.sum dd{margin:0;white-space:pre-wrap;word-break:break-all}
footer{position:fixed;left:0;right:0;bottom:0;background:var(--sf);border-top:1px solid var(--line);padding:10px 16px calc(10px + env(safe-area-inset-bottom));display:flex;gap:10px;justify-content:space-between}
footer .btn{flex:1}
#msg{position:fixed;left:16px;right:16px;bottom:80px;background:var(--ink);color:#fff;border-radius:10px;padding:11px 14px;display:none;z-index:9}
#msg.bad{background:var(--bad)}
</style></head><body>
<header><h1>AMPM 상품 입력</h1>
<nav id="tabs">
 <button data-t="0" aria-selected="true">목록</button>
 <button data-t="1">① 기본</button>
 <button data-t="2">② 소개·사진</button>
 <button data-t="3">③ 판매 링크</button>
 <button data-t="4">④ 확인·저장</button>
</nav></header>
<main>
<section id="s0" class="on">
 <button class="btn pri" id="newBtn" type="button" style="width:100%">＋ 새 상품 올리기</button>
 <p class="hint" style="margin:14px 0 8px">홈페이지에는 최근에 올린 상품이 맨 앞에 보여요. 숨기기는 지우지 않고 홈페이지에서만 내려요. 삭제는 시트에서 줄을 지워요(두 번 눌러야 지워져요).</p>
 <div id="list"><p class="hint">불러오는 중…</p></div>
</section>
<section id="s1">
 <p class="hint" id="mode"></p>
 <label for="f-name">상품명</label><input id="f-name" type="text" autocomplete="off">
 <label>카테고리</label><div class="cats" id="cats"></div>
 <label for="f-price">가격 (기존가)<div class="hint">6900 처럼 숫자만 적으면 '6,900원'으로 보여요</div></label><input id="f-price" type="text" inputmode="numeric">
 <label for="f-sale">할인가 (할인 없으면 비워 두기)<div class="hint">적으면 기존가에 줄이 그어지고 할인율과 함께 보여요</div></label><input id="f-sale" type="text" inputmode="numeric">
</section>
<section id="s2">
 <label for="f-desc">소개글 (1~3줄)</label><textarea id="f-desc"></textarea>
 <label>썸네일 사진<div class="hint">정사각형 권장. 드라이브 ampmstorysite › 상품 이미지 폴더에 저장되고, 홈페이지에서 보이도록 링크 공유돼요.</div></label>
 <input id="f-file" type="file" accept="image/jpeg,image/png,image/webp">
 <div class="thumb" id="thumb">사진 없음</div>
 <label for="f-image">또는 이미지 링크 붙여 넣기<div class="hint">구글 드라이브 공유 링크(링크가 있는 모든 사용자 보기)</div></label>
 <input id="f-image" type="url" placeholder="https://drive.google.com/file/d/...">
</section>
<section id="s3">
 <label for="f-ss">스마트스토어 링크</label><input id="f-ss" type="url" placeholder="https://">
 <label for="f-km">크몽 링크 (없으면 비워 두기)</label><input id="f-km" type="url" placeholder="https://">
 <div class="row"><input id="f-show" type="checkbox" checked><label for="f-show" style="margin:0">홈페이지에 표시</label></div>
 <div class="row"><input id="f-ex" type="checkbox"><label for="f-ex" style="margin:0">'예시 상품' 표시 붙이기</label></div>
</section>
<section id="s4">
 <div class="sum"><dl id="sum"></dl></div>
 <p class="hint">저장하면 시트 '상품' 탭에 바로 들어가요. 홈페이지에는 몇 분 뒤에 반영돼요.</p>
 <button class="btn pri" id="saveBtn" type="button" style="width:100%">시트에 저장</button>
</section>
</main>
<footer><button class="btn" id="prev" type="button">이전</button><button class="btn pri" id="next" type="button">다음</button></footer>
<div id="msg"></div>
<script>
var SITE = 'https://ampmstory.com/';
var CATS = [], ITEMS = [], cur = blank(), tab = 0;
function blank(){ return {row:0, origName:'', name:'', category:'', price:'', sale:'', desc:'', image:'', smartstore:'', kmong:'', show:true, example:false}; }
function $(id){ return document.getElementById(id); }
function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
function driveId(u){ u = String(u || ''); if (!/(drive|docs)\\.google\\.com/.test(u)) return ''; var m = u.match(/\\/d\\/([\\w-]{20,})/) || u.match(/[?&]id=([\\w-]{20,})/); return m ? m[1] : ''; }
function imgSrc(u){ u = String(u || '').trim(); var id = driveId(u); if (id) return 'https://lh3.googleusercontent.com/d/' + id + '=w600'; if (/^images\\//.test(u)) return SITE + encodeURI(u); return /^https?:\\/\\//.test(u) ? u : ''; }
function toast(t, bad){ var m = $('msg'); m.textContent = t; m.className = bad ? 'bad' : ''; m.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(function(){ m.style.display = 'none'; }, bad ? 5000 : 2500); }
function fail(e){ toast((e && e.message) ? e.message : String(e), true); $('saveBtn').disabled = false; }
function run(){ return google.script.run.withFailureHandler(fail); }

function go(t){
  if (t > 0 && t < 4) collect();
  tab = t;
  [].forEach.call(document.querySelectorAll('#tabs button'), function(b){ b.setAttribute('aria-selected', String(+b.dataset.t === t)); });
  for (var i = 0; i < 5; i++) $('s' + i).className = (i === t) ? 'on' : '';
  if (t === 4){ collect(); summary(); }
  $('prev').style.visibility = t === 0 ? 'hidden' : 'visible';
  $('next').style.display = (t === 0 || t === 4) ? 'none' : '';
  window.scrollTo(0, 0);
}
$('tabs').addEventListener('click', function(e){ var b = e.target.closest('button'); if (b) { collect(); go(+b.dataset.t); } });
$('prev').onclick = function(){ collect(); go(Math.max(0, tab - 1)); };
$('next').onclick = function(){ collect(); go(Math.min(4, tab + 1)); };

function fill(){
  $('mode').textContent = cur.row ? '수정 중: ' + cur.origName : '새 상품';
  $('f-name').value = cur.name; $('f-price').value = cur.price; $('f-sale').value = cur.sale; $('f-desc').value = cur.desc;
  $('f-image').value = cur.image; $('f-ss').value = cur.smartstore; $('f-km').value = cur.kmong;
  $('f-show').checked = cur.show; $('f-ex').checked = cur.example; $('f-file').value = '';
  drawCats(); drawThumb();
}
function collect(){
  if (tab === 0) return;
  cur.name = $('f-name').value; cur.price = $('f-price').value; cur.sale = $('f-sale').value; cur.desc = $('f-desc').value;
  cur.image = $('f-image').value.trim(); cur.smartstore = $('f-ss').value.trim(); cur.kmong = $('f-km').value.trim();
  cur.show = $('f-show').checked; cur.example = $('f-ex').checked;
}
function drawCats(){
  $('cats').innerHTML = CATS.map(function(c){ return '<button type="button" aria-pressed="' + (cur.category === c) + '">' + esc(c) + '</button>'; }).join('');
}
$('cats').addEventListener('click', function(e){ var b = e.target.closest('button'); if (!b) return; cur.category = b.textContent; drawCats(); });
function drawThumb(){
  var s = imgSrc(cur.image);
  $('thumb').innerHTML = s ? '<img alt="" referrerpolicy="no-referrer" src="' + esc(s) + '">' : '사진 없음';
}
$('f-image').addEventListener('change', function(){ cur.image = this.value.trim(); drawThumb(); });

$('f-file').addEventListener('change', function(){
  var f = this.files[0]; if (!f) return;
  $('thumb').textContent = '사진 줄이는 중…';
  var rd = new FileReader();
  rd.onload = function(){
    var im = new Image();
    im.onload = function(){
      var max = 1000, w = im.width, h = im.height, k = Math.min(1, max / Math.max(w, h));
      var cv = document.createElement('canvas'); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
      cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
      var data = cv.toDataURL('image/jpeg', 0.86);
      $('thumb').textContent = '올리는 중…';
      run().withSuccessHandler(function(url){ cur.image = url; $('f-image').value = url; drawThumb(); toast('사진을 올렸어요'); })
        .uploadImage(data, (f.name || 'product').replace(/\\.[^.]+$/, '') + '.jpg');
    };
    im.onerror = function(){ toast('사진을 읽지 못했어요', true); drawThumb(); };
    im.src = rd.result;
  };
  rd.readAsDataURL(f);
});

function summary(){
  var rows = [['상품명', cur.name], ['카테고리', cur.category], ['가격', cur.price], ['할인가', cur.sale || '없음'], ['소개글', cur.desc],
    ['썸네일', cur.image ? '있음' : '없음'], ['스마트스토어', cur.smartstore], ['크몽', cur.kmong],
    ['홈페이지 표시', cur.show ? '예' : '숨김'], ['예시 상품', cur.example ? '예' : '아니요']];
  $('sum').innerHTML = rows.map(function(r){ return '<dt>' + r[0] + '</dt><dd>' + (esc(r[1]) || '-') + '</dd>'; }).join('');
  $('saveBtn').textContent = cur.row ? '수정 내용 저장' : '시트에 저장';
}
$('saveBtn').onclick = function(){
  collect();
  if (!cur.name.trim()) { toast('상품명을 적어 주세요', true); return go(1); }
  if (!cur.category) { toast('카테고리를 골라 주세요', true); return go(1); }
  this.disabled = true;
  run().withSuccessHandler(function(res){ $('saveBtn').disabled = false; load(res); cur = blank(); fill(); go(0); toast('저장했어요'); }).saveProduct(cur);
};
$('newBtn').onclick = function(){ cur = blank(); fill(); go(1); };

function load(res){
  CATS = res.cats; ITEMS = res.items.slice().reverse();
  $('list').innerHTML = ITEMS.length ? ITEMS.map(function(p, i){
    var s = imgSrc(p.image);
    return '<div class="item' + (p.show ? '' : ' off') + '">' + (s ? '<img alt="" referrerpolicy="no-referrer" src="' + esc(s) + '">' : '<span class="ph"></span>') +
      '<div class="t"><b>' + esc(p.name) + '</b><small>' + esc(p.category) + ' · ' + esc(p.price) + (p.sale ? ' → ' + esc(p.sale) : '') + (p.show ? '' : ' · 숨김') + '</small></div>' +
      '<div class="act"><button class="btn" type="button" data-e="' + i + '">수정</button><button class="btn" type="button" data-h="' + i + '">' + (p.show ? '숨기기' : '보이기') + '</button><button class="btn del" type="button" data-d="' + i + '">삭제</button></div></div>';
  }).join('') : '<p class="hint">아직 상품이 없어요.</p>';
}
$('list').addEventListener('click', function(e){
  var b = e.target.closest('button'); if (!b) return;
  if (b.dataset.e) { var p = ITEMS[+b.dataset.e]; cur = Object.assign(blank(), p, {origName: p.name}); fill(); go(1); }
  if (b.dataset.h) { var q = ITEMS[+b.dataset.h]; b.disabled = true;
    run().withSuccessHandler(function(res){ load(res); toast(q.show ? '홈페이지에서 숨겼어요' : '다시 보이게 했어요'); }).setShown(q.row, q.name, !q.show); }
  if (b.dataset.d) { var d = ITEMS[+b.dataset.d];
    if (!b.classList.contains('sure')) { b.classList.add('sure'); b.textContent = '정말 삭제'; toast('한 번 더 누르면 지워져요');
      setTimeout(function(){ if (b.isConnected && !b.disabled) { b.classList.remove('sure'); b.textContent = '삭제'; } }, 4000); return; }
    b.disabled = true; b.textContent = '지우는 중…';
    run().withSuccessHandler(function(res){ load(res); toast('삭제했어요'); }).deleteProduct(d.row, d.name); }
});
fill(); go(0);
run().withSuccessHandler(function(res){ load(res); drawCats(); }).getProducts();
</script></body></html>`;
