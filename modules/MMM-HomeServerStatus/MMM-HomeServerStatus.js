/* MMM-HomeServerStatus
 * Shows the Docker host's health roll-up (status.json), always visible:
 *   Home server: UP | Outdated | Not Backed Up | DOWN!
 *   then one row per app from status.apps (UP / Outdated / DOWN! + short detail).
 */
Module.register("MMM-HomeServerStatus", {
	defaults: {
		url: "", // required: status.json URL (set in config.js)
		updateInterval: 60 * 1000, // host refreshes every 5 min; never poll faster than 60 s
		unreachableAfter: 10 * 60 * 1000, // no good response for this long -> DOWN!
		staleAfter: 15 * 60 * 1000 // "checked" older than this -> DOWN!
	},

	start () {
		this.status = null;
		this.lastSuccess = null;
		this.lastError = null;
		this.startedAt = Date.now();
		this.sendSocketNotification("HSS_CONFIG", {
			id: this.identifier,
			url: this.config.url,
			updateInterval: Math.max(this.config.updateInterval, 60 * 1000)
		});
		// Re-evaluate staleness even when no new data arrives.
		setInterval(() => this.updateDom(), 60 * 1000);
	},

	getStyles () {
		return ["MMM-HomeServerStatus.css"];
	},

	socketNotificationReceived (notification, payload) {
		if (!payload || payload.id !== this.identifier) return;
		if (notification === "HSS_DATA") {
			this.status = payload.data;
			this.lastSuccess = Date.now();
			this.lastError = null;
		} else if (notification === "HSS_ERROR") {
			this.lastError = payload.error;
		}
		this.updateDom();
	},

	// "2026-12-02 10:17" -> ms epoch (local time, same zone as the host)
	parseChecked (s) {
		const m = typeof s === "string" && s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
		if (!m) return null;
		return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime();
	},

	// "pending" (no data yet), "nodata" (unreachable or stale) or "fresh".
	freshness () {
		const now = Date.now();
		if (now - (this.lastSuccess || this.startedAt) > this.config.unreachableAfter) return "nodata";
		if (!this.status) return "pending";
		const checked = this.parseChecked(this.status.checked);
		if (checked === null || now - checked > this.config.staleAfter) return "nodata";
		return "fresh";
	},

	// Returns a list of { text, level } labels; level is ok | warn | down | pending.
	labels () {
		const f = this.freshness();
		if (f === "nodata") return [{ text: "DOWN!", level: "down" }];
		if (f === "pending") return [{ text: "Checking…", level: "pending" }];
		if (this.status.ok === true) return [{ text: "UP", level: "ok" }];

		const out = [];
		const c = this.status.containers || {};
		const problems = Array.isArray(c.problems) ? c.problems.map(String) : [];
		const onlyRecreate = problems.length > 0 && problems.every((p) => /recreate/i.test(p));
		const updates = typeof this.status.updates === "string" && /available/i.test(this.status.updates);

		if (c.ok === false && !onlyRecreate) out.push({ text: "DOWN!", level: "down" });
		if (updates || (c.ok === false && onlyRecreate)) out.push({ text: "Outdated", level: "warn" });
		if (typeof this.status.backups === "string" && /stale/i.test(this.status.backups)) {
			out.push({ text: "Not Backed Up", level: "warn" });
		}
		// ok:false but nothing recognisable -> don't claim UP
		if (!out.length) out.push({ text: "Check host", level: "warn" });
		return out;
	},

	pill (text, level) {
		const pill = document.createElement("span");
		pill.className = `hss-pill hss-${level}`;
		pill.textContent = text;
		return pill;
	},

	// Per-app rows from status.apps; null when there is nothing trustworthy to show.
	appRows () {
		const f = this.freshness();
		if (f !== "fresh") return f === "nodata" ? "nodata" : null;
		if (!Array.isArray(this.status.apps)) return null;
		const map = { up: ["UP", "ok"], outdated: ["Outdated", "warn"], down: ["DOWN!", "down"] };
		return this.status.apps
			.filter((a) => a && !a.hidden && typeof a.name === "string")
			.map((a) => {
				const [text, level] = map[a.state] || ["Unknown", "warn"];
				return { name: a.name, text, level, detail: a.state === "up" ? "" : String(a.detail || "") };
			});
	},

	getDom () {
		const wrapper = document.createElement("div");
		wrapper.className = "hss";

		const header = document.createElement("div");
		header.className = "hss-header";
		const name = document.createElement("span");
		name.className = "hss-name";
		name.textContent = "Home server";
		header.appendChild(name);
		for (const l of this.labels()) header.appendChild(this.pill(l.text, l.level));
		wrapper.appendChild(header);

		const rows = this.appRows();
		if (rows === "nodata") {
			const d = document.createElement("div");
			d.className = "hss-nodata";
			d.textContent = "No data from host";
			wrapper.appendChild(d);
		} else if (Array.isArray(rows) && rows.length) {
			const grid = document.createElement("div");
			grid.className = "hss-apps";
			for (const r of rows) {
				const n = document.createElement("span");
				n.className = "hss-app";
				n.textContent = r.name;
				const det = document.createElement("span");
				det.className = "hss-detail";
				det.textContent = r.detail;
				grid.append(n, this.pill(r.text, r.level), det);
			}
			wrapper.appendChild(grid);
		}
		return wrapper;
	}
});
