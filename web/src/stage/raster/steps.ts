/** 나눠 하는 일을 쉬지 않고 끝까지 한다. 작은 그림과 테스트가 쓴다. */
export function finish<T>(work: Generator<void, T>): T {
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}
