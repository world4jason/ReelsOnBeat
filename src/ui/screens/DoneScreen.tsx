import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DOMAIN } from '../../config/brand';
import type { Dictionary } from '../../i18n';
import { detectInApp, isIos } from '../../platform/env';
import {
  canShareVideo,
  type ShareOutcome,
  shareLink,
  shareVideo,
  videoFile,
} from '../../platform/share';
import type { Result } from '../editor-state';
import { formatDurationClock } from '../../core/duration';
import Icon from '../Icon';
import InAppBanner from '../InAppBanner';
import { bitrateLabel, sizeLabel } from './ExportQualityEstimate';

const PRIMARY = 'kit-button kit-primary w-full';
const SECONDARY = 'kit-button kit-secondary w-full';

export default function DoneScreen({
  t,
  result,
  templateLabel,
  soundtrack,
  hasVideo,
  notice,
  onBack,
  onReexport,
  onStartOver,
}: {
  t: Dictionary;
  result: Result;
  templateLabel: string;
  soundtrack?: 'music' | 'local' | 'recap' | 'none';
  hasVideo: boolean;
  /** Why the video was not kept in history. */
  notice: string | null;
  onBack: () => void;
  onReexport: () => void;
  onStartOver: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [posterLoaded, setPosterLoaded] = useState(false);
  const [videoLoaded, setVideoLoaded] = useState(false);
  const [showPoster, setShowPoster] = useState(true);
  const [landscape, setLandscape] = useState(false);
  const [outcome, setOutcome] = useState<ShareOutcome | null>(null);
  const sharing = useRef(false);
  /** What the link row says once a tap had to do without the share sheet. */
  const [linkLabel, setLinkLabel] = useState<string | null>(null);
  const linking = useRef(false);
  const file = useMemo(() => videoFile(result.blob, result.fileName), [result.blob, result.fileName]);
  const [canShare] = useState(() => canShareVideo(file));
  // «儲存影片» is what the share sheet of an iPhone or iPad calls it. Elsewhere the menu may have no such item, so
  // there the share sheet is for sending the video, and downloading is how to save it.
  const [namesSaveItem] = useState(isIos);
  const [inApp] = useState(() => detectInApp(navigator.userAgent) !== null);
  // Downloading is the main action when saving through the share sheet is not on offer or did not work.
  const downloadFirst = !canShare || !namesSaveItem || outcome === 'failed';

  const playPreview = useCallback(() => {
    const el = video.current;
    if (!el) return;
    if (typeof el.requestVideoFrameCallback === 'function') {
      el.requestVideoFrameCallback(() => setShowPoster(false));
    } else {
      requestAnimationFrame(() => requestAnimationFrame(() => setShowPoster(false)));
    }
    void el.play().catch(() => setPlaying(false));
  }, []);

  useEffect(() => {
    if (posterLoaded && videoLoaded) playPreview();
  }, [posterLoaded, videoLoaded, playPreview]);

  function share() {
    if (sharing.current) return;
    sharing.current = true;
    void shareVideo(file).then((next) => {
      sharing.current = false;
      setOutcome(next);
    });
  }

  function sendLink() {
    if (linking.current) return;
    linking.current = true;
    // The public home page in this page's language, whichever host served this one.
    const url = `https://${DOMAIN}${location.pathname}`;
    void shareLink(t.inviteText, url).then((next) => {
      linking.current = false;
      if (next === 'copied') setLinkLabel(t.copied);
      if (next === 'failed') setLinkLabel(url);
    });
  }

  const shareSheet = canShare && (
    <div>
      <button type="button" onClick={share} className={downloadFirst ? SECONDARY : PRIMARY}>
        <Icon name="share" className="size-5" />
        {namesSaveItem ? t.saveToAlbum : t.sendVideo}
      </button>
      {/* UNVERIFIED: the share sheet's wording needs a check on a phone. */}
      {namesSaveItem && (
        <p data-testid="save-hint" className="pt-1.5 pb-1 text-center text-[13px] leading-4.5 text-kit-text-2">
          {t.saveVideoHint}
        </p>
      )}
    </div>
  );
  const download = (
    <a
      href={result.url}
      download={result.fileName}
      data-primary={downloadFirst}
      className={downloadFirst ? PRIMARY : SECONDARY}
    >
      <Icon name="save" className="size-5" />
      {t.downloadFile}
    </a>
  );

  return (
    <div className="enter-screen fixed inset-0 flex justify-center bg-black">
      <div className="focus-inset flex w-full max-w-md flex-col overflow-y-auto pt-[env(safe-area-inset-top)]">
        <header className="grid min-h-12 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-1 px-1">
          <button
            type="button"
            onClick={onBack}
            aria-label={t.returnToEdit}
            title={t.returnToEdit}
            className="focus-inset flex min-h-11 items-center gap-1 rounded-full px-1 text-xs font-semibold active:opacity-50"
          >
            <Icon name="chevronLeft" className="size-6 shrink-0" />
            <span>{t.returnToEdit}</span>
          </button>
          <h1 className="text-center text-base font-semibold">{t.videoReady}</h1>
          <button
            type="button"
            onClick={onStartOver}
            className="focus-inset min-h-11 justify-self-end rounded-lg px-2 text-sm font-semibold text-kit-blue active:opacity-50"
          >
            {t.startOver}
          </button>
        </header>

        <div className="mx-4 mt-1 grid min-h-40 flex-1 place-items-center [container-type:size]">
          <div className={`relative overflow-hidden rounded-lg bg-kit-surface-2 ring-1 ring-white/10 ${
            landscape ? 'aspect-video w-[min(100cqw,177.7778cqh)]' : 'aspect-9/16 w-[min(56.25cqh,100cqw)]'
          }`}>
            <video
              ref={video}
              src={result.url}
              poster={result.poster}
              preload="auto"
              onLoadedData={() => setVideoLoaded(true)}
              muted={muted}
              loop
              playsInline
              onLoadedMetadata={event => setLandscape(event.currentTarget.videoWidth > event.currentTarget.videoHeight)}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onClick={() => video.current?.pause()}
              className="size-full cursor-pointer object-cover"
              style={{ ...(landscape ? { objectFit: 'contain' } : undefined), visibility: posterLoaded ? 'visible' : 'hidden' }}
            />
            {/* oxlint-disable-next-line nextjs/no-img-element -- in-memory first-frame poster captured from the export canvas. */}
            <img
              src={result.poster}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 size-full"
              onLoad={() => setPosterLoaded(true)}
              onError={() => { setPosterLoaded(true); setShowPoster(false); }}
              style={{ objectFit: landscape ? 'contain' : 'cover', visibility: showPoster ? 'visible' : 'hidden' }}
            />
            {soundtrack && (
              <button
                type="button"
                aria-label={muted ? t.listen : t.mute}
                className="absolute right-2 bottom-7 grid size-11 place-items-center rounded-full bg-black/50"
                onClick={() => {
                  const el = video.current!;
                  el.muted = !muted;
                  setMuted(el.muted);
                  if (!el.muted) playPreview();
                }}
              >
                <Icon name={muted ? 'muted' : 'sound'} className="size-5" />
              </button>
            )}
            {!playing && (
              <button
                type="button"
                aria-label={t.play}
                onClick={playPreview}
                className="absolute top-1/2 left-1/2 grid size-14 -translate-1/2 place-items-center rounded-full bg-black/40 hover:bg-black/60"
              >
                <Icon name="play" filled className="size-6" />
              </button>
            )}
          </div>
        </div>

        <p className="px-4 py-3 text-center text-[13px] text-kit-text-2 tabular-nums">
          {t.actualFileInfo
            .replace('{resolution}', `${result.quality === 2160 ? '4K' : `${result.quality}p`}${result.width && result.height ? ` (${result.width} × ${result.height})` : ''}`)
            .replace('{duration}', t.durationLabel.replace('{n}', formatDurationClock(result.seconds)))
            .replace('{size}', sizeLabel(result.outputBytes ?? result.blob.size))
            .replace('{bitrate}', bitrateLabel(result.averageBitrate ?? (result.blob.size * 8 / Math.max(0.001, result.seconds))))}
        </p>
        <p className="mx-4 -mt-2 mb-3 text-center text-xs text-kit-text-2 break-words">
          {t.resultDetails.replace('{name}', result.fileName).replace('{template}', templateLabel)}
        </p>
        {result.bitrateRangeMet === false && <output className="mx-4 mb-2 rounded-lg bg-amber-100 px-3 py-2 text-xs font-semibold text-amber-900">
          {t.bitrateRangeNotice}
        </output>}
        <p className="mx-4 mb-3 text-center text-xs leading-5 text-kit-text-2">{t.shareCompressionNotice}</p>

        {notice && (
          <p role="alert" data-testid="history-notice" className="mx-4 mb-3 rounded-lg bg-kit-surface px-3 py-2.5 text-sm">
            {notice}
          </p>
        )}
        <InAppBanner t={t} canStay={false} note={t.inAppDoneNote} />
        <div className="shrink-0 border-t border-kit-line px-4 pt-4 pb-[max(16px,env(safe-area-inset-bottom))]">
          <div className="flex flex-col gap-2">
            {namesSaveItem ? shareSheet : download}
            {namesSaveItem ? download : shareSheet}
          </div>
          <p role="status" className="pt-2 text-center text-sm empty:hidden">
            {outcome === 'shared' && t.shared}
            {outcome === 'failed' && (inApp ? t.inAppShareFailed : t.shareFailed)}
          </p>
          <button
            type="button"
            onClick={sendLink}
            className="kit-button mt-1 w-full text-kit-blue select-all hover:text-kit-blue-hi"
          >
            {linkLabel ?? t.shareSite}
          </button>
          <button type="button" onClick={onReexport} className={SECONDARY}>
            {t.changeQualityAndExport}
          </button>
          <p className="flex items-start justify-center gap-2 pt-1 text-[13px] leading-4.5 text-pretty text-kit-text-2">
            <Icon name="music" className="mt-px size-4" />
            {soundtrack
              ? soundtrack === 'none' ? t.noMusicExported
                : `${soundtrack === 'local' ? t.localTrack : soundtrack === 'recap' ? t.recapMusic : t.musicIncluded}${hasVideo ? ` ${t.videoAudioMuted}` : ''}`
              : t.musicTip}
          </p>
        </div>
      </div>
    </div>
  );
}
