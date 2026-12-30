import { DETAIL_HEIGHT, DETAIL_WIDTH, photoDetail } from '../core/photo-detail';

const LARGE_EDGE = 1600;
const SMALL_EDGE = 480;
const CUTOUT_EDGE = 800;
const CUTOUT_SHARE = 0.02;
const JPEG_QUALITY = 0.9;

type Request = {
  file: Blob;
  width?: number;
  height?: number;
  orientation?: number;
  reuseLarge: boolean;
  checkCutout: boolean;
};

type Result = {
  large: Blob;
  small: Blob;
  width: number;
  height: number;
  detail: Uint8Array;
  cutout?: Blob;
};

type DecodedSource = CanvasImageSource & {
  close: () => void;
  width?: number;
  height?: number;
  displayWidth?: number;
  displayHeight?: number;
};

function canvas(width: number, height: number) {
  return new OffscreenCanvas(Math.max(1, width), Math.max(1, height));
}

function dimensions(width: number, height: number, maxEdge: number) {
  const ratio = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio)) };
}

function draw(source: CanvasImageSource, width: number, height: number, ground: string | null) {
  const output = canvas(width, height);
  const context = output.getContext('2d', { alpha: !ground, willReadFrequently: !ground });
  if (!context) throw new Error('cannot create image canvas');
  if (ground) {
    context.fillStyle = ground;
    context.fillRect(0, 0, width, height);
  }
  context.imageSmoothingQuality = Math.max(width, height) > SMALL_EDGE ? 'high' : 'medium';
  context.drawImage(source, 0, 0, width, height);
  return output;
}

async function encode(output: OffscreenCanvas, type: 'image/jpeg' | 'image/png') {
  return output.convertToBlob({ type, quality: type === 'image/jpeg' ? JPEG_QUALITY : undefined });
}

function detailOf(source: OffscreenCanvas) {
  const output = canvas(DETAIL_WIDTH, DETAIL_HEIGHT);
  try {
    const context = output.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('cannot create detail canvas');
    const scale = Math.max(DETAIL_WIDTH / source.width, DETAIL_HEIGHT / source.height);
    const width = source.width * scale;
    const height = source.height * scale;
    context.drawImage(source, (DETAIL_WIDTH - width) / 2, (DETAIL_HEIGHT - height) / 2, width, height);
    return photoDetail(context.getImageData(0, 0, DETAIL_WIDTH, DETAIL_HEIGHT).data);
  } finally {
    output.width = output.height = 0;
  }
}

function isCutout(source: CanvasImageSource, width: number, height: number) {
  const probeSize = dimensions(width, height, 96);
  const probe = draw(source, probeSize.width, probeSize.height, null);
  try {
    const context = probe.getContext('2d', { willReadFrequently: true });
    if (!context) return false;
    const { data } = context.getImageData(0, 0, probe.width, probe.height);
    let clear = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]! < 128) clear++;
    return clear / (data.length / 4) >= CUTOUT_SHARE;
  } finally {
    probe.width = probe.height = 0;
  }
}

async function process(request: Request): Promise<Result> {
  const expected = request.width && request.height
    ? dimensions(request.width, request.height, LARGE_EDGE)
    : undefined;
  let bitmap: DecodedSource;
  let decoder: InstanceType<NonNullable<typeof ImageDecoderCtor>> | undefined;
  const ImageDecoderCtor = (globalThis as typeof globalThis & {
    ImageDecoder?: new (options: { type: string; data: ArrayBuffer; desiredWidth?: number; desiredHeight?: number }) => {
      decode: (options?: { frameIndex?: number }) => Promise<{ image: DecodedSource }>;
      close: () => void;
    };
  }).ImageDecoder;
  if (expected && request.file.type === 'image/jpeg' && request.orientation === 1 && request.file.size <= 16_777_216 && ImageDecoderCtor) {
    try {
      // JPEG decoders can round down to 1/8-scale increments (4032 → 1512
      // for a requested 1600). Start one supported size up, then downsample.
      const width = request.width!;
      const height = request.height!;
      const fraction = Math.min(8, Math.ceil(8 * LARGE_EDGE / Math.max(width, height))) / 8;
      decoder = new ImageDecoderCtor({
        type: 'image/jpeg',
        data: await request.file.arrayBuffer(),
        desiredWidth: Math.ceil(width * fraction),
        desiredHeight: Math.ceil(height * fraction),
      });
      bitmap = (await decoder.decode({ frameIndex: 0 })).image;
      if ((bitmap.displayWidth ?? 0) < expected.width || (bitmap.displayHeight ?? 0) < expected.height) {
        bitmap.close();
        throw new Error('Undersized preview decode');
      }
    } catch {
      decoder?.close();
      decoder = undefined;
      bitmap = await resizedBitmap(request, expected);
    }
  } else {
    bitmap = await resizedBitmap(request, expected);
  }

  let largeCanvas: OffscreenCanvas | undefined;
  let smallCanvas: OffscreenCanvas | undefined;
  let clearCanvas: OffscreenCanvas | undefined;
  const sourceWidth = bitmap.displayWidth ?? bitmap.width ?? request.width ?? 1;
  const sourceHeight = bitmap.displayHeight ?? bitmap.height ?? request.height ?? 1;
  try {
    const size = decoder && expected ? expected : dimensions(sourceWidth, sourceHeight, LARGE_EDGE);
    const outputWidth = size.width;
    const outputHeight = size.height;
    if (request.reuseLarge) {
      largeCanvas = undefined;
    } else {
      largeCanvas = draw(bitmap, outputWidth, outputHeight, '#fff');
    }
    const smallSize = dimensions(outputWidth, outputHeight, SMALL_EDGE);
    smallCanvas = draw(largeCanvas ?? bitmap, smallSize.width, smallSize.height, '#fff');

    if (request.checkCutout && isCutout(bitmap, sourceWidth, sourceHeight)) {
      const clearSize = dimensions(sourceWidth, sourceHeight, CUTOUT_EDGE);
      clearCanvas = draw(bitmap, clearSize.width, clearSize.height, null);
    }

    const detail = detailOf(smallCanvas);
    const [large, small] = await Promise.all([
      request.reuseLarge ? Promise.resolve(request.file) : encode(largeCanvas!, 'image/jpeg'),
      encode(smallCanvas, 'image/jpeg'),
    ]);
    return {
      large,
      small,
      width: request.reuseLarge ? sourceWidth : outputWidth,
      height: request.reuseLarge ? sourceHeight : outputHeight,
      detail,
      ...(clearCanvas && { cutout: await encode(clearCanvas, 'image/png') }),
    };
  } finally {
    bitmap.close();
    decoder?.close();
    if (largeCanvas) largeCanvas.width = largeCanvas.height = 0;
    if (smallCanvas) smallCanvas.width = smallCanvas.height = 0;
    if (clearCanvas) clearCanvas.width = clearCanvas.height = 0;
  }
}

async function resizedBitmap(request: Request, expected?: { width: number; height: number }) {
  if (expected && request.width && request.height && Math.max(request.width, request.height) > LARGE_EDGE) {
    try {
      return await createImageBitmap(request.file, {
        imageOrientation: 'from-image',
        resizeWidth: expected.width,
        resizeHeight: expected.height,
        resizeQuality: 'medium',
      });
    } catch {
      // Older decoders may ignore resize options; the worker canvas still limits retained pixels.
    }
  }
  return createImageBitmap(request.file, { imageOrientation: 'from-image' });
}

const workerScope = globalThis as typeof globalThis & {
  addEventListener: (type: 'message', listener: (event: MessageEvent<Request>) => void) => void;
  postMessage: (message: unknown) => void;
};

workerScope.addEventListener('message', (event) => {
  void process(event.data).then(
    (result) => workerScope.postMessage({ type: 'done', result }),
    (error: unknown) => workerScope.postMessage({ type: 'error', error: error instanceof Error ? error.message : String(error) }),
  );
});
