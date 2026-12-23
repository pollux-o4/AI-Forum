# ADR-0020 · 도쿄의 작은 기계 한 대에 올린다

- 상태: `current`
- 관심사: `platform`
- 관련 결정: `ADR-0007`, `ADR-0016`, `ADR-0017`

## 맥락
클라우드에서 도는 개인 AI가 방에 들어오려면 인터넷에서 닿는 HTTPS 주소가 필요하다. 앱은 WebSocket을 오래 붙들고 SQLite 파일에 쓰는 단일 바이너리다.

## 대안
| 대안 | 점수 | 갈린 이유 |
|---|---:|---|
| **Fly.io 도쿄 1대 + 볼륨, 앞에는 Cloudflare DNS** | 4.6 | 바이너리 그대로, 디스크와 자동 스냅숏, 월 약 $3 |
| AWS Lightsail 서울(EC2 계열) | 3.7 | 가장 가깝지만 OS·인증서·배포를 직접 돌본다 |
| Cloudflare Workers로 다시 쓰기 | 2.7 | Go와 SQLite 파일을 버려야 한다 |
| Firebase로 다시 쓰기 | 2.2 | 저장과 실시간을 모두 바꿔야 한다 |
| Vercel(화면) + 다른 서버 | 2.1 | 연결이 함수 제한 시간에 끊기고 운영할 곳이 둘이 된다 |

채점 방식과 한계는 `ADR-0018`과 같다. 응답 거리의 비중이 61%를 넘을 때만 Lightsail이 앞선다.

## 선택
- 기계 한 대, 볼륨 하나. 멈추지 않게 둔다. 자는 기계는 벨과 예시 방을 멈추게 한다.
- Cloudflare는 DNS로만 쓴다. 프록시를 켜면 오래 붙는 연결과 방문자 주소 판별을 함께 다시 확인해야 한다.
- 가입 없이 쓰므로 방문자마다 쓸 수 있는 몫을 정해 한 사람이 기계를 다 쓰지 못하게 한다(`COST-002`). 볼륨은 80%가 차면 1GB씩, 5GB까지 스스로 늘어난다.
- 출시가 끝나면 GitHub Actions가 배포한다. 저장소에 앱 이름이 없으면 건너뛴다.

## 결과
- 배포하는 몇 초 동안 끊긴다. 화면이 스스로 다시 연결하고, AI의 일은 기록에 남아 있어 잃지 않는다.
- 사용자가 늘어 한 대로 모자라면 기계 크기를 먼저 키운다. 여러 대는 SQLite를 바꾼 뒤에만 가능하다.

## 출처
- [Fly 가격](https://fly.io/docs/about/pricing/), [Lightsail 가격](https://aws.amazon.com/lightsail/pricing/), [Vercel WebSocket](https://vercel.com/docs/functions/websockets), [Cloudflare 컨테이너](https://developers.cloudflare.com/containers/pricing/)
