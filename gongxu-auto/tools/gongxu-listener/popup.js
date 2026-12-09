const names = { attached: "已连接", switch: "换节", quiz: "答题弹窗", ended: "播放结束" };
const list = document.getElementById("events");
const status = document.getElementById("status");

function render(events) {
  status.textContent = events.length ? "" : "暂无记录。打开或刷新课程页后再查看。";
  list.replaceChildren(...events.slice().reverse().map(event => {
    const row = document.createElement("li");
    const position = event.seconds === null ? "" :
      " · " + Math.floor(event.seconds / 60) + ":" + String(event.seconds % 60).padStart(2, "0");
    row.textContent = [
      names[event.type] + " · " + (event.label ?? "章节 " + event.chapter) + position,
      new Date(event.at).toLocaleString() + " · " + (event.background ? "后台" : "前台"),
      event.excerpt,
      event.forwarded === "started" ? "已启动智能体" : event.forwarded === "skipped" ? "桥接已确认" : ""
    ].filter(Boolean).join("\n");
    return row;
  }));
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.events) render(changes.events.newValue ?? []);
});
chrome.storage.local.get("events").then(({ events = [] }) => render(events)).catch(() => {
  status.textContent = "无法读取本地记录。";
});


const tokenField = document.getElementById("token");
const bridgeStatus = document.getElementById("bridge-status");

chrome.storage.local.get("bridge").then(({ bridge }) => {
  bridgeStatus.textContent = bridge?.token ? "转发已启用" : "转发已停用";
});
document.getElementById("enable").addEventListener("click", async () => {
  const token = tokenField.value.trim();
  try {
    const result = await fetch("http://127.0.0.1:17351/health", {
      headers: { Authorization: "Bearer " + token },
      signal: AbortSignal.timeout(3000)
    });
    if (!result.ok) throw new Error("HTTP " + result.status);
    await chrome.storage.local.set({ bridge: { token, id: crypto.randomUUID() } });
    tokenField.value = "";
    bridgeStatus.textContent = "本机桥接已验证，后续事件将转发。";
  } catch {
    bridgeStatus.textContent = "无法验证本机桥接。请确认程序已启动，并核对令牌。";
  }
});
document.getElementById("disable").addEventListener("click", async () => {
  await chrome.storage.local.remove("bridge");
  bridgeStatus.textContent = "转发已停用";
});
