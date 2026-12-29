// 구글 시트 '상품' 탭을 읽어 data/products.json(백업)에 저장합니다.
// 사이트는 시트를 직접 읽고, 시트를 못 읽을 때만 이 백업을 보여 줘요.
import { readFile, writeFile } from "node:fs/promises";

// index.html의 SHEET_PUB과 같은 값(웹에 게시 주소)
const SHEET_PUB = "2PACX-1vREk0WJo4vUyPInZ2kKP4FY8B3BhKrqhT9q93w1DgImhDvES3j7gRDgf8IgWXB4P8juVBAbmsL-x1Mt";
const CSV = `https://docs.google.com/spreadsheets/d/e/${SHEET_PUB}/pub?gid=0&single=true&output=csv`;
const OUT = "data/products.json";

const COLS = { "표시": "show", "상품명": "name", "카테고리": "category", "가격": "price", "할인가": "sale", "소개글": "desc",
  "썸네일 이미지": "image", "스마트스토어 링크": "smartstore", "크몽 링크": "kmong", "예시 상품": "example" };
const CATS = { "플래너": "planner", "쓰기 노트": "writing", "캔바 템플릿": "canva", "PPT 서식": "ppt", "스티커": "sticker" };
const yes = v => /^(true|y|yes|o|1|예|표시)$/i.test(String(v ?? "").trim());

function parseCSV(text) {
  const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(f); rows.push(row); row = []; f = ""; }
    else f += c;
  }
  if (f !== "" || row.length) { row.push(f); rows.push(row); }
  return rows;
}

let text = "";
try {
  const res = await fetch(CSV, { redirect: "follow" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  text = await res.text();
} catch (e) {
  console.log(`시트를 읽지 못했어요(${e.message}). 기존 백업을 유지합니다.`);
  process.exit(0);
}
if (/^\s*<(!doctype|html)/i.test(text)) { console.log("시트가 아직 웹에 게시되지 않았어요. 기존 백업을 유지합니다."); process.exit(0); }

const [head = [], ...rows] = parseCSV(text);
const keys = head.map(h => COLS[h.trim()] || "");
const items = rows.map(cells => {
  const p = {}; keys.forEach((k, i) => { if (k) p[k] = (cells[i] ?? "").trim(); });
  return p;
}).filter(p => p.name && (!p.show || yes(p.show)))
  .map(({ show, ...p }) => ({ ...p, category: CATS[p.category] || p.category, example: yes(p.example) }));

if (!items.length) { console.log("시트에 상품이 없어요. 기존 백업을 유지합니다."); process.exit(0); }

const next = JSON.stringify({ items }, null, 2);
const prev = await readFile(OUT, "utf8").catch(() => "");
if (prev.trim() === next.trim()) { console.log("바뀐 상품 없음"); process.exit(0); }
await writeFile(OUT, next + "\n");
console.log(`상품 ${items.length}개 백업 완료`);
