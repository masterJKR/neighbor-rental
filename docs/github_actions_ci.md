# GitHub Actions CI 테스트 케이스 명세 (핵심 기능 중심)

## 1. 문서 개요

- **목적**: GitHub Actions CI 파이프라인에서 빠르고 결정론적(Deterministic)으로 실행할 **핵심 기능 회귀 테스트(P0/필수 예외 처리)**를 정의한다.
- **범위 기준**:
  - **제외**: 디자인/CSS 레이아웃/반응형 그리드 열 수 검증, 단순 정적 UI 라벨 확인, 실제 외부 네트워크/DB에 의존하는 테스트.
  - **포함**: 물품 조회·검색·필터, UUID 상세 조회 및 요금 계산, 희망 목록 저장/복구, 인증/등록 검증 및 핵심 에러 핸들링.
- **실행 환경**: GitHub Actions + Vite 개발 서버 + Playwright (Chromium).
- **Supabase 모킹 원칙**:
  - CI에서는 실제 Supabase DB, Auth, Storage, 외부 이미지 호스트를 호출하지 않고 모든 요청을 Playwright `page.route()`로 모킹한다.
  - 테스트용 환경변수(`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`)를 주입하고, 해당 도메인의 `/auth/v1/**`, `/rest/v1/**`, `/storage/v1/**` 요청만 고정 JSON 응답으로 처리한다.
  - 이미지 로드 실패 검증은 외부 URL 대신 `page.route()`에서 HTTP `404` 응답을 반환하여 처리한다.
  - 희망 목록 테스트는 `page.addInitScript()` 또는 초기화 루틴으로 `localStorage`(`gakkai_wishlist`) 상태를 명시적으로 제어한다.
- **설정 참고**: 현재 `playwright.config.js`의 `testMatch`가 `**/*.spec.js`인 경우, `tests/ci/*.spec.ts` 실행을 위해 설정 파일에 `.spec.ts` 패턴을 포함해야 한다.

---

## 2. 정제 결과 요약

| 구분 | 내용 |
|---|---|
| **제거된 항목** | • `TC-COMMON-002` (모바일 가로 넘침 - 디자인/레이아웃)<br>• `TC-COMMON-003` (데스크톱 5열 그리드 - 디자인/레이아웃)<br>• `TC-AUTH-003` (단순 비로그인 기본 UI 확인 - 중요도 낮음, `TC-AUTH-001`/`002`에 흡수 가능)<br>• `tests/ci/responsive.spec.ts` (레이아웃 전용 스펙 파일 제거) |
| **신규 추가된 항목** | • `TC-AUTH-004`: 로그인 실패(`Invalid login credentials`) 시 에러 안내 검증<br>• `TC-REG-004`: 물품 등록 시 Storage 업로드 실패 / DB `insert` 실패 예외 처리<br>• `TC-COMMON-006`: 정의되지 않은 경로 접근 시 앱 중단 없이 안전한 폴백 화면/리다이렉트 확인 |
| **최종 CI 대상 수** | **총 35건** (기존 선별 32건 + 신규 필수 3건) |

---

## 3. CI 자동화 대상 테스트 케이스

| TC ID | 구분 | 영역 | 우선순위 | 테스트 항목 | 사전 조건 / Mock 설정 | 테스트 절차 / 입력값 | 기대 결과 |
|---|---|---|---|---|---|---|---|
| TC-COMMON-001 | 기존 | 공통 내비게이션 | P1 | 주 메뉴로 희망 목록 이동 | 비로그인 Auth 응답; 목록 REST 성공 모킹 | 홈에서 주 메뉴의 희망 목록 링크 클릭 | `/wishlist`로 이동하고 희망 목록 화면 렌더링 |
| TC-COMMON-004 | 기존 | 오류 처리 | P1 | 목록 로드 실패 후 재시도 | `/rest/v1/rental_items` 1차 `500`, 2차 `200` fixture | 홈 진입 후 오류 안내 및 재시도 버튼 클릭 | 오류 안내 표시 후 재시도 시 fixture 목록 정상 표시 |
| TC-COMMON-005 | 기존 | 거래 제한 안내 | P0 | MVP 거래 미지원 안내 | 상세 조회 성공 응답 모킹 | 상세 화면 열기 | 예약·결제·거래를 지원하지 않는다는 안내 문구 노출 |
| TC-COMMON-006 | 신규 | 라우팅 방어 | P1 | 잘못된 경로 접근 방어 | 기본 Auth/REST 모킹 | `/not-exist-route` 직접 방문 | 앱 크래시(흰 화면) 없이 안내 화면 또는 목록으로 안전하게 이동 |
| TC-LIST-002 | 기존 | 목록 빈 상태 | P0 | 등록 물품이 없는 경우 | `/rest/v1/rental_items` HTTP `200`, `[]` | 홈 방문 | 총 0개 및 등록된 물품 없음 안내 표시 |
| TC-LIST-003 | 기존 | 목록 검색 | P0 | 물품명 검색 | `전동드릴` 포함 고정 목록 fixture | 검색창에 `드릴` 입력 후 검색 | 일치하는 카드만 표시 |
| TC-LIST-004 | 기존 | 목록 검색 | P0 | 검색 결과 없음 | 고정 목록 fixture | 존재하지 않는 검색어 입력 후 검색 | 검색 결과 없음 안내 표시 |
| TC-LIST-005 | 기존 | 목록 필터 | P0 | 카테고리 필터 | 서로 다른 카테고리의 목록 fixture | `공구` 카테고리 선택 | 표시된 모든 카드가 공구 카테고리 |
| TC-LIST-006 | 기존 | 목록 검색/필터 | P0 | 검색어와 카테고리 AND 조건 | `드릴` 공구 및 타 카테고리 fixture | `드릴` 검색 후 `공구` 선택 | 두 조건을 모두 만족하는 카드만 표시 |
| TC-LIST-007 | 기존 | 라우팅 | P0 | 카드에서 상세로 이동 | 목록 fixture 및 해당 상세 REST 응답 모킹 | 목록 카드 클릭 | `/items/<item_id>`로 이동하고 해당 항목 정보 표시 |
| TC-LIST-008 | 기존 | 목록 검색/필터 | P1 | 검색 조건 초기화 | 목록 fixture | 검색어·카테고리 지정 후 초기화 클릭 | 검색어 초기화, 전체 카테고리 선택, 전체 목록 복원 |
| TC-LIST-009 | 기존 | 이미지 예외 | P0 | 이미지 실패 시 대체 처리 | 이미지 요청 `page.route()`로 `404` 응답 | 목록 또는 상세 화면 방문 | 깨진 이미지 대신 대체 일러스트/이미지 표시 |
| TC-SUP-001 | 기존 | Supabase 연동 | P0 | 목록 조회 및 응답 매핑 | `rental_items` 3개 fixture(`ELECTRONICS` 코드 포함) | 홈 진입 후 REST 요청 URL 확인 | `created_at.desc` 정렬 파라미터로 조회되고 항목명·가격·카테고리가 정확히 매핑 |
| TC-UUID-001 | 기존 | UUID 상세 조회 | P0 | UUID 경로 상세 조회 | 유효 UUID 및 단일 `rental_items` 행 모킹 | `/items/<uuid>` 직접 방문 | 요청에 `item_id=eq.<uuid>` 전달 및 상세 정보 표시 |
| TC-UUID-002 | 기존 | UUID 상세 조회 | P0 | 없는 UUID 처리 | 상세 조회 HTTP `200`, `null` 모킹 | 없는 UUID로 `/items/<uuid>` 방문 | `ITEM_NOT_FOUND` 안내 및 목록 복귀 버튼 표시 |
| TC-DETAIL-003/006 | 기존 통합 | 요금 계산 | P0 | 3일 예상 요금 계산 | `daily_price=5000` 상세 fixture | 반납일을 시작일보다 2일 뒤로 설정 | 3일 계산 및 예상 요금 `15,000원` 표시 |
| TC-DETAIL-004 | 기존 | 기간 유효성 | P0 | 빈 값/역전 기간 거부 | 상세 조회 성공 fixture | 반납일을 비우거나 시작일 이전으로 설정 | `INVALID_RENTAL_DAYS` 오류 표시, 예상 요금 숨김 |
| TC-DETAIL-005 | 기존 | 기간 유효성 | P0 | 31일 초과 기간 거부 | 상세 조회 성공 fixture | 반납일을 시작일보다 30일 뒤(포함 31일)로 설정 | 기간 오류 표시, 예상 요금 숨김 |
| TC-DETAIL-007 | 기존 | 요금 계산 | P0 | 기간 변경 금액 갱신 | `daily_price=5000` 상세 fixture | 3일 설정 후 5일로 변경 | 예상 요금이 `15,000원`에서 `25,000원`으로 갱신 |
| TC-DETAIL-008 | 기존 | 희망 목록 | P0 | 상세에서 희망 목록 추가 | 상세 응답 모킹, `localStorage` 초기화 | 희망 목록 추가 클릭 | 버튼 비활성화(추가됨 상태) 및 `gakkai_wishlist`에 ID 저장 |
| TC-DETAIL-013 | 기존 | 요금 계산 | P0 | 최대 30일 요금 계산 | `daily_price=5000` 상세 fixture | 반납일을 시작일보다 29일 뒤로 설정 | 30일 계산 및 `150,000원` 표시 |
| TC-WISH-001/008 | 기존 통합 | 희망 목록 | P0 | 여러 저장 항목 조회 | `gakkai_wishlist`에 3개 ID 저장 및 응답 모킹 | `/wishlist` 방문 | 저장 항목 카드 3개 및 개수 `3` 표시 |
| TC-WISH-002 | 기존 | 희망 목록 | P0 | 빈 희망 목록 표시 | `localStorage` 비어 있음 | `/wishlist` 방문 | 빈 목록 안내 표시 |
| TC-WISH-003/011 | 기존 통합 | 희망 목록 | P0 | 항목 삭제 및 즉시 갱신 | 서로 다른 ID 3개를 `localStorage`에 설정 | 가운데 항목 삭제 클릭 | 카드/개수가 `2`로 갱신되고 `localStorage`에서 해당 ID만 제거 |
| TC-WISH-004 | 기존 | 라우팅 | P0 | 저장 항목 상세 이동 | 저장 ID 및 해당 상세 응답 모킹 | 저장된 항목 클릭 | `/items/<item_id>` 상세 이동 및 기본 기간/요금 초기화 |
| TC-WISH-005 | 기존 | 저장소 복원 | P0 | 새로고침 후 복원 | 상세에서 항목 추가 | 희망 목록 방문 후 페이지 reload | 카드와 저장 개수 유지 |
| TC-WISH-012 | 기존 | 예외 복구 | P0 | 손상 JSON 안전 렌더링 | `gakkai_wishlist`에 `{broken-json` 설정 | 희망 목록 방문 | 앱 중단 없이 빈 목록 및 저장값 오류 안내 표시 |
| TC-WISH-013 | 기존 | 예외 복구 | P0 | 복원 중 중복 ID 방지 | 동일 ID 2회 포함 JSON 저장 | 희망 목록 방문 | 동일 물품 카드 1개 및 개수 `1` 표시 |
| TC-AUTH-001 | 기존 | 인증 검증 | P0 | 회원가입 입력값 검증 | `/auth?mode=signup`, Auth 요청 감시 | 잘못된 이메일, 5자 비밀번호, 불일치 확인값 제출 | 필드 오류 표시 및 Auth API 미호출 |
| TC-AUTH-002 | 기존 | 인증/세션 | P0 | 회원가입·로그인·세션 유지·로그아웃 | `/auth/v1/signup`, `/token`, `/logout` 성공 모킹 | 회원가입 → 로그인 → reload → 로그아웃 | 성공 안내, reload 후 세션 유지, 로그아웃 후 비로그인 전환 |
| TC-AUTH-004 | 신규 | 인증 예외 | P0 | 로그인 실패 에러 안내 | `/auth/v1/token` HTTP `400`(`Invalid login credentials`) 모킹 | 잘못된 계정으로 로그인 제출 | 앱 중단 없이 한국어 로그인 실패 안내 메시지 표시 |
| TC-REG-001 | 기존 | 인증 가드 | P0 | 비로그인 등록 접근 제한 | Auth 세션 없음 | `/register` 직접 방문 | 로그인 필요 안내 및 로그인 링크 표시, 등록 폼 미노출 |
| TC-REG-002 | 기존 | 등록 검증 | P0 | 필수값 및 일일 요금 검증 | 로그인 세션 모킹, Storage/DB 호출 감시 | 필수값 누락 제출 및 요금 `0`, `-1`, `1.5` 제출 | 필드 오류 표시 및 업로드/DB 저장 요청 미발생 |
| TC-REG-003 | 기존 | 물품 등록 | P0 | 유효한 물품 등록 성공 | 로그인 세션, Storage 업로드 및 `rental_items` insert 성공 모킹 | 필수 입력, 메모리 이미지, 요금 `1` 입력 후 제출 | 업로드 및 DB 저장 성공 안내 표시 |
| TC-REG-004 | 신규 | 등록 예외 | P0 | 업로드/DB 저장 실패 처리 | 로그인 세션 모킹, Storage 성공 후 `rental_items` insert HTTP `500` 모킹 | 유효 입력값으로 등록 제출 | 버튼 로딩 해제(재시도 가능) 및 실패 원인 안내 표시 |

---

## 4. 제외된 기존 TC 및 사유

| TC ID | 사유 |
|---|---|
| TC-DATA-002 | 런타임 중복 ID 검출기/주입 경로가 없음 |
| TC-DETAIL-010 | 상세 복귀 시 카테고리 필터 미복원 알려진 결함 (수정 후 회귀 테스트로 재편입) |
| TC-WISH-006 | `localStorage` 차단 시 메모리 fallback 미구현 |
| TC-WISH-010 | UI 경로가 없는 테스트 harness 전용 시나리오 |
| TC-COMMON-002, 003 | 디자인/레이아웃/반응형 그리드 열 수 검증으로 기능 중심 CI에서 제외 |
| TC-AUTH-003 | 단순 기본 UI/라벨 확인으로 중요도가 낮아 제외 (`TC-AUTH-001`, `002`에서 실질 검증) |

---

## 5. Playwright 테스트 파일 매핑 계획

`tests/ci/` 아래에 기능 단위로 분리하여 CI 실행 속도와 실패 원인 파악 효율을 높인다.

| 예정 파일 | 포함 케이스 |
|---|---|
| `tests/ci/smoke.spec.ts` | TC-COMMON-001, TC-COMMON-005, TC-COMMON-006 |
| `tests/ci/list.spec.ts` | TC-COMMON-004, TC-LIST-002~009, TC-SUP-001 |
| `tests/ci/detail.spec.ts` | TC-DETAIL-003~008, TC-DETAIL-013, TC-UUID-001, TC-UUID-002 |
| `tests/ci/wishlist.spec.ts` | TC-WISH-001~005, TC-WISH-012, TC-WISH-013 |
| `tests/ci/auth-register.spec.ts` | TC-AUTH-001, TC-AUTH-002, TC-AUTH-004, TC-REG-001~004 |

## Azure Static Web Apps 배포 및 로그인 설정

- `public/staticwebapp.config.json`은 Vite 빌드 시 `dist/` 루트로 복사되며, `/index.html`로 SPA 경로를 재작성해 `/auth`, `/wishlist`, `/items/:itemid` 직접 접속과 새로고침을 지원한다.
- `.github/workflows/ci.yml`은 `main` 브랜치 push에서 빌드된 `dist/`를 `Azure/static-web-apps-deploy@v1`로 배포한다. 배포 대상은 `app_location: dist`이며, 별도 재빌드는 하지 않는다.
- GitHub 저장소의 **Settings → Secrets and variables → Actions → Variables**에 `VITE_SUPABASE_URL`(Supabase 프로젝트 URL)과 `VITE_SUPABASE_PUBLISHABLE_KEY`(브라우저용 publishable/anon 키)를 설정한다. 둘 다 Vite 빌드 시 브라우저 번들에 포함되므로 `service_role` 키를 사용하지 않는다.
- 같은 설정의 **Secrets**에 Azure Static Web Apps의 배포 토큰을 `SWA_TOKEN`으로 등록한다.
- Supabase **Authentication → URL Configuration**의 Site URL에는 Azure 사이트 주소를 설정하고, Redirect URLs에는 해당 사이트 주소와 필요한 개발용 주소를 허용한다. 회원가입 확인 메일의 기본 리다이렉트 주소도 이 Site URL을 따른다.
