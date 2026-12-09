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

const capabilityText = capabilities => {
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
  return parts.length ? parts.join(" · ") : "none detected";
};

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
  return [widget.title, widget.description, widget.author?.name, widget.category, ...(widget.tags ?? [])]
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
    const button = text("button", value, `chip${value === state.category ? " is-active" : ""}`);
    button.type = "button";
    button.addEventListener("click", () => {
      state.category = value;
      renderCategories();
      render();
    });
    categories.append(button);
  }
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

  const facts = document.createElement("dl");
  facts.className = "facts";
  const add = (label, value) => {
    facts.append(text("dt", label), text("dd", value));
  };
  add("Author", widget.author?.name || "Unknown");
  add("Version", widget.version);
  add("License", widget.license);
  add("Janus API", widget.janusApi);
  add("Category", widget.category);
  add("Access detected in source", capabilityText(widget.capabilities || {}));
  if (widget.declaredCapabilities?.length) {
    add("Declared, not detected", widget.declaredCapabilities.join(", "));
  }
  add("Review", widget.review?.status === "reviewed"
    ? `reviewed ${widget.review.reviewedAt || ""} by ${widget.review.reviewer || "a maintainer"}`
    : "not reviewed for this version");
  detailBody.append(facts);

  if (widget.tags?.length) {
    const tags = document.createElement("div");
    tags.className = "tags";
    for (const tag of widget.tags) tags.append(text("span", tag, "tag"));
    detailBody.append(tags);
  }

  const warning = text("p", "This widget is code: check the access list above and read the source before installing.", "warning-inline");
  detailBody.append(warning);

  const actions = document.createElement("div");
  actions.className = "actions";
  const download = text("a", "Download .zip", "button secondary");
  download.href = `./widgets/${widget.id}.zip`;
  download.download = `${widget.id}.zip`;
  actions.append(download);
  const install = text("button", "Copy for Janus", "button");
  install.type = "button";
  install.addEventListener("click", async () => {
    try {
      const response = await fetch(`./widgets/${widget.id}.janus.json`, { cache: "no-cache" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await copyText(await response.text());
      install.textContent = "Copied";
    } catch {
      install.textContent = "Copy failed";
    }
    setTimeout(() => { install.textContent = "Copy for Janus"; }, 1500);
  });
  actions.prepend(install);
  const copy = text("button", "Copy block", "button secondary");
  copy.type = "button";
  const blockText = `\`\`\`janus\n${widget.block?.example || widget.id}\n\`\`\``;
  copy.addEventListener("click", async () => {
    await copyText(blockText);
    copy.textContent = "Copied";
    setTimeout(() => { copy.textContent = "Copy block"; }, 1200);
  });
  actions.append(copy);
  const folder = text("a", "View folder on GitHub", "button secondary");
  folder.href = `${REPO_URL}/tree/main/widgets/${widget.id}`;
  folder.target = "_blank";
  folder.rel = "noreferrer";
  actions.append(folder);
  detailBody.append(actions);
  detailBody.append(text("p", "In Obsidian run \"Janus: install widget\" and paste what Copy for Janus gave you, then paste the block into a note. Or extract the zip into <vault>/<your Janus folder>/widgets/.", "muted"));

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
  top.append(text("span", widget.official ? "Official" : "Community", `badge${widget.official ? " is-official" : ""}`));
  button.append(top);
  button.append(text("h2", widget.title));
  button.append(text("p", widget.description, "muted"));
  button.append(text("p", `${widget.author?.name || "Unknown"} · v${widget.version} · ${widget.license}`, "meta"));
  button.append(text("p", capabilityText(widget.capabilities || {}), "capabilities"));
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
close.addEventListener("click", () => dialog.close());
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
} catch (cause) {
  error.hidden = false;
  error.textContent = `Could not load catalog.json: ${cause.message}`;
}
