import type { Meta, StoryObj } from "@storybook/react-vite";

const COLORS = [
  ["--color-canvas", "바탕"],
  ["--color-raised", "카드"],
  ["--color-overlay", "떠 있는 면"],
  ["--color-label", "글자"],
  ["--color-muted", "보조 글자"],
  ["--color-faint", "흐린 글자"],
  ["--color-accent", "지금 할 일"],
  ["--color-good", "모으는 말"],
  ["--color-info", "근거"],
  ["--color-alert", "부딪히는 말"],
] as const;

/** 값의 원본은 src/ui/styles다. 여기서는 읽어 보여 주기만 한다. */
const meta = { title: "토대/디자인 토큰" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Colors: Story = {
  name: "색",
  render: () => (
    <ul
      style={{
        display: "grid",
        gap: 16,
        gridTemplateColumns: "repeat(auto-fill,minmax(9rem,1fr))",
      }}
    >
      {COLORS.map(([token, use]) => (
        <li key={token}>
          <div
            style={{
              height: 72,
              borderRadius: 20,
              background: `var(${token})`,
              boxShadow: "inset 0 0 0 1px var(--color-line)",
            }}
          />
          <p style={{ marginTop: 8 }}>{use}</p>
          <p className="hint">{token}</p>
        </li>
      ))}
    </ul>
  ),
};
export const Type: Story = {
  name: "글자",
  render: () => (
    <div style={{ display: "grid", gap: 20 }}>
      <p className="text-3xl font-bold tracking-[-0.025em]">무엇을 결정하고 싶나요?</p>
      <p className="title">무엇이 궁금하세요?</p>
      <p className="text-[1.0625rem] leading-[1.7]">
        발언 본문. 1인 AI 스타트업은 기존 SaaS의 해자를 무너뜨릴 수 있는가?
      </p>
      <p className="text-[0.9375rem] text-muted">보조 설명. 시작하면 차례로 이야기를 나눕니다.</p>
      <p className="hint">가장 작은 글. 더 깊은 질문 · 답변 대기</p>
    </div>
  ),
};
export const Buttons: Story = {
  name: "버튼",
  render: () => (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
      {["btn-primary", "btn-tint", "", "btn-plain"].map((kind) => (
        <button key={kind} type="button" className={`btn ${kind}`}>
          {kind || "btn"}
        </button>
      ))}
      <button type="button" disabled className="btn">
        disabled
      </button>
    </div>
  ),
};
export const Surfaces: Story = {
  name: "면",
  render: () => (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="card">card: 내용을 담는 면</div>
      <div className="material" style={{ padding: 20, borderRadius: 28 }}>
        material: 떠 있는 층
      </div>
    </div>
  ),
};
