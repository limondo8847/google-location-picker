(() => {
  "use strict";
  if (window.__glpLoaded) return;
  window.__glpLoaded = true;

  const STORE_KEY = "glpSettings"; // { pinned: "JP" | null, restrict: boolean }

  // ---------- 文言 ----------
  const isJa = (navigator.language || "").toLowerCase().startsWith("ja");
  const T = isJa
    ? {
        any: "すべての国",
        anyItem: "すべての国・地域",
        search: "国・地域を検索",
        popular: "よく使う国",
        all: "すべての国・地域",
        restrict: "この国のサイトのみ表示",
        pin: "常にこの国で検索",
        none: "一致する国がありません",
        label: "検索する国",
      }
    : {
        any: "Any country",
        anyItem: "Any country / region",
        search: "Search countries",
        popular: "Popular",
        all: "All countries / regions",
        restrict: "Only show sites from this country",
        pin: "Always search in this country",
        none: "No matching countries",
        label: "Search country",
      };

  let displayNames = null;
  try {
    displayNames = new Intl.DisplayNames([navigator.language, "en"], { type: "region" });
  } catch (_) {}
  const nameOf = (code) => {
    try {
      return (displayNames && displayNames.of(code)) || code;
    } catch (_) {
      return code;
    }
  };

  // ---------- 設定 ----------
  const store = {
    get() {
      return new Promise((resolve) => {
        try {
          chrome.storage.sync.get(STORE_KEY, (v) => resolve((v && v[STORE_KEY]) || {}));
        } catch (_) {
          resolve({});
        }
      });
    },
    set(value) {
      try {
        chrome.storage.sync.set({ [STORE_KEY]: value });
      } catch (_) {}
    },
  };

  // ---------- 現在の状態 ----------
  const pageUrl = new URL(location.href);
  const currentGl = (pageUrl.searchParams.get("gl") || "").toUpperCase();
  const currentCr = pageUrl.searchParams.get("cr") || "";
  const restrictActive = /^country[A-Z]{2}$/i.test(currentCr);
  let settings = { pinned: null, restrict: false };

  // 「常にこの国で検索」: gl が無い検索ページなら固定した国で開き直す
  const settingsReady = store.get().then((s) => {
    settings = Object.assign(settings, s);
    const q = pageUrl.searchParams.get("q");
    if (settings.pinned && q && !pageUrl.searchParams.has("gl")) {
      const guard = "glp-redirect:" + q;
      if (sessionStorage.getItem(guard)) return; // ループ防止
      sessionStorage.setItem(guard, "1");
      location.replace(buildUrl(settings.pinned, settings.restrict));
    }
  });

  function buildUrl(code, restrict) {
    const u = new URL(location.href);
    ["start", "sei", "ei", "ved", "sa", "sca_esv", "sxsrf"].forEach((k) => u.searchParams.delete(k));
    if (code) {
      u.searchParams.set("gl", code.toLowerCase());
      if (restrict) u.searchParams.set("cr", "country" + code.toUpperCase());
      else u.searchParams.delete("cr");
    } else {
      u.searchParams.delete("gl");
      u.searchParams.delete("cr");
    }
    return u.toString();
  }

  function apply(code, restrict, pin) {
    settings = { pinned: pin && code ? code : null, restrict: !!restrict };
    store.set(settings);
    const next = buildUrl(code, restrict);
    if (next !== location.href) location.assign(next);
  }

  // ---------- UI ----------
  const SVG_NS = "http://www.w3.org/2000/svg";
  const icon = (d, cls) => {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 -960 960 960");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    if (cls) svg.setAttribute("class", cls);
    const p = document.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    svg.appendChild(p);
    return svg;
  };
  const ICON_CARET = "M480-360 280-560h400Z";
  const ICON_CHECK = "M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z";
  const ICON_SEARCH =
    "M784-120 532-372q-30 24-69 38t-83 14q-109 0-184.5-75.5T120-580q0-109 75.5-184.5T380-840q109 0 184.5 75.5T640-580q0 44-14 83t-38 69l252 252-56 56ZM380-400q75 0 127.5-52.5T560-580q0-75-52.5-127.5T380-760q-75 0-127.5 52.5T200-580q0 75 52.5 127.5T380-400Z";

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  function isDarkPage() {
    const bg = getComputedStyle(document.body || document.documentElement).backgroundColor;
    const m = bg.match(/\d+(\.\d+)?/g);
    if (!m || (m.length === 4 && +m[3] === 0)) return false;
    const [r, g, b] = m.map(Number);
    return 0.299 * r + 0.587 * g + 0.114 * b < 128;
  }

  let root, button, menu;

  function buildButton() {
    root = el("div", "glp-root");
    button = el("div", "glp-btn");
    button.setAttribute("role", "button");
    button.setAttribute("tabindex", "0");
    button.setAttribute("aria-haspopup", "listbox");
    button.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-label", T.label);
    button.title = T.label;
    if (currentGl) button.classList.add("glp-active");

    const label = el("span", "glp-label", currentGl ? nameOf(currentGl) : T.any);
    const caret = el("span", "glp-caret");
    caret.appendChild(icon(ICON_CARET));
    button.append(label, caret);
    root.appendChild(button);

    button.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      menu ? closeMenu() : openMenu();
    });
    button.addEventListener("keydown", (e) => {
      if (["Enter", " ", "ArrowDown"].includes(e.key)) {
        e.preventDefault();
        if (!menu) openMenu();
      }
    });
    return root;
  }

  function openMenu() {
    const dark = isDarkPage();
    menu = el("div", "glp-menu" + (dark ? " glp-dark" : ""));
    menu.setAttribute("role", "dialog");
    menu.setAttribute("aria-label", T.label);

    // 検索欄
    const searchWrap = el("div", "glp-search");
    searchWrap.appendChild(icon(ICON_SEARCH));
    const input = el("input");
    input.type = "text";
    input.placeholder = T.search;
    input.setAttribute("aria-label", T.search);
    input.spellcheck = false;
    searchWrap.appendChild(input);

    // リスト
    const list = el("div", "glp-list");
    list.setAttribute("role", "listbox");

    const makeItem = (code, text) => {
      const item = el("div", "glp-item");
      item.setAttribute("role", "option");
      item.dataset.code = code || "";
      item.dataset.search = ((text || "") + " " + (code || "")).toLowerCase();
      const selected = (code || "") === currentGl;
      item.setAttribute("aria-selected", String(selected));
      if (selected) {
        item.classList.add("glp-selected");
        item.appendChild(icon(ICON_CHECK, "glp-check"));
      }
      item.appendChild(el("span", "glp-name", text));
      if (code) item.appendChild(el("span", "glp-code", code));
      item.addEventListener("click", () => choose(code));
      item.addEventListener("mousemove", () => setActive(item));
      return item;
    };

    const anyItem = makeItem("", T.anyItem);
    anyItem.classList.add("glp-any");
    list.appendChild(anyItem);

    const popularHead = el("div", "glp-group", T.popular);
    list.appendChild(popularHead);
    const popularItems = window.GLP_POPULAR.map((c) => makeItem(c, nameOf(c)));
    popularItems.forEach((i) => list.appendChild(i));

    const allHead = el("div", "glp-group", T.all);
    list.appendChild(allHead);
    const collator = new Intl.Collator(navigator.language);
    window.GLP_COUNTRIES.map((c) => ({ c, n: nameOf(c) }))
      .sort((a, b) => collator.compare(a.n, b.n))
      .forEach(({ c, n }) => list.appendChild(makeItem(c, n)));

    const empty = el("div", "glp-empty", T.none);
    empty.hidden = true;
    list.appendChild(empty);

    // フッター（オプション）
    const footer = el("div", "glp-footer");
    const makeToggle = (text, checked) => {
      const lab = el("label", "glp-toggle");
      const cb = el("input");
      cb.type = "checkbox";
      cb.checked = checked;
      lab.append(cb, el("span", null, text));
      footer.appendChild(lab);
      return cb;
    };
    const restrictCb = makeToggle(T.restrict, currentGl ? restrictActive : !!settings.restrict);
    const pinCb = makeToggle(T.pin, !!settings.pinned && settings.pinned === currentGl);

    restrictCb.addEventListener("change", () => {
      if (currentGl) apply(currentGl, restrictCb.checked, pinCb.checked);
      else store.set(Object.assign({}, settings, { restrict: restrictCb.checked }));
    });
    pinCb.addEventListener("change", () => {
      if (currentGl) {
        settings.pinned = pinCb.checked ? currentGl : null;
        store.set(settings);
      }
    });

    menu.append(searchWrap, list, footer);
    document.documentElement.appendChild(menu);

    // 選択処理
    function choose(code) {
      closeMenu();
      apply(code, restrictCb.checked, pinCb.checked);
    }

    // キーボード操作
    let active = null;
    function visibleItems() {
      return [...list.querySelectorAll(".glp-item")].filter((i) => !i.hidden);
    }
    function setActive(item, scroll) {
      if (active) active.classList.remove("glp-hover");
      active = item;
      if (item) {
        item.classList.add("glp-hover");
        if (scroll) item.scrollIntoView({ block: "nearest" });
      }
    }

    input.addEventListener("input", () => {
      const q = input.value.trim().toLowerCase();
      const seen = new Set();
      let count = 0;
      list.querySelectorAll(".glp-item").forEach((item) => {
        let show = !q || item.dataset.search.includes(q);
        // 検索中は「よく使う国」との重複を隠す
        if (q && show) {
          if (seen.has(item.dataset.code)) show = false;
          seen.add(item.dataset.code);
        }
        item.hidden = !show;
        if (show) count++;
      });
      popularHead.hidden = allHead.hidden = !!q;
      empty.hidden = count > 0;
      setActive(visibleItems()[0] || null, true);
    });

    menu.addEventListener("keydown", (e) => {
      const items = visibleItems();
      const idx = items.indexOf(active);
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActive(items[Math.min(idx + 1, items.length - 1)] || items[0], true);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActive(items[Math.max(idx - 1, 0)], true);
      } else if (e.key === "Enter" && active && e.target === input) {
        e.preventDefault();
        choose(active.dataset.code);
      } else if (e.key === "Escape") {
        e.preventDefault();
        closeMenu();
        button.focus();
      } else if (e.key === "Tab" && e.target === input && !e.shiftKey) {
        // フッターへ移動できるようにそのまま
      }
    });

    positionMenu();
    button.setAttribute("aria-expanded", "true");
    button.classList.add("glp-open");

    const sel = list.querySelector(".glp-selected");
    if (sel) {
      setActive(sel);
      list.scrollTop = Math.max(0, sel.offsetTop - list.clientHeight / 2);
    }
    input.focus({ preventScroll: true });

    setTimeout(() => {
      document.addEventListener("mousedown", onOutside, true);
      window.addEventListener("resize", positionMenu);
      window.addEventListener("scroll", positionMenu, true);
    });
  }

  function positionMenu() {
    if (!menu || !button) return;
    const r = button.getBoundingClientRect();
    const width = menu.offsetWidth;
    let left = Math.min(r.left, window.innerWidth - width - 8);
    left = Math.max(8, left);
    const top = r.bottom + 2;
    menu.style.left = left + "px";
    menu.style.top = top + "px";
    menu.style.maxHeight = Math.max(200, Math.min(520, window.innerHeight - top - 12)) + "px";
  }

  function onOutside(e) {
    if (menu && !menu.contains(e.target) && !button.contains(e.target)) closeMenu();
  }

  function closeMenu() {
    if (!menu) return;
    menu.remove();
    menu = null;
    button.setAttribute("aria-expanded", "false");
    button.classList.remove("glp-open");
    document.removeEventListener("mousedown", onOutside, true);
    window.removeEventListener("resize", positionMenu);
    window.removeEventListener("scroll", positionMenu, true);
  }

  // ---------- 配置 ----------
  // 「ツール」ボタン (#hdtb-tls) の隣に置く。Google が再描画しても付け直す。
  function mount() {
    if (root && root.isConnected) return true;
    const tools = document.querySelector("#hdtb-tls");
    const toolsWrap = tools && tools.parentElement;
    if (toolsWrap && toolsWrap.parentElement) {
      if (!root) buildButton();
      root.classList.toggle("glp-dark", isDarkPage());
      toolsWrap.insertAdjacentElement("afterend", root);
      return true;
    }
    return false;
  }

  let scheduled = false;
  const observer = new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      mount();
    });
  });

  function start() {
    settingsReady.then(() => {
      mount();
      observer.observe(document.documentElement, { childList: true, subtree: true });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
