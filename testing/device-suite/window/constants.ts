// The `desktop` job of `main.yml` has the web view listen here, through a policy of the system. An
// administrator's program, as each one is on CI, can't ask for that in its environment.
export const WEB_VIEW_PORT = 4546;
