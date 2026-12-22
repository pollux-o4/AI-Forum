// 배역마다 다른 피부·머리·옷 색과 차림새.
import { makeRamp, type RGB } from "../raster/surface";
import type { CharacterVariantId } from "./pose";

export interface Wardrobe {
  skin: readonly RGB[];
  hair: readonly RGB[];
  coat: readonly RGB[];
  shirt: readonly RGB[];
  pants: readonly RGB[];
  accent: readonly RGB[];
  hairStyle: "swept" | "bob" | "tousled" | "crop" | "long";
  neck: "tie" | "scarf" | "open";
  glasses?: boolean;
  beard?: boolean;
  /** 손에 든 화면. */
  slate?: boolean;
}

const FAIR = makeRamp("#4a2430 #7c4138 #b36c50 #dc9a72 #f3c49a #ffe6c4");
const TAN = makeRamp("#3c1e28 #683630 #9a5a42 #c6845c #e8b184 #fbdab0");
const DEEP = makeRamp("#26141e #442428 #6c3e34 #985e44 #c08860 #e4b688");
export const LINEN = makeRamp("#4b4358 #7c7280 #aea29f #d8cbb8 #f3e8d0 #fffaea");
export const SHOE = makeRamp("#0b0810 #171019 #2a1d26 #46333a #6e5550");
export const SCREEN = makeRamp("#17505e #3fa6ae #a4ecdf");

export const WARDROBES: Record<CharacterVariantId, Wardrobe> = {
  keynote: {
    skin: FAIR,
    hair: makeRamp("#1a1218 #33222a #553a38 #7f5c4a #ae8762 #dab988"),
    coat: makeRamp("#100d1c #1f1b33 #332e50 #4e4870 #766f93 #aaa3b8"),
    shirt: LINEN,
    pants: makeRamp("#0e0c19 #1a182c #2b2843 #423e5e #625e7e"),
    accent: makeRamp("#5a2014 #96401c #cf7428 #f2ae48 #ffe08e"),
    hairStyle: "swept",
    neck: "tie",
    beard: true,
  },
  moderator: {
    skin: TAN,
    hair: makeRamp("#1c0e14 #38191c #5e2c24 #8c4a32 #bb7448 #e2a870"),
    coat: makeRamp("#07201f #0f3a35 #1c5a4c #358263 #66ad7c #aed8a0"),
    shirt: LINEN,
    pants: makeRamp("#101421 #1c2434 #2e394c #475568 #6b7a88"),
    accent: makeRamp("#0f4a40 #208068 #59b98c #b4ecc0"),
    hairStyle: "bob",
    neck: "open",
    slate: true,
  },
  founder: {
    skin: FAIR,
    hair: makeRamp("#2a1410 #50271a #824526 #b36a34 #dc9a4e #f8cc82"),
    coat: makeRamp("#0c2036 #143a58 #22597e #3b82a4 #70b0c4 #b4dcdc"),
    shirt: LINEN,
    pants: makeRamp("#12121e #212434 #363b4e #525a6c #7a8490"),
    accent: makeRamp("#214a70 #4888b0 #8cc8dc #e0f8f4"),
    hairStyle: "tousled",
    neck: "open",
    glasses: true,
  },
  cto: {
    skin: DEEP,
    hair: makeRamp("#08080f #13121d #231f2e #3a3344 #5c5262"),
    coat: makeRamp("#2b1a18 #4e3026 #7a4e36 #a8744a #d0a06a #f0cc98"),
    shirt: LINEN,
    pants: makeRamp("#14121c #242130 #3a3546 #575060 #7e7580"),
    accent: makeRamp("#12384a #246880 #58a4b0 #b4e0d8"),
    hairStyle: "crop",
    neck: "tie",
    slate: true,
  },
  guest: {
    skin: FAIR,
    hair: makeRamp("#150b22 #2a163e #46265e #6c4082 #9a66a4 #cc9cc4"),
    coat: makeRamp("#2a0a1c #4e122c #7e2040 #b03a50 #d86a68 #f4a890"),
    shirt: makeRamp("#140f1e #241c32 #3b304a #5a4c66"),
    pants: makeRamp("#100c1a #1e182c #332a42 #4e425c #70627a"),
    accent: makeRamp("#6a3a12 #a8681e #e0a03c #ffd880"),
    hairStyle: "long",
    neck: "scarf",
  },
};
