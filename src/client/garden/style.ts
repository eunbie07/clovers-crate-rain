// Character look for the 3D view. 'mochi': soft matte clay toys (big head-and-body mass, small low
// eyes, blush). 'classic': the original storybook rabbit and fox with ink outlines. One line to revert.

export type CharacterStyle = 'mochi' | 'classic';

export const CHARACTER_STYLE: CharacterStyle = 'mochi';

/** Size of Clover and Bramble in the 3D view (visual only). Mochi bodies are compact, so they are
 * drawn larger to read at a glance next to the crates; classic keeps its original size. */
export const CHARACTER_SCALE = CHARACTER_STYLE === 'mochi' ? 1.3 : 1;
