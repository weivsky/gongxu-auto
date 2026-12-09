import { spawnSync } from "node:child_process";

const thread = process.argv[2];
if (!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(thread ?? "")) {
  throw new Error("请指定已能操作 Edge 的 Codex 聊天 UUID。");
}

let input = "";
for await (const chunk of process.stdin) {
  input += chunk;
  if (input.length > 4096) throw new Error("课程事件过长。");
}
const { type, course, chapter, seconds } = JSON.parse(input);
if (type !== "quiz" || !/^\d{1,12}$/.test(course ?? "") ||
    !/^\d{1,12}$/.test(chapter ?? "") || !Number.isSafeInteger(seconds) || seconds < 0) {
  throw new Error("需要有效的答题事件。");
}

const message = "公需课监听器发现答题弹窗。课程 ID " + course + "，章节 ID " + chapter +
  "，播放位置 " + seconds + " 秒。用本聊天已有的 Edge 连接按 gongxu-auto 核对一次。只处理当前可见的匹配弹窗；连接超时按技能的 Edge 读取超时规则处理；若页面已变化，简短报告并结束。";

const result = spawnSync("codex", ["queue", "--thread", thread, "--message", message, "--resume"], {
  windowsHide: true, shell: false, encoding: "utf8", timeout: 15_000
});
if (result.error) throw result.error;
if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);
process.exitCode = result.status ?? 1;
