# KRX 작업 지침

사용자에게 한국어로 답하고 커밋 메시지도 한국어로 작성한다. 커밋 제목은
`fix:`, `docs:` 등 저장소의 Conventional Commits 형식을 따른다.

## 변경 범위

- 여러 구성 요소가 바뀌면 먼저 변경 범위와 검증 방법을 정한다. 독립적으로
  확인할 수 있는 작업은 나누고, 오류를 재현한 뒤 원인이 있는 곳을 고친다.
  반복되는 실수는 회귀 테스트나 관련 문서에 반영한다.
- [ARCHITECTURE.md](ARCHITECTURE.md)를 기준으로 요청, 인증, 캐시, 요청 간격,
  재시도 로직은 `crates/krx-sdk`에서 관리한다. CLI와 Node에서 같은 동작을
  따르는지 확인한다.
- KRX 원본 사양은 `contracts/krx/openapi.yaml`에서, 제품 계약은
  `contracts/product/v1`에서 확인한다. 계약을 바꾸면 `pnpm contract:artifacts`로
  산출물을 다시 만들고 `pnpm contract:validate`로 검증한다.
- 스킬 원본은 `skills/krx-cli/SKILL.md`와 같은 디렉터리의 참고 자료다.
  사용자가 서비스 이용 신청을 명시적으로 요청한 경우에만 신청을 제출한다.
  인증이나 승인 상태를 물으면 조회 결과만 알려 준다.

## 검증

[docs/TESTING.md](docs/TESTING.md)에 따라 변경한 기능을 먼저 검증한다.
실제 KRX 계약 검사는 호출 한도를 사용한다. `pnpm contract:dry-run`으로
먼저 요청 계획을 확인한다. 이 명령은 실제 응답을 검증하지 않는다.
전체 검증은 `pnpm verify`로 실행한다. 운영체제에 따라 동작이 달라지면
해당 환경에서 확인하고, 실행하지 못한 검사와 그 이유를 보고한다.
