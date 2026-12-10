import http from "node:http";
import { spawn } from "node:child_process";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";

const config = process.argv[2] ? JSON.parse(await readFile(process.argv[2], "utf8")) : {};
const command = config.command ?? ["codex", "exec", "--skip-git-repo-check", "--ephemeral", "--sandbox", "read-only", "-"];
const types = config.events ?? ["quiz"];
if (!Array.isArray(command) || !command.length || command.some(arg => typeof arg !== "string" || !arg.length) ||
    !Array.isArray(types) || types.some(type => !["quiz", "switch", "ended"].includes(type))) {
  throw new Error("配置需要 command 参数数组和有效的 events 数组。");
}

const token = process.env.GONGXU_BRIDGE_TOKEN || randomBytes(32).toString("hex");
if (token.length < 32) throw new Error("连接令牌至少需要 32 个字符。");
const seen = new Set();
let running = false;
let fallbackTimer;
let fallbackEvent;
const fallbackMinutes = config.fallback?.minutes ?? 5;
if (config.fallback && (!Array.isArray(config.fallback.command) ||
    !config.fallback.command.length || config.fallback.command.some(arg => typeof arg !== "string" || !arg.length) ||
    !Number.isSafeInteger(fallbackMinutes) || fallbackMinutes < 1 || fallbackMinutes > 1440)) {
  throw new Error("fallback 需要 command 参数数组和 1 至 1440 的 minutes。");
}

function authorized(request) {
  const received = Buffer.from(request.headers.authorization ?? "");
  const expected = Buffer.from("Bearer " + token);
  return received.length === expected.length && timingSafeEqual(received, expected);
}

function parseEvent(raw) {
  const { id, type, course, chapter, label, seconds, background, at } = JSON.parse(raw);
  if (!/^[a-f\d-]{36}$/i.test(id ?? "") || !["quiz", "switch", "ended"].includes(type) ||
      typeof course !== "string" || typeof chapter !== "string" ||
      !/^\d{1,12}$/.test(course) || !/^\d{1,12}$/.test(chapter) ||
      (label !== null && (typeof label !== "string" || !/^\d+\.\d+\.\d+$/.test(label))) ||
      (seconds !== null && (!Number.isSafeInteger(seconds) || seconds < 0)) ||
      typeof background !== "boolean" || !Number.isSafeInteger(at)) {
    throw new Error("无效事件");
  }
  return { id, type, course, chapter, label, seconds, background, at };
}

async function handle(request, response) {
  if (!authorized(request)) {
    response.writeHead(401).end();
    return;
  }
  if (request.method === "GET" && request.url === "/health") {
    response.writeHead(204).end();
    return;
  }
  if (request.method !== "POST" || request.url !== "/events") {
    response.writeHead(404).end();
    return;
  }

  let raw = "";
  for await (const chunk of request) {
    raw += chunk;
    if (raw.length > 4096) {
      response.writeHead(413).end();
      return;
    }
  }
  let event;
  try {
    event = parseEvent(raw);
  } catch {
    response.writeHead(400).end();
    return;
  }

  if (!types.includes(event.type) || seen.has(event.id)) {
    response.writeHead(204).end();
    return;
  }
  if (fallbackTimer) {
    fallbackEvent = event;
    response.writeHead(204).end();
    return;
  }
  if (running) {
    response.writeHead(503).end();
    return;
  }
  if (config.fallback?.mode === "timer-only") {
    startFallback(event);
    response.writeHead(204).end();
    return;
  }
  launch(command, event, response);
}

function startFallback(event) {
  if (fallbackTimer) return;
  if (!config.fallback) {
    console.error("未配置定时检查命令。可在当前智能体内按 gongxu-auto 设置定时任务。");
    return;
  }
  fallbackEvent = event;
  console.log("已切换为定时检查，每 " + fallbackMinutes + " 分钟一次");
  fallbackTimer = setInterval(() => {
    if (!running) launch(config.fallback.command, fallbackEvent);
  }, fallbackMinutes * 60_000);
}

function launch(args, event, response) {
  const isWake = Boolean(response);
  const payload = isWake ? event : {
    type: "check", course: event.course, at: Date.now()
  };
  const inputMode = isWake ? config.input : config.fallback.input;
  const prefix = inputMode === "json" ? "" : (isWake ?
    "收到深圳市教师教育网的本地课程事件。按 gongxu-auto 核对匹配的可见弹窗；若无法访问浏览器，报告限制。\n" :
    "按 gongxu-auto 检查当前已登录的指定课程，处理可见答题弹窗。课程完成时报告并停止。\n");

  running = true;
  const { GONGXU_BRIDGE_TOKEN: ignored, ...environment } = process.env;
  const child = spawn(args[0], args.slice(1), {
    env: environment, shell: false, windowsHide: true, stdio: ["pipe", "inherit", "inherit"]
  });
  child.stdin.on("error", error => console.error("智能体输入失败", error.message));
  child.once("spawn", () => {
    if (isWake) {
      seen.add(event.id);
      if (seen.size > 512) seen.delete(seen.values().next().value);
      response.writeHead(202).end();
    }
    child.stdin.end(prefix + JSON.stringify(payload) + "\n");
  });
  child.once("error", error => {
    console.error("智能体启动失败", error.message);
    if (isWake) {
      startFallback(event);
      if (!response.headersSent) response.writeHead(fallbackTimer ? 204 : 503).end();
    }
  });
  child.once("close", (code, signal) => {
    running = false;
    console.log("智能体退出", { event: event.id, code, signal });
    if (isWake && code !== 0) startFallback(event);
    if (!isWake && code === 10) {
      clearInterval(fallbackTimer);
      fallbackTimer = undefined;
      console.log("定时检查已结束");
    }
  });
}

const server = http.createServer((request, response) => {
  handle(request, response).catch(error => {
    console.error(error.message);
    if (!response.headersSent) response.writeHead(500).end();
  });
});
server.requestTimeout = 10_000;
server.listen(17351, "127.0.0.1", () => {
  console.log("本地事件入口 http://127.0.0.1:17351");
  console.log("扩展设置所需令牌 " + token);
});
