/* MMM-DoorbellCam: pops the doorbell camera over the mirror for a minute when someone rings
 * or a person is detected at the door. Renders nothing the rest of the time. */
Module.register("MMM-DoorbellCam", {
  defaults: {
    host: "",
    port: 443,
    token: "",
    ignoreCert: true,
    camera: "camera.doorbell",
    ringEntity: "event.doorbell",
    personEntity: "binary_sensor.doorbell_person",
    showSeconds: 60,
    pollInterval: 3000,
    snapshotInterval: 2000,
    testMode: false
  },

  getStyles () {
    return ["MMM-DoorbellCam.css"];
  },

  start () {
    this.shot = null;
    this.sendSocketNotification("DBC_CONFIG", this.config);
  },

  socketNotificationReceived (notification, payload) {
    if (notification === "DBC_SHOW") {
      const wasHidden = !this.shot;
      this.shot = payload;
      if (wasHidden || !this.img || !payload.src) this.updateDom(0);
      else this.img.src = payload.src; // swap frames without rebuilding the DOM
      if (this.caption) this.caption.textContent = payload.reason;
    } else if (notification === "DBC_HIDE") {
      this.shot = null;
      this.updateDom(500);
    }
  },

  getDom () {
    const w = document.createElement("div");
    this.img = null;
    this.caption = null;
    if (!this.shot) return w;
    const box = document.createElement("div");
    box.className = "dbc-overlay";
    const cap = document.createElement("div");
    cap.className = "dbc-caption";
    cap.textContent = this.shot.reason;
    box.appendChild(cap);
    if (this.shot.src) {
      const img = document.createElement("img");
      img.className = "dbc-img";
      img.src = this.shot.src;
      box.appendChild(img);
      this.img = img;
    }
    w.appendChild(box);
    this.caption = cap;
    return w;
  }
});
