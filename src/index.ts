import { env } from "cloudflare:workers";
import { httpServerHandler } from "cloudflare:node";
import express from "express";

const app = express();

// Middleware to parse JSON bodies
app.use(express.json());

app.get("/api/health", async (_req, res) => {
	let healthy = false;
	
	try {
		const result = await env.DB.prepare("SELECT 1 AS ok").first<number>("ok");
		
		healthy = result === 1;
	} catch (error) {
		console.error("D1 health check failed", error);
	}
	res.status(healthy ? 200 : 500).json({ healthy });
});

app.listen(3000);
export default httpServerHandler({ port: 3000 });