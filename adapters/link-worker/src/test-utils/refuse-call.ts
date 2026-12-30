export function refuseCall(): Promise<unknown> {
  return Promise.reject(new Error('Unexpected call'));
}
