/* Watches Home Assistant for a doorbell ring (event entity) or person detection (binary_sensor)
 * and, while triggered, fetches camera snapshots through HA's camera proxy and sends them to the
 * mirror as data URLs (HA's self-signed cert is accepted here, scoped to these requests only). */
const https = require("https");
const NodeHelper = require("node_helper");
const Log = require("logger");

module.exports = NodeHelper.create({
  start () {
    this.cfg = null;
    this.last = {};
    this.until = 0;
    this.reason = "";
  },

  socketNotificationReceived (notification, payload) {
    if (notification !== "DBC_CONFIG" || this.cfg) return;
    this.cfg = payload;
    this.agent = new https.Agent({ rejectUnauthorized: !payload.ignoreCert, keepAlive: true });
    const loop = async () => {
      try { await this.tick(); } catch (e) { Log.warn(`[MMM-DoorbellCam] ${e.message}`); }
      setTimeout(loop, this.until > Date.now() ? this.cfg.snapshotInterval : this.cfg.pollInterval);
    };
    loop();
  },

  request (path) {
    const c = this.cfg;
    return new Promise((resolve, reject) => {
      const req = https.get({ host: c.host, port: c.port, path, agent: this.agent, timeout: 8000, headers: { Authorization: `Bearer ${c.token}` } }, (res) => {
        const chunks = [];
        res.on("data", (d) => chunks.push(d));
        res.on("end", () => (res.statusCode === 200 ? resolve({ body: Buffer.concat(chunks), type: res.headers["content-type"] || "" }) : reject(new Error(`HTTP ${res.statusCode} for ${path.split("?")[0]}`))));
      });
      req.on("timeout", () => req.destroy(new Error("timeout")));
      req.on("error", reject);
    });
  },

  async state (entity) {
    const r = await this.request(`/api/states/${entity}`);
    return JSON.parse(r.body.toString());
  },

  async tick () {
    const c = this.cfg;
    const now = Date.now();
    for (const [entity, label] of [[c.ringEntity, "Doorbell"], [c.personEntity, "Someone at the door"]]) {
      if (!entity) continue;
      const s = await this.state(entity);
      // Ring = event entity whose state (a timestamp) changed; person = binary_sensor turning on.
      const key = entity.startsWith("event.") ? s.state : `${s.state}|${s.last_changed}`;
      const first = !(entity in this.last);
      const changed = !first && this.last[entity] !== key;
      this.last[entity] = key;
      // The event's state is the ring time; requiring it to be recent ignores HA restarts/reconnects.
      const fire = entity.startsWith("event.") ? changed && Date.parse(s.state) > now - 30000 : changed && s.state === "on";
      if (fire && !(this.until > now && this.reason === "Doorbell")) {
        this.reason = label;
        this.until = now + c.showSeconds * 1000;
        Log.info(`[MMM-DoorbellCam] ${label}`);
      }
    }
    if (c.testMode && !this.until) { this.reason = "Doorbell (test)"; this.until = now + c.showSeconds * 1000; }
    if (this.until > now) {
      // A missing snapshot still shows the alert, just without a picture.
      let src = null;
      try {
        const img = await this.request(`/api/camera_proxy/${c.camera}`);
        src = `data:${img.type.split(";")[0] || "image/jpeg"};base64,${img.body.toString("base64")}`;
      } catch (e) {
        Log.warn(`[MMM-DoorbellCam] snapshot: ${e.message}`);
      }
      this.sendSocketNotification("DBC_SHOW", { reason: this.reason, src, until: this.until });
    } else if (this.until) {
      this.until = 0;
      this.sendSocketNotification("DBC_HIDE", {});
    }
  }
});
