(() => {
  "use strict";
  const $ = (s) => document.querySelector(s),
    all = (s) => [...document.querySelectorAll(s)];
  const videos = all("video"),
    sections = all("main section");
  function pauseAll() {
    videos.forEach((v) => v.pause());
  }
  window.addEventListener("pagehide", pauseAll);
  window.addEventListener("blur", () => {
    if (!document.fullscreenElement && !videos.some((v) => v.webkitDisplayingFullscreen)) pauseAll();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pauseAll();
  });
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries)
      if (!isIntersecting && !target.webkitDisplayingFullscreen && !document.fullscreenElement) target.pause();
  });
  videos.forEach((v) => {
    observer.observe(v);
    const launch = v.nextElementSibling;
    v.controls = false;
    launch.onclick = () => {
      launch.hidden = true;
      launch.querySelector("img")?.remove();
      v.controls = true;
      v.focus({ preventScroll: true });
      v.play().catch(() => {
        if (v.error) {
          launch.hidden = false;
          launch.querySelector(".launch-label").textContent = "无法解码，请用支持 H.264 的浏览器打开";
        }
      });
    };
    v.addEventListener("ended", () => {
      launch.hidden = false;
      v.controls = false;
      launch.querySelector(".launch-label").textContent = "重播";
    });
  });
  addEventListener(
    "scroll",
    () => {
      for (const v of videos) {
        if (v.paused || v.webkitDisplayingFullscreen || document.fullscreenElement) continue;
        const rect = v.getBoundingClientRect();
        if (rect.top >= innerHeight || rect.bottom <= $("header").offsetHeight) v.pause();
      }
    },
    { passive: true },
  );
  const menu = $("#menu"),
    nav = $("#nav");
  function closeMenu() {
    menu.setAttribute("aria-expanded", "false");
  }
  menu.onclick = () => menu.setAttribute("aria-expanded", String(menu.getAttribute("aria-expanded") !== "true"));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && menu.getAttribute("aria-expanded") === "true") {
      closeMenu();
      menu.focus();
    }
  });
  document.addEventListener("click", (e) => {
    if (!menu.contains(e.target)) closeMenu();
  });
  document.addEventListener("focusin", (e) => {
    if (!e.target.closest("header")) closeMenu();
  });
  const siteMenu = $("#site-menu");
  function closeSiteMenu(e) {
    if (!siteMenu.contains(e.target)) siteMenu.open = false;
  }
  document.addEventListener("click", closeSiteMenu);
  document.addEventListener("focusin", closeSiteMenu);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && siteMenu.open) {
      siteMenu.open = false;
      siteMenu.querySelector("summary").focus();
    }
  });
  function mark() {
    const active = sections.filter((s) => s.getBoundingClientRect().top < innerHeight * 0.35).pop();
    for (const a of nav.children) {
      if (active && a.hash === "#" + active.id) a.setAttribute("aria-current", "location");
      else a.removeAttribute("aria-current");
    }
  }
  addEventListener("scroll", mark, { passive: true });
  mark();
  function tx(mode) {
    const undone = mode === 1;
    $(".ledger").classList.toggle("undone", undone);
    $("#plate").src = "assets/media/vane-06/" + ["edit-undo-menu", "undo-empty", "redo-restored"][mode] + ".jpg";
    $("#plate").alt = ["创建模型后打开编辑菜单", "撤销后打印盘为空", "重做后叶轮回到原位"][mode];
    $("#plate").parentElement.setAttribute("aria-label", "放大" + $("#plate").alt);
    $("#historyState").textContent = ["已提交 · 创建模型", "已撤销 · 可重做", "已重做 · 创建模型"][mode];
    $("#objects").textContent = "模型对象　" + (undone ? "0" : "1");
    $("#txLive").textContent = [
      "已提交这组变更，盘上有 1 个叶轮。",
      "整组变更已撤销，打印盘为空。",
      "整组变更已恢复，叶轮回到原位。",
    ][mode];
    $("#undo").disabled = undone;
    $("#redo").disabled = !undone;
    $("#restore").disabled = mode === 0;
    $(undone ? "#redo" : "#undo").focus({ preventScroll: true });
  }
  $("#undo").onclick = () => tx(1);
  $("#redo").onclick = () => tx(2);
  $("#restore").onclick = () => tx(0);
  const modal = $("dialog");
  all(".zoom").forEach(
    (b) =>
      (b.onclick = () => {
        pauseAll();
        modal.querySelector("img").src = b.firstElementChild.src;
        modal.querySelector("img").alt = b.firstElementChild.alt;
        modal.showModal();
      }),
  );
  modal.onclick = (e) => {
    if (e.target === modal) modal.close();
  };
  function select(selector, b) {
    all(selector).forEach((n) => n.setAttribute("aria-pressed", String(n === b)));
  }
  function route(b) {
    const i = Number(b.dataset.role);
    select("[data-role]", b);
    $(".branchmap").dataset.f = String(i === 2);
    all(".engines article").forEach((a, j) => a.classList.toggle("active", j === Number(i === 2)));
    $("#pathText").textContent =
      b.textContent + "视口 → " + (i === 2 ? "Filament" : "VTK") + " 工厂创建会话 → 返回画面";
  }
  all("[data-role]").forEach((b) => (b.onclick = () => route(b)));
  route($("[data-role]"));
  // Show the approved source frame while the paused player seeks.
  const stills = JSON.parse(document.getElementById("cue-frames").textContent);
  function seek(v, t) {
    v.pause();
    if (v.closest("#journal")) {
      const button = v.nextElementSibling;
      let freeze = button.querySelector("img");
      if (!freeze) {
        freeze = document.createElement("img");
        freeze.alt = "";
        button.prepend(freeze);
      }
      freeze.src = stills[v.id][String(t)];
    }
    v.controls = false;
    v.nextElementSibling.hidden = false;
    v.nextElementSibling.querySelector(".launch-label").textContent = "播放";
    if (v.onloadedmetadata) v.onloadedmetadata = null;
    if (v.readyState >= 1) {
      v.currentTime = t;
      return;
    }
    v.onloadedmetadata = () => {
      v.currentTime = t;
      v.onloadedmetadata = null;
    };
    v.preload = "auto";
    v.load();
  }
  function cue(b) {
    pauseAll();
    select("[data-pair]", b);
    const times = b.dataset.pair.split(" ").map(Number);
    [$("#record"), $("#replay")].forEach((v, i) => seek(v, times[i]));
    $("#cueState").textContent = [
      "观察模型导入后，两边视角如何转动。",
      "对照工艺选择，层高从 0.20 mm 调至 0.16 mm。",
      "看层位滑块，两边的显示上限都停在第 322 层。",
    ][all("[data-pair]").indexOf(b)];
  }
  all("[data-pair]").forEach(
    (b) =>
      (b.onclick = () => {
        history.replaceState(null, "", "#" + b.id);
        cue(b);
      }),
  );
  all("[data-step]").forEach(
    (b) =>
      (b.onclick = () => {
        pauseAll();
        select("[data-step]", b);
        seek($("#ai"), Number(b.dataset.step));
        $("#aiState").textContent =
          b.dataset.step === "14.8"
            ? "三项操作在同一段快速完成。请查看助手面板中的执行清单。"
            : "已定位到「" + b.querySelector("b").textContent + "」的实录画面，点击播放可继续。";
        if ($("#ai").getBoundingClientRect().top < 60) $("#ai").scrollIntoView({ block: "start" });
      }),
  );
  const tabs = all(".j-tabs [role=tab]");
  function useJournal(id, focus = false) {
    const tab = tabs.find((t) => t.getAttribute("aria-controls") === id);
    if (!tab) return;
    pauseAll();
    for (const t of tabs) {
      const chosen = t === tab;
      t.setAttribute("aria-selected", String(chosen));
      t.tabIndex = chosen ? 0 : -1;
      document.getElementById(t.getAttribute("aria-controls")).hidden = !chosen;
    }
    if (focus) {
      tab.focus({ preventScroll: true });
      const target = id === "reproduce" ? "journal-reproduce" : id;
      history.replaceState(null, "", "#" + target);
      const top = $(".j-tabs").getBoundingClientRect().top;
      if (top < $("header").offsetHeight || top > innerHeight * 0.46)
        $("#journal").scrollIntoView({ block: "start" });
    }
    mark();
  }
  tabs.forEach((tab, i) => {
    tab.onclick = () => useJournal(tab.getAttribute("aria-controls"), true);
    tab.addEventListener("keydown", (e) => {
      const index = { ArrowRight: (i + 1) % 3, ArrowLeft: (i + 2) % 3, Home: 0, End: 2 }[e.key];
      if (typeof index !== "number") return;
      e.preventDefault();
      useJournal(tabs[index].getAttribute("aria-controls"), true);
    });
  });
  all("[data-diff]").forEach(
    (b) =>
      (b.onclick = () => {
        const same = b.dataset.diff === "no";
        select("[data-diff]", b);
        $("#verify").classList.toggle("matches", same);
        $("#diffCopy").textContent = same ? "两张整图相同，没有差异。" : "两张整图不同，标出差异位置。";
        $("#diffTitle").textContent = same ? "画面一致" : "发现差异";
        $("#diffReason").textContent = same
          ? "两张图里的箭头都居中，仅表示这一个验证点一致。"
          : "回放图中的箭头向右偏移，可查看差异图排查原因。";
      }),
  );
  function lessonCue(b) {
    pauseAll();
    select("[data-course]", b);
    seek($("#lesson"), Number(b.dataset.course));
    $("#lesson-status").textContent = "已定位到 " + b.querySelector("time").textContent + "，点播放继续观看。";
  }
  all("[data-course]").forEach(
    (b) =>
      (b.onclick = () => {
        history.replaceState(null, "", "#" + b.id);
        lessonCue(b);
        if ($("#lesson").getBoundingClientRect().top < $("header").offsetHeight)
          $("#lesson").scrollIntoView({ block: "start" });
      }),
  );
  // Map bookmarked sections before choosing a Journal tab or seeking a clip.
  const aliases = {
    "journal-reproduce": "reproduce",
    "journal-verify": "verify",
    "journal-tutorial": "tutorial",
    history: "transaction",
    "feature-cases": "transaction",
    replay: "journal",
    mechanism: "backend",
    threading: "backend",
    "ai-demo": "ai-example",
    "ai-control": "ai-example",
    "transform-title": "isolation",
  };
  function jump() {
    pauseAll();
    closeMenu();
    siteMenu.open = false;
    const hash = location.hash.slice(1);
    const t = document.getElementById(aliases[hash] || (/^state-/.test(hash) ? "isolation" : hash));
    if (!t) return;
    if (t.id === "journal") useJournal("reproduce");
    const panel = t.closest("#journal [role=tabpanel]");
    if (panel) {
      useJournal(panel.id);
      if (t === panel) {
        document.getElementById(panel.id + "-tab").focus({ preventScroll: true });
        $("#journal").scrollIntoView({ block: "start" });
        mark();
        return;
      }
    }
    if (t.matches("[data-course]")) lessonCue(t);
    if (t.matches("[data-pair]")) cue(t);
    if (t.matches("details")) t.open = true;
    if (t.matches("main,details,div")) t.tabIndex = -1;
    t.focus({ preventScroll: true });
    t.scrollIntoView({ block: "start" });
    mark();
  }
  all('a[href^="#"]').forEach((a) =>
    a.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      if (location.hash !== a.hash) history.pushState(null, "", a.hash);
      jump();
    }),
  );
  addEventListener("hashchange", jump);
  // Let the browser finish its initial fragment scroll before resolving aliases
  // and revealing hidden tabs, including when animation frames are suspended.
  const initialHash = location.hash;
  if (initialHash) {
    addEventListener(
      "load",
      () => {
        setTimeout(() => {
          if (location.hash === initialHash) jump();
        }, 0);
      },
      { once: true },
    );
  }
})();
