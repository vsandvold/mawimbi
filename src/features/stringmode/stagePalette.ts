/** Each part 0 to 1. */
export type Rgb = [number, number, number];

/** OKLCH without the hue. The same for each hue, so that no track gets more. */
export type Tone = { lightness: number; chroma: number };

/**
 * All that the two themes have different in the picture. What is drawn, where
 * and how strongly, is worked out once and knows nothing of this.
 */
export type StagePalette = {
  /** Sound is ink that takes light away, and not light that adds up. */
  isPaper: boolean;
  /** The background without a tint. As `--picture` in `index.css`. */
  ground: Readonly<Rgb>;
  /** The background in the colour of a track, left and right of the beam. */
  tint: { left: Tone; right: Tone };
  /** A track in the song strip. */
  strip: Tone;
};

export const DARK_STAGE: StagePalette = {
  isPaper: false,
  ground: [0.027, 0.03, 0.043],
  tint: {
    left: { lightness: 0.2, chroma: 0.04 },
    right: { lightness: 0.31, chroma: 0.085 },
  },
  strip: { lightness: 0.8, chroma: 0.17 },
};

export const PAPER_STAGE: StagePalette = {
  isPaper: true,
  ground: [0.988, 0.988, 0.984],
  tint: {
    left: { lightness: 0.965, chroma: 0.022 },
    right: { lightness: 0.9, chroma: 0.06 },
  },
  strip: { lightness: 0.62, chroma: 0.24 },
};
