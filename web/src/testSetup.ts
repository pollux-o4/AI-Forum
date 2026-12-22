import { configureGlobal } from "fast-check";

// 같은 입력으로 같은 결과를 내도록 속성 테스트의 시드를 고정한다.
configureGlobal({ seed: 20261222 });
