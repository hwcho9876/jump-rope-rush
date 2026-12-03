# 줄넘기 러시 — 부스 운영 메모

## 실행
- `dist\JumpRope.exe` 더블클릭 → 전체 화면. 창 모드: `JumpRope.exe --windowed`
- 종료: `Alt+F4`
- 배포 = `dist` 폴더 통째로 복사(설치 없음, Edge만 있으면 됨)

## 조작
| 키 | 기능 |
|---|---|
| ← → (A D) | 이동(낙하물 피하기) |
| SPACE (↑ W) | 점프 / 시작 / 다시 하기 |
| ESC | 처음 화면 |
| M | 소리 켜기·끄기(다음 실행에도 유지) |
| 마우스 [새 손님] | 손님별 최고 점수(BEST) 초기화. 오늘 랭킹은 유지 |

- 결과 화면에서 랭킹에 들면 영문·숫자 3자 이름 입력(바로 저장)
- 결과 화면에서 20초 동안 입력 없으면 처음 화면으로

## 데이터
- 오늘 랭킹: 날짜별 자동 분리. 전부 지우려면 exe 끈 뒤 `dist\profile` 폴더 삭제

## 행사 전 부스 PC 체크리스트
- [ ] exe 실행 → 전체 화면·글자 깨짐 없음
- [ ] 소리 나옴(첫 키 입력 후), M으로 꺼짐/켜짐
- [ ] 화면 끊김 없음(줄 회전이 부드러움)
- [ ] 키보드: ←/→ 누른 채 SPACE 동시 입력 잘 됨(싸구려 키보드는 동시 입력 누락 가능)
- [ ] 동아리원 2~3명이 실제로 5판씩 → 첫 판 생존 시간 기록 → 아래 목표와 비교

## 밸런스 목표(시뮬레이션 기준, `run-balance.bat`)
| 실력 | 첫 판 생존 | 3분 동안 판 수 | 기록 경신 |
|---|---|---|---|
| 처음 하는 사람 | 20~50초 | 3판 이상 | 70% 이상 |
| 보통 | 45~110초 | 2~3판 | — |

실측이 목표보다 쉬우면/어려우면 `game\js\config\balance.js`·`obstacles.js`에서 조정:
- 전체 속도: `rope.startPeriod`, `rope.speedUpTime`, `rope.minPeriod`
- 방해 요소 빈도: `obstacles.normalGap`, `obstacles.intensityTime`, `game.overtimeLevel`
- 등급 점수: `score.grades`
- 값을 바꾼 뒤 `run-tests.bat`(전부 PASS 확인) → `build.bat`

## 개발용 스크립트
- `run-tests.bat` — 자동 테스트 전체
- `run-balance.bat [손님 수]` — 사람 흉내 봇 밸런스 리포트
- `build.bat` — exe + dist\game 생성(테스트 파일 제외)
