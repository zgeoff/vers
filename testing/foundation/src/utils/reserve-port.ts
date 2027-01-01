export function reservePort() {
  const listener = Bun.listen({ hostname: '127.0.0.1', port: 0, socket: { data() {} } });
  const port = listener.port;
  let open = true;

  return {
    port,
    close() {
      if (open) {
        listener.stop(true);

        open = false;
      }
    },
  };
}
