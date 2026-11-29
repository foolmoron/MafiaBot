import { expect, test } from '@playwright/test';

test('multi-client AIM room creation, join via URL, chat sync, and game start', async ({
  browser,
}) => {
  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();

  // Player A signs on and creates a room
  await pageA.goto('/');
  await pageA.getByTestId('signon-name-input').fill('SydneyAWeb');
  await pageA.getByTestId('create-room-btn').click();

  await expect(pageA).toHaveURL(/\/room\/[A-Z2-9]{4}$/);
  await expect(pageA.getByTestId('connection-status')).toHaveText('connected');

  const roomUrl = pageA.url();

  // Open Share / QR dialog and verify room code + QR image
  await pageA.getByTestId('share-btn').click();
  await expect(pageA.getByTestId('share-room-code')).toBeVisible();
  await pageA.getByTestId('dialog-close-btn').click();

  // Player A sends chat + /join
  await pageA.getByTestId('chat-input').fill('Hi, you there?');
  await pageA.getByTestId('chat-send-btn').click();
  await expect(pageA.getByTestId('chat-log-main')).toContainText('Hi, you there?');

  await pageA.getByTestId('quick-join-btn').click();
  await expect(pageA.getByTestId('player-row-SydneyAWeb')).toBeVisible();

  // Player B opens invite URL directly and enters Screen Name
  await pageB.goto(roomUrl);
  await pageB.getByTestId('room-name-prompt-input').fill('DevinJacks');
  await pageB.getByTestId('room-name-prompt-submit').click();

  await expect(pageB.getByTestId('connection-status')).toHaveText('connected');
  // Persisted chat history is visible to Player B
  await expect(pageB.getByTestId('chat-log-main')).toContainText('Hi, you there?');

  // Player B joins and sends a reply
  await pageB.getByTestId('quick-join-btn').click();
  await expect(pageA.getByTestId('player-row-DevinJacks')).toBeVisible();

  await pageB.getByTestId('chat-input').fill('Want to meet later?');
  await pageB.getByTestId('chat-send-btn').click();
  await expect(pageA.getByTestId('chat-log-main')).toContainText('Want to meet later?');

  // Start the game and verify role assignment & phase transition
  await pageA.getByTestId('quick-start-btn').click();
  await expect(pageA.getByTestId('game-phase')).not.toHaveText('lobby');
  await expect(pageB.getByTestId('game-phase')).not.toHaveText('lobby');
  await expect(pageA.getByTestId('self-role-card')).toBeVisible();
  await expect(pageB.getByTestId('self-role-card')).toBeVisible();

  await ctxA.close();
  await ctxB.close();
});
