Bun.serve({
  hostname: '127.0.0.1',
  port: 43_167,
  fetch: (request) => {
    const path = new URL(request.url).pathname;

    if (!/^\/[\w.-]*$/u.test(path)) {
      return new Response(null, { status: 404 });
    }

    return new Response(Bun.file(`dist${path === '/' ? '/index.html' : path}`));
  },
});
