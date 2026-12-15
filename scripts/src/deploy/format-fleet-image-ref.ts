import type { FleetImage } from './types';

// the ref `flyctl deploy --image` takes for a fleet's image: its tag when it has one, or else its
// digest, which a fleet deployed by digest is all it carries
export function formatFleetImageRef(image: FleetImage): string {
  return image.tag === null
    ? `${image.repository}@${image.digest}`
    : `${image.repository}:${image.tag}`;
}
