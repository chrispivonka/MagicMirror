/* MMM-LocalConditions: NWS weather alerts and/or US air quality for one location.
 * show: "alerts" (renders nothing unless an alert is active), "aqi", or "both". */
Module.register("MMM-LocalConditions", {
  defaults: {
    lat: 0,
    lon: 0,
    show: "both",
    updateInterval: 10 * 60 * 1000,
    // NWS severities to hide (e.g. ["Minor"]). Air Quality Alerts come through as "Unknown", so keep that.
    hideSeverities: []
  },

  getStyles () {
    return ["MMM-LocalConditions.css"];
  },

  start () {
    this.alerts = null;
    this.aqi = null;
    this.sendSocketNotification("LC_CONFIG", { id: this.identifier, config: this.config });
  },

  socketNotificationReceived (notification, payload) {
    if (notification !== "LC_DATA" || payload.id !== this.identifier) return;
    if (payload.alerts) this.alerts = payload.alerts;
    if (payload.aqi) this.aqi = payload.aqi;
    this.updateDom(0);
  },

  aqiBand (v) {
    if (v <= 50) return ["Good", "lc-good"];
    if (v <= 100) return ["Moderate", "lc-moderate"];
    if (v <= 150) return ["Unhealthy for sensitive groups", "lc-usg"];
    if (v <= 200) return ["Unhealthy", "lc-bad"];
    if (v <= 300) return ["Very unhealthy", "lc-bad"];
    return ["Hazardous", "lc-bad"];
  },

  fmtEnds (iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (isNaN(d)) return "";
    const day = d.toDateString() === new Date().toDateString() ? "" : `${d.toLocaleDateString("en-US", { weekday: "short" })} `;
    return ` until ${day}${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
  },

  el (tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  },

  getDom () {
    const w = this.el("div", "lc");
    if (this.config.show !== "alerts" && this.aqi) {
      const [label, cls] = this.aqiBand(this.aqi.aqi);
      const row = this.el("div", "lc-aqi");
      row.appendChild(this.el("i", "fa fa-wind"));
      row.appendChild(this.el("span", "lc-label", " Air quality "));
      row.appendChild(this.el("span", `lc-pill ${cls}`, `${Math.round(this.aqi.aqi)} ${label}`));
      w.appendChild(row);
    }
    if (this.config.show !== "aqi" && this.alerts) {
      const seen = new Set();
      this.alerts
        .filter((a) => !this.config.hideSeverities.includes(a.severity))
        .filter((a) => (seen.has(a.event) ? false : seen.add(a.event)))
        .forEach((a) => {
          const sev = a.severity === "Extreme" || a.severity === "Severe" ? "lc-alert-severe" : "lc-alert-moderate";
          const row = this.el("div", `lc-alert ${sev}`);
          row.appendChild(this.el("i", "fa fa-triangle-exclamation"));
          row.appendChild(this.el("span", "lc-event", ` ${a.event}`));
          row.appendChild(this.el("span", "lc-ends", this.fmtEnds(a.ends)));
          w.appendChild(row);
        });
    }
    return w;
  }
});
