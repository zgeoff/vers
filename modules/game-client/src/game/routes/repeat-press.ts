// While a transition between two screens runs, a picture of the page covers it, and the browser gives
// each press to the root element. This ends the transition and presses what lies at the same place.
export async function repeatPress(press: MouseEvent, transition: ViewTransition): Promise<void> {
  const root = document.documentElement;

  // the second press of a double click was meant for the screen that has gone
  if (press.target !== root || press.detail > 1) {
    return;
  }

  transition.skipTransition();

  await transition.finished;

  const meant = document.elementFromPoint(press.clientX, press.clientY);

  if (meant !== null && meant !== root) {
    meant.dispatchEvent(new MouseEvent(press.type, press));
  }
}
