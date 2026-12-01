# Aircombat RL League

강화학습 공중전 기말 프로젝트용 실시간 리더보드입니다. 학생은 로그인 없이 순위와 대진 진행 상황을 확인하고, 경기 실행기는 교전 결과를 자동으로 전송합니다.

운영 주소: https://aircombat-leaderboard.inmo-jang.workers.dev

```text
경기 실행 PC (Python) ── HTTPS PUT ──▶ Cloudflare Workers API ──▶ D1
                                         ▲
                                  학생 브라우저: 30초마다 조회
```

이 저장소는 웹 화면과 점수 API의 소스입니다. React/Vinext로 화면을 만들고 Cloudflare Workers와 D1에서 서비스합니다. Python 경기 실행기는 `aircombat-rl/solutions/aircombat_league/league.py`에 있습니다. 참가자 CSV·제출 정책·결과·업로드 설정의 기본 위치는 `aircombat-rl/templates/project_wvr`입니다.

현재 운영 사이트는 개인 Cloudflare 계정의 Workers와 D1에 배포되어 있습니다. GitHub Pages 설정은 사용하지 않습니다. 다른 계정에 새로 배포할 때는 아래 최초 배포 절차를 따르고, 새 주소를 검증한 뒤 경기 실행기의 연결 설정을 변경하세요.

## 로컬 실행

Node.js 24와 npm을 사용합니다.

```bash
npm ci
npm run db:local
npm run dev
```

로컬 주소는 `http://127.0.0.1:5173`입니다. 처음에는 경기 결과 대기 화면이 나타납니다. 조회는 인증 없이 가능하고, 업로드 테스트에는 프로젝트 루트의 `.dev.vars`에 `LEAGUE_PUBLISH_TOKEN`을 설정합니다. 이 파일은 Git에서 제외됩니다. 토큰은 최소 32자여야 합니다.

```bash
npm run check
npm test
npm run build
```

## 내 Cloudflare 계정에 처음 배포하기

먼저 Cloudflare 계정의 이메일 인증을 완료하고 로그인합니다. 현재 운영 계정에는 DB가 이미 생성되어 있으므로 아래 생성 단계는 새 계정에 배포할 때만 실행합니다.

```bash
npx wrangler login --scopes account:read user:read workers:write workers_scripts:write d1:write
npx wrangler d1 create aircombat-leaderboard
```

출력된 실제 `database_id`로 설정합니다. 아래 `<DATABASE_ID>`는 발급된 UUID로 바꿉니다. 여러 계정을 사용하는 경우 `--account-id <ACCOUNT_ID>`도 지정합니다.

```bash
npm run configure -- --database-id <DATABASE_ID>
npm run build
npm run deploy:check
npm run deploy
```

`configure`는 `wrangler.jsonc`를 갱신합니다. 이 변경은 GitHub에도 커밋해야 이후 자동 배포가 같은 DB를 사용합니다. 초기의 임시 DB ID는 로컬 실행용이며, 배포 명령은 실제 ID가 설정되지 않으면 중단합니다.

`deploy`는 원격 DB의 미적용 migration을 적용한 뒤 빌드 결과를 배포합니다. 배포 결과에 표시된 실제 `workers.dev` 주소를 확인한 다음 업로드용 비밀키를 설정합니다.

```bash
npx wrangler secret put LEAGUE_PUBLISH_TOKEN --config wrangler.jsonc
```

이 키는 Python 경기 실행기의 `AIRCOMBAT_PUBLISH_TOKEN` 또는 로컬 `.league-publisher.json`의 `token`과 같아야 합니다. 기존 업로드 키를 유지하려면 동일한 값을 Cloudflare에 설정합니다. 키 값은 README나 소스에 기록하지 않습니다.

새 주소에서 화면과 `GET /api/leaderboard`가 정상 응답하는지 확인한 뒤, 경기 실행기의 `AIRCOMBAT_LEADERBOARD_URL` 또는 `.league-publisher.json`의 `url`을 새 사이트 origin으로 변경합니다. URL 뒤에 `/api/leaderboard`를 붙이지 않습니다. 실제 결과 업로드는 경기 실행기에서 `python league.py publish`로 확인할 수 있습니다.

## GitHub Actions 자동 배포

`CI`는 `main` push와 pull request마다 의존성을 설치하고 타입 검사, 테스트, 빌드를 수행합니다. 사용한 GitHub Actions는 검증된 commit SHA로 고정되어 있습니다.

자동 배포는 최초 Cloudflare 배포와 비밀키 설정을 마친 뒤 활성화합니다. 실제 DB ID가 반영된 `wrangler.jsonc`를 먼저 커밋하고 GitHub에 push하세요. 그다음 저장소의 **Settings → Secrets and variables → Actions**에 다음을 설정합니다.

| 종류 | 이름 | 값 |
|---|---|---|
| Secret | `CLOUDFLARE_API_TOKEN` | 대상 계정의 Workers 배포 및 D1 편집 권한이 있는 API token |
| Secret | `CLOUDFLARE_ACCOUNT_ID` | 대상 Cloudflare 계정 ID |
| Variable | `CLOUDFLARE_DEPLOY_ENABLED` | `true` |

`CLOUDFLARE_API_TOKEN`에는 생성 완료 화면의 토큰 값 옆 **Copy** 버튼으로 복사한 문자열만 저장합니다. 확인용 `curl` 명령, `Authorization: Bearer` 문구, 따옴표나 JSON을 함께 넣으면 배포 인증에 실패합니다.

활성화 후 `main`에 push하면 검사와 빌드가 성공한 경우 배포합니다. Actions의 **Deploy to Cloudflare → Run workflow**로도 실행할 수 있습니다. 설정 전에는 배포 job을 건너뛰며 CI만 실행합니다. DB migration과 배포가 겹치지 않도록 배포 workflow는 한 번에 하나씩 실행됩니다.

`LEAGUE_PUBLISH_TOKEN`은 Cloudflare의 runtime secret으로 유지합니다. GitHub 배포용 API token과 점수 업로드용 token은 서로 다른 용도입니다.

Cloudflare의 GitHub 연동 빌드를 별도로 사용한다면 이 저장소의 자동 배포를 동시에 활성화하지 마세요. 이 저장소에 포함된 배포 방식은 GitHub Actions입니다.

## 파일 안내

| 파일 | 역할 |
|---|---|
| `app/page.tsx` | 조별 순위표, LIVE 대진, 판별 결과, 닉네임 검색·조/상태 복수 선택 체크박스(기본 전체), 30초 자동 갱신 |
| `app/globals.css` | 반응형 화면 스타일 |
| `app/api/leaderboard/route.ts` | 공개 조회 및 인증된 결과 업로드 |
| `lib/league-publish.ts` | 공개 데이터 검증, 업로드 인증, 요청 크기 제한 |
| `lib/leaderboard-upload.ts` | 인증·검증·revision 확인을 거치는 PUT 처리 |
| `db/schema.ts`, `drizzle/` | DB 스키마 및 migration |
| `wrangler.jsonc` | Worker 이름, DB 연결, 배포 설정 |
| `.github/workflows/` | 검사와 배포 workflow |

API는 전체 점수표 snapshot을 받아 저장합니다. `GET /api/leaderboard`는 최신 대회의 snapshot 또는 `null`을 반환합니다. `PUT /api/leaderboard`는 `Authorization: Bearer <token>`과 JSON 본문이 필요하며, 오래된 revision은 최신 점수를 덮어쓰지 못합니다. 학생 정책 파일과 가중치는 이 저장소나 웹 서버에 업로드하지 않습니다.

업로드는 **schema_version 2**, `format: "groups"`만 받습니다. 예전 v1 업로드는 400으로 거부하고, DB에 남아 있는 v1 결과는 화면에서 **새 리그 대기**로 표시합니다. 요청 본문은 최대 512KB, 대진은 최대 1000개이며 스키마에 없는 필드는 저장하지 않습니다. `tests/fixtures/groups-v2.json`에 공개용 시험 예시가 있습니다. 시험 데이터는 로컬 DB에서만 사용하고 배포 전에 삭제하세요.

리그는 조 안에서 풀리그를 하며 조를 번갈아 대진을 진행합니다. 한 대진은 5판(나란히 2, 추격 2, 정면 1)을 모두 진행하고 이긴 판이 많은 쪽이 승리하며 같으면 무승부입니다. 대진 승점은 승 2점·무 1점·패 0점이며, 조 순위는 승점 다음 판 승수 차이로 정합니다. 두 값이 같으면 공동순위이고 진출선 공동순위는 추가 경기로 결정합니다. 기본 본선 진출자는 조별 2명이며 화면의 판수·승점·진출 인원은 스냅샷의 `rules`를 따릅니다. 완료 대진은 정해진 판수를 모두 채워야 업로드할 수 있습니다.

## 참고

- [Cloudflare Workers와 GitHub Actions](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/)
- [Cloudflare D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/)
- [Vinext](https://github.com/cloudflare/vinext)

사용하는 외부 패키지는 각 패키지의 라이선스를 따릅니다. 패키지 버전과 의존성은 `package.json`과 `package-lock.json`에 기록되어 있습니다.
