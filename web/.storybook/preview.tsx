import type { Preview } from "@storybook/react-vite";
import "../src/index.css";

const APP_KEYS = "ai-forum:";

const preview: Preview = {
  tags: ["autodocs"],
  parameters: {
    layout: "padded",
    backgrounds: { disable: true },
    controls: { expanded: true },
    // 접근성 위반은 경고가 아니라 실패다(TWIN-001).
    a11y: { test: "error" },
    viewport: {
      options: {
        phone: { name: "휴대폰", styles: { width: "390px", height: "844px" } },
        tablet: { name: "세로 창", styles: { width: "838px", height: "900px" } },
        desktop: { name: "넓은 창", styles: { width: "1440px", height: "900px" } },
      },
    },
  },
  // 앞선 스토리가 남긴 배치나 안내 기록이 다음 스토리에 섞이지 않게 한다.
  beforeEach: () => {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(APP_KEYS)) localStorage.removeItem(key);
    }
  },
};

export default preview;
