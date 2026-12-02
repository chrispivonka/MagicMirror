/* Server-side poller for MMM-HomeServerStatus. Uses Node's built-in fetch; no dependencies. */
const NodeHelper = require("node_helper");

module.exports = NodeHelper.create({
	start () {
		this.timers = {};
	},

	socketNotificationReceived (notification, payload) {
		if (notification !== "HSS_CONFIG") return;
		clearInterval(this.timers[payload.id]);
		const poll = () => this.poll(payload);
		poll();
		this.timers[payload.id] = setInterval(poll, payload.updateInterval);
	},

	async poll ({ id, url }) {
		try {
			const res = await fetch(url, { signal: AbortSignal.timeout(10000), cache: "no-store" });
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const data = await res.json();
			this.sendSocketNotification("HSS_DATA", { id, data });
		} catch (e) {
			const msg = e && e.name === "TimeoutError" ? "timeout" : (e && e.message) || String(e);
			console.warn(`[MMM-HomeServerStatus] ${url}: ${msg}`);
			this.sendSocketNotification("HSS_ERROR", { id, error: msg });
		}
	}
});
