// A phone can take the WebGL picture away (memory, coming back to the app) and not give it back: the canvas then holds its
// last frame while the game and its buttons go on over it. Once that happens the only sure cure is a fresh page.

/** isLost = () => gl.isContextLost(). Call the result every frame: 'ok', 'wait' (game on hold), then 'reload'. */
export function pictureWatch(isLost, after = 700) {
  let at = null;
  return (now) => {
    if (at === null && isLost()) at = now;
    return at === null ? 'ok' : now - at >= after ? 'reload' : 'wait';
  };
}
