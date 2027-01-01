// a letter comes first, because an object puts a key that is a number before every other one
export function isSlotID(value: string) {
  return /^[a-z][a-z0-9-]{0,49}$/u.test(value);
}
