import { createLobby, type GameInfo } from '@mafiabot/engine';

export class GameRoom {
  private readonly ctx: DurableObjectState;

  constructor(ctx: DurableObjectState) {
    this.ctx = ctx;
  }

  fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/state') {
      const lobby: GameInfo = createLobby(this.ctx.id.toString());
      return Promise.resolve(Response.json(lobby));
    }
    return Promise.resolve(new Response('Not Found', { status: 404 }));
  }
}
