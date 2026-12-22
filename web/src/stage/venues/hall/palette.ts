// 극장의 재질 색과 빛 색.
import { makeRamp, type RGB } from "../../raster/surface";

export const STONE = makeRamp("#150e18 #281b28 #402c36 #5f4242 #82604c #ad855c #dcb67c");

export const WOOD = makeRamp("#140b10 #29171b #472a24 #6b402c #925b38 #c0854e #eebd7e");

export const VELVET = makeRamp("#16060f #2c0b19 #4c1424 #75202c #a13a35 #cb6645 #eea26c");

export const BRASS = makeRamp("#1d130f #3f2a17 #6f4a20 #a5742f #d8a648 #f7d67c #fff2bd");

export const SKY = makeRamp("#a8644e #c67f54 #dfa062 #f0bf78 #fadb99 #fff0c4");

export const INK = makeRamp("#0a070d #140d15 #21151c #34211f");
export const WARM: RGB = [255, 176, 88];
export const SUN: RGB = [255, 190, 96];
