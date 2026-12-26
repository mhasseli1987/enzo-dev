(() => {
  function initProjectModal() {
    const modal = document.getElementById("project-modal");
    const openBtn = document.getElementById("start-project-btn");
    const navContact = document.getElementById("nav-contact-btn");
    const waContact = document.getElementById("contact-whatsapp-btn");
    const submitBtn = document.getElementById("project-submit");
    const brief = document.getElementById("project-brief");
    if (!modal || !submitBtn || !brief) return;

    const askStep = modal.querySelector('[data-step="ask"]');
    const doneStep = modal.querySelector('[data-step="done"]');
    const fallbackLink = document.getElementById("project-whatsapp-link");
    const WA_NUMBER = "989304140872";

    const open = () => {
      modal.hidden = false;
      document.body.style.overflow = "hidden";
      if (askStep) askStep.hidden = false;
      if (doneStep) doneStep.hidden = true;
      brief.value = "";
      setTimeout(() => brief.focus(), 50);
    };

    const close = () => {
      modal.hidden = true;
      document.body.style.overflow = "";
    };

    for (const link of [openBtn, navContact, waContact]) {
      link?.addEventListener("click", (e) => {
        if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        open();
      });
    }
    modal.querySelectorAll("[data-close-modal]").forEach((el) => {
      el.addEventListener("click", close);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !modal.hidden) close();
    });

    submitBtn.addEventListener("click", () => {
      const text = brief.value.trim();
      if (!text) {
        brief.focus();
        brief.classList.add("is-invalid");
        return;
      }
      brief.classList.remove("is-invalid");

      const message =
        "سلام، از طریق سایت ENZO.DEV پیام می‌دهم.\n\n" +
        "مدل سایت مورد نظر:\n" +
        text;
      const url = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(message)}`;
      if (fallbackLink) fallbackLink.href = url;
      window.open(url, "_blank", "noopener,noreferrer");

      if (askStep) askStep.hidden = true;
      if (doneStep) doneStep.hidden = false;
    });
  }

  initProjectModal();
})();
