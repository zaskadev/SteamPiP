/** GitHub's text of a release without its "Download" section: whoever reads it here already has Steam PiP.
 * That section goes from its title to the next title of the same level or a higher one. */
export function notesToShow(text: string): string {
  let hidden = 0;
  return text.replace(/\r/g, "").split("\n").filter((line) => {
    const title = /^\s*(#+)\s*(.*?)\s*$/.exec(line);
    if (title) {
      const level = title[1].length;
      if (/^downloads?$/i.test(title[2])) hidden = level;
      else if (level <= hidden) hidden = 0;
    }
    return !hidden;
  }).join("\n").trim();
}
