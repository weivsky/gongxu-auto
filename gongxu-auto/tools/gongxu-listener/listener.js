(() => {
  let chapterKey = "";
  let seen = new Set();
  let scheduled = false;

  function inspect(kind) {
    const url = new URL(location.href);
    const course = url.searchParams.get("courseId");
    const chapter = url.searchParams.get("chapterId");
    if (url.pathname !== "/video" || !/^\d+$/.test(course ?? "") ||
        !/^\d+$/.test(chapter ?? "")) return;

    const key = course + "/" + chapter;
    const player = document.querySelector('[id^="tcPlayer"] video') ||
      document.querySelector("video");
    const seconds = Number.isFinite(player?.currentTime) ? Math.floor(player.currentTime) : null;
    const label = document.body.innerText.match(/[（(](\d+\.\d+\.\d+)[）)]/)?.[1] ?? null;

    function report(type, excerpt = "") {
      chrome.runtime.sendMessage({
        type, course, chapter, label, seconds,
        background: document.visibilityState === "hidden",
        excerpt,
        at: Date.now()
      }).catch(error => console.warn("课程事件保存失败", error));
    }

    if (chapterKey !== key) {
      chapterKey = key;
      seen = new Set();
      report("chapter");
    }

    if (kind === "ended") report("ended");

    for (const dialog of document.querySelectorAll('[role="dialog"], .el-dialog')) {
      if (!dialog.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
      const visibleText = dialog.innerText.replace(/\s+/g, " ").trim();
      if (!visibleText.includes("开始答题") || !/确\s*定/.test(visibleText)) continue;
      const question = visibleText.match(/问题\s*[:：]\s*(.+?)(?=\s+正确\s+错误|\s+确\s*定|$)/)?.[1];
      if (!question) continue;
      const excerpt = question.slice(0, 300);
      if (seen.has(excerpt)) continue;
      seen.add(excerpt);
      report("quiz", excerpt);
    }
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => {
      scheduled = false;
      inspect();
    }, 100);
  }

  new MutationObserver(schedule).observe(document.body, {
    childList: true, subtree: true, characterData: true,
    attributes: true, attributeFilter: ["style", "class", "hidden", "aria-hidden"]
  });
  document.addEventListener("ended", event => {
    if (event.target instanceof HTMLVideoElement) inspect("ended");
  }, true);
  window.addEventListener("popstate", schedule);
  inspect();
})();

