import type { Asset } from '@hamdam/db';

/** Images that form the Instagram feed post: the cover (single) or the square cards (short). */
export function feedAssets(type: string, assets: Asset[]): Asset[] {
  const pick =
    type === 'single'
      ? assets.filter((a) => a.kind === 'cover')
      : assets.filter((a) => a.kind === 'short' && a.format === 'square');
  return pick.sort((a, b) => a.index - b.index);
}

export function storyAssets(type: string, assets: Asset[]): Asset[] {
  const pick =
    type === 'single'
      ? assets.filter((a) => a.kind === 'single')
      : assets.filter((a) => a.kind === 'short' && a.format === 'story');
  return pick.sort((a, b) => a.index - b.index);
}
