"use strict";
/* Wetter-App: Ortssuche und 7-Tage-Vorhersage mit der Open-Meteo-API.
   Open-Meteo braucht keinen API-Schlüssel. Alle Werte aus der API werden nur als Text
   eingesetzt (textContent), nie als HTML. Die App speichert nichts im Browser. */

const GEO_URL = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";

const $ = id => document.getElementById(id);

/* Wettercodes (WMO) auf Deutsch: [Text, Symbol am Tag, Symbol nachts (optional)] */
const WMO = {
  0: ["Klar", "☀️", "🌙"], 1: ["Überwiegend klar", "🌤️", "🌙"], 2: ["Teilweise bewölkt", "⛅", "☁️"], 3: ["Bedeckt", "☁️"],
  45: ["Nebel", "🌫️"], 48: ["Nebel mit Reif", "🌫️"],
  51: ["Leichter Nieselregen", "🌦️"], 53: ["Nieselregen", "🌦️"], 55: ["Starker Nieselregen", "🌧️"],
  56: ["Gefrierender Nieselregen", "🌧️"], 57: ["Starker gefrierender Nieselregen", "🌧️"],
  61: ["Leichter Regen", "🌦️"], 63: ["Regen", "🌧️"], 65: ["Starker Regen", "🌧️"],
  66: ["Gefrierender Regen", "🌧️"], 67: ["Starker gefrierender Regen", "🌧️"],
  71: ["Leichter Schneefall", "🌨️"], 73: ["Schneefall", "🌨️"], 75: ["Starker Schneefall", "❄️"], 77: ["Schneegriesel", "🌨️"],
  80: ["Leichte Regenschauer", "🌦️"], 81: ["Regenschauer", "🌧️"], 82: ["Heftige Regenschauer", "🌧️"],
  85: ["Leichte Schneeschauer", "🌨️"], 86: ["Starke Schneeschauer", "❄️"],
  95: ["Gewitter", "⛈️"], 96: ["Gewitter mit leichtem Hagel", "⛈️"], 99: ["Gewitter mit Hagel", "⛈️"]
};
function weather(code, isDay = true) {
  const w = WMO[code];
  if (!w) return { text: "Keine Angabe", icon: "❔" };
  return { text: w[0], icon: !isDay && w[2] ? w[2] : w[1] };
}

/* Zahlen deutsch formatieren; fehlende Werte als „–“ */
const isNum = v => typeof v === "number" && Number.isFinite(v);
const num = (v, digits = 0) => v.toLocaleString("de-DE", { maximumFractionDigits: digits });
const show = (v, unit, digits = 0) => isNum(v) ? `${num(v, digits)}${unit}` : "–";
const clock = s => typeof s === "string" && s.length >= 16 ? `${s.slice(11, 16)} Uhr` : "–";

/* Datum "2026-12-07" als Ortsdatum lesen (ohne Zeitzonen-Verschiebung) */
function dayLabel(iso, index) {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const short = date.toLocaleDateString("de-DE", { day: "numeric", month: "numeric" });
  if (index === 0) return `Heute, ${short}`;
  if (index === 1) return `Morgen, ${short}`;
  return date.toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "numeric" });
}

/* Daten abrufen, nach 10 Sekunden abbrechen */
async function getJSON(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}
function errorText(err) {
  if (err && err.name === "AbortError") return "Der Wetterdienst antwortet gerade nicht. Bitte später erneut versuchen.";
  return "Die Daten konnten nicht geladen werden. Bitte Internetverbindung prüfen und erneut versuchen.";
}

function setStatus(msg, isError = false) {
  const s = $("status");
  s.textContent = msg;
  s.classList.toggle("error", isError);
}

/* Kleines Hilfsmittel: Element mit Klasse und Text erzeugen */
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/* Nur die jeweils letzte Anfrage zählt (wer schnell zweimal sucht, bekommt keine alten Daten) */
let run = 0;

const placeRegion = p => [p.admin1, p.country].filter(Boolean).join(", ");

/* ===== Ortssuche ===== */
$("search").addEventListener("submit", async e => {
  e.preventDefault();
  const q = $("q").value.trim();
  if (q.length < 2) { setStatus("Bitte mindestens zwei Zeichen eingeben.", true); $("q").focus(); return; }

  const my = ++run;
  const list = $("results");
  list.hidden = true;
  list.replaceChildren();
  setStatus("Suche läuft …");

  const url = new URL(GEO_URL);
  url.search = new URLSearchParams({ name: q, count: "5", language: "de", format: "json" });
  try {
    const data = await getJSON(url);
    if (my !== run) return;
    const places = Array.isArray(data.results)
      ? data.results.filter(p => isNum(p.latitude) && isNum(p.longitude) && typeof p.name === "string")
      : [];
    if (!places.length) { setStatus(`Kein Ort mit dem Namen „${q}“ gefunden.`, true); return; }
    if (places.length === 1) { loadForecast(places[0]); return; }
    showResults(places);
  } catch (err) {
    if (my === run) setStatus(errorText(err), true);
  }
});

function showResults(places) {
  const list = $("results");
  for (const p of places) {
    const li = el("li");
    const btn = el("button", "", p.name);
    btn.type = "button";
    btn.append(el("span", "", placeRegion(p) || "ohne Region"));
    btn.addEventListener("click", () => loadForecast(p));
    li.append(btn);
    list.append(li);
  }
  list.hidden = false;
  setStatus(`${places.length} Orte gefunden. Bitte einen auswählen.`);
  list.querySelector("button").focus();
}

/* ===== Vorhersage laden ===== */
async function loadForecast(p) {
  const my = ++run;
  $("results").hidden = true;
  setStatus(`Wetter für ${p.name} wird geladen …`);

  const url = new URL(FORECAST_URL);
  url.search = new URLSearchParams({
    latitude: String(p.latitude),
    longitude: String(p.longitude),
    current: "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,is_day",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,sunrise,sunset",
    timezone: "auto",
    forecast_days: "7"
  });
  try {
    const data = await getJSON(url);
    if (my !== run) return;
    if (!data || !data.current || !data.daily || !Array.isArray(data.daily.time) || !data.daily.time.length) {
      throw new Error("Unerwartetes Datenformat");
    }
    renderCurrent(p, data);
    renderDays(data.daily);
    document.title = `Wetter: ${p.name}`;
    setStatus(`Wetter für ${p.name} geladen.`);
  } catch (err) {
    if (my === run) setStatus(errorText(err), true);
  }
}

/* ===== Anzeige: aktuelles Wetter ===== */
function renderCurrent(p, data) {
  const c = data.current, d = data.daily;
  const w = weather(c.weather_code, c.is_day !== 0);

  $("placeName").textContent = p.name;
  const info = [placeRegion(p)];
  if (isNum(p.elevation)) info.push(`${num(p.elevation)} m über dem Meer`);
  $("placeInfo").textContent = info.filter(Boolean).join(" · ");

  $("nowIcon").textContent = w.icon;
  $("nowTemp").textContent = show(c.temperature_2m, " °C");
  $("nowText").textContent = w.text;
  $("nowFeels").textContent = show(c.apparent_temperature, " °C");
  $("nowHum").textContent = show(c.relative_humidity_2m, " %");
  $("nowWind").textContent = show(c.wind_speed_10m, " km/h");
  $("nowRain").textContent = show(c.precipitation, " mm", 1);
  $("sunrise").textContent = clock(d.sunrise && d.sunrise[0]);
  $("sunset").textContent = clock(d.sunset && d.sunset[0]);
  $("nowTime").textContent = typeof c.time === "string" ? `Stand: ${clock(c.time)} Ortszeit` : "";
  $("current").hidden = false;
}

/* ===== Anzeige: 7 Tage ===== */
function renderDays(d) {
  const at = (key, i) => (Array.isArray(d[key]) ? d[key][i] : undefined);
  const items = d.time.map((iso, i) => {
    const w = weather(at("weather_code", i));
    const li = el("li");

    const icon = el("span", "icon", w.icon);
    icon.setAttribute("aria-hidden", "true");

    const temps = el("span", "temps");
    temps.append(el("span", "sr", "Höchstwert "), el("span", "max", show(at("temperature_2m_max", i), "°")),
                 " / ",
                 el("span", "sr", "Tiefstwert "), el("span", "min", show(at("temperature_2m_min", i), "°")));

    li.append(
      el("span", "day", dayLabel(iso, i)),
      icon,
      el("span", "desc", w.text),
      temps,
      el("span", "rain", `Regen: ${show(at("precipitation_probability_max", i), " %")} · ${show(at("precipitation_sum", i), " mm", 1)}`),
      el("span", "wind", `Wind: bis ${show(at("wind_speed_10m_max", i), " km/h")}`)
    );
    return li;
  });
  $("days").replaceChildren(...items);
  $("forecast").hidden = false;
}
