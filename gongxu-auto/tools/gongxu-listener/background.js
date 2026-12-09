let pending = Promise.resolve();

chrome.runtime.onMessage.addListener((event, sender, respond) => {
  if (sender.tab?.id === undefined || !sender.url?.startsWith("https://www.0755tt.com/video") ||
      !["chapter", "quiz", "ended"].includes(event?.type)) return;

  pending = pending.catch(() => {}).then(async () => { await record(event, sender.tab.id); await deliver(); });
  pending.then(() => respond(true), error => {
    console.error(error);
    respond(false);
  });
  return true;
});

async function record(event, tabId) {
  const { events = [], bridge } = await chrome.storage.local.get(["events", "bridge"]);
  const key = "course-tab-" + tabId;
  const previous = (await chrome.storage.session.get(key))[key];

  if (event.type === "chapter") {
    if (previous?.course === event.course && previous.chapter === event.chapter) return;
    event.type = previous?.course === event.course ? "switch" : "attached";
  }

  const duplicate = events.some(item => item.type === event.type && item.tabId === tabId &&
    item.course === event.course && item.chapter === event.chapter &&
    item.excerpt === event.excerpt && Math.abs(item.at - event.at) < 30_000);
  if (!duplicate) {
    const delivery = bridge?.token && event.type !== "attached" ? bridge.id : null;
    await chrome.storage.local.set({ events: [...events.slice(-199), { ...event, tabId, id: crypto.randomUUID(), delivery }] });
  }
  if (event.type === "switch" || event.type === "attached") {
    await chrome.storage.session.set({ [key]: { course: event.course, chapter: event.chapter } });
  }
}

chrome.tabs.onRemoved.addListener(tabId => {
  pending = pending.catch(() => {}).then(() => chrome.storage.session.remove("course-tab-" + tabId));
});


const retryAlarm = "agent-delivery";

async function deliver() {
  const { events = [], bridge } = await chrome.storage.local.get(["events", "bridge"]);
  if (!bridge?.token) return;
  const waiting = events.filter(item => item.delivery === bridge.id);
  for (const item of waiting) {
    const { id, type, course, chapter, label, seconds, background, at } = item;
    try {
      const response = await fetch("http://127.0.0.1:17351/events", {
        method: "POST",
        headers: { Authorization: "Bearer " + bridge.token, "Content-Type": "application/json" },
        body: JSON.stringify({ id, type, course, chapter, label, seconds, background, at }),
        signal: AbortSignal.timeout(5000)
      });
      if (!response.ok) throw new Error("HTTP " + response.status);
      item.delivery = null;
      item.forwarded = response.status === 202 ? "started" : "skipped";
      await chrome.storage.local.set({ events });
    } catch (error) {
      console.warn("事件等待转发", error.message);
      await chrome.alarms.create(retryAlarm, { delayInMinutes: 1 });
      return;
    }
  }
}

chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === retryAlarm) pending = pending.catch(() => {}).then(deliver);
});
