// Drive the WebGL loop explicitly so software rendering cannot starve UI
// events. Keep browser animation frames available to Playwright and the UI.
export async function controlStudioFrames(page) {
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (fn) =>
      fn.name === "animate" ? ((window.paintFrame = fn), 0) : raf(fn);
  });
}
