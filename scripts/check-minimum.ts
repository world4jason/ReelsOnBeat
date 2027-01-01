import assert from 'node:assert/strict';
import { VERTICAL_MOVIE_CUTS } from '../src/templates/vertical-cuts';
import { stageFor } from '../src/templates/contract';
import { FPS, MIN_PHOTOS, MAX_PHOTOS } from '../src/core/timeline';
import { editorTemplate } from '../src/templates/editor-template';
import { minimumMedia, recommendedPhotos, requiredMedia, sourceMediaCount } from '../src/templates/media-requirements';
import { adjustedScene } from '../src/templates/adjustments';
import { offered } from '../src/templates/registry';
import { editorScene } from '../src/ui/editor-scene';
import { renderedTimeline } from '../src/ui/screens/timeline-model';
import { mediaUsage } from '../src/templates/media-usage';
import { mediaCapacity } from '../src/templates/media-capacity';
import { isFixedReferenceLength } from '../src/templates/reference-extension';
import { fixedMusicPhotoCount } from '../src/templates/fixed-music';
import { yearDumpPhotoCapacity } from '../src/templates/local/year-dump';
import { initialState } from '../src/ui/editor-state';
import { sampleScene } from '../src/ui/sample-photos';

// Distinct photos counted in each reference video, or the app's own floor where there is no reference.
const countedMinimum: Record<string, number> = {
  credits: 31, 'travel-record': 17, 'love-film': 18, 'film-trip': 14, 'city-moments': 33, 'thank-year': 61,
  'retro-play': 22, nest: 30, pile: 24, rollover: 24, sticker: 24,
};

assert.equal(sourceMediaCount('cinema'), 36, 'cinema source has 36 full-screen photo slots');
assert.equal(sourceMediaCount('calling'), 61, 'calling source has one opener plus 60 montage slots');

// Only the reference audio is available. Adding media must not stretch the cut.
const fixedAudioCuts: Record<string, [items: number, frames: number]> = {
  'year-in-motion': [35, 660], 'platform-diary': [29, 624], 'year-laurels': [42, 1098],
  portal: [27, 400], mosaic: [38, 377],
};

for (const tpl of offered) {
  const id = tpl.id;
  const base = sampleScene(id, 'zh-Hant');
  const variants = id === 'year-finale' ? [0, 1] as const : [0] as const;
  const paces = id === 'camera-roll' ? [4, 2] as const : [4] as const;
  for (const variant of variants) for (const cameraPace of paces) {
    const min = minimumMedia(id, cameraPace, variant);
    const sourceCount = sourceMediaCount(id, variant);
    assert.equal(recommendedPhotos(id, cameraPace, variant), min, id + ' has one advertised minimum');
    const sceneFor = (n: number) => ({
      ...base,
      photos: Array.from({ length: n }, (_, i) => ({ ...base.photos[i % base.photos.length]!, id: String(i) })),
      adjustment: { ...initialState.adjustments[id]!, variant, cameraPace },
    });
    function cut(n: number) {
      const input = sceneFor(n);
      const scene = editorScene(input, input.adjustment);
      const template = editorTemplate(tpl, scene);
      return { frames: template.frames(n), usage: mediaUsage(template, scene, renderedTimeline(template, scene)) };
    }
    const frames = (n: number) => cut(n).frames;
    const originalCut = cut(min);
    if (fixedAudioCuts[id]) {
      const [items, nativeFrames] = fixedAudioCuts[id];
      assert.equal(min, items, id + ' native item count');
      assert.equal(fixedMusicPhotoCount(id, variant), items, id + ' fixed soundtrack');
      assert.equal(originalCut.frames, nativeFrames, id + ' native soundtrack duration');
      assert.equal(frames(items + 1), nativeFrames, id + ' no padding or stretching');
    }
    if (id === 'cinema-memories' || id === 'cinema-2026') {
      const ref = id === 'cinema-memories' ? VERTICAL_MOVIE_CUTS.memories : VERTICAL_MOVIE_CUTS.recap2026;
      assert.equal(min, ref.mediaStarts.length);
      assert.equal(originalCut.frames, ref.sourceFrames);
      assert.equal(tpl.soundtrack, id);
      assert.equal(stageFor(tpl).width / stageFor(tpl).height, 9 / 16);
      for (const n of [min, min + 1, MAX_PHOTOS]) {
        const input = sceneFor(n);
        const scene = editorScene(input, input.adjustment);
        const template = editorTemplate(tpl, scene);
        for (const [index, frame] of ref.mediaStarts.entries()) {
          assert.equal(template.assetsAt(frame, scene)[0]?.id, String(index), id + ' cut ' + frame);
        }
        if (n > min) assert.equal(template.assetsAt(ref.sourceFrames, scene)[0]?.id, String(min));
      }
    }
    if (id === 'end-roll') {
      // Reference frames: the first photo holds through the year opening,
      // then every beat from the credits cuts to the next photo.
      const cuts = [0, 171, 185, 199, 212, 226, 239, 253, 266, 280, 294, 307, 321, 334, 348, 361, 375, 389, 402,
        416, 429, 443, 456, 470, 483, 497, 511, 524, 538, 551, 565, 578, 592, 605, 619, 632];
      assert.equal(cuts.length, min);
      for (const n of [min, min + 1, 121]) {
        const input = sceneFor(n);
        const scene = editorScene(input, input.adjustment);
        const template = editorTemplate(tpl, scene);
        cuts.forEach((frame, index) => {
          const end = (cuts[index + 1] ?? 646) - 1;
          for (const at of [frame, end]) assert.deepEqual(template.assetsAt(at, scene).map(asset => asset.id), [String(index)], 'end-roll frame ' + at);
        });
      }
      // Clips in the opening and in the last added slot never step backwards, even in the fade-out.
      for (const slot of [0, min]) {
        const clips = sceneFor(min + 1);
        const withClip = { ...clips, photos: clips.photos.map((photo, i) => i === slot ? { ...photo, samples: 240, videoSeconds: 8 } : photo) };
        const scene = editorScene(withClip, withClip.adjustment);
        const template = editorTemplate(tpl, scene);
        const original = editorScene(clips, clips.adjustment);
        const photoCut = editorTemplate(tpl, original);
        assert.equal(template.frames(min + 1), photoCut.frames(min + 1));
        let previous = -1;
        for (let frame = 0; frame < template.frames(min + 1); frame++) {
          const request = template.assetsAt(frame, scene).find(asset => asset.id === String(slot));
          assert.equal(!!request, photoCut.assetsAt(frame, original).some(asset => asset.id === String(slot)));
          if (!request) continue;
          assert.equal(request.sample, Math.min(239, previous + 1), `end-roll clip ${slot} at ${frame}`);
          previous = request.sample!;
        }
        assert.ok(previous > 0, `end-roll clip ${slot} plays`);
      }
      // With every slot filled once, the minute version keeps the opening and two-beat holds.
      const input = sceneFor(min);
      const scene = adjustedScene(input, { ...input.adjustment, lengthMode: 'minute' });
      const template = editorTemplate(tpl, scene);
      for (const [frame, index] of [[0, 0], [170, 0], [171, 1], [198, 1], [199, 2], [226, 3]] as const) {
        assert.equal(template.assetsAt(frame, scene)[0]?.id, String(index), 'end-roll minute frame ' + frame);
      }
      // Fixed lengths stretch the credits only.
      for (const lengthMode of ['30', '45'] as const) {
        const fixedScene = adjustedScene(input, { ...input.adjustment, lengthMode });
        const fixedCut = editorTemplate(tpl, fixedScene);
        assert.equal(fixedCut.assetsAt(170, fixedScene)[0]?.id, '0');
        assert.equal(fixedCut.assetsAt(172, fixedScene)[0]?.id, '1');
      }
    }
    // A short editor preview may show an opening collage, but must not replay
    // the main sequence just to reach the reference runtime.
    if (['calling', 'cinema', 'cinema-memories', 'cinema-2026', 'end-roll', 'season-end', 'keep-smiling', 'here-with-me', 'dtmf-grid', 'month-book'].includes(id)) {
      for (let n = 1; n < min; n++) {
        const partial = cut(n);
        assert.equal(partial.usage.used, n, id + ' should show all ' + n + ' available items');
        assert.equal(partial.usage.repeats, 0, id + ' should not wrap at ' + n);
        assert.ok(partial.frames < originalCut.frames, id + ' should stop early at ' + n);
      }
    }
    const extended = cut(min + 1);
    const motherFrames = tpl.frames(min);
    if (id === 'photo-dump') {
      assert.equal(min, 92, 'photo-dump needs every slot of its reference');
      assert.equal(originalCut.frames, 1890, 'photo-dump keeps the full native 63-second soundtrack');
      assert.equal(originalCut.usage.repeats, 0, 'photo-dump shows each item once');
    }
    assert.equal(originalCut.usage.used, min, id + ' must use every required item');
    const fixed = fixedMusicPhotoCount(id, variant);
    const capacity = mediaCapacity(id, sceneFor(min).adjustment);
    const hasLongMother = motherFrames >= 60 * FPS;
    const cappedAtMinimum = fixed !== undefined || isFixedReferenceLength(id) || hasLongMother || capacity === min;
    if (cappedAtMinimum) {
      assert.equal(capacity, min, id + ' fixed capacity');
      if (fixed !== undefined) assert.equal(fixed, min, id + ' fixed source slots');
      assert.equal(extended.usage.used, min, id + ' excludes one extra photo');
      if (hasLongMother) {
        assert.equal(originalCut.frames, motherFrames, id + ' retains its full over-minute source length');
        assert.equal(extended.frames, motherFrames, id + ' extra media cannot extend a long mother cut');
      } else assert.equal(extended.frames, originalCut.frames, id + ' retains its soundtrack length');
    } else {
      assert.equal(extended.usage.used, min + 1, id + ' must include the next item');
      if (id === 'sticker') {
        // The sticker track fills positions in the original 25s before extending.
        assert.equal(min, 24);
        assert.equal(originalCut.frames, 731);
        assert.equal(extended.frames, originalCut.frames);
        assert.ok(frames(capacity) > extended.frames);
      } else assert.ok(extended.frames > originalCut.frames, id + ' must extend by adding a photo');
    }
    const full = cut(MAX_PHOTOS);
    const expectedMaxFrames = hasLongMother ? motherFrames : cappedAtMinimum ? originalCut.frames : 60 * FPS;
    assert.ok(full.frames <= expectedMaxFrames && full.frames >= Math.min(extended.frames, 60 * FPS), id + ' must respect the maximum');
    if (hasLongMother) {
      assert.equal(full.frames, motherFrames, id + ' keeps its complete native duration at capacity');
      assert.equal(full.usage.used, min, id + ' uses exactly N source photos for a long mother cut');
      assert.equal(tpl.durationFor(min), motherFrames / FPS, id + ' keeps its native over-minute duration');
    }
    if (id === 'year-dump') {
      assert.equal(tpl.frames(12), 1911, 'reference keeps the full original');
      assert.equal(tpl.durationFor(12), 63.7);
      const capacity = yearDumpPhotoCapacity();
      assert.equal(capacity, 111, 'the 22 title photos reappear in the 111-position main schedule');
      assert.equal(full.frames, 1911, 'year-dump keeps the complete 63.7-second original');
      assert.equal(full.usage.used, min, 'year-dump uses N distinct source photos');
      assert.equal(cut(min).frames, 1911, 'N distinct photos fill the complete 63.7-second mother');
      assert.equal(cut(capacity).frames, 1911, 'the final partial beat ends at the original last frame');
      assert.equal(cut(capacity + 1).usage.used, min, 'year-dump does not overrun N distinct source photos');
      assert.equal(cut(capacity + 1).frames, 1911, 'year-dump remains capped to the original duration');
      const atSourceLength = sceneFor(min);
      const sourceLengthTemplate = editorTemplate(tpl, editorScene(atSourceLength, atSourceLength.adjustment));
      const seen = new Set<string>();
      for (let frame = 0; frame < 1911; frame++) {
        const requests = sourceLengthTemplate.assetsAt(frame, atSourceLength);
        if (frame === 179) assert.equal(requests[0]?.id, '22', 'the main sequence follows the opening');
        for (const asset of requests) seen.add(asset.id);
      }
      assert.equal(seen.size, min, 'every distinct source photo appears on screen');
    }
    assert.ok(full.usage.used >= extended.usage.used, id + ' should retain the original material');
    assert.ok(capacity >= min, id + ' 60-second capacity must fit its minimum');
    assert.equal(full.usage.used, capacity, id + ' 60-second schedule capacity must match actual use');
    if (capacity < MAX_PHOTOS) {
      const atCapacity = cut(capacity);
      const overCapacity = cut(capacity + 1);
      assert.equal(atCapacity.usage.used, capacity, id + ' capacity final slot is visible');
      assert.equal(overCapacity.usage.used, capacity, id + ' capacity +1 is excluded from the 60-second schedule');
      assert.ok(overCapacity.frames <= expectedMaxFrames, id + ' capacity +1 stays within the source-duration limit');
    }
    // Year Dump previews part of the 22-photo opening without
    // padding it to the usual 15 seconds or repeating any photo.
    if (id === 'year-dump') {
      assert.equal(min, 111);
      assert.equal(cut(20).frames, 172, '20 photos end at the next opening cut');
      assert.equal(cut(22).frames, 179, 'the complete opening ends on the first main beat');
    } else if (id === 'plane-window') {
      assert.equal(min, 17);
      assert.equal(frames(8), 390, 'stop after the eighth photo without replaying the opening');
      assert.equal(cut(min).usage.used, min);
    } else if (id === 'city-recap') {
      assert.equal(min, 52);
      assert.equal(frames(12), 273, 'nine opener photos and three full-screen cues');
    } else if (id === 'travel-2025') {
      assert.equal(min, 31);
      assert.equal(frames(9), 290, 'five opening photos followed by four full-screen shots');
    } else if (fixed !== undefined) assert.equal(min, fixed, id + ' fixed minimum');
    else if (sourceCount === undefined) assert.equal(min, countedMinimum[id], id + ' counted minimum');
    else if (id === 'travel-journal') assert.equal(min, 28, 'every source shot');
    else assert.equal(min, sourceCount, id + ' source slot count');
    if (min > MIN_PHOTOS) {
      if (id === 'year-dump') assert.ok(frames(min - 1) < frames(min), id + ' shortens when a photo is removed');
      for (const lengthMode of ['original', '30', '45', 'auto', 'minute'] as const) {
        const beforeMinimum = { ...sceneFor(min - 1), adjustment: { ...sceneFor(min - 1).adjustment, lengthMode } };
        const atMinimum = { ...sceneFor(min), adjustment: { ...sceneFor(min).adjustment, lengthMode } };
        assert.equal(requiredMedia(beforeMinimum), min, id + ' keeps the same floor for ' + lengthMode);
        assert.ok(requiredMedia(atMinimum) <= min, id + ' accepts the minimum for ' + lengthMode);
      }
      assert.equal(requiredMedia(sceneFor(min - 1)), min, id);
    }
    assert.ok(requiredMedia(sceneFor(min)) <= min, id);
    const few = sceneFor(MIN_PHOTOS);
    const original = { ...few, adjustment: { ...few.adjustment, lengthMode: 'original' as const } };
    assert.equal(requiredMedia(original), min, id);
    const mixed = { ...few, photos: few.photos.map((photo, i) =>
      i === 1 ? { ...photo, videoSeconds: 7.6, samples: 228 } : photo) };
    const needed = requiredMedia(mixed);
    assert.ok(needed >= MIN_PHOTOS, id);
    const withStills = { ...mixed, photos: [...mixed.photos, ...sceneFor(needed).photos.slice(MIN_PHOTOS)] };
    assert.equal(needed, min, id + ' keeps its minimum with clips');
    const mixedScene = editorScene(withStills, withStills.adjustment);
    assert.equal(editorTemplate(tpl, mixedScene).frames(needed), originalCut.frames, id + ' keeps its photo timing');
    console.log(id, { minimum: min, capacity, minimumSeconds: (frames(min) / FPS).toFixed(2) });
  }
}

const stickerWithTwelve = { ...sampleScene('sticker', 'zh-Hant'), adjustment: initialState.adjustments.sticker };
assert.equal(requiredMedia(stickerWithTwelve), 24, 'sticker uses one 24-photo minimum');
assert.equal(requiredMedia(stickerWithTwelve, true), MIN_PHOTOS, 'synthetic sample preview stays exportable');
