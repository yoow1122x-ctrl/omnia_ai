export const DEFAULT_IMAGE_MODEL = "gemini-nano-banana-3";

export type ImageGenerationCapabilities = {
  aspectRatios: string[];
  imageSizes: string[];
};

const IMAGE_MODEL_CAPABILITIES: Record<string, ImageGenerationCapabilities> = {
  "gemini-nano-banana-3": {
    aspectRatios: ["1:1", "9:16", "16:9"],
    imageSizes: ["1K", "2K", "4K", "8K"],
  },
  "gemini-3.1-flash-image": {
    aspectRatios: ["1:1", "9:16", "16:9"],
    imageSizes: ["512", "1K", "2K", "4K"],
  },
};

export function getImageGenerationCapabilities(model: string): ImageGenerationCapabilities {
  return IMAGE_MODEL_CAPABILITIES[model] ?? { aspectRatios: [], imageSizes: [] };
}
