/** The vocabularies a text block is edited with.
 *
 * Lifted out of TextBlockPanel so the canvas toolbar and the panel offer
 * exactly the same options — two lists that drift apart is how a block ends up
 * with an animation one surface can set and the other cannot show. The values
 * must match the cases in remotion/components/AnimatedTextBlock.tsx.
 */

export const ANIMATION_TYPES = [
  { value: "none", label: "None" },
  { value: "fade_in", label: "Fade In" },
  { value: "fade_up", label: "Fade Up" },
  { value: "fade_down", label: "Fade Down" },
  { value: "slide_up", label: "Slide Up" },
  { value: "slide_down", label: "Slide Down" },
  { value: "slide_left", label: "Slide Left" },
  { value: "slide_right", label: "Slide Right" },
  { value: "scale_pop", label: "Scale Pop" },
  { value: "scale_in", label: "Scale In" },
  { value: "typewriter", label: "Typewriter" },
  { value: "reveal_up", label: "Reveal Up" },
  { value: "reveal_down", label: "Reveal Down" },
  { value: "blur_in", label: "Blur In" },
  { value: "letter_spacing", label: "Letter Spread" },
  { value: "bounce_in", label: "Bounce In" },
  { value: "rotate_in", label: "Rotate In" },
  { value: "glitch", label: "Glitch" },
  { value: "type_blur_reveal", label: "Blur Reveal" },
  { value: "pop_reveal", label: "Pop Reveal" },
  { value: "wave_in", label: "Wave In" },
  { value: "elastic_in", label: "Elastic In" },
  { value: "split_reveal", label: "Split Reveal" },
  { value: "flip_in", label: "Flip In" },
  { value: "cinematic_zoom", label: "Cinematic Zoom" },
  { value: "rubber_band", label: "Rubber Band" },
  { value: "shimmer_in", label: "Shimmer In" },
  { value: "drop_bounce", label: "Drop Bounce" },
  { value: "spiral_in", label: "Spiral In" },
];

export const ANIMATION_OUT_TYPES = [
  { value: "none", label: "None" },
  { value: "fade_out", label: "Fade Out" },
  { value: "fade_out_up", label: "Fade Up" },
  { value: "fade_out_down", label: "Fade Down" },
  { value: "slide_out_left", label: "Slide Left" },
  { value: "slide_out_right", label: "Slide Right" },
  { value: "slide_out_up", label: "Slide Up" },
  { value: "slide_out_down", label: "Slide Down" },
  { value: "scale_out", label: "Scale Out" },
  { value: "blur_out", label: "Blur Out" },
  { value: "reveal_out_up", label: "Reveal Up" },
  { value: "reveal_out_down", label: "Reveal Down" },
  { value: "split_close", label: "Split Close" },
  { value: "flip_out", label: "Flip Out" },
  { value: "type_blur_out", label: "Blur Reveal Out" },
  { value: "pop_out", label: "Pop Out" },
  { value: "wave_out", label: "Wave Out" },
  { value: "cinematic_zoom_out", label: "Cinematic Zoom" },
  { value: "rubber_band_out", label: "Rubber Band" },
  { value: "spiral_out", label: "Spiral Out" },
];

export const FONT_WEIGHTS = [
  { value: "", label: "Default" },
  { value: "300", label: "Light" },
  { value: "normal", label: "Normal" },
  { value: "500", label: "Medium" },
  { value: "600", label: "SemiBold" },
  { value: "bold", label: "Bold" },
  { value: "800", label: "ExtraBold" },
  { value: "900", label: "Black" },
];

/** A short palette for the canvas toolbar; the panel keeps the full picker. */
export const QUICK_COLORS = [
  "#FFFFFF", "#000000", "#FFD700", "#F5AE33", "#C93A5E",
  "#711F3C", "#2F6B4F", "#1E3A8A", "#7C3AED", "#B45309",
];
