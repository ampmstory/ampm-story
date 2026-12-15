/* AMPM STORY 구매상품 다운로드 팝업
 * 사용법: <button data-order-dl>…</button> 를 두고 이 스크립트를 불러오면 팝업이 연결돼요.
 *        주소 끝이 #download 이거나 <body data-order-dl-open> 이면 페이지를 열 때 바로 팝업이 떠요.
 * 주문 조회는 "발송 관리" 시트의 Apps Script 웹앱(action=download)에서 해요.
 */
(function () {
  // ▼ 발송 관리 시트 Apps Script 웹앱 주소(/exec). 비어 있으면 "준비 중" 안내가 나와요.
  var ORDER_API = "https://script.google.com/macros/s/AKfycbxLvkSFwUE6cKztgdFbwIRuZ4ZLbHdcIN-RAZhVtjbKnRki-x98yMlwe5w_M8MScmJ-4w/exec";

  var MAIL = "ampmstory@naver.com"; // 문의 메일
  var MSG = {
    bad: "주문번호를 다시 확인해 주세요. 숫자 8자리 이상이에요.",
    notfound: "등록된 번호를 찾지 못했어요. 주문번호와 상품주문번호 중 다른 번호로도 넣어 보세요. 주문 직후라면 잠시 뒤에 다시 시도해 주세요.",
    blocked: "취소되었거나 이용이 멈춘 주문이에요. 스마트스토어 문의나 메일로 알려 주세요.",
    nolink: "다운로드 준비 중인 상품이에요. 스마트스토어 문의나 메일로 알려 주시면 바로 보내 드릴게요.",
    error: "연결이 원활하지 않아요. 잠시 뒤에 다시 시도해 주세요.",
    off: "다운로드 조회를 준비하고 있어요. 주문 시 받은 안내 메시지의 링크를 이용해 주세요."
  };

  var css = "" +
    ".odl-back{position:fixed;inset:0;z-index:50;background:rgba(30,24,44,.5);display:flex;align-items:center;justify-content:center;padding:16px}" +
    ".odl-back[hidden]{display:none!important}" +
    ".odl{width:100%;max-width:440px;max-height:calc(100dvh - 32px);overflow:auto;background:var(--surface,#fff);color:var(--ink,#2A2438);border:1px solid var(--line,#E6DFF0);border-radius:16px;padding:26px 22px 22px;position:relative;box-shadow:0 20px 50px rgba(30,24,44,.25);font-family:var(--sans,'Noto Sans KR',sans-serif)}" +
    ".odl h2{font-family:var(--serif,inherit);font-size:20px;font-weight:500;margin:0 0 6px;letter-spacing:-.02em}" +
    ".odl .odl-eye{font-size:11px;letter-spacing:.14em;color:var(--accent,#7A64B0);font-weight:500;text-transform:uppercase}" +
    ".odl p{margin:0 0 16px;font-size:13px;color:var(--muted,#6E6680);line-height:1.6}" +
    ".odl-x{position:absolute;top:10px;right:10px;width:36px;height:36px;border:0;border-radius:50%;background:transparent;color:var(--muted,#6E6680);font-size:22px;cursor:pointer;line-height:1}" +
    ".odl-x:hover{background:var(--tint,#F3EEFA)}" +
    ".odl form{display:flex;gap:8px}" +
    ".odl input{flex:1;min-width:0;height:46px;padding:0 14px;border:1.5px solid var(--line,#E6DFF0);border-radius:10px;font-size:16px;background:var(--bg,#FCFAFE);color:inherit;font-family:inherit}" +
    ".odl input:focus{outline:none;border-color:var(--accent,#7A64B0)}" +
    ".odl form button{height:46px;padding:0 18px;border:0;border-radius:10px;background:var(--accent,#7A64B0);color:var(--accent-ink,#fff);font-size:14px;font-weight:500;cursor:pointer;white-space:nowrap;font-family:inherit}" +
    ".odl form button:disabled{opacity:.6;cursor:wait}" +
    ".odl-msg{margin-top:12px;font-size:13px;color:var(--muted,#6E6680);min-height:1em}" +
    ".odl-msg.err{color:#C0504D}" +
    ".odl-list{list-style:none;margin:12px 0 0;padding:0;display:flex;flex-direction:column;gap:10px}" +
    ".odl-item{border:1px solid var(--line,#E6DFF0);background:var(--tint,#F3EEFA);border-radius:12px;padding:14px}" +
    ".odl-item strong{display:block;font-size:14px;font-weight:500;line-height:1.5;margin-bottom:10px}" +
    ".odl-links{display:flex;flex-wrap:wrap;gap:6px}" +
    ".odl-links a{display:inline-flex;align-items:center;gap:4px;padding:8px 14px;border-radius:8px;font-size:13px;font-weight:500;border:1px solid var(--accent,#7A64B0);color:var(--accent,#7A64B0);background:var(--surface,#fff);text-decoration:none}" +
    ".odl-links a.main{background:var(--accent,#7A64B0);color:var(--accent-ink,#fff)}" +
    ".odl-help{margin-top:16px;padding-top:14px;border-top:1px solid var(--line,#E6DFF0);font-size:12px;color:var(--muted,#6E6680);line-height:1.7}" +
    ".odl-help a{color:var(--accent,#7A64B0);text-decoration:underline}";

  var st = document.createElement("style");
  st.textContent = css;
  document.head.appendChild(st);

  var back = document.createElement("div");
  back.className = "odl-back";
  back.hidden = true;
  back.innerHTML =
    '<div class="odl" role="dialog" aria-modal="true" aria-labelledby="odlTitle">' +
    '<button type="button" class="odl-x" aria-label="닫기">×</button>' +
    '<div class="odl-eye">My download</div>' +
    '<h2 id="odlTitle">구매상품 다운로드</h2>' +
    '<p>스마트스토어 <b>주문번호</b>나 <b>상품주문번호</b> 중 아무거나 넣으면 구매하신 파일을 다시 받을 수 있어요.</p>' +
    '<form novalidate><input type="text" inputmode="numeric" autocomplete="off" placeholder="주문번호 또는 상품주문번호" aria-label="주문번호">' +
    '<button type="submit">조회</button></form>' +
    '<div class="odl-msg" role="status" aria-live="polite"></div>' +
    '<ul class="odl-list"></ul>' +
    '<div class="odl-help">두 번호 모두 네이버 앱 › 쇼핑 › 주문내역 › 주문 상세에서 볼 수 있어요.<br>파일이 열리지 않으면 PC나 태블릿 브라우저에서 다시 시도해 주세요.</div>' +
    '</div>';
  document.body.appendChild(back);

  var box = back.querySelector(".odl");
  var form = back.querySelector("form");
  var input = back.querySelector("input");
  var btn = back.querySelector("form button");
  var msg = back.querySelector(".odl-msg");
  var list = back.querySelector(".odl-list");
  var help = back.querySelector(".odl-help");
  var lastFocus = null;

  if (MAIL) {
    var a = document.createElement("a");
    a.href = "mailto:" + MAIL; a.textContent = MAIL;
    help.appendChild(document.createElement("br"));
    help.appendChild(document.createTextNode("문의: "));
    help.appendChild(a);
  }

  function open() {
    lastFocus = document.activeElement;
    back.hidden = false;
    document.documentElement.style.overflow = "hidden";
    setTimeout(function () { input.focus(); }, 30);
  }
  function close() {
    back.hidden = true;
    document.documentElement.style.overflow = "";
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function say(text, err) { msg.textContent = text; msg.className = "odl-msg" + (err ? " err" : ""); }
  function isHttps(u) { return typeof u === "string" && /^https:\/\/\S+$/.test(u); }
  // 카카오톡·네이버·인스타 앱 안 브라우저는 새 창 열기를 막는 경우가 많아 같은 창으로 열어요
  var IN_APP = /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\/|DaumApps|everytimeApp|; wv\)/i.test(navigator.userAgent);
  function link(href, text, main) {
    var a = document.createElement("a");
    a.href = href; a.textContent = text; a.rel = "noopener";
    if (!IN_APP) a.target = "_blank";
    if (main) a.className = "main";
    a.addEventListener("click", function (e) {
      if (IN_APP) return; // 기본 동작(같은 창 이동)
      e.preventDefault();
      var w = null;
      try { w = window.open(href, "_blank"); } catch (err) {}
      if (w) { try { w.opener = null; } catch (err) {} }
      else location.href = href; // 새 창이 막히면 같은 창으로
    });
    return a;
  }

  function render(items) {
    list.textContent = "";
    items.forEach(function (it) {
      var li = document.createElement("li"); li.className = "odl-item";
      var name = document.createElement("strong"); name.textContent = it.name || "구매 상품";
      var links = document.createElement("div"); links.className = "odl-links";
      if (isHttps(it.url)) links.appendChild(link(it.url, "파일 받기", true));
      (it.extras || []).forEach(function (x) { if (isHttps(x.url)) links.appendChild(link(x.url, x.label || "추가 자료", false)); });
      if (!links.children.length) { var s = document.createElement("span"); s.textContent = MSG.nolink; s.style.fontSize = "12px"; links.appendChild(s); }
      li.appendChild(name); li.appendChild(links); list.appendChild(li);
    });
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    list.textContent = "";
    var order = input.value.replace(/[^0-9A-Za-z]/g, "");
    if (order.length < 8) return say(MSG.bad, true);
    if (!ORDER_API) return say(MSG.off, true);
    btn.disabled = true;
    say("주문번호를 확인하고 있어요…");
    fetch(ORDER_API + "?action=download&order=" + encodeURIComponent(order))
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d || !d.ok) return say(MSG[(d && d.reason)] || MSG.error, true);
        say("확인됐어요! 아래 버튼을 눌러 받아 주세요.");
        render(d.items || []);
      })
      .catch(function () { say(MSG.error, true); })
      .finally(function () { btn.disabled = false; });
  });

  back.addEventListener("click", function (e) { if (e.target === back) close(); });
  back.querySelector(".odl-x").addEventListener("click", close);
  document.addEventListener("keydown", function (e) {
    if (back.hidden) return;
    if (e.key === "Escape") close();
    if (e.key === "Tab") { // 팝업 안에서만 이동
      var f = box.querySelectorAll("button,input,a[href]"); var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  document.addEventListener("click", function (e) {
    var t = e.target.closest && e.target.closest("[data-order-dl]");
    if (t) { e.preventDefault(); open(); }
  });

  if (location.hash === "#download" || document.body.hasAttribute("data-order-dl-open")) open();
})();
