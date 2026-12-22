// 명세 안의 gherkin 블록을 그대로 실행한다. 명세와 테스트가 어긋나면 실패한다(RULE-TEST).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

type Step<W> = (world: W, ...args: string[]) => void;

/** 문장 정의의 "{}"는 따옴표 안 글자나 숫자 하나와 맞는다. */
const toPattern = (sentence: string) =>
  new RegExp(`^${sentence.replaceAll("{}", '(?:"([^"]+)"|([\\d.]+))')}$`);

function scenariosIn(specPath: string): { name: string; steps: string[] }[] {
  const md = readFileSync(new URL(`../../specs/${specPath}`, import.meta.url), "utf-8");
  const lines = md.match(/```gherkin\r?\n([\s\S]*?)```/)?.[1].split(/\r?\n/) ?? [];
  const scenarios: { name: string; steps: string[] }[] = [];
  for (const line of lines.map((raw) => raw.trim())) {
    if (line.startsWith("Scenario:")) scenarios.push({ name: line.slice(9).trim(), steps: [] });
    else if (/^(Given|When|Then|And) /.test(line)) {
      scenarios.at(-1)?.steps.push(line.replace(/^\w+ /, ""));
    }
  }
  return scenarios;
}

export function runFeature<W>(
  id: string,
  specPath: string,
  createWorld: () => W,
  sentences: Record<string, Step<W>>,
): void {
  const scenarios = scenariosIn(specPath);
  const steps = Object.entries(sentences).map(([text, run]) => ({
    text,
    run,
    pattern: toPattern(text),
  }));
  const match = (line: string) => steps.filter(({ pattern }) => pattern.test(line));

  describe(`${id}: 명세 시나리오`, () => {
    it("명세와 문장 정의가 빠짐없이 짝을 이룬다", () => {
      const lines = scenarios.flatMap((scenario) => scenario.steps);
      expect(lines.length).toBeGreaterThan(0);
      expect(lines.filter((line) => match(line).length !== 1)).toEqual([]);
      const unused = steps.filter(({ pattern }) => !lines.some((line) => pattern.test(line)));
      expect(unused.map(({ text }) => text)).toEqual([]);
    });
    it.each(scenarios)("$name", ({ steps: lines }) => {
      const world = createWorld();
      for (const line of lines) {
        const [step] = match(line);
        const args = line
          .match(step.pattern)
          ?.slice(1)
          .filter((arg) => arg !== undefined);
        step.run(world, ...(args ?? []));
      }
    });
  });
}
