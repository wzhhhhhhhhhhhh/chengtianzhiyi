/* 承天之弈 · 卡查与组卡 */
(function () {
  "use strict";

  const DATA = window.CTY_DATA;
  const CARDS = DATA.cards;
  const byId = new Map(CARDS.map((c) => [c.id, c]));
  const CAMPS = ["魏", "蜀", "吴", "群"];
  const CAMP_ORDER = { 魏: 1, 蜀: 2, 吴: 3, 群: 4 };
  const RARITY_ORDER = { 普通: 1, 稀有: 2, 史诗: 3, 传说: 4, 限定: 5, 至臻: 6, 神话: 7 };
  const LS_KEY = "cty_library_v2";
  const LEGACY_KEY = "cty_deck_v1";

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) =>
    String(s == null ? "" : s).replace(/[&<>"']/g, (m) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[m]));

  // Local WebP mirror under assets/cards; remote CDN URLs are kept as a fallback.
  function thumb(url, w = 300) {
    if (!url) return "";
    if (url.indexOf("assets/") === 0) return url;
    return url + "?x-oss-process=image/resize,w_" + w + "/format,webp";
  }

  const state = {
    view: "search",
    q: "",
    filters: { camp: "", type: "", rarity: "", series: "", subtype: "", rest: "", lb: false },
    sort: "default",
    library: null,
    deck: null,
    picker: { q: "", camp: "", rest: "" },
    pickerTarget: "main",
    commanderQ: "",
  };

  /* ---------------- deck model ---------------- */

  function uid() {
    return "d_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function makeDeck(name) {
    return {
      id: uid(),
      name: name || "新卡组",
      commanderId: null,
      mode: "single",
      secondCamp: "",
      items: {},
      sideboard: {},
      updatedAt: Date.now(),
    };
  }

  function normalizeDeck(raw, fallbackName) {
    const d = makeDeck((raw && raw.name) || fallbackName || "新卡组");
    if (!raw || typeof raw !== "object") return d;
    if (typeof raw.id === "string" && raw.id) d.id = raw.id;
    d.name = String(raw.name || fallbackName || d.name).slice(0, 24);
    const cmd = byId.get(Number(raw.commanderId));
    if (cmd && cmd.type === 1) d.commanderId = cmd.id;
    d.mode = raw.mode === "dual" ? "dual" : "single";
    if (CAMPS.includes(raw.secondCamp)) d.secondCamp = raw.secondCamp;
    const items = raw.items && typeof raw.items === "object" ? raw.items : {};
    for (const [k, v] of Object.entries(items)) {
      const id = Number(k);
      const c = byId.get(id);
      const qty = Math.floor(Number(v));
      if (c && c.type === 2 && qty > 0) d.items[id] = Math.min(3, qty);
    }
    const side = raw.sideboard && typeof raw.sideboard === "object" ? raw.sideboard : {};
    for (const [k, v] of Object.entries(side)) {
      const id = Number(k);
      const c = byId.get(id);
      const qty = Math.floor(Number(v));
      if (c && c.type === 2 && qty > 0) d.sideboard[id] = Math.min(3, qty);
    }
    if (raw.updatedAt) d.updatedAt = raw.updatedAt;
    return d;
  }

  function loadLibrary() {
    try {
      const raw = JSON.parse(localStorage.getItem(LS_KEY) || "null");
      if (raw && Array.isArray(raw.decks) && raw.decks.length) {
        const decks = raw.decks.map((x) => normalizeDeck(x, x && x.name));
        const seen = new Set();
        for (const d of decks) {
          if (seen.has(d.id)) d.id = uid();
          seen.add(d.id);
        }
        return { version: 2, activeId: raw.activeId, decks };
      }
    } catch (e) { /* ignore */ }
    try {
      const old = JSON.parse(localStorage.getItem(LEGACY_KEY) || "null");
      if (old) {
        const cmd = old.commanderId ? byId.get(Number(old.commanderId)) : null;
        const d = normalizeDeck(old, cmd ? cmd.name + "卡组" : "我的卡组");
        return { version: 2, activeId: d.id, decks: [d] };
      }
    } catch (e) { /* ignore */ }
    const d = makeDeck("我的卡组");
    return { version: 2, activeId: d.id, decks: [d] };
  }

  function initLibrary() {
    state.library = loadLibrary();
    if (!state.library.decks.some((d) => d.id === state.library.activeId)) {
      state.library.activeId = state.library.decks[0].id;
    }
    state.deck = state.library.decks.find((d) => d.id === state.library.activeId);
    saveDeck();
  }

  function saveDeck() {
    state.library.activeId = state.deck.id;
    state.deck.updatedAt = Date.now();
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(state.library));
      localStorage.removeItem(LEGACY_KEY);
    } catch (e) { /* ignore */ }
  }

  function deckCountOf(d) {
    return Object.values((d && d.items) || {}).reduce((a, b) => a + b, 0);
  }

  function deckCount() {
    return deckCountOf(state.deck);
  }

  function entriesOf(items) {
    return Object.entries(items || {})
      .map(([id, qty]) => ({ card: byId.get(Number(id)), qty }))
      .filter((x) => x.card)
      .sort((a, b) => {
        const ca = CAMP_ORDER[a.card.camp] || 9;
        const cb = CAMP_ORDER[b.card.camp] || 9;
        if (ca !== cb) return ca - cb;
        if (a.card.type !== b.card.type) return a.card.type - b.card.type;
        if (a.card.rest !== b.card.rest) return a.card.rest - b.card.rest;
        return a.card.name.localeCompare(b.card.name, "zh-CN");
      });
  }

  function deckEntries() {
    return entriesOf(state.deck.items);
  }

  function sideEntries() {
    return entriesOf(state.deck.sideboard);
  }

  function sideCount() {
    return sideEntries().reduce((a, b) => a + b.qty, 0);
  }

  function commander() {
    return state.deck.commanderId ? byId.get(state.deck.commanderId) : null;
  }

  function allowedCamps() {
    const cmd = commander();
    if (!cmd) return new Set();
    const set = new Set([cmd.camp]);
    if (state.deck.mode === "dual" && state.deck.secondCamp) set.add(state.deck.secondCamp);
    return set;
  }

  /* ---------------- validation ---------------- */

  function validate() {
    const cmd = commander();
    const entries = deckEntries();
    const total = deckCount();
    const checks = [];
    const allowed = allowedCamps();

    if (!cmd) {
      checks.push({ ok: false, text: "尚未选择主帅" });
      return { cmd, entries, total, checks, campOk: false, copiesOk: true, startOk: false, off: 0 };
    }

    checks.push({ ok: true, text: `主帅：${cmd.name}（${cmd.camp}）` });
    checks.push({ ok: total === 40, text: `军营 ${total} / 40 张` });

    const over = entries.filter((e) => e.qty > 3);
    checks.push({
      ok: over.length === 0,
      text: over.length ? `同名同称号超过 3 张：${over.map((e) => e.card.name).join("、")}` : "同名同称号最多 3 张",
    });

    if (state.deck.mode === "dual" && (!state.deck.secondCamp || state.deck.secondCamp === cmd.camp)) {
      checks.push({ ok: false, text: "双势力需要选择与主帅不同的副势力" });
    }

    let off = 0;
    let illegal = [];
    for (const e of entries) {
      if (!allowed.has(e.card.camp)) {
        illegal.push(e.card);
      } else if (e.card.camp !== cmd.camp) {
        off += e.qty;
      }
    }
    const campOk = illegal.length === 0 && (state.deck.mode !== "dual" || off <= 10);
    checks.push({
      ok: campOk,
      text: state.deck.mode === "single"
        ? `单势力：只能使用 ${cmd.camp} 势力武将`
        : `双势力：副势力 ${off} / 10 张`,
    });

    const startOk = entries.some((e) => e.card.type === 2 && e.card.name === cmd.name);
    checks.push({
      ok: startOk,
      text: startOk ? `起始武将：${cmd.name}` : `缺少起始武将：需要至少 1 张「${cmd.name}」`,
    });

    const side = sideEntries();
    const sideTotal = side.reduce((a, b) => a + b.qty, 0);
    const sideBad = side.filter((e) => !allowed.has(e.card.camp));
    const sideOk = sideTotal <= 10 && sideBad.length === 0;
    checks.push({
      ok: sideOk,
      text: sideBad.length
        ? `后援有不符合势力的牌：${sideBad.map((e) => e.card.name).join("、")}`
        : `后援 ${sideTotal} / 10 张`,
    });

    return { cmd, entries, total, checks, campOk, copiesOk: over.length === 0, startOk, off, illegal, side, sideTotal, sideOk };
  }

  /* ---------------- filters / search ---------------- */

  function buildFilters() {
    const groups = {
      camp: [{ v: "", t: "全部" }, ...DATA.camps.map((c) => ({ v: c.name, t: c.name }))],
      type: [{ v: "", t: "全部" }, { v: "2", t: "武将" }, { v: "1", t: "主帅" }],
      rarity: [{ v: "", t: "全部" }, ...DATA.rarities.map((r) => ({ v: r.name, t: r.name }))],
      series: [{ v: "", t: "全部" }, ...DATA.series.map((s) => ({ v: s.name, t: s.name }))],
      subtype: [{ v: "", t: "全部" }, ...DATA.subtypes.map((s) => ({ v: s.name, t: s.name }))],
      rest: [{ v: "", t: "全部" }, { v: "0", t: "0" }, { v: "1", t: "1" }, { v: "2", t: "2" }, { v: "3", t: "3" }],
    };
    $$(".filter-group").forEach((g) => {
      const key = g.dataset.group;
      const wrap = $(".chips", g);
      wrap.innerHTML = groups[key]
        .map((x) => `<button class="chip" data-value="${esc(x.v)}">${esc(x.t)}</button>`)
        .join("");
    });
  }

  function syncFilterChips() {
    $$(".filter-group").forEach((g) => {
      const key = g.dataset.group;
      $$(".chip", g).forEach((ch) => {
        ch.classList.toggle("active", String(state.filters[key] || "") === ch.dataset.value);
      });
    });
    $("#onlyLb").checked = !!state.filters.lb;
  }

  function haystack(c) {
    return [
      c.name, c.title, c.effect, c.subtypes.join(" "), c.codes.join(" "),
      c.series.join(" "), c.camp, c.type === 1 ? "主帅" : "武将",
    ].join(" ").toLowerCase();
  }

  function matches(c) {
    const f = state.filters;
    if (f.camp && c.camp !== f.camp) return false;
    if (f.type && String(c.type) !== f.type) return false;
    if (f.rarity && !c.rarities.includes(f.rarity)) return false;
    if (f.series && !c.series.includes(f.series)) return false;
    if (f.subtype && !c.subtypes.includes(f.subtype)) return false;
    if (f.rest !== "" && String(c.rest) !== f.rest) return false;
    if (f.lb && !c.isLimitBreak) return false;
    if (state.q) {
      const q = state.q.toLowerCase();
      if (!haystack(c).includes(q)) return false;
    }
    return true;
  }

  function rarityRank(c) {
    return Math.max(0, ...c.rarities.map((r) => RARITY_ORDER[r] || 0));
  }

  function filteredCards() {
    const list = CARDS.filter(matches);
    const s = state.sort;
    if (s === "name") {
      list.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
    } else if (s === "rest") {
      list.sort((a, b) => a.rest - b.rest || a.name.localeCompare(b.name, "zh-CN"));
    } else if (s === "rarity") {
      list.sort((a, b) => rarityRank(b) - rarityRank(a) || a.name.localeCompare(b.name, "zh-CN"));
    } else {
      list.sort((a, b) => {
        const ca = CAMP_ORDER[a.camp] || 9;
        const cb = CAMP_ORDER[b.camp] || 9;
        if (ca !== cb) return ca - cb;
        if (a.type !== b.type) return b.type - a.type;
        return a.name.localeCompare(b.name, "zh-CN");
      });
    }
    return list;
  }

  function cardTile(c, opts = {}) {
    const addBtn = c.type === 2
      ? `<button class="card-add" data-add="${c.id}" title="加入军营" aria-label="加入军营">＋</button>`
      : "";
    return `<article class="card" data-id="${c.id}" tabindex="0">
      <div class="card-img">
        <img src="${esc(thumb(c.image, 300))}" alt="${esc(c.name)}" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='${esc(c.imageRemote || c.image)}'">
        <span class="badge-camp camp-${esc(c.camp)}">${esc(c.camp)}</span>
        <span class="badge-rest">休整 ${c.rest}</span>
        ${c.isLimitBreak ? '<span class="badge-lb">界限突破</span>' : ""}
        ${addBtn}
      </div>
      <div class="card-info">
        <h3>${esc(c.name)}</h3>
        <p>${esc(c.title || (c.type === 1 ? "主帅" : "—"))}</p>
      </div>
    </article>`;
  }

  function renderSearch() {
    const list = filteredCards();
    const grid = $("#cardGrid");
    grid.innerHTML = list.map((c) => cardTile(c)).join("");
    $("#resultCount").textContent = `共 ${list.length} 张`;
    $("#resultHint").textContent = state.q ? `关键词「${state.q}」` : "点击卡牌查看完整技能";
    $("#emptyState").hidden = list.length > 0;
    grid.hidden = list.length === 0;
    syncFilterChips();
  }

  /* ---------------- detail modal ---------------- */

  function effectHtml(text) {
    return esc(text).replace(/界限突破/g, '<span class="lb">界限突破</span>');
  }

  function openDetail(id) {
    const c = byId.get(id);
    if (!c) return;
    const pills = [
      `<span class="pill gold">${esc(c.camp)}</span>`,
      `<span class="pill">${c.type === 1 ? "主帅" : "武将"}</span>`,
      `<span class="pill">休整 ${c.rest}</span>`,
      `<span class="pill">${esc(c.rarity)}</span>`,
      ...c.subtypes.map((s) => `<span class="pill">${esc(s)}</span>`),
      ...c.series.map((s) => `<span class="pill">${esc(s)}</span>`),
    ].join("");
    const qas = c.qas.length
      ? `<div class="detail-section"><h4>规则问答</h4>${c.qas.map((q) => `<details class="qa"><summary>Q：${esc(q.question)}</summary><p>A：${esc(q.answer)}</p></details>`).join("")}</div>`
      : "";
    const printings = c.printings.length > 1
      ? `<div class="detail-section"><h4>收录版本（${c.printings.length}）</h4><div class="printings">${c.printings.map((p) => `<span>${esc(p.code)} · ${esc(p.rarity)} · ${esc(p.series)}</span>`).join("")}</div></div>`
      : "";
    const action = c.type === 2
      ? `<button class="primary" data-detail-add="${c.id}">＋ 加入军营</button>`
      : `<button class="primary" data-detail-cmd="${c.id}">设为主帅</button>`;

    $("#detailBody").innerHTML = `<div class="detail">
      <div class="detail-art"><img src="${esc(thumb(c.imageFull || c.image, 700))}" alt="${esc(c.name)}" onerror="this.onerror=null;this.src='${esc(c.imageRemote || c.image)}'"></div>
      <div class="detail-info">
        <h2>${esc(c.name)}</h2>
        <p class="subtitle">${esc(c.title || (c.type === 1 ? "主帅" : ""))}</p>
        <div class="detail-meta">${pills}</div>
        <div class="effect">${effectHtml(c.effect)}</div>
        ${qas}${printings}
        <div class="detail-add">${action}<button class="ghost" data-close>关闭</button></div>
        <p class="hint" style="margin-top:14px">卡号：${c.codes.map(esc).join(" / ")}</p>
      </div>
    </div>`;
    openModal("detailModal");
  }

  /* ---------------- deck rendering ---------------- */

  function renderCommanderSlot() {
    const cmd = commander();
    const hp = state.deck.mode === "single" ? 5 : 4;
    const el = $("#commanderSlot");
    if (!cmd) {
      el.innerHTML = `<div class="empty-slot">点击选择主帅<br><span class="hint">主帅决定势力与初始体力</span></div>`;
    } else {
      el.innerHTML = `<img src="${esc(thumb(cmd.image, 200))}" alt="${esc(cmd.name)}" onerror="this.onerror=null;this.src='${esc(cmd.imageRemote || cmd.image)}'">
        <div class="cs-info">
          <h3>${esc(cmd.name)}</h3>
          <p>${esc(cmd.camp)}势力 · ${state.deck.mode === "single" ? "单势力" : "双势力"}</p>
          <p class="hp">初始体力 ${hp}</p>
        </div>`;
    }
  }

  function renderMode() {
    $$("#modeToggle button").forEach((b) => b.classList.toggle("active", b.dataset.mode === state.deck.mode));
    const cmd = commander();
    const row = $("#secondCampRow");
    const show = state.deck.mode === "dual" && cmd;
    row.hidden = !show;
    if (show) {
      const sel = $("#secondCamp");
      const opts = CAMPS.filter((c) => c !== cmd.camp);
      sel.innerHTML = opts.map((c) => `<option value="${c}">${c}</option>`).join("");
      if (!opts.includes(state.deck.secondCamp)) {
        state.deck.secondCamp = opts[0] || "";
        saveDeck();
      }
      sel.value = state.deck.secondCamp;
    }
  }

  function renderValidation() {
    const v = validate();
    const items = v.checks.map((c) => `<div class="v-item ${c.ok ? "ok" : "bad"}"><span class="ico">${c.ok ? "✓" : "!"}</span><span>${esc(c.text)}</span></div>`);
    if (v.cmd && !v.campOk) {
      items.push(`<div class="v-item warn"><span class="ico">·</span><span><button class="link" id="removeIllegal">移除不符合势力的卡牌</button></span></div>`);
    }
    $("#validation").innerHTML = items.join("");
    const rm = $("#removeIllegal");
    if (rm) rm.onclick = removeIllegal;
  }

  function renderStats() {
    const entries = deckEntries();
    const total = deckCount();
    const camps = CAMPS.map((c) => ({ name: c, n: entries.filter((e) => e.card.camp === c).reduce((a, b) => a + b.qty, 0) })).filter((x) => x.n);
    const rests = [0, 1, 2, 3].map((r) => ({ name: `休整${r}`, n: entries.filter((e) => e.card.rest === r).reduce((a, b) => a + b.qty, 0) })).filter((x) => x.n);
    const blocks = [];
    for (const g of [camps, rests]) {
      for (const x of g) {
        blocks.push(`<div class="stat-row"><span>${esc(x.name)}</span><div class="stat-bar"><span style="width:${(x.n / Math.max(1, total)) * 100}%"></span></div><b>${x.n}</b></div>`);
      }
    }
    $("#stats").innerHTML = blocks.length ? blocks.join("") : `<p class="hint">还没有卡牌。</p>`;
  }

  function deckCardTile(c, qty, target, cmd, allowed) {
    const bad = cmd && !allowed.has(c.camp);
    const start = target === "main" && cmd && c.type === 2 && c.name === cmd.name;
    const side = target === "side";
    const qAttr = side ? "data-side-qty" : "data-qty";
    const rAttr = side ? "data-side-remove" : "data-remove";
    return `<article class="deck-card ${bad ? "illegal" : ""}" data-card="${c.id}" tabindex="0">
      <div class="dc-img">
        <img src="${esc(thumb(c.image, 300))}" alt="${esc(c.name)}" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='${esc(c.imageRemote || c.image)}'">
        <span class="badge-camp camp-${esc(c.camp)}">${esc(c.camp)}</span>
        <span class="badge-rest">休整 ${c.rest}</span>
        ${start ? '<span class="dc-start">起始</span>' : ""}
        ${c.isLimitBreak ? '<span class="badge-lb">界限突破</span>' : ""}
      </div>
      <div class="dc-info">
        <h4>${esc(c.name)}</h4>
        <p>${esc(c.title || "—")}${bad ? " · 势力不符" : ""}</p>
        <div class="dc-controls">
          <button ${qAttr}="dec" data-id="${c.id}" aria-label="减少">−</button>
          <b>${qty}</b>
          <button ${qAttr}="inc" data-id="${c.id}" aria-label="增加">＋</button>
          <button class="dc-remove" ${rAttr}="${c.id}" title="移除" aria-label="移除">×</button>
        </div>
      </div>
    </article>`;
  }

  function renderDeckList() {
    const v = validate();
    const cmd = v.cmd;
    const allowed = allowedCamps();
    const list = $("#deckList");
    const entries = v.entries;
    if (!entries.length) {
      list.innerHTML = "";
      $("#deckEmpty").hidden = false;
    } else {
      $("#deckEmpty").hidden = true;
      list.innerHTML = entries.map(({ card: c, qty }) => deckCardTile(c, qty, "main", cmd, allowed)).join("");
    }
    const total = deckCount();
    $("#deckTotal").textContent = total;
    $("#deckBadge").textContent = total;
    const pct = Math.min(100, (total / 40) * 100);
    const bar = $("#deckProgress");
    bar.style.width = pct + "%";
    $(".progress").classList.toggle("full", total >= 40);
  }

  function renderDeckTabs() {
    $("#deckTabs").innerHTML = state.library.decks.map((d) => `<button class="deck-tab ${d.id === state.deck.id ? "active" : ""}" data-deck="${esc(d.id)}" title="${esc(d.name)}">
      <span>${esc(d.name)}</span><em>${deckCountOf(d)}</em>
    </button>`).join("");
  }

  function renderDeckName() {
    $("#deckName").value = state.deck.name;
  }

  function renderSideList() {
    const cmd = commander();
    const allowed = allowedCamps();
    const entries = sideEntries();
    const list = $("#sideList");
    if (!entries.length) {
      list.innerHTML = `<div class="side-empty">后援为空（可选，最多 10 张）</div>`;
    } else {
      list.innerHTML = entries.map(({ card: c, qty }) => deckCardTile(c, qty, "side", cmd, allowed)).join("");
    }
    $("#sideTotal").textContent = sideCount();
  }

  function renderDeck() {
    renderDeckTabs();
    renderDeckName();
    renderCommanderSlot();
    renderMode();
    renderValidation();
    renderStats();
    renderDeckList();
    renderSideList();
  }

  /* ---------------- deck library ---------------- */

  function switchDeck(id) {
    if (!id || id === state.deck.id) return;
    const d = state.library.decks.find((x) => x.id === id);
    if (!d) return;
    saveDeck();
    state.deck = d;
    state.library.activeId = d.id;
    saveDeck();
    renderDeck();
  }

  function newDeck() {
    saveDeck();
    const names = new Set(state.library.decks.map((d) => d.name));
    let n = 1;
    while (names.has("卡组 " + n)) n++;
    const d = makeDeck("卡组 " + n);
    state.library.decks.push(d);
    state.deck = d;
    state.library.activeId = d.id;
    saveDeck();
    renderDeck();
    $("#deckName").focus();
    $("#deckName").select();
    toast("已新建卡组");
  }

  function duplicateDeck() {
    saveDeck();
    const src = state.deck;
    const d = normalizeDeck(
      { ...src, id: null, name: (src.name || "卡组") + " 副本", items: { ...src.items } },
      (src.name || "卡组") + " 副本"
    );
    state.library.decks.push(d);
    state.deck = d;
    state.library.activeId = d.id;
    saveDeck();
    renderDeck();
    toast("已复制卡组");
  }

  function deleteDeck() {
    if (state.library.decks.length <= 1) {
      toast("至少保留一个卡组");
      return;
    }
    if (!confirm(`删除卡组「${state.deck.name}」？此操作不可撤销。`)) return;
    const idx = state.library.decks.findIndex((d) => d.id === state.deck.id);
    state.library.decks.splice(idx, 1);
    const next = state.library.decks[Math.max(0, idx - 1)] || state.library.decks[0];
    state.deck = next;
    state.library.activeId = next.id;
    saveDeck();
    renderDeck();
    toast("已删除卡组");
  }

  /* ---------------- mutations ---------------- */

  function addCard(id, target = "main") {
    const c = byId.get(id);
    if (!c || c.type !== 2) {
      toast("主帅不能加入军营");
      return;
    }
    const isSide = target === "side";
    const bag = isSide ? state.deck.sideboard : state.deck.items;
    const cmd = commander();
    if (!cmd) {
      toast("请先选择主帅");
      openCommander();
      return;
    }
    const allowed = allowedCamps();
    if (!allowed.has(c.camp)) {
      toast(state.deck.mode === "single" ? `单势力只能使用${cmd.camp}势力武将` : `只能使用${cmd.camp}或${state.deck.secondCamp}势力武将`);
      return;
    }
    const qty = bag[id] || 0;
    if (qty >= 3) {
      toast("同名同称号最多 3 张");
      return;
    }
    if (isSide && sideCount() >= 10) {
      toast("后援最多 10 张");
      return;
    }
    if (!isSide && deckCount() >= 40) {
      toast("军营已满 40 张");
      return;
    }
    if (!isSide && state.deck.mode === "dual" && c.camp !== cmd.camp) {
      const off = deckEntries().filter((e) => e.card.camp !== cmd.camp).reduce((a, b) => a + b.qty, 0);
      if (off >= 10) {
        toast("副势力最多 10 张");
        return;
      }
    }
    bag[id] = qty + 1;
    saveDeck();
    renderDeck();
    toast(isSide ? `已加入后援：${c.name} ×${qty + 1}` : `已加入：${c.name} ×${qty + 1}`);
  }

  function changeQty(id, delta, target = "main") {
    const isSide = target === "side";
    const bag = isSide ? state.deck.sideboard : state.deck.items;
    const qty = bag[id] || 0;
    const c = byId.get(id);
    if (!c) return;
    if (delta > 0) {
      if (qty >= 3) return toast("同名同称号最多 3 张");
      if (isSide && sideCount() >= 10) return toast("后援最多 10 张");
      if (!isSide && deckCount() >= 40) return toast("军营已满 40 张");
      bag[id] = qty + 1;
    } else {
      if (qty <= 1) delete bag[id];
      else bag[id] = qty - 1;
    }
    saveDeck();
    renderDeck();
  }

  function removeCard(id, target = "main") {
    delete (target === "side" ? state.deck.sideboard : state.deck.items)[id];
    saveDeck();
    renderDeck();
  }

  function chooseCommander(id) {
    const c = byId.get(id);
    if (!c || c.type !== 1) return;
    state.deck.commanderId = id;
    if (state.deck.mode === "dual") {
      const others = CAMPS.filter((x) => x !== c.camp);
      if (!others.includes(state.deck.secondCamp)) state.deck.secondCamp = others[0] || "";
    } else {
      state.deck.secondCamp = "";
    }
    saveDeck();
    renderDeck();
    closeModal("commanderModal");
    toast(`主帅：${c.name}`);
  }

  function setMode(mode) {
    state.deck.mode = mode === "dual" ? "dual" : "single";
    const cmd = commander();
    if (mode === "dual" && cmd) {
      const others = CAMPS.filter((x) => x !== cmd.camp);
      if (!others.includes(state.deck.secondCamp)) state.deck.secondCamp = others[0] || "";
    } else {
      state.deck.secondCamp = "";
    }
    saveDeck();
    renderDeck();
  }

  function removeIllegal() {
    const cmd = commander();
    if (!cmd) return;
    const allowed = allowedCamps();
    let n = 0;
    for (const id of Object.keys(state.deck.items)) {
      const c = byId.get(Number(id));
      if (!c || !allowed.has(c.camp)) {
        delete state.deck.items[id];
        n++;
      }
    }
    saveDeck();
    renderDeck();
    toast(n ? `已移除 ${n} 张不符合势力的卡牌` : "没有需要移除的卡牌");
  }

  function clearDeck() {
    if (!confirm(`清空「${state.deck.name}」的军营和主帅？`)) return;
    state.deck.commanderId = null;
    state.deck.mode = "single";
    state.deck.secondCamp = "";
    state.deck.items = {};
    state.deck.sideboard = {};
    saveDeck();
    renderDeck();
    toast("已清空");
  }

  /* ---------------- commander modal ---------------- */

  function openCommander() {
    state.commanderQ = "";
    $("#commanderSearch").value = "";
    renderCommanderGrid();
    openModal("commanderModal");
    setTimeout(() => $("#commanderSearch").focus(), 50);
  }

  function renderCommanderGrid() {
    const q = state.commanderQ.toLowerCase();
    const list = CARDS.filter((c) => c.type === 1 && (!q || (c.name + c.camp).toLowerCase().includes(q)));
    $("#commanderGrid").innerHTML = list.map((c) => `<div class="commander-card ${state.deck.commanderId === c.id ? "selected" : ""}" data-cmd="${c.id}">
      <img src="${esc(thumb(c.image, 260))}" alt="${esc(c.name)}" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='${esc(c.imageRemote || c.image)}'">
      <div class="cc-info"><h4>${esc(c.name)}</h4><p>${esc(c.camp)}势力</p></div>
    </div>`).join("");
  }

  /* ---------------- picker modal ---------------- */

  function openPicker(target = "main") {
    state.pickerTarget = target === "side" ? "side" : "main";
    state.picker.q = "";
    $("#pickerSearch").value = "";
    $("#pickerRest").value = "";
    const cmd = commander();
    if (!cmd) {
      toast("请先选择主帅");
      openCommander();
      return;
    }
    $("#pickerModal .modal-head h2").textContent = state.pickerTarget === "side" ? "添加后援" : "添加武将";
    const allowed = allowedCamps();
    state.picker.camp = "";
    $("#pickerCamps").innerHTML = `<button class="chip active" data-pcamp="">全部</button>` +
      [...allowed].map((c) => `<button class="chip" data-pcamp="${c}">${c}</button>`).join("");
    renderPickerGrid();
    openModal("pickerModal");
    setTimeout(() => $("#pickerSearch").focus(), 50);
  }

  function renderPickerGrid() {
    const cmd = commander();
    const allowed = allowedCamps();
    const q = state.picker.q.toLowerCase();
    const list = CARDS.filter((c) => {
      if (c.type !== 2) return false;
      if (!allowed.has(c.camp)) return false;
      if (state.picker.camp && c.camp !== state.picker.camp) return false;
      if (state.picker.rest !== "" && String(c.rest) !== state.picker.rest) return false;
      if (q && !haystack(c).includes(q)) return false;
      return true;
    }).sort((a, b) => (CAMP_ORDER[a.camp] || 9) - (CAMP_ORDER[b.camp] || 9) || a.rest - b.rest || a.name.localeCompare(b.name, "zh-CN"));
    $("#pickerGrid").innerHTML = list.map((c) => cardTile(c)).join("");
    if (!list.length) $("#pickerGrid").innerHTML = `<p class="hint">没有可加入的武将。</p>`;
  }

  /* ---------------- import / export / share ---------------- */

  function serializeDeck(d) {
    return {
      id: d.id,
      name: d.name,
      commander: d.commanderId,
      mode: d.mode,
      secondCamp: d.secondCamp,
      items: d.items,
      sideboard: d.sideboard || {},
    };
  }

  function downloadJson(payload, filename) {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function safeFilename(name) {
    return String(name || "卡组").replace(/[\\/:*?"<>|]/g, "_").slice(0, 40);
  }

  function exportDeck() {
    downloadJson(
      { version: 2, type: "deck", ...serializeDeck(state.deck) },
      safeFilename(state.deck.name) + ".json"
    );
    toast("已导出当前卡组");
  }

  function exportAll() {
    downloadJson(
      {
        version: 2,
        type: "library",
        exportedAt: new Date().toISOString(),
        decks: state.library.decks.map(serializeDeck),
      },
      "承天之弈卡组库.json"
    );
    toast(`已导出 ${state.library.decks.length} 个卡组`);
  }

  function b64encode(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = "";
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin);
  }

  function b64decode(s) {
    const bin = atob(s);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }

  async function shareDeck() {
    const enc = b64encode(JSON.stringify(serializeDeck(state.deck)));
    const url = location.href.split("?")[0].split("#")[0] + "?view=deck&d=" + enc;
    try {
      await navigator.clipboard.writeText(url);
      toast("分享链接已复制");
    } catch (e) {
      prompt("复制下面的链接：", url);
    }
  }

  function importOne(raw, fallbackName) {
    const d = normalizeDeck(
      { ...raw, commanderId: raw.commanderId ?? raw.commander },
      raw.name || fallbackName || "导入卡组"
    );
    if (!d.commanderId && Object.keys(d.items).length === 0) return null;
    if (state.library.decks.some((x) => x.id === d.id)) d.id = uid();
    state.library.decks.push(d);
    return d;
  }

  function importFromText(text) {
    let raw;
    try {
      raw = JSON.parse(text);
    } catch (e) {
      toast("JSON 解析失败");
      return;
    }
    const list = Array.isArray(raw) ? raw : (Array.isArray(raw.decks) ? raw.decks : [raw]);
    const imported = [];
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const d = importOne(item, list.length > 1 ? "导入卡组" : "导入卡组");
      if (d) imported.push(d);
    }
    if (!imported.length) {
      toast("没有识别到卡组数据");
      return;
    }
    state.deck = imported[0];
    state.library.activeId = state.deck.id;
    saveDeck();
    renderDeck();
    closeModal("importModal");
    toast(imported.length > 1 ? `已导入 ${imported.length} 个卡组` : `已导入「${state.deck.name}」`);
  }

  function loadFromURL() {
    const params = new URLSearchParams(location.search);
    const v = params.get("d");
    if (params.get("view") === "deck") state.startView = "deck";
    const card = Number(params.get("card"));
    if (card && byId.has(card)) state.startCard = card;
    if (!v) return;
    try {
      const raw = JSON.parse(b64decode(v));
      const existing = raw.id ? state.library.decks.find((x) => x.id === raw.id) : null;
      if (existing) {
        state.deck = existing;
        state.library.activeId = existing.id;
        saveDeck();
        return;
      }
      const d = importOne({ ...raw, name: raw.name || "分享卡组" }, "分享卡组");
      if (d) {
        state.deck = d;
        state.library.activeId = d.id;
        saveDeck();
      }
    } catch (e) { /* ignore */ }
  }

  /* ---------------- modal helpers ---------------- */

  const MODALS = ["detailModal", "commanderModal", "pickerModal", "importModal"];

  function openModal(id) {
    MODALS.forEach((m) => { const el = document.getElementById(m); if (el) el.hidden = m !== id; });
    document.body.style.overflow = "hidden";
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.hidden = true;
    if (MODALS.every((m) => document.getElementById(m).hidden)) document.body.style.overflow = "";
  }

  function closeAllModals() {
    MODALS.forEach((m) => { document.getElementById(m).hidden = true; });
    document.body.style.overflow = "";
  }

  /* ---------------- toast ---------------- */

  let toastTimer;
  function toast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2200);
  }

  /* ---------------- events ---------------- */

  function bind() {
    $$(".tab").forEach((b) => b.addEventListener("click", () => switchView(b.dataset.view)));

    $("#q").addEventListener("input", (e) => {
      state.q = e.target.value.trim();
      clearTimeout(bind._t);
      bind._t = setTimeout(renderSearch, 120);
    });
    $("#sort").addEventListener("change", (e) => { state.sort = e.target.value; renderSearch(); });

    $$(".filter-group").forEach((g) => {
      g.addEventListener("click", (e) => {
        const chip = e.target.closest(".chip");
        if (!chip) return;
        state.filters[g.dataset.group] = chip.dataset.value;
        renderSearch();
      });
    });
    $("#onlyLb").addEventListener("change", (e) => { state.filters.lb = e.target.checked; renderSearch(); });
    $("#clearFilters").addEventListener("click", () => {
      state.q = "";
      $("#q").value = "";
      state.filters = { camp: "", type: "", rarity: "", series: "", subtype: "", rest: "", lb: false };
      renderSearch();
    });

    $("#cardGrid").addEventListener("click", (e) => {
      const add = e.target.closest("[data-add]");
      if (add) { e.stopPropagation(); addCard(Number(add.dataset.add)); return; }
      const card = e.target.closest(".card");
      if (card) openDetail(Number(card.dataset.id));
    });
    $("#cardGrid").addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        const card = e.target.closest(".card");
        if (card) openDetail(Number(card.dataset.id));
      }
    });

    $("#commanderSlot").addEventListener("click", openCommander);
    $("#changeCommander").addEventListener("click", openCommander);
    $("#commanderSearch").addEventListener("input", (e) => { state.commanderQ = e.target.value.trim(); renderCommanderGrid(); });
    $("#commanderGrid").addEventListener("click", (e) => {
      const el = e.target.closest("[data-cmd]");
      if (el) chooseCommander(Number(el.dataset.cmd));
    });

    $("#modeToggle").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-mode]");
      if (b) setMode(b.dataset.mode);
    });
    $("#secondCamp").addEventListener("change", (e) => { state.deck.secondCamp = e.target.value; saveDeck(); renderDeck(); });

    $("#deckList").addEventListener("click", (e) => {
      const q = e.target.closest("[data-qty]");
      if (q) { changeQty(Number(q.dataset.id), q.dataset.qty === "inc" ? 1 : -1); return; }
      const rm = e.target.closest("[data-remove]");
      if (rm) { removeCard(Number(rm.dataset.remove)); return; }
      const card = e.target.closest(".deck-card");
      if (card) openDetail(Number(card.dataset.card));
    });
    $("#deckList").addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || e.target.closest("button")) return;
      const card = e.target.closest(".deck-card");
      if (card) openDetail(Number(card.dataset.card));
    });
    $("#sideList").addEventListener("click", (e) => {
      const q = e.target.closest("[data-side-qty]");
      if (q) { changeQty(Number(q.dataset.id), q.dataset.sideQty === "inc" ? 1 : -1, "side"); return; }
      const rm = e.target.closest("[data-side-remove]");
      if (rm) { removeCard(Number(rm.dataset.sideRemove), "side"); return; }
      const card = e.target.closest(".deck-card");
      if (card) openDetail(Number(card.dataset.card));
    });
    $("#sideList").addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || e.target.closest("button")) return;
      const card = e.target.closest(".deck-card");
      if (card) openDetail(Number(card.dataset.card));
    });

    $("#addCardsBtn").addEventListener("click", () => openPicker("main"));
    $("#addSideBtn").addEventListener("click", () => openPicker("side"));
    $("#pickerSearch").addEventListener("input", (e) => { state.picker.q = e.target.value.trim(); renderPickerGrid(); });
    $("#pickerRest").addEventListener("change", (e) => { state.picker.rest = e.target.value; renderPickerGrid(); });
    $("#pickerCamps").addEventListener("click", (e) => {
      const chip = e.target.closest("[data-pcamp]");
      if (!chip) return;
      state.picker.camp = chip.dataset.pcamp;
      $$("#pickerCamps .chip").forEach((c) => c.classList.toggle("active", c === chip));
      renderPickerGrid();
    });
    $("#pickerGrid").addEventListener("click", (e) => {
      const add = e.target.closest("[data-add]");
      if (add) { addCard(Number(add.dataset.add), state.pickerTarget); return; }
      const card = e.target.closest(".card");
      if (card) openDetail(Number(card.dataset.id));
    });

    $("#exportBtn").addEventListener("click", exportDeck);
    $("#exportAllBtn").addEventListener("click", exportAll);
    $("#shareBtn").addEventListener("click", shareDeck);
    $("#clearBtn").addEventListener("click", clearDeck);
    $("#newDeckBtn").addEventListener("click", newDeck);
    $("#duplicateBtn").addEventListener("click", duplicateDeck);
    $("#deleteDeckBtn").addEventListener("click", deleteDeck);
    $("#deckTabs").addEventListener("click", (e) => {
      const tab = e.target.closest("[data-deck]");
      if (tab) switchDeck(tab.dataset.deck);
    });
    $("#deckName").addEventListener("input", (e) => {
      state.deck.name = e.target.value.slice(0, 24);
      saveDeck();
      renderDeckTabs();
    });
    $("#deckName").addEventListener("blur", (e) => {
      if (!state.deck.name.trim()) {
        state.deck.name = "未命名卡组";
        e.target.value = state.deck.name;
        saveDeck();
        renderDeckTabs();
      }
    });
    $("#importBtn").addEventListener("click", () => { $("#importText").value = ""; openModal("importModal"); });
    $("#importConfirm").addEventListener("click", () => importFromText($("#importText").value));
    $("#importFileBtn").addEventListener("click", () => $("#importFile").click());
    $("#importFile").addEventListener("change", (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        importFromText(String(r.result || ""));
        e.target.value = "";
      };
      r.readAsText(f);
    });

    document.addEventListener("click", (e) => {
      const close = e.target.closest("[data-close]");
      if (close) {
        const modal = close.closest(".modal");
        if (modal) closeModal(modal.id);
      }
      const add = e.target.closest("[data-detail-add]");
      if (add) { addCard(Number(add.dataset.detailAdd)); closeModal("detailModal"); }
      const setCmd = e.target.closest("[data-detail-cmd]");
      if (setCmd) { chooseCommander(Number(setCmd.dataset.detailCmd)); closeModal("detailModal"); }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeAllModals();
    });
  }

  function switchView(view) {
    state.view = view;
    $$(".tab").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
    $("#view-search").hidden = view !== "search";
    $("#view-deck").hidden = view !== "deck";
    if (view === "deck") renderDeck();
  }

  /* ---------------- boot ---------------- */

  function init() {
    $("#dataNote").textContent = `${DATA.stats.total} 张 · ${DATA.stats.printings} 个版本 · ${DATA.generatedAt}`;
    initLibrary();
    buildFilters();
    bind();
    loadFromURL();
    renderSearch();
    renderDeck();
    switchView(state.startView || "search");
    if (state.startCard) openDetail(state.startCard);
  }

  init();
})();
