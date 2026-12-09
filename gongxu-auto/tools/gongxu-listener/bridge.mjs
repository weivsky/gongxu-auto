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
  if (running) {
    response.writeHead(503).end();
    return;
  }

  const prefix = config.input === "json" ? "" :
    "收到深圳市教师教育网的本地课程事件。若能读取已登录的课程页，按 gongxu-auto 核对当前状态；若没有浏览器工具，报告事件即可。只处理与事件匹配的当前课程。\n";
  running = true;
  const { GONGXU_BRIDGE_TOKEN: ignored, ...environment } = process.env;
  const child = spawn(command[0], command.slice(1), {
    env: environment, shell: false, windowsHide: true, stdio: ["pipe", "inherit", "inherit"]
  });
  child.stdin.on("error", error => console.error("智能体输入失败", error.message));
  child.once("error", error => {
    running = false;
    console.error("智能体启动失败", error.message);
    if (!response.headersSent) response.writeHead(503).end();
  });
  child.once("spawn", () => {
    seen.add(event.id);
    if (seen.size > 512) seen.delete(seen.values().next().value);
    response.writeHead(202).end();
    child.stdin.end(prefix + JSON.stringify(event) + "\n");
  });
  child.once("exit", (code, signal) => {
    running = false;
    console.log("智能体退出", { event: event.id, code, signal });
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
