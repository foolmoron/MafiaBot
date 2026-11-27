import type { ChatPlatformAdapter } from "@mafiabot/platform-core";

export interface DiscordAdapterConfig {
  readonly publicKey: string;
}

export function createDiscordAdapter(_config: DiscordAdapterConfig): ChatPlatformAdapter {
  return {
    platform: "discord",
    async handleRequest(request: Request): Promise<Response> {
      if (request.method !== "POST") {
        return new Response("Method Not Allowed", { status: 405 });
      }
      return new Response("Not Implemented", { status: 501 });
    },
  };
}
