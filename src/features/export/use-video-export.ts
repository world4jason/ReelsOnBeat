import { useEffect, useRef, type Dispatch } from 'react';
import { BitmapCache } from '../../media/bitmap-cache';
import { EncoderError, exportVideo, probeExport } from '../../media/exporter';
import { DEFAULT_EXPORT_QUALITY, exportDimensions, FALLBACK_EXPORT_QUALITY, type ExportQuality } from '../../core/export-size';
import { blobOfTier } from '../../media/photo-pipeline';
import { keepScreenAwake } from '../../platform/wake-lock';
import { LOCAL_DRAFT_ID } from '../../storage/history';
import { stageFor, type Scene, type Template } from '../../templates/contract';
import type { Action, EditorState, Result } from '../../ui/editor-state';

type VideoExportOptions = {
  state: EditorState;
  dispatch: Dispatch<Action>;
  onCloseSheet: () => void;
  onSucceeded: (snapshot: EditorState, result: Result, projectId: string) => void | Promise<void>;
};

/** Owns browser capability checks and the cancellable encode lifecycle. */
export function useVideoExport({ state, dispatch, onCloseSheet, onSucceeded }: VideoExportOptions) {
  const exporting = useRef<AbortController | null>(null);
  const lastQuality = useRef<ExportQuality>(DEFAULT_EXPORT_QUALITY);
  const latest = useRef({ state, dispatch, onCloseSheet, onSucceeded });
  latest.current = { state, dispatch, onCloseSheet, onSucceeded };

  useEffect(() => {
    let live = true;
    // Keep the three-frame colour encode/decode out of import and playback.
    void probeExport().then((probe) => {
      if (live && !probe.ok) latest.current.dispatch({ type: 'unsupported', reason: probe.reason });
    });
    return () => { live = false; };
  }, []);

  useEffect(() => () => exporting.current?.abort(), []);

  async function start(outputScene: Scene, tpl: Template, quality: ExportQuality, fileName: string) {
    const { state: snapshot, dispatch: send, onCloseSheet: closeSheet, onSucceeded: succeeded } = latest.current;
    if (exporting.current) return;
    const controller = new AbortController();
    lastQuality.current = quality;
    exporting.current = controller;
    closeSheet();
    send({ type: 'exportStarted' });

    const allowSleep = keepScreenAwake();
    let wasHidden = document.visibilityState === 'hidden';
    const watch = () => { wasHidden ||= document.visibilityState === 'hidden'; };
    document.addEventListener('visibilitychange', watch);
    const byId = new Map(snapshot.photos.map((photo) => [photo.id, photo]));
    const targetSize = exportDimensions(stageFor(tpl), quality);
    const assets = new BitmapCache(
      (id, tier, sample) => blobOfTier(byId.get(id)!, tier, sample, true),
      (id) => byId.get(id),
      quality,
      targetSize,
    );
    let tidied = false;
    const tidy = () => {
      if (tidied) return;
      tidied = true;
      assets.clear();
      allowSleep();
      document.removeEventListener('visibilitychange', watch);
    };
    controller.signal.addEventListener('abort', tidy, { once: true });
    // The progress bar shows whole percentages. An encoder retry must not
    // replay old percentages or trigger a React update for every frame.
    let shown = 0;
    let finalPass = false;
    try {
      const outcome = await exportVideo({
        scene: outputScene,
        tpl,
        assets,
        signal: controller.signal,
        quality,
        onProgress: (done, total) => {
          // A bitrate retry follows a complete first pass. Reserve the final
          // four progress steps for this pass and label frame completion as finalizing.
          if (done === 1 && shown === 90) finalPass = true;
          const percent = finalPass ? 90 + Math.floor(done / total * 4) : Math.floor(done / total * 90);
          if (controller.signal.aborted || percent <= shown) return;
          shown = percent;
          send({ type: 'exportProgressed', percent });
        },
      });
      if (controller.signal.aborted) return;
      if (outcome.kind === 'ok') {
        if (outcome.poster) {
          const poster = new Image();
          poster.src = outcome.poster;
          try { await poster.decode(); }
          catch { /* The video remains the authoritative preview when a poster cannot be decoded. */ }
        }
        if (controller.signal.aborted) return;
        const result: Result = {
          blob: outcome.blob,
          url: URL.createObjectURL(outcome.blob),
          seconds: outcome.durationSec,
          quality: outcome.quality,
          fileName,
          poster: outcome.poster,
          audioIncluded: outcome.audioIncluded,
          outputBytes: outcome.outputBytes,
          averageBitrate: outcome.averageBitrate,
          averageVideoBitrate: outcome.averageVideoBitrate,
          width: outcome.width,
          height: outcome.height,
          bitrateRangeMet: outcome.bitrateRangeMet,
        };
        const projectId = snapshot.projectId && snapshot.projectId !== LOCAL_DRAFT_ID ? snapshot.projectId : crypto.randomUUID();
        send({ type: 'exportSucceeded', result, projectId });
        // A slow IndexedDB write must not hold the finished video behind the
        // export screen. Persistence reports failures through its own UI.
        void Promise.resolve().then(() => succeeded(snapshot, result, projectId))
          .catch((error: unknown) => console.warn(error));
      } else if (outcome.kind === 'unsupported') {
        if (quality > FALLBACK_EXPORT_QUALITY && outcome.reason === 'no-avc') send({ type: 'exportFailed', failure: 'quality' });
        else send({ type: 'unsupported', reason: outcome.reason });
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      console.error(error);
      const stalled = error instanceof EncoderError && error.stalled;
      // A cached capability probe can succeed even when the encoder rejects
      // the configuration on setup or the first submitted frame.
      const canTryLower = quality > FALLBACK_EXPORT_QUALITY && error instanceof EncoderError
        && error.stage !== 'finalize' && shown === 0;
      const failure = stalled ? (wasHidden ? 'restart' : 'stalled') : canTryLower ? 'quality' : 'error';
      send({ type: 'exportFailed', failure });
    } finally {
      tidy();
      if (exporting.current === controller) exporting.current = null;
    }
  }

  function cancel() {
    exporting.current?.abort();
    exporting.current = null;
    latest.current.dispatch({ type: 'exportCancelled' });
  }

  return { start, cancel, isRunning: () => exporting.current !== null, lastQuality };
}
