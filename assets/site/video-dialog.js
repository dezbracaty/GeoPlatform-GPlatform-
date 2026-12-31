(() => {
  const dialog = document.querySelector(".home-dialog");
  if (!dialog?.showModal) return;

  const title = dialog.querySelector("h2");
  const player = dialog.querySelector("video");
  const fileLink = dialog.querySelector("a");
  const credit = dialog.querySelector("[data-dialog-credit]");
  let trigger;

  for (const link of document.querySelectorAll("[data-video-title]")) {
    link.setAttribute("aria-haspopup", "dialog");
    link.addEventListener("click", (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();

      trigger = link;
      title.textContent = link.dataset.videoTitle;
      const source = document.getElementById(link.dataset.credit);
      credit.replaceChildren(...(source ? [...source.childNodes].map((node) => node.cloneNode(true)) : []));
      credit.hidden = !source;
      fileLink.href = link.href;
      player.poster = link.dataset.poster;
      const rate = Number(link.dataset.playbackRate) || 1;
      player.defaultPlaybackRate = rate;
      player.src = link.href;
      player.playbackRate = rate;
      dialog.classList.toggle("product-player", link.hasAttribute("data-primary-video"));
      dialog.showModal();
      player.play().catch(() => {
        // Native controls and the MP4 link remain available.
      });
    });
  }

  function stopPlayback() {
    if (!player.hasAttribute("src")) return;
    player.pause();
    player.removeAttribute("src");
    player.removeAttribute("poster");
    player.load();
  }

  dialog.addEventListener("cancel", stopPlayback);
  dialog.querySelector("form").addEventListener("submit", stopPlayback);
  dialog.addEventListener("close", () => {
    stopPlayback();
    trigger?.focus({preventScroll:true});
  });
})();
