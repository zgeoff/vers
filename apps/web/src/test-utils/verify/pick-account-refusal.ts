const verifyAccount = /^wv-[a-z0-9-]+@qa\.versidle\.com$/u;

// A verify run removes only an account it signed up, so the action refuses every other address,
// such as a seeded QA account that a person keeps for manual QA.
export function pickAccountRefusal(email: string): string | null {
  return verifyAccount.test(email.toLowerCase())
    ? null
    : `${email} is not a verify account: remove-account takes only wv-<name>@qa.versidle.com`;
}
