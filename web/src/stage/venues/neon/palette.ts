// 골목의 재질 색과 네온 색.
import { makeRamp, type RGB } from "../../raster/surface";

export const NIGHT = makeRamp("#100f24 #1b1838 #2b2350 #44316c #6b4488 #9a5c98 #cf82a0");

export const TOWER = makeRamp("#0f1026 #191a38 #26284e #393a66 #565582 #7c78a2 #b0a6c4");

export const CONCRETE = makeRamp("#0b0c18 #161829 #25283f #3a3e59 #596078 #87899a #c3bcc0");

export const STEEL = makeRamp("#080a14 #131927 #20293c #344156 #546478 #8494a0 #c8d2d0");

export const WET = makeRamp("#080914 #11142a #1c2142 #2f3360 #514a82 #8a6ba2 #d8a4c0");

export const RUST = makeRamp("#140b14 #2c1620 #4e2630 #7c3f3a #ac6446 #dc9a5e #ffd594");

export const LEAF = makeRamp("#08131c #0d2429 #153a38 #23584a #3f805c #76b07a");

export const PINK_GLOW = makeRamp("#7a1f5c #d63a86 #ff6fae #ffd2e6");

export const CYAN_GLOW = makeRamp("#12506e #1fa0b8 #5fe0e0 #dcfff6");

export const AMBER_GLOW = makeRamp("#7a3a1e #d9803a #ffc068 #fff0c4");

/** 젖은 바닥에 비친 네온. 어두운 끝이 바닥색으로 녹아든다. */
export const PINK_WET = makeRamp("#2a2150 #4c2a68 #80357c #b84690 #f07ab0");

export const CYAN_WET = makeRamp("#1e2550 #233e6a #2a6484 #3c929c #7ed0c8");

export const AMBER_WET = makeRamp("#2c2348 #54304e #8c4a4c #c87850 #f4b874");
export const PINK: RGB = [255, 84, 160];
export const CYAN: RGB = [64, 214, 226];
export const AMBER: RGB = [255, 176, 92];
