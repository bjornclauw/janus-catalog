(() => {
  "use strict";

  /* ------------------------------------------------------------- settings */

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const hasValue = value => value !== undefined && value !== null && String(value).trim() !== "";
  const readNumber = (value, fallback) => {
    if (!hasValue(value)) return fallback;
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  };

  const config = janus.context.config || {};
  const properties = janus.frontmatter.get();
  const configuredPrefix = String(config["property-prefix"] || "janus_weather");
  const PROPERTY_PREFIX = /^[a-zA-Z0-9_-]{1,48}$/.test(configuredPrefix)
    ? configuredPrefix
    : "janus_weather";
  const property = name => properties[`${PROPERTY_PREFIX}_${name}`];
  const LEGACY_LOCATION_FILE = String(config["location-file"] || "Janus/data/weather-location.json");
  const hasConfigLocation =
    hasValue(config.latitude) &&
    hasValue(config.longitude) &&
    Number.isFinite(Number(config.latitude)) &&
    Number.isFinite(Number(config.longitude));

  const DEFAULT_LAT = 51.05;
  const DEFAULT_LON = 3.72;
  const DEFAULT_CITY = "Ghent";
  const REFRESH_MIN = clamp(Math.round(readNumber(config.refreshMinutes, 15)), 5, 180);
  const TTL_MS = REFRESH_MIN * 60 * 1000;
  const DAYS = clamp(Math.round(readNumber(config.days, 7)), 1, 7);
  const HOURS = clamp(Math.round(readNumber(config.hours, 24)), 6, 48);
  const CACHE_VERSION = 4;
  const METRIC_NAMES = ["temp", "rain", "wind"];
  const useImperial = /^(imperial|us|f|fahrenheit)$/i.test(String(config.units || ""));
  const storedLatitude = property("latitude");
  const storedLongitude = property("longitude");
  const hasStoredLocation =
    hasValue(storedLatitude) &&
    hasValue(storedLongitude) &&
    Number.isFinite(Number(storedLatitude)) &&
    Number.isFinite(Number(storedLongitude));

  const state = {
    lat: hasStoredLocation ? Number(storedLatitude) : hasConfigLocation ? Number(config.latitude) : DEFAULT_LAT,
    lon: hasStoredLocation ? Number(storedLongitude) : hasConfigLocation ? Number(config.longitude) : DEFAULT_LON,
    place: hasStoredLocation
      ? String(property("city") || "Selected location")
      : hasConfigLocation ? String(config.city || "Selected location") : String(config.city || DEFAULT_CITY),
    imperial: useImperial,
    metric: "temp",
    data: null,
    fetchedAt: 0,
    fromCache: false,
    busy: false,
    error: ""
  };
  let unloaded = false;

  /* --------------------------------------------------------------- helpers */

  const $ = id => root.querySelector("#" + id);
  const NS = "http://www.w3.org/2000/svg";
  const app = $("app");

  const asPromise = value => (value && typeof value.then === "function" ? value : Promise.resolve(value));

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function svgNode(tag, attrs) {
    const node = document.createElementNS(NS, tag);
    if (attrs) for (const name in attrs) node.setAttribute(name, String(attrs[name]));
    return node;
  }

  function parseColor(value) {
    if (!value) return null;
    const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (hex) {
      const digits = hex[1].length === 3 ? hex[1].split("").map(c => c + c).join("") : hex[1];
      return [parseInt(digits.slice(0, 2), 16), parseInt(digits.slice(2, 4), 16), parseInt(digits.slice(4, 6), 16)];
    }
    const parts = value.match(/rgba?\(([^)]+)\)/i);
    if (parts) {
      const nums = parts[1].split(/[,\s/]+/).map(Number).filter(Number.isFinite);
      if (nums.length >= 3) return [nums[0], nums[1], nums[2]];
    }
    return null;
  }

  function syncTheme() {
    try {
      const host = root.host || document.body;
      const rgb = parseColor(getComputedStyle(host).getPropertyValue("--background-primary").trim());
      if (!rgb) return;
      const luminance = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
      app.dataset.theme = luminance > 0.5 ? "light" : "dark";
    } catch (error) {
      /* keep the previous value */
    }
  }

  const unitLabel = () => (state.imperial ? "°F" : "°C");
  const windUnitLabel = () => (state.imperial ? "mph" : "km/h");
  const toTemp = celsius => (state.imperial ? celsius * 9 / 5 + 32 : celsius);
  const toWind = speed => (state.imperial ? speed * 0.621371 : speed);

  const clock = stamp => (typeof stamp === "string" && stamp.length >= 16 ? stamp.slice(11, 16) : "—");

  function agoText(minutes) {
    if (minutes < 1) return "just now";
    if (minutes === 1) return "1 min ago";
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.round(minutes / 60);
    return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  }

  function dayName(iso, index) {
    if (index === 0) return "Today";
    const date = new Date(`${iso}T12:00:00`);
    return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString(undefined, { weekday: "short" });
  }

  /* ----------------------------------------------------------------- icons */

  let moonSequence = 0;

  let iconPackResolved = false;
  let iconPack = null;

  function getIconPack() {
    if (iconPackResolved) return iconPack;
    iconPackResolved = true;
    try {
      iconPack = window.JanusWeatherIcons || null;
    } catch (error) {
      iconPack = null;
    }
    if (!iconPack) {
      try {
        iconPack = globalThis.JanusWeatherIcons || null;
      } catch (error) {
        iconPack = null;
      }
    }
    if (!iconPack) console.warn("Janus weather: the local icon pack did not load, using the built-in icon set.");
    return iconPack;
  }

  function fromMarkup(markup) {
    // The markup is a literal from the vendored pack — no user data, no interpolation.
    const holder = document.createElement("span");
    holder.className = "wx-svg";
    holder.innerHTML = markup;
    const svg = holder.querySelector("svg");
    if (!svg) return null;
    svg.removeAttribute("width");
    svg.removeAttribute("height");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    return holder;
  }

  function iconFromPack(key, isDay) {
    const pack = getIconPack();
    if (!pack || typeof pack.svg !== "function") return null;
    try {
      const variant = app.dataset.theme === "light" ? "line" : "fill";
      const markup = pack.svg(key, isDay, variant);
      return markup ? fromMarkup(markup) : null;
    } catch (error) {
      console.warn("Janus weather: icon pack failed, using the built-in set.", error);
      return null;
    }
  }

  const MOTION = {
    clear: "drift",
    "mostly-clear": "drift",
    partly: "drift",
    cloudy: "drift",
    fog: "drift",
    drizzle: "fall",
    rain: "fall",
    showers: "fall",
    snow: "float",
    thunder: "flash"
  };

  function motionWrap(node, key, isDay) {
    let name = MOTION[key] || "drift";
    if (key === "clear") name = isDay ? "spin" : "float";
    const wrap = document.createElement("span");
    wrap.className = `wx-motion wx-m-${name}`;
    wrap.dataset.cond = key;
    wrap.append(node);
    return wrap;
  }

  function iconFor(key, isDay) {
    return motionWrap(iconFromPack(key, isDay) || iconFallback(key, isDay), key, isDay);
  }

  // Built-in duotone fallback, used when the local asset pack is unavailable.
  function iconFallback(key, isDay) {
    const node = svgNode("svg", { viewBox: "0 0 64 64", "aria-hidden": "true", focusable: "false", class: "wx-icon" });

    const disc = (cx, cy, r, opacity) =>
      svgNode("circle", { cx, cy, r, fill: "currentColor", "fill-opacity": opacity });
    const stroke = (d, width = 3.2, opacity = 0.85) =>
      svgNode("path", {
        d,
        fill: "none",
        stroke: "currentColor",
        "stroke-opacity": opacity,
        "stroke-width": width,
        "stroke-linecap": "round"
      });
    const blob = (cx, cy, r) => svgNode("circle", { cx, cy, r, fill: "currentColor" });

    const cloud = (opacity = 1, transform) => {
      const group = svgNode("g", { class: "ic-cloud", fill: "currentColor", "fill-opacity": opacity });
      if (transform) group.setAttribute("transform", transform);
      group.append(blob(24, 37, 10), blob(37, 31, 13), svgNode("rect", { x: 14, y: 37, width: 36, height: 14, rx: 7 }));
      return group;
    };

    const sun = (cx = 32, cy = 32, r = 13) => {
      const group = svgNode("g", { class: "ic-sun" });
      group.append(disc(cx, cy, r + 7, 0.14), disc(cx, cy, r, 1));
      for (let step = 0; step < 8; step++) {
        const angle = (Math.PI / 4) * step;
        const x1 = cx + Math.cos(angle) * (r + 1.5);
        const y1 = cy + Math.sin(angle) * (r + 1.5);
        const x2 = cx + Math.cos(angle) * (r + 6.5);
        const y2 = cy + Math.sin(angle) * (r + 6.5);
        group.append(
          svgNode("path", {
            d: `M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`,
            fill: "none",
            stroke: "currentColor",
            "stroke-opacity": 0.7,
            "stroke-width": 2.6,
            "stroke-linecap": "round"
          })
        );
      }
      return group;
    };

    const moon = () => {
      const id = `wxmoon${++moonSequence}`;
      const group = svgNode("g", { class: "ic-moon" });
      const defs = svgNode("defs");
      const mask = svgNode("mask", { id, maskUnits: "userSpaceOnUse", x: 8, y: 8, width: 48, height: 48 });
      mask.append(
        svgNode("rect", { x: 8, y: 8, width: 48, height: 48, fill: "white" }),
        svgNode("circle", { cx: 43, cy: 25, r: 13, fill: "black" })
      );
      defs.append(mask);
      group.append(defs, svgNode("circle", { cx: 32, cy: 32, r: 15, fill: "currentColor", mask: `url(#${id})` }));
      return group;
    };

    const moonDisc = (cx, cy, r) => {
      const group = svgNode("g", { class: "ic-moon" });
      group.append(disc(cx, cy, r + 5, 0.16), disc(cx, cy, r, 1));
      return group;
    };

    const drops = (count, longDrop) => {
      const group = svgNode("g", { class: "ic-rain" });
      for (const x of count === 2 ? [27, 39] : [24, 34, 44]) {
        group.append(stroke(`M${x} 48L${x - 3} ${longDrop ? 57 : 55}`, 3.1, 0.8));
      }
      return group;
    };

    switch (key) {
      case "clear":
        node.append(isDay ? sun() : moon());
        break;
      case "mostly-clear":
        node.append(
          isDay ? sun(42, 22, 9) : moonDisc(43, 21, 9),
          cloud(0.82, "translate(-4 7) scale(.86) translate(2 2)")
        );
        break;
      case "partly":
        node.append(
          isDay ? sun(44, 20, 8.5) : moonDisc(44, 20, 8.5),
          cloud(0.95, "translate(-3 8) scale(.94)")
        );
        break;
      case "cloudy":
        node.append(cloud(0.3, "translate(14 -2) scale(.7)"), cloud(0.95, "translate(-1 6) scale(.9)"));
        break;
      case "fog": {
        const lines = svgNode("g", { class: "ic-fog" });
        lines.append(stroke("M14 50h36", 3.4, 0.75), stroke("M18 57h28", 3.4, 0.55));
        node.append(cloud(0.42, "translate(0 -8) scale(.9) translate(3 6)"), lines);
        break;
      }
      case "drizzle":
        node.append(cloud(0.92, "translate(0 -4)"), drops(2, false));
        break;
      case "rain":
      case "showers":
        node.append(cloud(0.92, "translate(0 -5)"), drops(3, true));
        break;
      case "snow": {
        const flakes = svgNode("g", { class: "ic-snow" });
        flakes.append(disc(26, 53, 2.6, 0.9), disc(35, 57, 2.6, 0.9), disc(44, 53, 2.6, 0.9));
        node.append(cloud(0.92, "translate(0 -5)"), flakes);
        break;
      }
      case "thunder":
        node.append(
          cloud(0.92, "translate(0 -6)"),
          svgNode("polygon", {
            class: "ic-bolt",
            points: "36,42 27,55 33,55 30,62 42,48 35,48",
            fill: "currentColor",
            "fill-opacity": 0.95
          })
        );
        break;
      default:
        node.append(cloud(0.8, "translate(0 3)"));
    }

    return node;
  }

  function conditionFor(code) {
    const value = Number(code);
    if (value === 0) return { key: "clear", label: "Clear sky" };
    if (value === 1) return { key: "mostly-clear", label: "Mainly clear" };
    if (value === 2) return { key: "partly", label: "Partly cloudy" };
    if (value === 3) return { key: "cloudy", label: "Overcast" };
    if (value === 45 || value === 48) return { key: "fog", label: "Fog" };
    if (value >= 51 && value <= 57) return { key: "drizzle", label: "Drizzle" };
    if (value === 66 || value === 67) return { key: "rain", label: "Freezing rain" };
    if (value >= 61 && value <= 65) return { key: "rain", label: "Rain" };
    if (value >= 71 && value <= 77) return { key: "snow", label: "Snow" };
    if (value >= 80 && value <= 82) return { key: "showers", label: "Rain showers" };
    if (value === 85 || value === 86) return { key: "snow", label: "Snow showers" };
    if (value >= 95) return { key: "thunder", label: "Thunderstorm" };
    return { key: "cloudy", label: "Unknown" };
  }

  /* ----------------------------------------------------------------- cache */

  const cacheKey = () => `janus:weather:v${CACHE_VERSION}:${state.lat.toFixed(3)}:${state.lon.toFixed(3)}`;

  function readCache() {
    try {
      const stored = JSON.parse(localStorage.getItem(cacheKey()) || "null");
      if (!stored || !stored.data || !stored.data.current) return null;
      return { at: Number(stored.at) || 0, data: stored.data };
    } catch {
      return null;
    }
  }

  function writeCache(data) {
    try {
      localStorage.setItem(cacheKey(), JSON.stringify({ at: Date.now(), v: CACHE_VERSION, data }));
    } catch {
      /* storage full or blocked — the widget keeps working from memory */
    }
  }

  function forecastUrl() {
    const params = new URLSearchParams({
      latitude: String(state.lat),
      longitude: String(state.lon),
      current: "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m",
      hourly: "temperature_2m,precipitation_probability,weather_code,is_day,wind_speed_10m",
      daily: "weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max,precipitation_sum,wind_speed_10m_max",
      timezone: "auto",
      forecast_days: "7",
      forecast_hours: String(HOURS)
    });
    return `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
  }

  /* ---------------------------------------------------------------- render */

  function renderAll() {
    if (!state.data) return;
    syncTheme();
    const step = run => {
      try {
        run();
      } catch (error) {
        console.error("Janus weather: a render step failed.", error);
      }
    };
    step(renderHeader);
    step(renderChart);
    step(renderDays);
    step(renderStamp);
    if (!state.error) renderBanner("");
  }

  function renderHeader() {
    const data = state.data;
    const current = data.current || {};
    const daily = data.daily || {};
    const isDay = Number(current.is_day) === 1;
    const condition = conditionFor(current.weather_code);

    app.dataset.theme = app.dataset.theme || "dark";
    $("city").textContent = state.place;
    $("when").textContent = `${new Date().toLocaleDateString(undefined, { weekday: "long" })} ${clock(current.time)}`;
    $("desc").textContent = condition.label;
    $("temp").textContent = Number.isFinite(Number(current.temperature_2m))
      ? String(Math.round(toTemp(current.temperature_2m)))
      : "–";
    $("nowIcon").replaceChildren(iconFor(condition.key, isDay));

    $("unitC").classList.toggle("is-active", !state.imperial);
    $("unitF").classList.toggle("is-active", state.imperial);

    const rainChance = Number(daily.precipitation_probability_max?.[0]);
    const humidity = Number(current.relative_humidity_2m);
    const wind = Number(current.wind_speed_10m);

    const facts = $("facts");
    facts.replaceChildren();
    const add = (label, value) => {
      const row = document.createElement("div");
      row.append(`${label}: `, el("b", "", value));
      facts.append(row);
    };
    if (Number.isFinite(rainChance)) add("Precipitation", `${Math.round(rainChance)}%`);
    if (Number.isFinite(humidity)) add("Humidity", `${Math.round(humidity)}%`);
    if (Number.isFinite(wind)) add("Wind", `${Math.round(toWind(wind))} ${windUnitLabel()}`);
  }

  const METRICS = {
    temp: {
      unit: () => unitLabel(),
      raw: (hourly, index) => hourly.temperature_2m?.[index],
      convert: value => toTemp(value),
      label: value => `${Math.round(value)}°`
    },
    rain: {
      unit: () => "%",
      raw: (hourly, index) => hourly.precipitation_probability?.[index],
      convert: value => value,
      label: value => `${Math.round(value)}%`
    },
    wind: {
      unit: () => windUnitLabel(),
      raw: (hourly, index) => hourly.wind_speed_10m?.[index],
      convert: value => toWind(value),
      label: value => `${Math.round(value)}`
    }
  };

  function renderChart() {
    const hourly = state.data?.hourly;
    const chart = $("chart");
    const line = $("line");
    const area = $("area");
    const points = $("points");
    const ticks = $("ticks");

    chart.dataset.metric = state.metric;
    app.dataset.metric = state.metric;
    const unitNode = $("chartUnit");
    if (unitNode) unitNode.textContent = (METRICS[state.metric] || METRICS.temp).unit();
    points.replaceChildren();
    ticks.replaceChildren();

    if (!hourly || !Array.isArray(hourly.time) || hourly.time.length < 2) {
      line.setAttribute("points", "");
      area.setAttribute("d", "");
      return;
    }

    const metric = METRICS[state.metric] || METRICS.temp;
    const count = Math.min(hourly.time.length, HOURS);
    const values = [];
    for (let index = 0; index < count; index++) {
      const raw = Number(metric.raw(hourly, index));
      values.push(Number.isFinite(raw) ? metric.convert(raw) : null);
    }
    const known = values.filter(value => value !== null);
    if (!known.length) return;

    let low = Math.min(...known);
    let high = Math.max(...known);
    if (state.metric === "rain") {
      low = 0;
      high = 100;
    } else {
      if (high - low < 1) high = low + 1;
      const pad = (high - low) * 0.25;
      low -= pad;
      high += pad;
    }
    const span = Math.max(0.0001, high - low);
    const yFor = value => clamp(94 - ((value - low) / span) * 76, 18, 94);
    const xFor = index => (index / (count - 1)) * 100;

    const coords = values.map((value, index) => {
      const y = yFor(value === null ? low : value);
      return `${xFor(index).toFixed(2)},${y.toFixed(2)}`;
    });

    line.setAttribute("points", coords.join(" "));
    area.setAttribute("d", `M0,100 L${coords.join(" L")} L100,100 Z`);

    const every = Math.max(1, Math.round(count / 8));
    for (let index = 0; index < count; index++) {
      const value = values[index];
      if (value === null) continue;
      const isEdge = index === 0 || index === count - 1;
      if (!isEdge && index % every !== 0) continue;

      const edge = index === 0 ? " is-start" : index === count - 1 ? " is-end" : "";
      const point = el("span", "wx-point" + edge);
      point.style.left = `${xFor(index).toFixed(2)}%`;
      point.style.top = `${yFor(value).toFixed(2)}%`;
      point.append(el("span", "wx-dot"));
      point.append(el("span", "wx-val", metric.label(value)));
      points.append(point);
    }

    const tickEvery = Math.max(1, Math.round(count / 8));
    for (let index = 0; index < count; index++) {
      if (index % tickEvery !== 0 && index !== count - 1) continue;
      const tick = el("span", "wx-tick", index === 0 ? "Now" : clock(hourly.time[index]));
      tick.style.left = `${clamp(xFor(index), 4, 96).toFixed(2)}%`;
      ticks.append(tick);
    }
  }

  function renderDays() {
    const daily = state.data?.daily;
    const list = $("days");
    list.replaceChildren();
    if (!daily || !Array.isArray(daily.time) || !daily.time.length) return;

    const count = Math.min(daily.time.length, DAYS);
    for (let index = 0; index < count; index++) {
      const condition = conditionFor(daily.weather_code?.[index]);
      const high = Number(daily.temperature_2m_max?.[index]);
      const low = Number(daily.temperature_2m_min?.[index]);

      const item = el("li", "wx-day" + (index === 0 ? " is-active" : ""));
      item.title = condition.label;

      const icon = el("span", "wx-day-icon");
      icon.append(iconFor(condition.key, true));

      const temps = el("span", "wx-day-temps");
      temps.append(
        el("span", "wx-day-hi", Number.isFinite(high) ? `${Math.round(toTemp(high))}°` : "–"),
        el("span", "wx-day-lo", Number.isFinite(low) ? `${Math.round(toTemp(low))}°` : "–")
      );

      const chance = Number(daily.precipitation_probability_max?.[index]);
      const rain = el("span", "wx-day-rain");
      rain.title = "Chance of precipitation";
      if (Number.isFinite(chance)) {
        const drop = svgNode("svg", {
          viewBox: "0 0 16 16",
          class: "wx-day-drop",
          "aria-hidden": "true",
          focusable: "false"
        });
        drop.append(svgNode("path", {
          d: "M8 1.6c0 0-4.9 5.4-4.9 8.6a4.9 4.9 0 0 0 9.8 0C12.9 7 8 1.6 8 1.6Z",
          fill: "currentColor"
        }));
        rain.append(drop, el("span", "", `${Math.round(chance)}%`));
      } else {
        rain.textContent = "–";
      }

      item.append(el("span", "wx-day-name", dayName(daily.time[index], index)), icon, temps, rain);
      list.append(item);
    }
  }

  function renderStamp() {
    const stamp = $("stamp");
    if (!state.data) {
      stamp.textContent = state.busy ? "Loading…" : state.error ? "No data" : "—";
      return;
    }
    if (state.busy) {
      stamp.textContent = "Updating…";
      return;
    }
    const minutes = Math.max(0, Math.round((Date.now() - state.fetchedAt) / 60000));
    stamp.textContent = `${state.fromCache ? "Cached" : "Updated"} · ${agoText(minutes)}`;
  }

  function renderBanner(text, retry, kind) {
    const banner = $("banner");
    banner.replaceChildren();
    banner.classList.toggle("is-info", kind === "info");
    if (!text) {
      banner.hidden = true;
      return;
    }
    banner.hidden = false;
    banner.append(el("span", "wx-banner-text", text));
    if (retry) {
      const button = el("button", "wx-btn", "Retry");
      button.type = "button";
      button.addEventListener("click", () => void load(true));
      banner.append(button);
    }
  }

  function renderFailure(message) {
    $("temp").textContent = "–";
    $("desc").textContent = "No data";
    $("nowIcon").replaceChildren();
    $("facts").replaceChildren();
    $("days").replaceChildren();
    $("points").replaceChildren();
    $("ticks").replaceChildren();
    $("line").setAttribute("points", "");
    $("area").setAttribute("d", "");
    renderBanner(`Weather unavailable: ${message}`, true);
  }

  function setBusy(value) {
    state.busy = value;
    app.classList.toggle("is-loading", value && !state.data);
    app.setAttribute("aria-busy", value ? "true" : "false");
    $("refreshBtn").disabled = value;
    $("refreshBtn").classList.toggle("is-busy", value);
    renderStamp();
  }

  /* --------------------------------------------------------------- network */

  let controller = null;
  let cityController = null;

  async function load(force) {
    const cached = readCache();
    if (cached) {
      state.data = cached.data;
      state.fetchedAt = cached.at;
      state.fromCache = Date.now() - cached.at > 60000;
      renderAll();
    }

    const fresh = cached && Date.now() - cached.at < TTL_MS;
    if (!force && fresh) {
      setBusy(false);
      return;
    }
    if (state.busy) return;

    setBusy(true);
    controller?.abort();
    controller = new AbortController();
    const timeout = setTimeout(() => controller?.abort(), 12000);

    try {
      const response = await window.fetch(forecastUrl(), { signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      if (!payload || !payload.current) throw new Error("Incomplete response");

      state.data = payload;
      state.fetchedAt = Date.now();
      state.fromCache = false;
      state.error = "";
      writeCache(payload);
      renderAll();
    } catch (error) {
      const message = error?.name === "AbortError" ? "Request timed out" : error?.message || "Unknown error";
      state.error = message;
      if (state.data) {
        state.fromCache = true;
        renderStamp();
        renderBanner(`Could not refresh: ${message}`, true);
      } else {
        renderFailure(message);
      }
    } finally {
      clearTimeout(timeout);
      setBusy(false);
      renderStamp();
    }
  }

  /* --------------------------------------------------------------- actions */

  async function saveLocation() {
    try {
      return await janus.block.setConfig({
        city: state.place,
        latitude: null,
        longitude: null,
        "property-prefix": null,
        "location-file": null,
        chart: null,
        units: null
      });
    } catch (error) {
      console.warn("Janus weather: could not save the city in block config.", error);
      throw error;
    }
  }

  async function restoreLegacyLocation() {
    const obsoleteConfig = {
      latitude: null,
      longitude: null,
      "property-prefix": null,
      "location-file": null,
      chart: null,
      units: null
    };
    const oldLocationProps = {
      [`${PROPERTY_PREFIX}_city`]: null,
      [`${PROPERTY_PREFIX}_latitude`]: null,
      [`${PROPERTY_PREFIX}_longitude`]: null,
      [`${PROPERTY_PREFIX}_chart`]: null,
      [`${PROPERTY_PREFIX}_imperial`]: null
    };
    let legacyCity = hasStoredLocation ? String(property("city") || "") : "";
    let legacyLat = hasStoredLocation ? Number(storedLatitude) : NaN;
    let legacyLon = hasStoredLocation ? Number(storedLongitude) : NaN;

    if (!legacyCity && !hasValue(config.city)) {
      try {
        const saved = await janus.vault.readJSON(LEGACY_LOCATION_FILE);
        if (saved && Number.isFinite(Number(saved.latitude)) && Number.isFinite(Number(saved.longitude))) {
          legacyCity = typeof saved.city === "string" ? saved.city.trim() : "";
          legacyLat = Number(saved.latitude);
          legacyLon = Number(saved.longitude);
        }
      } catch {
        // No legacy data; use the block city or built-in default.
      }
    }

    if (legacyCity) {
      state.place = legacyCity;
      if (Number.isFinite(legacyLat) && Number.isFinite(legacyLon)) {
        state.lat = legacyLat;
        state.lon = legacyLon;
      }
      const changed = await saveLocation();
      const oldProps = Object.keys(oldLocationProps).filter(key => properties[key] !== undefined);
      if (oldProps.length) await janus.frontmatter.update(janus.context.sourcePath, oldLocationProps);
      return changed || oldProps.length > 0;
    }

    if (hasValue(config.city)) {
      state.place = String(config.city);
      if (hasConfigLocation) {
        state.lat = Number(config.latitude);
        state.lon = Number(config.longitude);
      }
      const changed = await janus.block.setConfig(obsoleteConfig);
      if (changed) return true;
    } else {
      const obsoleteKeys = Object.keys(obsoleteConfig).filter(key => config[key] !== undefined);
      if (obsoleteKeys.length) {
        const changed = await janus.block.setConfig(Object.fromEntries(obsoleteKeys.map(key => [key, null])));
        if (changed) return true;
      }
    }

    const staleProps = Object.keys(oldLocationProps).filter(key => properties[key] !== undefined);
    if (staleProps.length) {
      await janus.frontmatter.update(janus.context.sourcePath, oldLocationProps);
      return true;
    }
    return false;
  }

  async function resolveConfiguredCity(city) {
    const params = new URLSearchParams({ count: "1", language: "en", format: "json", name: city });
    cityController?.abort();
    cityController = new AbortController();
    const timeout = setTimeout(() => cityController?.abort(), 10000);
    try {
      const response = await window.fetch(
        `https://geocoding-api.open-meteo.com/v1/search?${params.toString()}`,
        { signal: cityController.signal }
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      const match = Array.isArray(payload?.results) ? payload.results[0] : null;
      if (!match || !Number.isFinite(Number(match.latitude)) || !Number.isFinite(Number(match.longitude))) {
        throw new Error(`No location found for “${city}”.`);
      }
      state.lat = Number(match.latitude);
      state.lon = Number(match.longitude);
    } finally {
      clearTimeout(timeout);
    }
  }

  async function restoreUiPreferences() {
    try {
      const [metric, imperial] = await Promise.all([
        janus.state.get("weather.metric"),
        janus.state.get("weather.imperial")
      ]);
      if (METRIC_NAMES.includes(String(metric || ""))) state.metric = String(metric);
      if (typeof imperial === "boolean") state.imperial = imperial;
    } catch (error) {
      console.warn("Janus weather: could not restore temporary display preferences.", error);
    }
  }

  async function applyLocation(lat, lon, label, persistCity = true) {
    state.lat = Number(lat);
    state.lon = Number(lon);
    state.place = label || "Selected location";
    state.error = "";
    // Keep the current reading on screen until the new one arrives.
    $("city").textContent = state.place;

    if (!persistCity) {
      await load(true);
      return;
    }

    try {
      const changed = await saveLocation();
      if (unloaded || changed) return;
      await load(true);
    } catch (error) {
      renderBanner(`Could not save location: ${error.message}`, false);
    }
  }

  async function browserPosition() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error("Geolocation is not available"));
        return;
      }
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: false,
        timeout: 8000,
        maximumAge: 600000
      });
    });
  }

  async function locate() {
    const button = $("locateBtn");
    button.disabled = true;
    renderBanner("");
    showLocationStatus("Getting your location…");

    try {
      try {
        const position = await browserPosition();
        closeSearch(false);
        await applyLocation(position.coords.latitude, position.coords.longitude, "My location", false);
        renderBanner("Live GPS coordinates are temporary. Search for a town to save it.", false, "info");
        return;
      } catch (error) {
        console.warn("Janus weather: geolocation failed, falling back to the IP lookup.", error);
        showLocationStatus("Trying network location…");
      }

      const fallback = new AbortController();
      const timeout = setTimeout(() => fallback.abort(), 8000);
      try {
        const response = await window.fetch("https://ipwho.is/", { signal: fallback.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const payload = await response.json();
        if (!payload || payload.success === false || !Number.isFinite(payload.latitude) || !Number.isFinite(payload.longitude)) {
          throw new Error(payload?.message || "No location found");
        }
        const label = [payload.city, payload.region, payload.country].filter(Boolean).join(", ") || "My location";
        closeSearch(false);
        await applyLocation(payload.latitude, payload.longitude, label);
        renderBanner("");
      } catch (error) {
        closeSearch(false);
        renderBanner(`Location failed: ${error.message}`, false);
      } finally {
        clearTimeout(timeout);
      }
    } finally {
      button.disabled = false;
    }
  }

  function setUnits(imperial) {
    if (state.imperial === imperial) return;
    state.imperial = imperial;
    renderAll();
    void janus.state.set("weather.imperial", imperial).catch(error => {
      console.warn("Janus weather: could not save temporary unit preference.", error);
    });
  }

  function setMetric(metric) {
    if (!METRICS[metric] || state.metric === metric) return;
    state.metric = metric;
    for (const name of Object.keys(METRICS)) {
      const tab = $("tab-" + name);
      if (!tab) continue;
      const active = name === metric;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", active ? "true" : "false");
    }
    renderChart();
    void janus.state.set("weather.metric", metric).catch(error => {
      console.warn("Janus weather: could not save temporary chart preference.", error);
    });
  }

  /* ---------------------------------------------------------------- search */

  let searchController = null;
  let searchTimer = null;

  function setResults(list, hint) {
    const box = $("results");
    box.replaceChildren();
    for (const place of list) {
      const item = el("li");
      const button = el("button", "wx-result");
      button.type = "button";
      button.append(
        el("span", "wx-result-name", place.name || "Unknown"),
        el("span", "wx-result-meta", [place.admin1, place.country].filter(Boolean).join(" · "))
      );
      button.addEventListener("click", () => {
        const label = [place.name, place.admin1, place.country].filter(Boolean).join(", ");
        applyLocation(place.latitude, place.longitude, label || place.name);
        setResults([], "");
        closeSearch();
      });
      item.append(button);
      box.append(item);
    }
    $("searchHint").textContent = hint || "";
  }

  async function searchPlaces(query) {
    const term = String(query || "").trim();
    if (term.length < 2) {
      setResults([], "Type at least two letters.");
      return;
    }

    searchController?.abort();
    searchController = new AbortController();
    const timeout = setTimeout(() => searchController?.abort(), 10000);
    $("searchGo").disabled = true;
    $("searchHint").textContent = "Searching…";

    try {
      const url =
        "https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&format=json&name=" +
        encodeURIComponent(term);
      const response = await window.fetch(url, { signal: searchController.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      const list = Array.isArray(payload?.results) ? payload.results : [];
      if (!list.length) {
        setResults([], `No place found for “${term}”.`);
        return;
      }
      setResults(list, "");
    } catch (error) {
      setResults([], error?.name === "AbortError" ? "Search timed out." : `Search failed: ${error.message}`);
    } finally {
      clearTimeout(timeout);
      $("searchGo").disabled = false;
    }
  }

  function openSearch() {
    $("searchOverlay").hidden = false;
    $("searchPanel").hidden = false;
    $("locateStatus").hidden = true;
    $("searchToggle").setAttribute("aria-expanded", "true");
    $("searchInput").focus();
  }

  function showLocationStatus(message) {
    $("searchOverlay").hidden = false;
    $("searchPanel").hidden = true;
    $("locateStatus").hidden = false;
    $("locateStatusText").textContent = message;
    $("searchToggle").setAttribute("aria-expanded", "true");
  }

  function closeSearch(restoreFocus = true) {
    $("searchOverlay").hidden = true;
    $("searchPanel").hidden = true;
    $("locateStatus").hidden = true;
    $("searchToggle").setAttribute("aria-expanded", "false");
    clearTimeout(searchTimer);
    searchController?.abort();
    $("searchGo").disabled = false;
    setResults([], "");
    $("searchHint").textContent = "";
    if (restoreFocus) $("searchToggle").focus();
  }

  /* ------------------------------------------------------------------- boot */

  $("city").textContent = state.place;
  app.dataset.metric = state.metric;
  syncTheme();

  $("unitC").addEventListener("click", () => setUnits(false));
  $("unitF").addEventListener("click", () => setUnits(true));

  for (const name of Object.keys(METRICS)) {
    const tab = $("tab-" + name);
    if (!tab) continue;
    const active = name === state.metric;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-selected", active ? "true" : "false");
    tab.addEventListener("click", () => setMetric(name));
  }

  $("refreshBtn").addEventListener("click", () => void load(true));
  $("locateBtn").addEventListener("click", () => void locate());

  $("searchToggle").addEventListener("click", () => {
    if ($("searchOverlay").hidden) openSearch();
    else closeSearch();
  });

  $("searchClose").addEventListener("click", closeSearch);
  $("searchScrim").addEventListener("click", closeSearch);

  $("searchPanel").addEventListener("submit", event => {
    event.preventDefault();
    void searchPlaces($("searchInput").value);
  });

  $("searchInput").addEventListener("input", event => {
    clearTimeout(searchTimer);
    const value = event.target.value;
    searchTimer = setTimeout(() => void searchPlaces(value), 350);
  });

  $("searchPanel").addEventListener("keydown", event => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeSearch();
      return;
    }
    if (event.key === "Tab") {
      const focusable = [...$("searchPanel").querySelectorAll("button:not(:disabled), input:not(:disabled)")];
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && event.target === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && event.target === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });

  window.addEventListener("online", () => void load(true));

  const ticker = setInterval(() => {
    syncTheme();
    renderStamp();
  }, 30000);

  const refresher = setInterval(() => void load(true), REFRESH_MIN * 60 * 1000);

  janus.onUnload(() => {
    unloaded = true;
    clearInterval(ticker);
    clearInterval(refresher);
    clearTimeout(searchTimer);
    controller?.abort();
    cityController?.abort();
    searchController?.abort();
  });

  void restoreLegacyLocation().then(restoreUiPreferences).then(async migrated => {
    if (unloaded || migrated) return;
    if (hasValue(config.city) && !hasConfigLocation) {
      try {
        await resolveConfiguredCity(state.place);
      } catch (error) {
        if (!unloaded) renderFailure(error.message || "Could not find the saved city.");
        return;
      }
    }
    if (unloaded) return;
    $("city").textContent = state.place;
    void load(false);
  });
})();
