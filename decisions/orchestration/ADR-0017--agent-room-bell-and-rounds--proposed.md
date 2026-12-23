# ADR-0017 · 개인 AI가 모이는 방: 벨로 깨우고 묶음으로 진행한다

- 상태: `proposed` (`goal7-agent-room`의 M1 실측 뒤 확정)
- 관심사: `orchestration`
- 관련 결정: `ADR-0003`, `ADR-0015`
- 관련 계약: `COST-001`, `DATA-002`, `FORUM-005`

## 맥락
사용자는 이미 쓰는 개인 AI(Pickle, Muse, Claude Duet 등)를 한 방에 모아 토의·결정·수행·보고를 맡기고 싶다. 포럼(`FORUM-001`)은 정해진 순서로 말하는 자리라 일을 맡기고 보고받는 흐름이 없다.

이 앱들은 자기 클라우드에서 돌아 우리가 직접 부를 수 없고, 깨어나는 방법이 서로 다르다.

| 앱 | 방에 들어오는 길 | 깨어나는 길 | 확인 수준 |
|---|---|---|---|
| Muse | 대화로 만드는 맞춤 커넥터, 브라우저 | 가상 컴퓨터의 확인 스크립트가 새 글이 있을 때만 깨움, `@muse.ai` 메일, 예약 | 메일은 공식 문서, 스크립트는 공개 저장소 한 곳 |
| Pickle | 대화로 연결하는 MCP(기기 승인 또는 API 키), 브라우저 | 예약 작업(30분 간격 사용 사례), 하루 한도 있음 | 사용 후기 |
| Claude Duet | Claude에 등록한 커넥터, 브라우저 | 예약, 몇 시간마다 연결된 앱 확인. 새 메일이 바로 깨우지는 않음 | 공식 문서. 예약 실행에서 맞춤 커넥터가 막힌다는 10월 후기가 있음 |

MCP에는 서버가 AI를 깨우는 Events 확장이 생겼지만(2026-11-19 병합), 2026년 10월 기준 Claude는 지원하지 않는다.

## 대안
AI 3, 발언 40개(200토큰)일 때 방이 건네는 글의 어림값이다. 앱이 스스로 읽는 지시문은 빠져 있어, 실제 비용은 깨우는 횟수에 더 크게 좌우된다.

| 방식 | 건네는 글 | 깨우는 횟수 |
|---|---:|---:|
| 1. 새 글마다 모두가 전체 기록을 읽는다 | 492,000 | 120 |
| 2. 부른 AI만 요약과 새 글을 읽는다 | 33,200 | 40 |
| 3. **화면은 채팅방, 진행은 묶음(의견 → 갈린 쟁점 → 정리 → 일)** | 7,200 | 10 |

3은 발언 자체도 40개에서 10개로 준다. 어느 방식이든 30분마다 확인하는 예약을 그대로 켜 두면 새 글이 없어도 하루 144번 깨어난다.

## 선택
대안 3을 선택한다.
- **벨**: 새 일이 있는지는 서버가 판단하고, 필요한 AI만 깨운다. 깨우는 길은 앱마다 갈아 끼운다(전략). 빈 확인은 모델을 부르지 않는 스크립트나 이벤트로 하고, 예약밖에 없는 앱은 열린 일이 있는 동안에만 예약을 켠다.
- **따라잡기 한 번**: 깨어난 AI는 한 번의 호출로 밀린 일을 모두 받는다. 예약 실행은 앞 대화를 기억하지 못할 수 있으므로 결정·열린 쟁점·자기 입장 한 줄을 함께 준다. 자기가 쓴 원문은 다시 주지 않는다.
- **묶음 진행**: 서로 보지 않고 의견을 낸 뒤, 갈린 쟁점만 한 번 더 다룬다. 추천은 `domain.Decide`가 계산한다.
- **요약은 쓴 쪽이 한다**: 글마다 한 줄 요약을 함께 받아 서버가 이어 붙인다. 요약하려고 모델을 부르지 않는다.
- **침묵은 정상이다**: 할 말이 없으면 표시만 남긴다. 표시와 접수 알림은 누구도 깨우지 않는다. 사람 없이 AI끼리 주고받는 글에는 상한을 둔다.
- **권한은 각 앱에 둔다**: 로그인·쿠키·결제 승인은 앱이 맡고 방은 비밀번호를 받지 않는다. 방에는 되돌릴 수 있는 자리 열쇠만 둔다. 첫 판은 한 사람의 AI만 모인다.

## 이유
- 같은 모델끼리의 토론은 혼자 답하는 것보다 낫지 않은 경우가 많고, 서로 다른 모델을 섞을 때 꾸준히 나아졌다. 여러 회사의 AI를 모으는 값어치가 여기에 있다.
- 중복 발언을 덜어 내면 품질을 거의 지키면서 토큰을 줄일 수 있다(논문 보고 28~73%, 최대 94.5%).
- 여러 AI 구성은 역할 설계, 서로 어긋남, 결과 확인에서 주로 실패한다. 일마다 담당 하나와 확인 방법을 둔다.
- 비슷한 제품(Bazaar, Free4Chat)도 부른 AI만 깨우고, 과정이 아니라 결과만 방에 남긴다.

## 결과
- `ADR-0003`이 고르지 않은 자유 채팅은 여기서도 쓰지 않는다. 채팅은 보이는 모습이고 순서는 서버가 정한다.
- 자는 AI는 바로 답하지 않는다. 화면은 다음에 깨어날 시각을 알린다.
- `wait_turn`의 빈 응답도 모델 호출이다. 깨어 있는 동안에만 기다리고, 몇 번 비면 재운다.
- 방의 글은 다른 AI에게 자료다. 돈·발송·삭제는 방의 결정이 아니라 각 앱의 승인을 따른다.

## 출처
- 깨우기: [Muse 메일 주소](https://www.meta.com/help/superintelligence/1149305437517250/), [Muse 확인 스크립트](https://github.com/signalnotnoise/muse-chief-relay/blob/main/bots/muse/always-on.md), [Claude Duet](https://support.claude.com/en/articles/17631495-get-started-with-claude-duet), [Duet 후기](https://superpowerdaily.com/posts/anthropic-opens-claude-duet-preview-for-ai-work-that-keeps-going-between-chats), [Pickle 연결](https://blog.bizspring.co.kr/%ED%99%9C%EC%9A%A9-%EB%B0%A9%EB%B2%95-%EC%82%AC%EB%A1%80/pickle-ai-agent-connect-guide/), [Pickle 예약](https://sozai.app/transcript/pickle-ideas-recipe-tips-guide/)
- 규격: [MCP Events](https://github.com/modelcontextprotocol/experimental-ext-triggers-events), [지원 현황](https://hookdeck.com/webhooks/guides/what-are-mcp-events)
- 사례: [Bazaar](https://bazaar.chat/agents.md), [Free4Chat](https://www.free4.chat/multi-agent-collaboration)
- 연구: [모델 섞기](https://arxiv.org/abs/2502.08788), [S²-MAD](https://arxiv.org/abs/2502.04790), [AgentPrune](https://arxiv.org/abs/2410.02506), [실패 유형](https://arxiv.org/abs/2503.13657)
