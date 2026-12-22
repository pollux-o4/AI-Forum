// 온실의 재질 색과 볕 색.
import { makeRamp, type RGB } from "../../raster/surface";

export const SKY = makeRamp("#7d6f8c #a87f8e #cf9480 #e8b07c #f6cd8b #fde6ae #fff6d8");

export const SEA = makeRamp("#23405a #2f5a6e #467a82 #739a90 #b3b893 #f0d79a #fff2c6");

export const IRON = makeRamp("#0a1418 #12232a #1d3840 #33565a #5d7f78 #9db093 #e4deb0");

export const LEAF = makeRamp("#081a1c #0e2f2b #17493a #2a6b43 #54914a #94b856 #dbe085");

export const BRICK = makeRamp("#1d1218 #352027 #553330 #7c4a38 #a56843 #cf9156 #f3c584");

export const TILE = makeRamp("#1b151d #33262b #553c36 #7d5742 #a87a52 #d3a669 #f8d995");

export const WOOD = makeRamp("#170f14 #2f1c1c #4f2f26 #764a32 #a16c42 #ce985b #f4c987");

export const CLAY = makeRamp("#24120f #4a241b #7a3c28 #ab5b37 #d3834e #f1b27a");
export const SUN: RGB = [255, 206, 130];
