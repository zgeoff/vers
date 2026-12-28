import type { ChainLink, DeliverInput } from '@vers/play/contract';

export function buildDelivery(input: DeliverInput): DeliverInput {
  const encoder = new TextEncoder();

  const links: Array<ChainLink> = [];
  let bytes = encoder.encode(JSON.stringify({ ...input, links })).length;

  for (const link of input.links) {
    bytes += encoder.encode(JSON.stringify(link)).length + (links.length > 0 ? 1 : 0);

    if (bytes > 256 * 1024 || links.length === 500) {
      break;
    }

    links.push(link);
  }

  return { ...input, links };
}
