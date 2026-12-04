const characterAssets = {
  "anime-female": ".glb",
  "anime-female.morph": ".gz",
  "motion-room-female": ".glb",
  "o7218-uniform": ".glb",
  "o6106-ankle-boots": ".glb",
  "o5723-08": ".glb",
  strands: ".webp",
};

export const sharedReleaseAssets = {
  "majo-elaina-actions": ".glb",
  "elaina-motion-room-walk": ".glb",
  "avatar-academy": ".png",
  "avatar-eyes": ".png",
  "avatar-ginkgo": ".png",
  "avatar-hanfu": ".png",
  ...characterAssets,
};

export function matchesReleaseAsset(name, prefix, extension) {
  return name.startsWith(`${prefix}-`) && name.endsWith(extension);
}

export function isCharacterReleaseAsset(name) {
  return Object.entries(characterAssets).some(([prefix, extension]) => matchesReleaseAsset(name, prefix, extension));
}
