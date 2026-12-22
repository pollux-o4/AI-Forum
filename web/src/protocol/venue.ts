// 무대 테마 상수·타입 및 카탈로그.
export const VENUE_THEMES = ["hd2d_hall", "twilight_studio", "cyber_neon"] as const;
export type VenueTheme = (typeof VENUE_THEMES)[number];

interface VenueDescriptor {
  id: VenueTheme;
  name: string;
  shortName: string;
  subtitle: string;
  accent: string;
}

export const VENUE_CATALOG: readonly VenueDescriptor[] = [
  {
    id: "hd2d_hall",
    name: "클래식 대강당",
    shortName: "대강당",
    subtitle: "촛불과 벨벳 커튼이 있는 정통 토론 무대",
    accent: "#f59e0b",
  },
  {
    id: "twilight_studio",
    name: "노을 스튜디오",
    shortName: "스튜디오",
    subtitle: "노을 지는 바다가 보이는 밝은 대담 무대",
    accent: "#22d3ee",
  },
  {
    id: "cyber_neon",
    name: "네온 포럼",
    shortName: "네온",
    subtitle: "비 내리는 도시를 배경으로 한 심야 토론장",
    accent: "#ff2e93",
  },
] as const;
