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
  if (capabilities.filesystem) parts.push("filesystem");
  return parts.length ? parts.join(" · ") : "no declared access";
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

  if (widget.screenshots?.light || widget.screenshots?.dark) {
    const picture = document.createElement("picture");
    if (widget.screenshots.dark) {
      const source = document.createElement("source");
      source.media = "(prefers-color-scheme: dark)";
      source.srcset = widget.screenshots.dark;
      picture.append(source);
    }
    const shot = document.createElement("img");
    shot.className = "detail-shot";
    shot.src = widget.screenshots.light || widget.screenshots.dark;
    shot.alt = `${widget.title || widget.id} screenshot`;
    shot.loading = "lazy";
    picture.append(shot);
    detailBody.append(picture);
  }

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
    add("Added by reviewer", widget.declaredCapabilities.join(", "));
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

  const warning = text("p", "This widget is code. It can read and write your vault or use the network according to its source. Review it first.", "warning-inline");
  detailBody.append(warning);

  detailBody.append(text("h3", "Block"));
  const block = text("pre", widget.block?.example || widget.id, "code");
  detailBody.append(block);

  detailBody.append(text("h3", "Install"));
  const install = text("pre", `Copy ${widget.installPath}/ to <vault>/<your Janus folder>/widgets/${widget.id}/`, "code");
  detailBody.append(install);
  const copy = text("button", "Copy install path", "button");
  copy.type = "button";
  copy.addEventListener("click", async () => {
    await copyText(install.textContent);
    copy.textContent = "Copied";
    setTimeout(() => { copy.textContent = "Copy install path"; }, 1200);
  });
  detailBody.append(copy);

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

  if (widget.readme) {
    const readme = text("a", "Open README", "button secondary");
    readme.href = `./${widget.readme}`;
    detailBody.append(readme);
  }

  dialog.showModal();
};

const card = widget => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "card";
  button.addEventListener("click", () => openDetail(widget));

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
