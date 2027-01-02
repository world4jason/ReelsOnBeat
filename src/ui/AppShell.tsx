'use client';

import { renderedTimeline } from './screens/timeline-model';
import { mediaUsage } from '../templates/media-usage';
import { editorTemplate } from '../templates/editor-template';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { dictionaries, fill, type Locale, videoStrings } from '../i18n';
import type { TimelineAudio } from '../media/timeline-audio';
import type { ExportQuality } from '../core/export-size';
import { exportFileName } from '../core/export-filename';
import { editorScene } from './editor-scene';
import { isRecap } from '../templates/adjustments';
import { requiredMedia } from '../templates/media-requirements';
import { getTemplateLimit } from './template-limits';
import type { PhotoFraming, TemplateId, VideoEdit } from '../templates/contract';
import { drawsCaption, templates } from '../templates/registry';
import AlertDialog, { ALERT_ROW, returnTarget } from './AlertDialog';
import { fieldLabels } from './field-labels';
import { loadTrialFiles } from './sample-photos';
import { markTrialChoiceMade } from './trial-preference';
import { buildScene, initialState, NEW_PROJECT_EXPORT_QUALITY, reducer } from './editor-state';
import DoneScreen from './screens/DoneScreen';
import DraftsTab from './screens/DraftsTab';
import EditorScreen from './screens/EditorScreen';
import { CinemaCopyMode, DEFAULT_CINEMA_COPY } from './screens/CinemaCopyMode';
import { cinemaProfileIndex, cinemaYears } from '../templates/cinema';
import FailedAlert from './screens/FailedAlert';
import GuideTab from './screens/GuideTab';
import HomeScreenSheet from './HomeScreenSheet';
import HomeScreen from './screens/HomeScreen';
import MediaLibraryTab from './screens/MediaLibraryTab';
import PairSheet from './screens/PairSheet';
import { mediaRangeHint } from './screens/media-hint';
import PhotoSheet from './screens/PhotoSheet';
import ProjectScreen from './screens/ProjectScreen';
import PreparingScreen from './screens/PreparingScreen';
import { QuoteFields } from './screens/QuoteFields';
import StudioShell from './StudioShell';
import { CaptionMode, CreditsMode, TitleMode } from './screens/TextMode';
import filmCredits from '../templates/local/credits-default.json';
import endCredits from '../templates/local/end-roll-default.json';
import finaleCredits from '../templates/local/year-finale-default.json';
import altCredits from '../templates/local/year-finale-alt-default.json';
import UnsupportedScreen from './screens/UnsupportedScreen';
import Toasts from './Toasts';
import { useHistory } from './use-history';
import { LOCAL_DRAFT_ID } from '../storage/history';
import { useMediaImport } from '../features/import/use-media-import';
import { useMediaLibrary } from '../features/media-library/use-media-library';
import { useVideoExport } from '../features/export/use-video-export';
import { useDraftStorage } from '../features/drafts/use-draft-storage';
import { useProjectNavigation } from '../features/navigation/use-project-navigation';
import { useNewProjectGuard } from '../features/navigation/use-new-project-guard';
import { useTemplateSelection } from '../features/templates/use-template-selection';
import { countUsage } from '../platform/usage';
import { templateName } from './template-names';
import OnboardingCoach, { resetOnboardingProgress } from './OnboardingCoach';

export default function AppShell({ locale }: { locale: Locale }) {
  const t = dictionaries[locale];
  const [state, dispatch] = useReducer(reducer, initialState);
  const [swapped, setSwapped] = useState(false);
  const [pairsOpen, setPairsOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [storyOpen, setStoryOpen] = useState(false);
  const [exportSettingsOpen, setExportSettingsOpen] = useState(false);
  const [tutorialReset, setTutorialReset] = useState(0);
  const [captionId, setCaptionId] = useState<string | null>(null);
  const [localAudio, setLocalAudio] = useState<TimelineAudio>();
  const [titleOpen, setTitleOpen] = useState(false);
  const [exportName, setExportName] = useState('');
  const [openExportOnReturn, setOpenExportOnReturn] = useState(false);
  const exportQuality = state.exportQuality;
  const setExportQuality = useCallback((quality: ExportQuality) => dispatch({ type: 'exportQualitySet', quality }), []);
  /** The close button, while the question it asks is up. */
  const [partialExport, setPartialExport] = useState<{
    quality: ExportQuality; fileName: string; used: number; trigger: HTMLElement | null;
  } | null>(null);
  const [leaving, setLeaving] = useState<{ trigger: HTMLElement | null } | null>(null);
  const leavingRef = useRef(leaving);
  const [appended, setAppended] = useState(false);
  /** Counts the wishes to open something, so that a record read too late is dropped. */
  const opening = useRef(0);
  const [hevcFailures, setHevcFailures] = useState<string[]>([]);
  const mediaLibrary = useMediaLibrary(setHevcFailures);
  const mediaImport = useMediaImport({
    state,
    locale,
    dispatch,
    openingRef: opening,
    onHevcFailure: setHevcFailures,
    onAppended: setAppended,
    onCloseSheet: () => setSheetOpen(false),
    onResetQuality: () => dispatch({ type: 'exportQualitySet', quality: NEW_PROJECT_EXPORT_QUALITY }),
  });
  const navigation = useProjectNavigation({
    state,
    openingRef: opening,
    onBackAttempt: () => { if (!leavingRef.current) setLeaving({ trigger: null }); },
  });
  const { ready, tab } = navigation;
  const draftStorage = useDraftStorage({ state, dispatch, locale, openingRef: opening });
  const {
    localDraft, localDraftRef, draftReady, draftCheckFailed, draftSaving, draftFailed,
    draftDiscarding, draftDiscardFailed,
  } = draftStorage;
  const newProjectGuard = useNewProjectGuard({
    phase: state.phase,
    samplePreview: state.samplePreview,
    draftReady,
    hasDraft: () => localDraftRef.current !== null,
    draftVersion: localDraft
      ? `${localDraft.updatedAt}:${localDraft.templateId}:${localDraft.title ?? ''}:${localDraft.photos.length}`
      : null,
    draftCheckFailed,
  });
  const { replaceDraftAction, draftActionTrigger } = newProjectGuard;
  const selectTemplate = useTemplateSelection(dispatch);
  const history = useHistory(state.phase === 'home');
  const url = state.result?.url;
  const { templateId, subtitle, credits, photos, seed, pairGroups, cinemaCopy } = state;
  const removalMinimum = getTemplateLimit(templateId, state.adjustments[templateId]).min;
  const alternate = templateId === 'year-finale' && state.adjustments[templateId]?.variant === 1;
  const defaultYear = templateId === 'year-finale' && !alternate ? '2027' : '2026';
  const title = state.title ?? (templateId === 'year-finale' ? defaultYear : null);
  const creditsDefault = templateId === 'year-finale' ? (alternate ? altCredits : finaleCredits)
    : templateId === 'end-roll' ? endCredits : templateId === 'credits' ? filmCredits : undefined;
  const videoLocale = state.videoLocale ?? locale;
  const scene = useMemo(
    () => ({
      ...buildScene({ templateId, title, subtitle, credits, photos, seed, pairGroups, cinemaCopy }, videoLocale),
      localAudio: templateId === 'timeline' ? localAudio : undefined,
      musicDisabled: state.musicDisabled,
    }),
    [templateId, title, subtitle, credits, photos, seed, pairGroups, cinemaCopy, videoLocale, localAudio, state.musicDisabled],
  );
  const videoExport = useVideoExport({
    state,
    dispatch,
    onCloseSheet: () => setSheetOpen(false),
    onSucceeded: async (snapshot, result, projectId) => {
      const cleanupEpoch = draftStorage.exportCleanupToken();
      const saved = await history.save(snapshot, projectId, snapshot.videoLocale ?? locale, {
        seconds: result.seconds,
        bytes: result.outputBytes ?? result.blob.size,
        quality: result.quality,
      });
      if (saved) await draftStorage.removeAfterExport(snapshot, cleanupEpoch);
    },
  });
  useEffect(() => {
    if (state.phase === 'edit') countUsage('open', templateId);
  }, [state.phase, templateId]);
  const captioned = photos.findIndex((photo) => photo.id === captionId);
  const removed = state.removed?.photo;
  const kept = useRef(photos);
  kept.current = photos;
  leavingRef.current = leaving;

  useEffect(() => {
    if (url) return () => URL.revokeObjectURL(url);
  }, [url]);
  // A deleted photo's thumbnail lives for as long as the photo can be put back, and no longer.
  useEffect(() => {
    if (removed)
      return () => {
        if (!kept.current.some((photo) => photo.id === removed.id)) URL.revokeObjectURL(removed.thumb);
      };
  }, [removed]);

  function launchPicker(templateId?: TemplateId) {
    mediaImport.launchPicker(templateId);
  }
  function openPicker(templateId?: TemplateId) {
    newProjectGuard.requestNewProject(() => launchPicker(templateId));
  }
  const pick = () => openPicker();
  const replayTutorial = () => {
    resetOnboardingProgress();
    setTutorialReset(value => value + 1);
    navigation.openTab('home');
  };
  function launchReplacement(index?: number) {
    mediaImport.launchReplacement(index);
  }
  function replace(index?: number) {
    newProjectGuard.requestNewProject(() => launchReplacement(index));
  }

  function startFromLibrary(wantedTemplate?: TemplateId) {
    if (mediaLibrary.items.length === 0) {
      openPicker(wantedTemplate);
      return;
    }
    newProjectGuard.requestNewProject(() => {
      opening.current += 1;
      const [nextSeed] = crypto.getRandomValues(new Uint32Array(1));
      const editorPhotos = mediaLibrary.cloneForEditor();
      setAppended(false);
      setExportName('');
      setLocalAudio(undefined);
      navigation.clearHashForEditor();
      dispatch({ type: 'startedFromLibrary', photos: editorPhotos, seed: nextSeed!, templateId: wantedTemplate, locale });
    });
  }

  async function trySamples(id: TemplateId, signal: AbortSignal): Promise<boolean> {
    const turn = ++opening.current;
    try {
      const files = await loadTrialFiles(id);
      if (signal.aborted || turn !== opening.current || mediaImport.isReading()) return false;
      const imported = await mediaImport.addSampleFiles(files, id);
      if (imported) markTrialChoiceMade();
      return imported;
    } catch {
      return false;
    }
  }

  function replaceTrialMedia() {
    newProjectGuard.requestNewProject(() => mediaImport.launchPicker(undefined, true));
  }
  const expireToast = useCallback((id: number) => dispatch({ type: 'toastExpired', id }), []);
  const dropRemoval = useCallback(() => dispatch({ type: 'removalDropped' }), []);

  function closeSheet() {
    setSheetOpen(false);
    dropRemoval();
  }

  async function make(quality: ExportQuality = exportQuality, name: string = exportName, confirmed = false) {
    // A second tap can arrive before the button is gone.
    const value = state.adjustments[templateId];
    const outputScene = editorScene(scene, value);
    if (videoExport.isRunning() || state.importStage === 'usable' || state.photos.length < requiredMedia(outputScene, state.samplePreview)) return;
    if (templateId === 'pairs' && pairGroups?.some(group => !group.length)) {
      setPairsOpen(true);
      return;
    }
    const tpl = editorTemplate(templates[scene.templateId], outputScene);
    const fileName = exportFileName(name);
    if (!confirmed) {
      const { used } = mediaUsage(tpl, outputScene, renderedTimeline(tpl, outputScene));
      if (used < photos.length) {
        setPartialExport({ quality, fileName, used, trigger: document.activeElement instanceof HTMLElement ? document.activeElement : null });
        return;
      }
    }
    await videoExport.start(outputScene, tpl, quality, fileName);
  }

  function startOver() {
    draftStorage.resetForStartOver();
    setAppended(false);
    setExportName('');
    setLocalAudio(undefined);
    for (const photo of state.photos) URL.revokeObjectURL(photo.thumb);
    dispatch({ type: 'startedOver' });
  }

  async function returnToEditor() {
    draftStorage.invalidateExportCleanup();
    if (!state.samplePreview) await draftStorage.saveDraft(state).catch(() => {});
    dispatch({ type: 'resultClosed' });
  }

  function returnToExportSettings() {
    draftStorage.invalidateExportCleanup();
    setOpenExportOnReturn(true);
    dispatch({ type: 'resultClosed' });
  }

  async function resumeDraft() {
    const turn = ++opening.current;
    const saved = await history.load(LOCAL_DRAFT_ID);
    if (!saved || turn !== opening.current) return;
    draftStorage.restoreBaseline(saved);
    const restored = saved.photos.map((photo) => ({ ...photo, thumb: URL.createObjectURL(photo.small) }));
    navigation.clearHashForEditor();
    dispatch({ type: 'restored', project: saved.project, photos: restored });
  }

  async function leaveEditor() {
    if (!await draftStorage.saveBeforeLeave(state)) return;
    setLeaving(null);
    navigation.returnToTab('drafts');
    startOver();
  }

  async function discardEditor() {
    if (!await draftStorage.discardDraft()) return;
    setLeaving(null);
    navigation.returnToTab(localDraftRef.current ? 'drafts' : 'home');
    startOver();
  }

  async function reopenSavedProject(id: string) {
    const turn = ++opening.current;
    const saved = await history.load(id);
    // Asked before any thumbnail URL is made: a record that is not shown must leave none behind.
    if (!saved || turn !== opening.current) return;
    const restored = saved.photos.map((photo) => ({ ...photo, thumb: URL.createObjectURL(photo.small) }));
    navigation.clearHashForEditor();
    dispatch({ type: 'restored', project: saved.project, photos: restored });
  }

  function reopen(id: string) {
    newProjectGuard.requestNewProject(() => { void reopenSavedProject(id); });
  }

  const historyNotice = history.unavailable
    ? t.historyUnavailable
    : history.openFailed
      ? t.historyOpenFailed
      : history.deleteFailed
        ? t.historyDeleteFailed
        : null;

  const draftsCount = localDraft ? 1 : 0;
  const replaceDraftBody = draftCheckFailed
    ? t.draftCheckBody
    : localDraft
      ? t.replaceDraftBody
        .replace(/\{title\}|\{template\}|\{count\}/g, (placeholder) => {
          if (placeholder === '{title}') return localDraft.title || videoStrings(localDraft.locale).title;
          if (placeholder === '{template}') return templateName(locale, t, localDraft.templateId);
          return fill(t.photosCount, localDraft.photos.length);
        })
      : t.replaceDraftFallback;
  const lastSavedTime = localDraft ? new Date(localDraft.updatedAt) : null;
  const lastSavedClock = lastSavedTime
    ? `${String(lastSavedTime.getHours()).padStart(2, '0')}:${String(lastSavedTime.getMinutes()).padStart(2, '0')}`
    : '';
  const draftSaveStatus = draftFailed
    ? { state: 'failed' as const, label: t.draftStatusFailed }
    : draftSaving
      ? { state: 'saving' as const, label: t.draftStatusSaving }
      : localDraft
        ? { state: 'saved' as const, label: t.draftStatusSaved.replace('{time}', lastSavedClock) }
        : { state: 'pending' as const, label: t.draftStatusPending };
  const lastSavedStatus = localDraft
    ? `${t.lastAutoSaved.replace('{time}', lastSavedClock)}${draftSaving ? ` · ${t.draftSaving}` : ''}`
    : draftSaving ? t.draftSaving : t.notSavedYet;

  // Photos being added count after the ones already there.
  const before = state.photos.length;
  // The first screen is there at once; only one that replaces another fades in.
  if (!swapped && state.phase !== 'home') setSwapped(true);

  return (
    <main lang={locale} data-swapped={swapped || undefined}
      data-import-state={state.importStage === 'none' ? undefined : state.importStage}
      data-import-progress-done={state.importStage === 'usable' ? state.progress.done : undefined}
      data-import-progress-total={state.importStage === 'usable' ? state.progress.total : undefined}>
      {ready && (
        <input
          ref={mediaImport.input}
          type="file"
          accept="image/*,video/*"
          multiple
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            // Cleared, so picking the same files again still fires.
            event.target.value = '';
            if (files.length > 0) {
              void mediaImport.addFiles(files).then(imported => {
                if (imported) markTrialChoiceMade();
              }).catch(() => {});
            }
          }}
        />
      )}

      {state.unsupported ? (
        <UnsupportedScreen t={t} reason={state.unsupported} />
      ) : (
        <>
          {state.phase === 'home' && (
            <StudioShell
              locale={locale}
              t={t}
              ready={ready}
              pickReady={ready && draftReady}
              tab={tab}
              onTab={(nextTab) => navigation.openTab(nextTab)}
              onPick={() => openPicker()}
              mediaCount={mediaLibrary.items.length}
              draftsCount={draftsCount}
              inert={storyOpen}
            >
              {tab === 'home' && (
                <HomeScreen
                  t={t}
                  locale={locale}
                  ready={ready && draftReady}
                  libraryPhotos={mediaLibrary.items}
                  onPick={openPicker}
                  onUseLibrary={startFromLibrary}
                  onOpenMedia={() => navigation.openTab('media')}
                  onSamples={trySamples}
                  onStoryOpenChange={setStoryOpen}
                  notice={historyNotice}
                />
              )}
              {tab === 'guide' && (
                <GuideTab
                  locale={locale}
                  onReplayTutorial={replayTutorial}
                  onBrowseTemplates={() => navigation.openTab('home')}
                  onOpenMedia={() => navigation.openTab('media')}
                  onOpenAI={() => navigation.openTab('ai')}
                />
              )}
              {tab === 'media' && (
                <MediaLibraryTab
                  locale={locale}
                  t={t}
                  items={mediaLibrary.items}
                  importing={mediaLibrary.importing}
                  progress={mediaLibrary.progress}
                  error={mediaLibrary.error}
                  notice={mediaLibrary.notice}
                  removedId={mediaLibrary.removed?.photo.id ?? null}
                  onAddFiles={(files) => { void mediaLibrary.addFiles(files); }}
                  onCancelImport={mediaLibrary.cancelImport}
                  onReorder={mediaLibrary.reorder}
                  onRemove={mediaLibrary.remove}
                  onUndoRemove={mediaLibrary.undoRemove}
                  onExpireRemoval={mediaLibrary.expireRemoval}
                  onDismissNotice={mediaLibrary.dismissNotice}
                  onClearAll={mediaLibrary.clearAll}
                  onBrowseTemplates={() => navigation.openTab('home')}
                  onStartNow={() => startFromLibrary()}
                  draftMediaCount={localDraft?.photos.length ?? 0}
                  onResumeDraft={() => { void resumeDraft(); }}
                />
              )}
              {tab === 'drafts' && (
                <DraftsTab
                  locale={locale}
                  t={t}
                  ready={ready && draftReady}
                  draft={localDraft}
                  draftSaving={draftSaving}
                  draftFailed={draftFailed}
                  draftDiscarding={draftDiscarding}
                  draftDiscardFailed={draftDiscardFailed}
                  projects={history.projects}
                  notice={historyNotice}
                  onResumeDraft={() => { void resumeDraft(); }}
                  onDeleteDraft={() => { void draftStorage.deleteSavedDraft(); }}
                  onOpenProject={reopen}
                  onDeleteProject={history.remove}
                  onBrowseTemplates={() => navigation.openTab('home')}
                  onOpenMedia={() => navigation.openTab('media')}
                />
              )}
              {tab === 'ai' && (
                <ProjectScreen
                  locale={locale}
                  embedded
                  onCancel={navigation.leaveProject}
                />
              )}
            </StudioShell>
          )}
          {state.phase === 'preparing' && (
            <PreparingScreen
              t={t}
              photos={[...state.photos, ...state.incoming]}
              done={before + state.progress.done}
              total={before + state.progress.total}
              onCancel={mediaImport.cancelReading}
            />
          )}
          {(state.phase === 'edit' || state.phase === 'exporting') && (
            <EditorScreen
              locale={locale}
              t={t}
              photos={photos}
              quality={exportQuality}
              onQualityChange={setExportQuality}
              exportName={exportName}
              onExportNameChange={setExportName}
              openExportOnReturn={openExportOnReturn}
              onExportSettingsOpened={() => setOpenExportOnReturn(false)}
              onExportSettingsOpenChange={setExportSettingsOpen}
              appended={appended}
              samplePreview={state.samplePreview}
              onReplaceTrialMedia={replaceTrialMedia}
              importing={state.importStage === 'usable'}
              draftSaveStatus={draftSaveStatus}
              importProgress={state.importStage === 'usable' ? state.progress : null}
              onCancelImport={mediaImport.cancelReading}
              scene={scene}
              onAudio={setLocalAudio}
              adjustments={state.adjustments}
              musicDisabled={state.musicDisabled}
              onMusicDisabled={(disabled) => dispatch({ type: 'musicDisabledSet', disabled })}
              onAdjust={(value) => dispatch({ type: 'adjusted', value })}
              covered={sheetOpen || pairsOpen || titleOpen || leaving !== null || partialExport !== null || state.failure !== null}
              percent={state.phase === 'exporting' ? state.percent : null}
              onAdd={pick}
              onReplace={replace}
              onReorder={(from, to) => dispatch({ type: 'reordered', from, to })}
              deletionMinimum={removalMinimum}
              onRemove={(id) => dispatch({ type: 'removed', id })}
              removedId={state.removed?.photo.id ?? null}
              onUndoRemoval={() => dispatch({ type: 'removalUndone' })}
              onRemovalExpire={dropRemoval}
              onOpenPairs={() => setPairsOpen(true)}
              onFramePhoto={(id, framing: PhotoFraming) => dispatch({ type: 'framingSet', id, framing })}
              onVideoEdit={(id, videoEdit: VideoEdit) => dispatch({ type: 'videoEditSet', id, videoEdit })}
              onOpenPhotos={() => setSheetOpen(true)}
              onSetText={(title, subtitle) => dispatch({ type: 'textSet', title, subtitle })}
              onSetCinemaCopy={value => dispatch({ type: 'cinemaCopySet', value })}
              onEditTitle={() => setTitleOpen(true)}
              creditsEditor={templateId === 'keep-smiling' && !titleOpen ? (
                <QuoteFields t={t} inline initial={scene.credits}
                  onDone={text => dispatch({ type: 'creditsSet', title: scene.title, credits: text })} />
              ) : creditsDefault !== undefined && !titleOpen ? (
                <CreditsMode key={defaultYear} inline t={t} defaultYear={defaultYear} initialYear={scene.title}
                  initialCredits={scene.credits ?? creditsDefault} originalCredits={creditsDefault}
                  onDone={(year, nextCredits) => dispatch({ type: 'creditsSet', title: year, credits: nextCredits })} />
              ) : undefined}
              onSelectCinemaYear={(year) => {
                if (year !== scene.title) dispatch({ type: 'textSet', title: year, subtitle: scene.subtitle });
              }}
              onTemplate={selectTemplate}
              onClose={button => state.importStage === 'usable' ? undefined : state.samplePreview ? startOver() : setLeaving({ trigger: button })}
              onMake={make}
              onCancel={videoExport.cancel}
            />
          )}
          {state.phase === 'edit' && pairsOpen && (
            <PairSheet t={t} photos={photos} initial={pairGroups}
              onCancel={() => setPairsOpen(false)}
              onDone={groups => {
                dispatch({ type: 'pairsSet', groups });
                setPairsOpen(false);
              }} />
          )}
          {state.phase === 'edit' && sheetOpen && (
            <PhotoSheet
              rangeHint={mediaRangeHint(templateId, t, state.adjustments[templateId], photos.some(photo => (photo.videoSeconds ?? 0) > 0))}
              limit={getTemplateLimit(templateId, state.adjustments[templateId]).max}
              t={t}
              photos={photos}
              covered={captioned >= 0}
              onAdd={pick}
              onReorder={(from, to) => dispatch({ type: 'reordered', from, to })}
              onCaption={drawsCaption(state.templateId) ? setCaptionId : undefined}
              onRemove={(id) => dispatch({ type: 'removed', id })}
              offer={state.removed?.photo.id ?? null}
              onUndo={() => dispatch({ type: 'removalUndone' })}
              onExpire={dropRemoval}
              onClose={closeSheet}
            />
          )}
          {state.phase === 'edit' && sheetOpen && captioned >= 0 && (
            <CaptionMode
              t={t}
              photo={photos[captioned]!}
              number={captioned + 1}
              onDone={(caption) => {
                dispatch({ type: 'captionSet', id: photos[captioned]!.id, caption });
                setCaptionId(null);
              }}
            />
          )}
          {state.phase === 'edit' && titleOpen && (
            templateId === 'cinema' ? (
              <CinemaCopyMode t={t} initialYear={String(cinemaYears[cinemaProfileIndex(scene.title)])} initialSubtitle={scene.subtitle}
                initialCopy={scene.cinemaCopy ?? {
                  ...DEFAULT_CINEMA_COPY,
                  title: /^\d{4}$/u.test(scene.title.trim()) ? '' : scene.title,
                }}
                onDone={(year, nextSubtitle, nextCopy) => {
                  if (year !== scene.title || nextSubtitle !== scene.subtitle) {
                    dispatch({ type: 'textSet', title: year, subtitle: nextSubtitle });
                  }
                  dispatch({ type: 'cinemaCopySet', value: nextCopy });
                  setTitleOpen(false);
                }} />
            ) : templateId === 'keep-smiling' ? (
              <QuoteFields t={t} initial={scene.credits} onDone={text => {
                dispatch({ type: 'creditsSet', title: scene.title, credits: text });
                setTitleOpen(false);
              }} />
            ) : creditsDefault !== undefined ? (
              <CreditsMode t={t} defaultYear={defaultYear} initialYear={scene.title} initialCredits={scene.credits ?? creditsDefault} originalCredits={creditsDefault}
                initialSubtitle={templateId === 'year-finale' ? scene.subtitle : undefined}
                onUpdate={(year, nextCredits, nextSubtitle) => {
                  if (nextSubtitle !== undefined && nextSubtitle !== scene.subtitle) {
                    dispatch({ type: 'textSet', title: year, subtitle: nextSubtitle });
                  }
                  if (year !== scene.title || nextCredits !== (scene.credits ?? creditsDefault)) {
                    dispatch({ type: 'creditsSet', title: year, credits: nextCredits });
                  }
                }}
                onDone={(year, nextCredits, nextSubtitle) => {
                  if (nextSubtitle !== undefined && nextSubtitle !== scene.subtitle) {
                    dispatch({ type: 'textSet', title: year, subtitle: nextSubtitle });
                  }
                  if (year !== scene.title || nextCredits !== (scene.credits ?? creditsDefault)) {
                    dispatch({ type: 'creditsSet', title: year, credits: nextCredits });
                  }
                  setTitleOpen(false);
                }} />
            ) : (
              <TitleMode
                fields={fieldLabels(templateId, t)}
                t={t}
                initialTitle={scene.title}
                initialSubtitle={scene.subtitle}
                onDone={(nextTitle, nextSubtitle) => {
                  // Unchanged words stay the language's own.
                  if (nextTitle !== scene.title || nextSubtitle !== scene.subtitle) {
                    dispatch({ type: 'textSet', title: nextTitle, subtitle: nextSubtitle });
                  }
                  setTitleOpen(false);
                }}
              />
            )
          )}
          {state.phase === 'done' && state.result && (
            <DoneScreen
              t={t}
              result={state.result}
              templateLabel={templateName(locale, t, templateId)}
              hasVideo={photos.some(photo => !!(photo.videoOriginal || photo.motion))}
              soundtrack={state.musicDisabled || !state.result.audioIncluded ? 'none' : scene.localAudio ? 'local' : state.adjustments[scene.templateId]?.music && state.adjustments[scene.templateId]?.music !== 'original' ? 'music' : isRecap(scene.templateId) && templates[scene.templateId].soundtrack ? 'recap' : templates[scene.templateId].soundtrack ? 'music' : undefined}
              notice={
                history.notSaved && (history.notSaved === 'quota' ? t.historyNotSavedFull : t.historyNotSaved)
              }
              onBack={() => { void returnToEditor(); }}
              onReexport={returnToExportSettings}
              onStartOver={startOver}
            />
          )}
          {state.failure && (
            <FailedAlert
              t={t}
              failure={state.failure}
              photoIndex={photos.findIndex(photo => photo.id === state.failure?.photoId)}
              onRetry={(quality) => {
                setExportQuality(quality);
                void make(quality, exportName, true);
              }}
              onClose={() => dispatch({ type: 'failureDismissed' })}
            />
          )}
          {state.phase === 'edit' && partialExport && (
            <AlertDialog
              title={fill(t.partialTitle, photos.length - partialExport.used)}
              body={fill(t.partialBody, partialExport.used).replace('{total}', String(photos.length))}
              home={() => partialExport.trigger}
              onCancel={() => setPartialExport(null)}
            >
              <div className="grid">
                <button type="button" className={ALERT_ROW} onClick={() => setPartialExport(null)}>{t.partialBack}</button>
                <button type="button" className={ALERT_ROW} onClick={() => {
                  setPartialExport(null);
                  void make(partialExport.quality, partialExport.fileName, true);
                }}>{fill(t.partialConfirm, partialExport.used)}</button>
              </div>
            </AlertDialog>
          )}
          {state.phase === 'edit' && leaving && (
            <AlertDialog
              title={t.confirmDiscard}
              // Cancelled, the close button. Left, the home page's pick button.
              home={() => (leaving.trigger?.isConnected ? leaving.trigger : returnTarget('pick'))}
              onCancel={() => setLeaving(null)}
            >
              <div className="grid">
                {draftFailed && <p role="alert" className="rounded-lg bg-danger/10 p-3 text-sm text-danger">{t.draftSaveFailed}</p>}
                {draftDiscardFailed && <p role="alert" className="rounded-lg bg-danger/10 p-3 text-sm text-danger">{t.draftDiscardFailed}</p>}
                <output className="px-3 py-2 text-sm text-kit-text-2">{lastSavedStatus}</output>
                <button type="button" disabled={draftDiscarding} onClick={() => setLeaving(null)} className={ALERT_ROW}>
                  {t.continueEditing}
                </button>
                <button type="button" disabled={draftSaving || draftDiscarding} onClick={() => { void leaveEditor(); }} className={`${ALERT_ROW} font-bold`}>
                  {draftSaving ? t.draftSaving : t.saveDraftAndLeave}
                </button>
                <button type="button" disabled={draftDiscarding} onClick={() => { void discardEditor(); }} className={`${ALERT_ROW} font-bold text-danger`}>
                  {draftDiscarding ? t.draftDiscarding : t.leaveWithoutSaving}
                </button>
              </div>
            </AlertDialog>
          )}
          {replaceDraftAction && (
            <AlertDialog
              title={draftCheckFailed ? t.draftCheckTitle : t.replaceDraftTitle}
              body={replaceDraftBody}
              home={() => (draftActionTrigger.current?.isConnected ? draftActionTrigger.current : returnTarget('pick'))}
              onCancel={newProjectGuard.cancelReplacement}
            >
              <div className="grid">
                <button type="button" className={ALERT_ROW} onClick={newProjectGuard.cancelReplacement}>{t.cancel}</button>
                <button type="button" className={`${ALERT_ROW} font-bold`} onClick={(event) => newProjectGuard.startNew(event.currentTarget.closest('dialog'))}>{t.replaceDraft}</button>
              </div>
            </AlertDialog>
          )}
          {tab !== 'ai' && <HomeScreenSheet t={t} phase={state.phase} />}
          {!sheetOpen && !pairsOpen && !titleOpen && !leaving && !partialExport && !state.failure && <OnboardingCoach locale={locale} phase={state.phase} importing={state.importStage === 'usable'} tab={tab} storyOpen={storyOpen}
            samplePreview={state.samplePreview} exportSettingsOpen={exportSettingsOpen} resetVersion={tutorialReset} />}
          {hevcFailures.length > 0 && (
            <AlertDialog title={t.hevcFailed} body={t.hevcHelp} home={() => returnTarget('pick')} onCancel={() => setHevcFailures([])}>
              <ul className="max-h-[22dvh] overflow-y-auto px-4 pb-3 text-sm wrap-anywhere">
                {hevcFailures.map((name, index) => <li key={index}><bdi>{name}</bdi></li>)}
              </ul>
              <button type="button" className={ALERT_ROW} onClick={() => setHevcFailures([])}>{t.close}</button>
            </AlertDialog>
          )}
          <Toasts t={t} toasts={state.toasts} onExpire={expireToast} />
        </>
      )}
    </main>
  );
}
