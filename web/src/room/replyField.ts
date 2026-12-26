import { later } from "../later";

// 처음 화면을 그린 뒤에 받는 작은 부품.

/** 단추를 눌러야 나오는 적는 칸. */
export const ReplyField = later(() => import("../ui/Composer").then((m) => m.Composer));
export const CopyButton = later(() => import("./onDemand").then((m) => m.CopyButton));
