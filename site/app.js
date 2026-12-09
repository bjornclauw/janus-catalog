const state = {
  widgets: [],
  categories: [],
  query: "",
  category: "All"
};

const grid = document.querySelector("#grid");
const count = document.querySelector("#count");
const empty = document.querySelector("#empty");
const error = document.querySelector("#error");
const search = document.querySelector("#search");
const categories = document.querySelector("#categories");
const dialog = document.querySelector("#detail");
const detailBody = document.querySelector("#detail-body");
const close = document.querySelector("#close");

const text = (tag, value, className) => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = value;
  return element;
};

const capabilityList = capabilities => {
  const parts = [];
  if (capabilities.network?.length) parts.push(`${capabilities.network.length} network host${capabilities.network.length === 1 ? "" : "s"}`);
  if (capabilities.vaultRead) parts.push("reads the vault");
  if (capabilities.vaultWrite) parts.push("writes the vault");
  if (capabilities.vaultDelete) parts.push("deletes vault files");
  if (capabilities.vaultMove) parts.push("moves vault files");
  if (capabilities.frontmatterWrite) parts.push("writes frontmatter");
  if (capabilities.blockConfig) parts.push("writes block config");
  if (capabilities.navigation) parts.push("opens notes");
  if (capabilities.filesystem) parts.push("filesystem");
  if (capabilities.shell) parts.push("runs shell commands");
  if (capabilities.hostAccess) parts.push("direct host access");
  if (capabilities.storage) parts.push("browser storage");
  if (capabilities.geolocation) parts.push("geolocation");
  if (capabilities.clipboard) parts.push("clipboard");
  if (capabilities.media) parts.push("camera or microphone");
  if (capabilities.devices) parts.push("Bluetooth/USB/serial");
  if (capabilities.externalNavigation) parts.push("opens external pages");
  if (capabilities.downloads) parts.push("downloads files");
  if (capabilities.peerToPeer) parts.push("peer-to-peer connections");
  if (capabilities.credentials) parts.push("credential APIs");
  if (capabilities.workers) parts.push("background workers");
  if (capabilities.notifications) parts.push("system notifications");
  return parts;
};

const capabilityText = capabilities => {
  const parts = capabilityList(capabilities);
  return parts.length ? parts.join(" · ") : "No special access";
};

const auditVerdict = widget => {
  const audit = widget.audit;
  if (!audit) return { tone: "warn", label: "Not audited" };
  if (!audit.reviewMatchesCode) return { tone: "bad", label: "Changed since review" };
  const acknowledged = widget.review?.highSignals ?? 0;
  if (audit.high > acknowledged) return { tone: "bad", label: `${audit.high} high-risk signal${audit.high === 1 ? "" : "s"}` };
  if (audit.warn > 0) return { tone: "warn", label: `${audit.warn} warning${audit.warn === 1 ? "" : "s"}` };
  return { tone: "ok", label: "No warnings" };
};

const AUDIT_HELP = {
  high: "Patterns that can hurt: needs a reviewer's explicit sign-off.",
  warn: "Worth a look before you install.",
  info: "Context, not a problem by itself."
};

const auditPanel = widget => {
  const audit = widget.audit;
  const panel = document.createElement("section");
  panel.className = "audit";
  panel.append(text("h3", "Automated audit"));
  if (!audit) {
    panel.append(text("p", "No audit data for this widget.", "muted"));
    return panel;
  }
  const verdict = auditVerdict(widget);
  const head = document.createElement("p");
  head.append(text("span", verdict.label, `pill ${verdict.tone}`));
  head.append(document.createTextNode(` ${audit.files} file${audit.files === 1 ? "" : "s"}, ${(audit.bytes / 1024).toFixed(1)} KB scanned.`));
  panel.append(head);

  const checks = document.createElement("ul");
  checks.className = "checks";
  const check = (ok, label) => checks.append(text("li", `${ok ? "✓" : "✗"} ${label}`, ok ? "ok" : "bad"));
  check(audit.reviewMatchesCode, audit.reviewMatchesCode ? "The reviewed code is the code listed here (hash match)." : "The files changed after the review.");
  check(audit.high === 0 || (widget.review?.highSignals ?? 0) >= audit.high, audit.high ? "High-risk signals were acknowledged by the reviewer." : "No high-risk signals.");
  const hosts = widget.capabilities?.network ?? [];
  if (hosts.length) checks.append(text("li", `ℹ Talks to ${hosts.length} host${hosts.length === 1 ? "" : "s"}: ${hosts.join(", ")}.`, "note"));
  else check(true, "Makes no network requests.");
  panel.append(checks);

  if (audit.findings.length) {
    const details = document.createElement("details");
    details.className = "findings";
    if (audit.high || audit.warn) details.open = true;
    details.append(text("summary", `${audit.findings.length} finding${audit.findings.length === 1 ? "" : "s"} (${audit.high} high, ${audit.warn} warnings, ${audit.info} info)`));
    for (const level of ["high", "warn", "info"]) {
      const items = audit.findings.filter(item => item.level === level);
      if (!items.length) continue;
      details.append(text("p", AUDIT_HELP[level], "muted small"));
      const list = document.createElement("ul");
      for (const item of items) {
        const row = document.createElement("li");
        row.append(text("span", level, `level ${level}`));
        const place = `${item.file}${item.line ? `:${item.line}` : ""}`;
        const link = text("a", place, "file-link");
        link.href = `${REPO_URL}/blob/main/widgets/${widget.id}/${item.file}${item.line ? `#L${item.line}` : ""}`;
        link.target = "_blank";
        link.rel = "noreferrer";
        row.append(link, document.createTextNode(` ${item.message}`));
        list.append(row);
      }
      details.append(list);
    }
    panel.append(details);
  }
  panel.append(text("p", "The scanner reads the source for risky patterns and the access it needs. It finds signals, not proof. A maintainer also reads every version.", "muted small"));
  return panel;
};

const isOpenUi = widget => (widget.files ?? []).some(file => (file.path || file).endsWith("index.openui"));
const kindLabel = widget => (isOpenUi(widget) ? "OpenUI" : "HTML");

const REPO_URL = "https://github.com/bjornclauw/janus-catalog";

const shotPicture = (widget, className) => {
  const shots = widget.screenshots;
  if (!shots?.light && !shots?.dark) return null;
  const picture = document.createElement("picture");
  if (shots.dark) {
    const source = document.createElement("source");
    source.media = "(prefers-color-scheme: dark)";
    source.srcset = shots.dark;
    picture.append(source);
  }
  const image = document.createElement("img");
  image.className = className;
  image.loading = "lazy";
  image.decoding = "async";
  image.addEventListener("load", () => {
    // Very wide shots (a section header) should not be zoomed by cover.
    if (image.naturalWidth > image.naturalHeight * 3) image.classList.add("is-wide");
  });
  image.src = shots.light || shots.dark;
  image.alt = "";
  picture.append(image);
  return picture;
};

const shotViewer = widget => {
  const shots = widget.screenshots;
  const themes = ["light", "dark"].filter(theme => shots?.[theme]);
  if (!themes.length) return null;
  const viewer = document.createElement("div");
  viewer.className = "shot-viewer";
  const image = document.createElement("img");
  image.className = "detail-shot";
  image.decoding = "async";
  const start = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  let index = Math.max(0, themes.indexOf(start));

  const show = step => {
    index = (index + step + themes.length) % themes.length;
    image.src = shots[themes[index]];
    image.alt = `${widget.title || widget.id} ${themes[index]} screenshot`;
    for (const [button, direction] of [[previous, -1], [next, 1]]) {
      const target = themes[(index + direction + themes.length) % themes.length];
      button.title = `Show ${target} screenshot`;
      button.setAttribute("aria-label", `Show ${target} screenshot`);
    }
  };

  const chevron = direction => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "18");
    svg.setAttribute("height", "18");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", direction < 0 ? "M15 18l-6-6 6-6" : "M9 6l6 6-6 6");
    svg.append(path);
    return svg;
  };

  const previous = text("button", "", "shot-nav prev");
  previous.type = "button";
  previous.append(chevron(-1));
  previous.addEventListener("click", () => show(-1));
  const next = text("button", "", "shot-nav next");
  next.type = "button";
  next.append(chevron(1));
  next.addEventListener("click", () => show(1));

  image.src = shots[themes[index]];
  image.alt = `${widget.title || widget.id} ${themes[index]} screenshot`;
  viewer.append(image);
  if (themes.length > 1) {
    viewer.classList.add("has-nav");
    viewer.append(previous, next);
    show(0);
  }
  return viewer;
};

const safeUrl = value => {
  if (/^https?:\/\//i.test(value)) return value;
  if (/^\.{0,2}\//.test(value) || value.startsWith("#")) return value;
  return null;
};

const inlineMarkdown = value => {
  const fragment = document.createDocumentFragment();
  const pattern = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\[[^\]]+\]\([^)]+\))/g;
  let last = 0;
  for (const match of value.matchAll(pattern)) {
    if (match.index > last) fragment.append(document.createTextNode(value.slice(last, match.index)));
    const token = match[0];
    if (token.startsWith("`")) {
      fragment.append(text("code", token.slice(1, -1)));
    } else if (token.startsWith("**")) {
      fragment.append(text("strong", token.slice(2, -2)));
    } else {
      const [, label, url] = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      const href = safeUrl(url);
      if (href) {
        const link = text("a", label);
        link.href = href;
        if (/^https?:/i.test(href)) {
          link.target = "_blank";
          link.rel = "noreferrer";
        }
        fragment.append(link);
      } else {
        fragment.append(document.createTextNode(label));
      }
    }
    last = match.index + token.length;
  }
  if (last < value.length) fragment.append(document.createTextNode(value.slice(last)));
  return fragment;
};

const renderMarkdown = source => {
  const root = document.createElement("div");
  root.className = "readme";
  const lines = String(source).replace(/\r\n/g, "\n").split("\n");
  let index = 0;
  let list = null;
  let ordered = false;
  const flush = () => {
    if (list) {
      root.append(list);
      list = null;
    }
  };

  while (index < lines.length) {
    const line = lines[index];
    const fence = line.match(/^(`{3,}|~{3,})/);
    if (fence) {
      flush();
      const marker = fence[1][0];
      const size = fence[1].length;
      const body = [];
      index++;
      while (index < lines.length) {
        const close = lines[index].match(/^(`{3,}|~{3,})\s*$/);
        if (close && close[1][0] === marker && close[1].length >= size) break;
        body.push(lines[index]);
        index++;
      }
      index++;
      const pre = document.createElement("pre");
      pre.append(text("code", body.join("\n")));
      root.append(pre);
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      flush();
      const level = Math.min(heading[1].length + 2, 6);
      const element = document.createElement(`h${level}`);
      element.append(inlineMarkdown(heading[2]));
      root.append(element);
      index++;
      continue;
    }

    const item = line.match(/^\s*(?:[-*+]|\d+\.)\s+(.*)$/);
    if (item) {
      const isOrdered = /^\s*\d+\./.test(line);
      if (!list || ordered !== isOrdered) {
        flush();
        list = document.createElement(isOrdered ? "ol" : "ul");
        ordered = isOrdered;
      }
      const entry = document.createElement("li");
      entry.append(inlineMarkdown(item[1]));
      list.append(entry);
      index++;
      continue;
    }

    if (/^>\s?/.test(line)) {
      flush();
      const quote = document.createElement("blockquote");
      quote.append(inlineMarkdown(line.replace(/^>\s?/, "")));
      root.append(quote);
      index++;
      continue;
    }

    if (/^\s*(?:---+|\*\*\*+)\s*$/.test(line)) {
      flush();
      root.append(document.createElement("hr"));
      index++;
      continue;
    }

    if (!line.trim()) {
      flush();
      index++;
      continue;
    }

    flush();
    const paragraph = [];
    while (index < lines.length && lines[index].trim()
      && !/^#{1,6}\s+/.test(lines[index])
      && !/^(`{3,}|~{3,})/.test(lines[index])
      && !/^\s*(?:[-*+]|\d+\.)\s+/.test(lines[index])
      && !/^>\s?/.test(lines[index])) {
      paragraph.push(lines[index].trim());
      index++;
    }
    const block = document.createElement("p");
    block.append(inlineMarkdown(paragraph.join(" ")));
    root.append(block);
  }

  flush();
  return root;
};

const matches = widget => {
  const query = state.query.toLowerCase();
  const inCategory = state.category === "All" || widget.category === state.category;
  if (!inCategory) return false;
  if (!query) return true;
  return [widget.title, widget.id, widget.description, widget.author?.name, widget.category, kindLabel(widget), ...(widget.tags ?? [])]
    .join(" ")
    .toLowerCase()
    .includes(query);
};

const renderCategories = () => {
  categories.replaceChildren();
  const used = new Set(state.widgets.map(widget => widget.category).filter(Boolean));
  const ordered = state.categories.filter(name => used.has(name));
  const rest = [...used].filter(name => !state.categories.includes(name));
  const values = ["All", ...ordered, ...rest];
  for (const value of values) {
    const total = value === "All" ? state.widgets.length : state.widgets.filter(widget => widget.category === value).length;
    const button = text("button", `${value} ${total}`, `chip${value === state.category ? " is-active" : ""}`);
    button.setAttribute("aria-pressed", String(value === state.category));
    button.type = "button";
    button.addEventListener("click", () => {
      state.category = value;
      renderCategories();
      render();
    });
    categories.append(button);
  }
};

const flash = (button, label, original) => {
  button.textContent = label;
  setTimeout(() => { button.textContent = original; }, 1600);
};

const installPanel = widget => {
  const panel = document.createElement("section");
  panel.className = "install";
  panel.append(text("h3", "Install"));

  const steps = document.createElement("ol");
  steps.className = "install-steps";

  const one = document.createElement("li");
  one.append(text("span", "Copy the widget"));
  const copyWidget = text("button", "Copy for Janus", "button");
  copyWidget.type = "button";
  copyWidget.addEventListener("click", async () => {
    try {
      const response = await fetch(`./widgets/${widget.id}.janus.json`, { cache: "no-cache" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await copyText(await response.text());
      flash(copyWidget, "Copied", "Copy for Janus");
    } catch {
      flash(copyWidget, "Copy failed, use the zip below", "Copy for Janus");
    }
  });
  one.append(copyWidget);

  const two = document.createElement("li");
  const command = text("code", "Janus: install widget");
  two.append(text("span", "In Obsidian open the command palette (Ctrl/Cmd+P), run "), command, text("span", ", paste, and press Install."));

  const three = document.createElement("li");
  three.append(text("span", "Paste this block into a note:"));
  const block = `\`\`\`janus\n${widget.block?.example || widget.id}\n\`\`\``;
  const pre = text("pre", block, "code");
  const copyBlock = text("button", "Copy block", "button secondary");
  copyBlock.type = "button";
  copyBlock.addEventListener("click", async () => {
    await copyText(block);
    flash(copyBlock, "Copied", "Copy block");
  });
  three.append(pre, copyBlock);

  steps.append(one, two, three);
  panel.append(steps);

  const needs = ["Needs Enable JavaScript in Settings → Janus."];
  if (isOpenUi(widget)) needs.push("Also needs an OpenUI component pack (see the Janus README).");
  panel.append(text("p", needs.join(" "), "muted small"));
  return panel;
};

const openDetail = widget => {
  detailBody.replaceChildren();
  const head = document.createElement("div");
  head.className = "detail-head";
  const icon = text("span", (widget.title || "?").slice(0, 1).toUpperCase(), "card-icon");
  const heading = document.createElement("div");
  heading.append(text("h2", widget.title));
  heading.append(text("p", widget.description, "muted"));
  head.append(icon, heading);
  detailBody.append(head);

  const viewer = shotViewer(widget);
  if (viewer) detailBody.append(viewer);

  const install = installPanel(widget);
  detailBody.append(install);

  const access = document.createElement("section");
  access.className = "access";
  access.append(text("h3", "Access this widget needs"));
  const accessEntries = capabilityList(widget.capabilities || {});
  if (accessEntries.length) {
    const items = document.createElement("ul");
    items.className = "access-list";
    for (const entry of accessEntries) items.append(text("li", entry));
    access.append(items);
  } else {
    access.append(text("p", "No special access detected in the source.", "muted"));
  }
  access.append(text("p", "Found by scanning the source. Read the code if you are unsure.", "muted small"));
  if (widget.declaredCapabilities?.length) {
    access.append(text("p", `Declared by the author, not detected: ${widget.declaredCapabilities.join(", ")}.`, "muted small"));
  }
  detailBody.append(access);
  detailBody.append(auditPanel(widget));

  const facts = document.createElement("dl");
  facts.className = "facts";
  const add = (label, value) => {
    facts.append(text("dt", label), text("dd", value));
  };
  add("Type", isOpenUi(widget) ? "OpenUI program" : "HTML, CSS and JavaScript");
  add("Author", widget.author?.name || "Unknown");
  add("Version", widget.version);
  add("License", widget.license);
  add("Category", widget.category);
  add("Review", widget.review?.status === "reviewed"
    ? `Reviewed ${widget.review.reviewedAt || ""} by ${widget.review.reviewer || "a maintainer"}`
    : "Not reviewed for this version");
  detailBody.append(facts);

  if (widget.tags?.length) {
    const tags = document.createElement("div");
    tags.className = "tags";
    for (const tag of widget.tags) tags.append(text("span", tag, "tag"));
    detailBody.append(tags);
  }

  const more = document.createElement("div");
  more.className = "actions";
  const download = text("a", "Download .zip", "button secondary");
  download.href = `./widgets/${widget.id}.zip`;
  download.download = `${widget.id}.zip`;
  const folder = text("a", "View source on GitHub", "button secondary");
  folder.href = `${REPO_URL}/tree/main/widgets/${widget.id}`;
  folder.target = "_blank";
  folder.rel = "noreferrer";
  more.append(download, folder);
  detailBody.append(more);
  detailBody.append(text("p", "The zip is for manual installs: extract it into your Janus folder under widgets/.", "muted small"));

  detailBody.append(text("h3", "README"));
  const readmeBox = text("div", "Loading README…", "readme muted");
  detailBody.append(readmeBox);
  if (widget.readme) {
    fetch(`./${widget.readme}`, { cache: "no-cache" })
      .then(response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.text();
      })
      .then(markdown => readmeBox.replaceWith(renderMarkdown(markdown)))
      .catch(() => readmeBox.replaceWith(text("p", "README could not be loaded. Open the widget folder on GitHub instead.", "muted")));
  } else {
    readmeBox.textContent = "No README.";
  }

  const files = document.createElement("div");
  files.className = "files";
  files.append(text("h3", "Files"));
  const list = document.createElement("ul");
  for (const file of widget.files ?? []) {
    const item = document.createElement("li");
    const link = text("a", file.path, "file-link");
    link.href = `./${file.path}`;
    item.append(link, text("span", ` ${file.sha256.slice(0, 12)}…`, "muted"));
    list.append(item);
  }
  files.append(list);
  detailBody.append(files);

  history.replaceState(null, "", `#${widget.id}`);
  dialog.showModal();
};

const card = widget => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "card";
  button.addEventListener("click", () => openDetail(widget));

  const picture = shotPicture(widget, "card-shot");
  if (picture) button.append(picture);

  const top = document.createElement("div");
  top.className = "card-top";
  top.append(text("span", (widget.title || "?").slice(0, 1).toUpperCase(), "card-icon"));
  const badges = document.createElement("span");
  badges.className = "badges";
  const verdict = auditVerdict(widget);
  badges.append(text("span", verdict.label, `badge audit-${verdict.tone}`));
  badges.append(text("span", kindLabel(widget), "badge"));
  badges.append(text("span", widget.official ? "Official" : "Community", `badge${widget.official ? " is-official" : ""}`));
  top.append(badges);
  button.append(top);
  button.append(text("h2", widget.title));
  button.append(text("p", widget.description, "muted"));
  button.append(text("p", `Access: ${capabilityText(widget.capabilities || {})}`, "capabilities"));
  button.append(text("p", `${widget.author?.name || "Unknown"} · v${widget.version} · ${widget.license}`, "meta"));
  button.append(text("span", "View and install →", "card-cta"));
  return button;
};

const render = () => {
  const visible = state.widgets.filter(matches);
  grid.replaceChildren(...visible.map(card));
  count.textContent = `${visible.length} of ${state.widgets.length} widget${state.widgets.length === 1 ? "" : "s"}`;
  empty.hidden = visible.length > 0;
};

const copyText = async value => {
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    const area = document.createElement("textarea");
    area.value = value;
    document.body.append(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
};

search.addEventListener("input", () => {
  state.query = search.value.trim();
  render();
});
document.querySelector("#clear").addEventListener("click", () => {
  state.query = "";
  state.category = "All";
  search.value = "";
  renderCategories();
  render();
});
close.addEventListener("click", () => dialog.close());
dialog.addEventListener("close", () => {
  if (location.hash) history.replaceState(null, "", location.pathname + location.search);
});
dialog.addEventListener("click", event => {
  if (event.target === dialog) dialog.close();
});

try {
  const response = await fetch("./catalog.json", { cache: "no-cache" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const catalog = await response.json();
  state.widgets = catalog.widgets ?? [];
  state.categories = (catalog.categories ?? []).map(category => category.name);
  renderCategories();
  render();
  const linked = state.widgets.find(widget => widget.id === decodeURIComponent(location.hash.slice(1)));
  if (linked) openDetail(linked);
} catch (cause) {
  error.hidden = false;
  error.textContent = `Could not load catalog.json: ${cause.message}`;
}
