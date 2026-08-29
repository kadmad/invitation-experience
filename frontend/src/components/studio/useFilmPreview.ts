import { useEffect, useMemo, useRef, useState } from "react";
import { listFonts, getFontFileUrl } from "@/api/fonts";
import { fetchVideoUrl } from "@/api/templates";
import { transliterateBatch } from "@/api/transliterate";
import { useEditorStore, extractTags } from "@/store/editorStore";
import type { Font, FormatRange, TextBlock } from "@/types";

/**
 * Everything needed to drive a `<Player>` of the customer's film: the signed
 * video URL, the loaded fonts, the transliterated block content, and the
 * assembled `inputProps`.
 *
 * This is the browser half of the render contract. The worker builds the very
 * same `inputProps` shape for the server render (see
 * backend/app/workers/tasks.py), so what the customer sees here is what comes
 * back as an MP4 — which is exactly why this logic was lifted out of the old
 * PreviewPlayer wholesale rather than rewritten alongside the new UI. Only the
 * chrome around it changed.
 */
export function useFilmPreview() {
  const {
    template,
    font,
    fontUrl,
    fieldValues,
    transliteratedValues,
    textColorOverrides,
    editorMode,
    blockOverrides,
    blockFormatOverrides,
    transliteratedBlockOverrides,
    musicObjectUrl,
    sharedMusic,
    musicStartSeconds,
  } = useEditorStore();

  // Until the customer types, a tag renders as its own name — the same
  // default the final render uses (FFmpegRenderer._resolve_content).
  const placeholderValues = useMemo(() => {
    if (!template) return {};
    const map: Record<string, string> = {};
    for (const tag of extractTags(template)) map[tag] = tag;
    return map;
  }, [template]);

  const effectiveValues = useMemo(() => {
    const merged: Record<string, string> = { ...placeholderValues };
    for (const [k, v] of Object.entries(fieldValues)) if (v) merged[k] = v;
    for (const [k, v] of Object.entries(transliteratedValues)) if (v) merged[k] = v;
    return merged;
  }, [fieldValues, transliteratedValues, placeholderValues]);

  const [fontList, setFontList] = useState<Font[]>([]);
  useEffect(() => {
    listFonts().then(setFontList).catch(() => {});
  }, []);

  // Signed playback URL, refreshed inside the token's 5-minute TTL.
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!template?.has_video) {
      setVideoUrl(null);
      return;
    }
    const refresh = () => fetchVideoUrl(template.id).then(setVideoUrl).catch(() => {});
    refresh();
    const interval = setInterval(refresh, 4 * 60 * 1000);
    return () => clearInterval(interval);
  }, [template?.id, template?.has_video]);

  // Load every font the template's blocks reference, plus any override font.
  useEffect(() => {
    if (!template) return;
    const fontIds = new Set<string>();
    for (const block of template.text_blocks ?? []) if (block.font_id) fontIds.add(block.font_id);
    if (template.default_font_id) fontIds.add(template.default_font_id);

    fontIds.forEach((fid) => {
      const matched = fontList.find((f) => f.id === fid);
      const familyName = matched?.family_name ?? fid;
      new FontFace(familyName, `url(${getFontFileUrl(fid)})`)
        .load()
        .then((loaded) => document.fonts.add(loaded))
        .catch((err) => console.error(`Font load failed for ${fid}:`, err));
    });
  }, [template, fontList]);

  useEffect(() => {
    if (!font || !fontUrl) return;
    new FontFace(font.family_name, `url(${fontUrl})`)
      .load()
      .then((loaded) => document.fonts.add(loaded))
      .catch((err) => console.error("Font load failed:", err));
  }, [font, fontUrl]);

  const fontFamilies = useMemo(() => {
    const map: Record<string, string> = {};
    for (const f of fontList) map[f.id] = f.family_name;
    return map;
  }, [fontList]);

  const needsTransliteration = useMemo(() => {
    if (!template || fontList.length === 0) return false;
    for (const block of template.text_blocks ?? []) {
      const effectiveFontId = block.font_id ?? template.default_font_id;
      if (!effectiveFontId) continue;
      const f = fontList.find((ft) => ft.id === effectiveFontId);
      if (f && f.language !== "english") return true;
    }
    return false;
  }, [template, fontList]);

  // --- static block content transliteration -------------------------------
  // A block's own designed text (the parts outside {tags}) is transliterated
  // here so a Hindi/Gujarati template reads correctly in the preview. Because
  // transliteration changes string length, format_ranges have to be remapped
  // through a char index map — the same correction the worker applies in
  // _transliterate_block_content / _remap_format_ranges.
  const [blockTranslitCache, setBlockTranslitCache] = useState<Record<string, string>>({});
  const [translitDone, setTranslitDone] = useState(false);
  const blockTranslitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!template || fontList.length === 0) return;
    const blocks = template.text_blocks ?? [];
    const blockSegments: Record<string, { parts: string[]; language: string }> = {};
    const toTransliterate: Record<string, { text: string; language: string }> = {};

    for (const block of blocks) {
      const effectiveFontId = block.font_id ?? template.default_font_id;
      if (!effectiveFontId) continue;
      const f = fontList.find((ft) => ft.id === effectiveFontId);
      if (!f || f.language === "english") continue;

      const parts = block.content.split(/(\{[^{}]+\})/g);
      const hasStatic = parts.some((p, i) => i % 2 === 0 && p.trim());
      if (!hasStatic) continue;

      blockSegments[block.id] = { parts, language: f.language };
      parts.forEach((part, i) => {
        if (i % 2 === 0 && part.trim()) {
          toTransliterate[`seg:${block.id}:${i}`] = { text: part, language: f.language };
        }
      });
    }

    if (Object.keys(toTransliterate).length === 0) {
      setBlockTranslitCache({});
      setTranslitDone(true);
      return;
    }

    setTranslitDone(false);
    if (blockTranslitTimer.current) clearTimeout(blockTranslitTimer.current);
    blockTranslitTimer.current = setTimeout(async () => {
      const byLang: Record<string, Record<string, string>> = {};
      for (const [key, { text, language }] of Object.entries(toTransliterate)) {
        if (!byLang[language]) byLang[language] = {};
        byLang[language][key] = text;
      }
      const segResults: Record<string, string> = {};
      for (const [language, values] of Object.entries(byLang)) {
        try {
          Object.assign(segResults, await transliterateBatch(values, language));
        } catch {
          /* leave this language untranslated rather than failing the preview */
        }
      }

      const results: Record<string, string> = {};
      for (const [blockId, { parts }] of Object.entries(blockSegments)) {
        let origOffset = 0;
        let newOffset = 0;
        const charMap: number[] = [];

        const assembled = parts
          .map((part, i) => {
            if (i % 2 === 1) {
              for (let c = 0; c < part.length; c++) charMap[origOffset + c] = newOffset + c;
              origOffset += part.length;
              newOffset += part.length;
              return part;
            }
            const translated = segResults[`seg:${blockId}:${i}`];
            const finalPart = translated
              ? (part.match(/^(\s*)/)?.[1] ?? "") + translated.trim() + (part.match(/(\s*)$/)?.[1] ?? "")
              : part;

            const origLen = part.length;
            const newLen = finalPart.length;
            for (let c = 0; c < origLen; c++) {
              charMap[origOffset + c] = newOffset + Math.round((c / Math.max(1, origLen)) * newLen);
            }
            origOffset += origLen;
            newOffset += newLen;
            return finalPart;
          })
          .join("");

        charMap[origOffset] = newOffset;
        results[`block:${blockId}`] = assembled;
        results[`charmap:${blockId}`] = JSON.stringify(charMap);
      }
      setBlockTranslitCache(results);
      setTranslitDone(true);
    }, 500);

    return () => {
      if (blockTranslitTimer.current) clearTimeout(blockTranslitTimer.current);
    };
  }, [template, fontList]);

  const previewBlocks = useMemo(() => {
    if (!template) return [] as TextBlock[];
    const blocks = template.text_blocks ?? [];
    if (Object.keys(blockTranslitCache).length === 0) return blocks;
    return blocks.map((block): TextBlock => {
      const translitContent = blockTranslitCache[`block:${block.id}`];
      if (!translitContent) return block;

      let remappedRanges = block.format_ranges;
      const charMapStr = blockTranslitCache[`charmap:${block.id}`];
      if (remappedRanges && remappedRanges.length > 0 && charMapStr) {
        try {
          const charMap: number[] = JSON.parse(charMapStr);
          remappedRanges = remappedRanges
            .map((r: FormatRange): FormatRange => ({
              ...r,
              start: charMap[r.start] ?? r.start,
              end: charMap[r.end] ?? r.end,
            }))
            .filter((r: FormatRange) => r.end > r.start);
        } catch {
          /* keep the original ranges */
        }
      }
      return { ...block, content: translitContent, format_ranges: remappedRanges };
    });
  }, [template, blockTranslitCache]);

  const placeholderTags = useMemo(() => {
    const set = new Set<string>();
    for (const tag of Object.keys(placeholderValues)) {
      if (!fieldValues[tag] && !transliteratedValues[tag]) set.add(tag);
    }
    return set;
  }, [placeholderValues, fieldValues, transliteratedValues]);

  const effectiveBlockOverrides = useMemo(() => {
    if (editorMode !== "advanced") return undefined;
    if (
      Object.keys(blockOverrides).length === 0 &&
      Object.keys(transliteratedBlockOverrides).length === 0
    ) {
      return undefined;
    }
    const result: Record<string, string> = {};
    for (const key of Object.keys(blockOverrides)) {
      result[key] = needsTransliteration
        ? (transliteratedBlockOverrides[key] ?? blockOverrides[key])
        : blockOverrides[key];
    }
    return Object.keys(result).length > 0 ? result : undefined;
  }, [editorMode, blockOverrides, transliteratedBlockOverrides, needsTransliteration]);

  const effectiveBlockFormatOverrides = useMemo(() => {
    if (editorMode !== "advanced" || Object.keys(blockFormatOverrides).length === 0) return undefined;
    if (!needsTransliteration || Object.keys(transliteratedBlockOverrides).length === 0) {
      return blockFormatOverrides;
    }

    const remapped: Record<string, FormatRange[]> = {};
    for (const [blockId, ranges] of Object.entries(blockFormatOverrides)) {
      if (!ranges || ranges.length === 0) continue;
      const origText = blockOverrides[blockId];
      const transText = transliteratedBlockOverrides[blockId];
      if (!origText || !transText) {
        remapped[blockId] = ranges;
        continue;
      }

      // Per-line proportional map: transliteration changes each line's length
      // independently, so a whole-string ratio drifts on multi-line blocks.
      const origLines = origText.split("\n");
      const transLines = transText.split("\n");
      const charMap: number[] = [];
      let origOffset = 0;
      let transOffset = 0;

      for (let l = 0; l < origLines.length; l++) {
        const origLen = origLines[l].length;
        const transLen = l < transLines.length ? transLines[l].length : origLen;
        for (let c = 0; c < origLen; c++) {
          charMap[origOffset + c] = transOffset + Math.round((c / Math.max(1, origLen)) * transLen);
        }
        origOffset += origLen;
        transOffset += transLen;
        if (l < origLines.length - 1) {
          charMap[origOffset] = transOffset;
          origOffset += 1;
          transOffset += 1;
        }
      }
      charMap[origOffset] = transOffset;

      remapped[blockId] = ranges
        .map((r): FormatRange => ({
          ...r,
          start: charMap[r.start] ?? r.start,
          end: charMap[r.end] ?? r.end,
        }))
        .filter((r) => r.end > r.start);
    }

    return Object.keys(remapped).length > 0 ? remapped : undefined;
  }, [
    editorMode,
    blockFormatOverrides,
    blockOverrides,
    transliteratedBlockOverrides,
    needsTransliteration,
  ]);

  const inputProps = useMemo(
    () => ({
      videoUrl,
      // A local pick wins; otherwise the track that arrived on a shared link,
      // so a recipient hears the sender's music and not the stock audio.
      musicUrl: musicObjectUrl ?? sharedMusic?.url ?? null,
      musicStartSeconds: musicObjectUrl ? musicStartSeconds : (sharedMusic?.startSeconds ?? 0),
      textBlocks: previewBlocks,
      tagValues: effectiveValues,
      fontFamilies,
      placeholderTags: placeholderTags.size > 0 ? Array.from(placeholderTags) : undefined,
      width: template?.width || 1080,
      height: template?.height || 1920,
      textColorOverrides:
        Object.keys(textColorOverrides).length > 0 ? textColorOverrides : undefined,
      defaultTextColor: template?.default_text_color,
      defaultFontFamily: template?.default_font_id
        ? fontFamilies[template.default_font_id]
        : undefined,
      overrideFontFamily: font?.family_name,
      // Image blocks are deliberately NOT fed to the preview. The render
      // pipeline ignores them entirely (nothing in backend/app/workers touches
      // image_blocks), so drawing them here would promise the customer a frame
      // the delivered MP4 will not contain. The upload UI still exists, and
      // the file still reaches storage — only the preview stays honest.
      blockOverrides: effectiveBlockOverrides,
      blockFormatOverrides: effectiveBlockFormatOverrides,
    }),
    [
      videoUrl,
      musicObjectUrl,
      sharedMusic,
      musicStartSeconds,
      previewBlocks,
      effectiveValues,
      fontFamilies,
      placeholderTags,
      template?.width,
      template?.height,
      template?.default_text_color,
      template?.default_font_id,
      textColorOverrides,
      font?.family_name,
      effectiveBlockOverrides,
      effectiveBlockFormatOverrides,
    ],
  );

  // Hold playback while a regional-script conversion is still in flight, so
  // the customer never watches Latin text morph into Devanagari mid-frame.
  const hasFieldInput = Object.values(fieldValues).some((v) => v.trim());
  const tagValuesReady =
    !needsTransliteration || !hasFieldInput || Object.keys(transliteratedValues).length > 0;
  const previewReady = tagValuesReady && (!needsTransliteration || translitDone);

  return {
    fontList,
    fontFamilies,
    videoUrl,
    previewBlocks,
    effectiveValues,
    placeholderTags,
    needsTransliteration,
    inputProps,
    previewReady,
  };
}
