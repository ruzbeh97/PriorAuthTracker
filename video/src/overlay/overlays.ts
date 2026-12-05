/**
 * The captions and the closing card as Remotion Studio sees them.
 *
 * `Interactive.create` gives each one timing props (`from`, `durationInFrames`) and makes its
 * text editable in Studio, where an edit is written back to Walkthrough.tsx.
 */

import { Interactive, type InteractivitySchema } from "remotion";
import { CaptionLine } from "./CaptionLine";
import { EndCardPanel } from "./EndCardPanel";

const captionSchema = {
  children: { type: "text-content", default: "", description: "Caption" },
} as const satisfies InteractivitySchema;

export const Caption = Interactive.create({
  Component: CaptionLine,
  componentName: "<Caption>",
  schema: captionSchema,
});

const endCardSchema = {
  product: { type: "text-content", default: "", description: "Product name" },
  children: { type: "text-content", default: "", description: "Closing line" },
} as const satisfies InteractivitySchema;

export const EndCard = Interactive.create({
  Component: EndCardPanel,
  componentName: "<EndCard>",
  schema: endCardSchema,
});
