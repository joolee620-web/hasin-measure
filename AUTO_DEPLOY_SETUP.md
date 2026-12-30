# HASIN Measure v1.0.0 — Auto-Deploy Setup Checklist

GitHub Pages 및 Google Drive 자동 동기화(`HASIN_ERP` / `FieldSketch Pro` 동일 패턴) 초기 1회 설정 가이드입니다.

## 1. GitHub 저장소 생성 및 최초 푸시
1. GitHub에서 `joolee620-web/hasin-measure` 저장소를 생성합니다.
2. `HASIN_Measure_v1_0_0.zip` 압축을 풀고(또는 `hasin-measure-v1/` 폴더 내용 전체) `main` 브랜치에 푸시합니다.

## 2. GitHub Pages 활성화
1. 저장소 **Settings → Pages → Build and deployment**로 이동합니다.
2. **Source**를 **`GitHub Actions`**로 선택합니다.
3. `.github/workflows/deploy.yml`이 `main` 푸시 시 자동으로 `https://joolee620-web.github.io/hasin-measure/`에 배포합니다.

## 3. Google Drive 자동 동기화 (`GDRIVE_SA_KEY`)
1. 저장소 **Settings → Secrets and variables → Actions**에 기존 **`GDRIVE_SA_KEY`** 시크릿(서비스 계정 JSON)을 등록합니다.
2. (선택) 대상 폴더 ID가 다를 경우 Repository Variable **`HASHIN_MEASURE_DRIVE_FOLDER_ID`**를 설정합니다(기본값: `13Z53Fwy-KVK33w-fW6klbdZwVupkBaQX`).
3. 이후 Drive 폴더에 새 `HASIN_Measure_*.zip` 파일이 올라오면 `.github/workflows/sync-from-drive.yml`이 30분 주기(또는 수동 `Run workflow`)로 자동 압축 해제·커밋·푸시하고 Pages 배포를 트리거합니다.

## 4. 갤럭시 Z Fold7 업데이트 반영
- 서비스 워커(`sw.js`)가 `skipWaiting()` + `clients.claim()` + 버전드 캐시(`hasin-measure-v1.0.0`)로 동작해 새 버전이 배포되면 캐시를 직접 지우지 않아도 앱 내 토스트와 함께 자동 갱신됩니다.
- 업데이트 배포 시 `sw.js`의 `CACHE_NAME` 버전만 올려주세요.
