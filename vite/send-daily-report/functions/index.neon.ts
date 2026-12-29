import { defineConfig } from "@neon/config/v1";

export default defineConfig({
	functions: {
		senddailyreport: { name: "Send a daily report to Slack or email", source: "./index.ts" },
	},
	triggers: {
		"send-report": { type: "schedule", function: "senddailyreport", cron: "0 8 * * *" },
	},
});
