/* Fetches NWS active alerts (api.weather.gov) and current US AQI (Open-Meteo air quality).
 * Both are free and keyless. Coordinates are rounded (4 dp for NWS, 2 dp for Open-Meteo). */
const NodeHelper = require("node_helper");
const Log = require("logger");

const UA = "MagicMirror-LocalConditions/1.0 (personal home display)";

module.exports = NodeHelper.create({
  start () {
    this.timers = {};
  },

  socketNotificationReceived (notification, payload) {
    if (notification !== "LC_CONFIG") return;
    const { id, config } = payload;
    clearInterval(this.timers[id]);
    const run = () => this.poll(id, config);
    run();
    this.timers[id] = setInterval(run, Math.max(config.updateInterval, 120000));
  },

  async getJson (url, accept) {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: accept }, signal: AbortSignal.timeout(15000), cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  },

  async poll (id, config) {
    const lat = Number(config.lat), lon = Number(config.lon);
    const out = { id, alerts: null, aqi: null };
    if (config.show !== "aqi") {
      try {
        const j = await this.getJson(`https://api.weather.gov/alerts/active?point=${lat.toFixed(4)},${lon.toFixed(4)}`, "application/geo+json");
        out.alerts = (j.features || []).map((f) => ({
          event: f.properties.event,
          severity: f.properties.severity,
          ends: f.properties.ends || f.properties.expires,
          headline: f.properties.headline
        }));
      } catch (e) {
        Log.warn(`[MMM-LocalConditions] alerts: ${e.message}`);
      }
    }
    if (config.show !== "alerts") {
      try {
        const j = await this.getJson(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&current=us_aqi,pm2_5,ozone&timezone=auto`, "application/json");
        if (j.current && typeof j.current.us_aqi === "number") out.aqi = { aqi: j.current.us_aqi, pm25: j.current.pm2_5, ozone: j.current.ozone };
      } catch (e) {
        Log.warn(`[MMM-LocalConditions] aqi: ${e.message}`);
      }
    }
    this.sendSocketNotification("LC_DATA", out);
  }
});
