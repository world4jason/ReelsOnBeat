import { type AssetLookup, type Ctx2D, type Scene, stageFor, type Template } from '../templates/contract';

/** Draw a frame for both preview and export. */
export function renderFrame(
  ctx: Ctx2D,
  frame: number,
  scene: Scene,
  tpl: Template,
  assets: AssetLookup,
  scale: number,
): void {
  const stage = stageFor(tpl);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = '#111';
  ctx.fillRect(0, 0, stage.width, stage.height);
  ctx.save();
  tpl.draw(ctx, frame, scene, assets, scale);
  ctx.restore();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
}
