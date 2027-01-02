// What the player's browser shows as it comes back to the app.
export function buildReturnPage(hasSession: boolean): Response {
  const title = hasSession ? 'You’re signed in' : 'The sign-in didn’t work';

  const text = hasSession
    ? 'Go back to the vers app to play. You can close this tab.'
    : 'Go back to the vers app, and press “Sign in” again.';

  const page = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>vers</title>
    <style>
      body { background: #0b0f14; color: #e6edf3; display: grid; font: 16px/1.5 system-ui, sans-serif; min-height: 90vh; place-content: center; text-align: center; }
    </style>
  </head>
  <body>
    <h1>${title}</h1>
    <p>${text}</p>
  </body>
</html>
`;

  return new Response(page, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
      'referrer-policy': 'no-referrer',
    },
  });
}
