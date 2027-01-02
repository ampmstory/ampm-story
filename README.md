# AMPM STORY 사이트

ampmstory.com — 디지털 서식 스토어 + 블로그 허브 (GitHub Pages)

- 상품 추가·수정: 구글 시트 「AMPM STORY 홈페이지 상품 목록」의 '상품' 탭 (또는 상품 입력 웹앱)
  - '가격'은 기존가, '할인가'를 적으면 취소선·할인율과 함께 보여요. 할인이 끝나면 '할인가'만 지우면 돼요.
  - 사이트는 '상품' 탭을 웹에 게시한 CSV로 읽어요. 비공개 메모 탭은 게시하지 않아요.
  - 시트를 못 읽으면 `data/products.json`(백업)을 보여 줘요. 백업은 매일 아침 자동 갱신돼요.
  - 상품 입력 웹앱 코드: `tools/product-admin/Code.gs` (시트의 Apps Script에 붙여 넣어 배포)
- 식단 플래너: `meal/`(기기 안 글자 인식판), `meal-ai/`(AI 판독판, 검색 제외)
  - `meal-ai/`는 `tools/meal-ai-relay/Code.gs` 중계소(Apps Script 웹 앱)를 거쳐 클로드를 불러요. API 키는 그 스크립트 속성에만 있어요.
  - 글자 인식 파일은 `meal/ocr/`를 함께 써요.
- 예전 상품 이미지: `images/products/` (새 이미지는 드라이브 ampmstorysite › 상품 이미지 폴더)
- 블로그 최근 글·상품 백업: 매일 오전 7시쯤 자동 갱신 (`.github/workflows/update-posts.yml`)
- 카테고리 목록과 문구: `index.html` 안의 `CATEGORIES`
- 공유 미리보기 이미지: `images/og.jpg` (1200×630) / 검색 등록: `sitemap.xml`, `robots.txt`
