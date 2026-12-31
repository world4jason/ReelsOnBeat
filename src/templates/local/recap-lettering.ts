import type { Ctx2D, Scene } from '../contract';
import { fitText } from '../shared/draw';

// Reference lettering, traced independently so editing either line keeps the other.
const recap = [
  'M47 30H140C181 30 201 48 201 74Q201 118 144 122C192 126 190 181 224 211H163C143 183 137 141 106 128V169Q106 196 114 211H47Q55 192 55 166V77Q55 49 47 30Z M106 40V115H124Q147 115 147 77Q147 40 123 40Z',
  'M280 146Q283 185 316 184Q339 184 355 172Q345 214 294 214C254 214 227 190 227 147C227 105 253 81 294 81Q358 81 358 146Z M279 138L311 128Q311 93 296 93Q277 93 279 138Z',
  'M488 137Q462 94 436 93C414 92 417 144 425 164Q437 199 495 173Q482 214 435 214C395 214 367 191 367 149C367 107 392 81 439 81Q466 81 488 91Z',
  'M518 90Q544 81 576 81Q631 81 631 123V170Q631 195 648 187Q644 214 616 214Q592 214 585 196Q570 214 546 214Q506 214 506 173Q506 118 583 134V108Q583 73 518 130Z M583 144Q556 140 556 167Q556 196 583 185Z',
  'M654 84L710 78V99Q724 81 747 81C783 81 797 110 797 146C797 193 774 214 747 214Q724 214 710 199V220Q710 245 719 262H655Q663 246 663 220V129Q663 103 654 84Z M710 110V188Q746 202 746 148Q746 96 710 110Z',
].join(' ');

const moments = [
  'M59 234C30 197 75 168 105 172C132 174 91 224 74 258C90 229 132 180 135 197C138 206 112 252 116 252C121 251 148 219 150 229C151 237 136 254 151 247L180 227',
  'M184 228C168 248 169 274 191 247Q197 237 191 231Q204 239 225 225C193 292 263 233 277 234C294 232 273 275 305 247C329 226 318 255 342 247Q371 238 389 228',
  'M379 240C432 224 395 216 381 242C363 277 425 255 466 226C439 281 482 233 499 240C515 249 508 263 566 227',
  'M608 183C592 200 540 267 546 272C552 278 632 242 665 229M544 230Q583 225 609 227',
  'M672 224C642 243 710 237 685 253C661 270 681 246 696 244Q766 229 787 229',
].join(' ');

let headline: Path2D | undefined;
let signature: Path2D | undefined;

export function drawRecapLettering(ctx: Ctx2D, scene: Scene) {
  ctx.save();
  // x=173..548 and y=575..697 on the 720×1280 reference.
  ctx.translate(225, 840);
  ctx.scale(.75, .75);
  ctx.fillStyle = '#fff';
  if (scene.title === 'Recap') {
    headline ??= new Path2D(recap);
    ctx.fill(headline, 'evenodd');
  } else {
    fitText(ctx, scene.title, 420, 137, {
      size: 248, family: 'Georgia, serif', color: '#fff', maxWidth: 750, weight: 700,
    });
  }
  ctx.shadowColor = '#000';
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 2;
  if (scene.subtitle === 'Moments') {
    signature ??= new Path2D(moments);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 4.7;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke(signature);
  } else {
    fitText(ctx, scene.subtitle, 420, 232, {
      size: 114, family: 'Segoe Script, Brush Script MT, cursive', color: '#fff', maxWidth: 750, weight: 400,
    });
  }
  ctx.restore();
}
