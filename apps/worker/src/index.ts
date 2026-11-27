import { createDiscordAdapter } from "@mafiabot/platform-discord";

export { GameRoom } from "./game-room.js";

export interface Env {
  GAME_ROOM: DurableObjectNamespace;
  DISCORD_PUBLIC_KEY?: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      return Response.json({ ok: true });
    }

    if (url.pathname === "/interactions/discord") {
      if (!env.DISCORD_PUBLIC_KEY) {
        return new Response("DISCORD_PUBLIC_KEY is not configured", { status: 500 });
      }
      const adapter = createDiscordAdapter({ publicKey: env.DISCORD_PUBLIC_KEY });
      return adapter.handleRequest(request);
    }

    return new Response("Not Found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
