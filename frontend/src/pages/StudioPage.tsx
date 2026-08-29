import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { getTemplate, listTemplates, uploadUserMusic } from "@/api/templates";
import { API_URL } from "@/api/client";
import { listFonts, getFontFileUrl } from "@/api/fonts";
import { createOrder, verifyPayment, adminRender } from "@/api/payments";
import { getRender, updateRender } from "@/api/renders";
import { getDraft, saveDraft, getGuestDraft, saveGuestDraft } from "@/api/drafts";
import { transliterateBatchCandidates, type WordCandidates } from "@/api/transliterate";
import { useEditorStore, extractTags } from "@/store/editorStore";
import { useAuthStore } from "@/store/authStore";
import { toast, errorMessage } from "@/store/toastStore";
import { useSeo } from "@/lib/seo";
import { SITE_NAME, SITE_URL, SITE_DESCRIPTION } from "@/lib/site";
import { loadRazorpayCheckout } from "@/lib/razorpay";
import StudioStage from "@/components/studio/StudioStage";
import Filmstrip from "@/components/studio/Filmstrip";
import CheckoutSheet from "@/components/studio/CheckoutSheet";
import ExtrasPanel from "@/components/studio/ExtrasPanel";
import { resolveBlockText } from "@/components/studio/blockGeometry";
import StudioActions from "@/components/studio/StudioActions";
import {
  createShare,
  clearShareMusic,
  getShare,
  recallShare,
  rememberShare,
  updateShare,
  uploadShareMusic,
  type ShareHandle,
} from "@/api/shares";
import type { Font, RenderJob, Template } from "@/types";
import { track } from "@/lib/funnel";

/**
 * The studio — this product's whole customer-facing flow, top to bottom.
 *
 * Where the invitation-video editor put a column of form fields beside a small
 * preview, here the film IS the interface: the customer clicks the words in
 * the frame and types over them (StudioStage), the side rail is a list of the
 * film's lines rather than a form, and the other templates sit in a strip
 * along the bottom so switching films keeps everything typed so far.
 *
 * Everything behind the glass is unchanged from invitation-video and must stay
 * that way: draft autosave, transliteration with per-word candidates, the
 * watermark discount, the customer's own music, Razorpay checkout, the admin
 * direct-render path, and editing an already-paid manual order.
 */
export default function StudioPage() {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams] = useSearchParams();
  const isPreviewOnly = searchParams.get("preview") === "1";
  const editRenderId = searchParams.get("editRender");
  const navigate = useNavigate();

  const {
    template,
    font,
    fieldValues,
    transliteratedValues,
    textColorOverrides,
    editorMode,
    blockOverrides,
    blockFormatOverrides,
    transliteratedBlockOverrides,
    setTemplate,
    setFont,
    setFieldValues,
    setTransliteratedValues,
    setTextColorOverride,
    consumePrefill,
    setPrefill,
    setBlockFormatOverrides,
    setTransliteratedBlockOverrides,
    initAdvancedMode,
    exitAdvancedMode,
    setBlockOverrides,
    watermarkPreview: watermarkOptIn,
    setWatermarkPreview: setWatermarkOptIn,
    musicFile,
    musicObjectUrl,
    musicDurationSeconds,
    musicStartSeconds,
    setMusic,
    setMusicStartSeconds,
    setSharedMusic,
    translitChoices,
    setTranslitChoices,
    clearMusic,
    reset,
  } = useEditorStore();

  const { token, user: authUser, openAuthModal } = useAuthStore();
  const isLoggedIn = !!token;

  const [fonts, setFonts] = useState<Font[]>([]);
  const [others, setOthers] = useState<Template[]>([]);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [actuallyRender, setActuallyRender] = useState(false);
  const [locationUrl, setLocationUrl] = useState("");
  const [editingRender, setEditingRender] = useState<RenderJob | null>(null);
  const [editRenderError, setEditRenderError] = useState("");
  const [musicError, setMusicError] = useState("");
  // The published copy of this invitation, if one has been shared. Held so
  // every later edit rewrites the same link instead of minting a new one.
  const shareHandle = useRef<ShareHandle | null>(null);
  const [sharePublishing, setSharePublishing] = useState(false);
  // Which File has already been pushed to the share, so re-publishing does not
  // re-upload the same track on every keystroke.
  const sharedMusicFile = useRef<File | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [transliterationCandidates, setTransliterationCandidates] = useState<
    Record<string, WordCandidates[]>
  >({});
  const [selectedCandidateIndices, setSelectedCandidateIndices] = useState<Record<string, number[]>>({});

  const [blockTransliterationCandidates, setBlockTransliterationCandidates] = useState<
    Record<string, WordCandidates[]>
  >({});
  const [selectedBlockCandidateIndices, setSelectedBlockCandidateIndices] = useState<
    Record<string, number[]>
  >({});
  // Extras (now just the venue link) are closed by default so the film keeps
  // the page; `watched` flips once the customer has seen it play through.
  const [extrasOpen, setExtrasOpen] = useState(false);
  const [watched, setWatched] = useState(false);
  const markWatched = useCallback(() => setWatched(true), []);

  const debounceTimer = useRef<ReturnType<typeof setTimeout>>();
  const blockOverrideDebounceTimer = useRef<ReturnType<typeof setTimeout>>();
  const saveDraftTimer = useRef<ReturnType<typeof setTimeout>>();
  const draftApplied = useRef(false);

  // ── drafts ────────────────────────────────────────────────────────────────
  // Reads live state straight from the stores (never a stale closure) so it is
  // safe to call from cleanup / unload handlers, not just the debounced effect.
  const flushDraftSave = useCallback(() => {
    const state = useEditorStore.getState();
    if (!state.template || !draftApplied.current) return;

    /* Anything the customer chose counts as work worth keeping, not just typed
       words: a spelling picked from the alternatives, a font, a colour, or
       having switched to rewriting every line. Guarding on typed text alone
       meant those were silently never written, and a refresh lost them. */
    const worthSaving =
      Object.values(state.fieldValues).some((v) => v.trim()) ||
      Object.values(state.blockOverrides).some((v) => v.trim()) ||
      Object.keys(state.translitChoices).length > 0 ||
      Object.keys(state.textColorOverrides).length > 0 ||
      state.editorMode === "advanced" ||
      !!state.font;
    if (!worthSaving) return;

    const draftData: {
      field_values: Record<string, string>;
      font_id: string | null;
      text_color_override: Record<string, string> | null;
      editor_mode?: string;
      block_overrides?: Record<string, string>;
      block_format_overrides?: Record<string, any[]>;
      translit_choices?: Record<string, string> | null;
    } = {
      field_values: state.fieldValues,
      font_id: state.font?.id ?? null,
      text_color_override:
        Object.keys(state.textColorOverrides).length > 0 ? state.textColorOverrides : null,
    };

    if (Object.keys(state.translitChoices).length > 0) {
      draftData.translit_choices = state.translitChoices;
    }

    /* Saved whichever mode is active. Storing these only while in advanced
       meant a customer who rewrote lines and switched back to the blanks lost
       that work on the next save — the draft was rewritten without it. */
    draftData.editor_mode = state.editorMode;
    if (Object.keys(state.blockOverrides).length > 0) {
      draftData.block_overrides = state.blockOverrides;
    }
    if (Object.keys(state.blockFormatOverrides).length > 0) {
      draftData.block_format_overrides = state.blockFormatOverrides;
    }

    if (useAuthStore.getState().token) {
      saveDraft(state.template.id, draftData).catch(() => {});
    } else {
      saveGuestDraft(state.template.id, draftData);
    }
  }, []);

  // Save immediately when the tab closes or refreshes mid-edit, so the 1s
  // autosave debounce below can't lose the last few keystrokes.
  useEffect(() => {
    window.addEventListener("beforeunload", flushDraftSave);
    window.addEventListener("pagehide", flushDraftSave);
    return () => {
      window.removeEventListener("beforeunload", flushDraftSave);
      window.removeEventListener("pagehide", flushDraftSave);
    };
  }, [flushDraftSave]);

  useEffect(() => {
    if (slug) getTemplate(slug).then(setTemplate).catch(() => {});
    listFonts().then(setFonts).catch(() => {});
    listTemplates().then(setOthers).catch(() => setOthers([]));
    return () => {
      // Flush before reset() clears the store this cleanup reads from.
      clearTimeout(saveDraftTimer.current);
      flushDraftSave();
      draftApplied.current = false;
      reset();
    };
  }, [slug, flushDraftSave, setTemplate, reset]);

  const applyDraftData = useCallback(
    (
      values: Record<string, string>,
      fontId: string | null,
      colorOverrides: Record<string, string> | null,
      savedEditorMode?: string,
      savedBlockOverrides?: Record<string, string>,
      savedBlockFormatOverrides?: Record<string, any[]>,
      savedTranslitChoices?: Record<string, string> | null,
    ) => {
      const current = useEditorStore.getState().template;
      if (!current) return;
      // Spelling picks are restored before transliteration runs, so the first
      // conversion after a reload already uses them (see applyTranslitChoices).
      setTranslitChoices(savedTranslitChoices ?? {});
      const restored: Record<string, string> = {};
      for (const tag of extractTags(current)) restored[tag] = values[tag] ?? "";
      setFieldValues(restored);

      if (colorOverrides) {
        for (const [key, color] of Object.entries(colorOverrides)) setTextColorOverride(key, color);
      }

      if (fontId) {
        const match = fonts.find((f) => f.id === fontId);
        if (match) setFont(match, getFontFileUrl(match.id));
      }

      if (savedEditorMode === "advanced" && savedBlockOverrides && Object.keys(savedBlockOverrides).length > 0) {
        initAdvancedMode(savedBlockOverrides);
        if (savedBlockFormatOverrides && Object.keys(savedBlockFormatOverrides).length > 0) {
          setBlockFormatOverrides(savedBlockFormatOverrides);
        }
      }
    },
    [fonts, setFieldValues, setTextColorOverride, setFont, initAdvancedMode, setBlockFormatOverrides],
  );

  // Load draft / prefill / paid-order values once template AND fonts are in.
  useEffect(() => {
    if (draftApplied.current || !template || fonts.length === 0) return;
    draftApplied.current = true;

    // Editing an already-paid manual order takes priority over any draft.
    if (editRenderId) {
      getRender(editRenderId)
        .then((render) => {
          // Server-rendered orders were never editable here — that's the one
          // real block. Manual orders always load regardless of status: the
          // save itself fails with the backend's "already picked" message if
          // the job has since been claimed.
          if (render.render_method !== "manual") {
            setEditRenderError("This order can't be edited here.");
            return;
          }
          applyDraftData(
            render.field_values,
            render.font_id,
            render.text_color_override,
            render.block_overrides ? "advanced" : undefined,
            render.block_overrides ?? undefined,
            render.block_format_overrides ?? undefined,
          );
          setLocationUrl(render.location_url ?? "");
          setEditingRender(render);
        })
        .catch(() => setEditRenderError("Couldn't load that order — it may not exist or isn't yours."));
      return;
    }

    // A shared preview link carries the sender's words in the URL. It has to
    // win over any local draft: the recipient is here to see what *they* were
    // sent, and on their own device a stale draft of their own would otherwise
    // silently replace it.
    const shareId = searchParams.get("s");
    if (shareId) {
      getShare(shareId)
        .then((share) => {
          applyDraftData(
            share.field_values ?? {},
            null,
            null,
            share.editor_mode ?? (share.block_overrides ? "advanced" : undefined),
            share.block_overrides ?? undefined,
            undefined,
          );
          // The sender's own track, so the recipient hears what the sender
          // hears rather than the template's stock audio.
          if (share.music_url) {
            setSharedMusic({ url: share.music_url, startSeconds: share.music_start_seconds });
          }
        })
        .catch(() => {
          // A deleted or mistyped link falls back to the plain template rather
          // than an error page — there is still something worth watching.
        });
      return;
    }

    // Words carried over from another design in the strip, or from a re-edit.
    const prefill = consumePrefill();
    if (prefill) {
      applyDraftData(
        prefill.fieldValues,
        prefill.fontId,
        prefill.textColorOverrides,
        prefill.editorMode ?? undefined,
        prefill.blockOverrides ?? undefined,
        prefill.blockFormatOverrides ?? undefined,
      );
      return;
    }

    if (isLoggedIn) {
      getDraft(template.id).then((draft) => {
        if (draft) {
          applyDraftData(
            draft.field_values,
            draft.font_id,
            draft.text_color_override,
            draft.editor_mode,
            draft.block_overrides,
            draft.block_format_overrides,
            draft.translit_choices,
          );
        }
      });
    } else {
      const draft = getGuestDraft(template.id);
      if (draft) {
        applyDraftData(
          draft.field_values,
          draft.font_id,
          draft.text_color_override,
          draft.editor_mode,
          draft.block_overrides,
          draft.block_format_overrides,
          draft.translit_choices,
        );
      }
    }
  }, [template, fonts, editRenderId, isLoggedIn, applyDraftData, consumePrefill, searchParams]);

  // Debounced draft autosave.
  useEffect(() => {
    if (!template || !draftApplied.current) return;
    clearTimeout(saveDraftTimer.current);
    saveDraftTimer.current = setTimeout(flushDraftSave, 1000);
    return () => clearTimeout(saveDraftTimer.current);
  }, [
    fieldValues,
    font,
    textColorOverrides,
    template,
    isLoggedIn,
    editorMode,
    blockOverrides,
    blockFormatOverrides,
    // A spelling choice is a customisation like any other: without it here,
    // picking one and refreshing lost it, because nothing else had changed.
    translitChoices,
    flushDraftSave,
  ]);

  // ── funnel ────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (template && !isPreviewOnly) track("template_open", { templateId: template.id });
  }, [template, isPreviewOnly]);

  /* "Started typing" and "filled everything in" — the second is the signal the
     dashboard turns into "ready to buy but didn't": every tag the design asks
     for has a value. */
  useEffect(() => {
    if (!template || isPreviewOnly) return;
    const filled = Object.entries(fieldValues).filter(([, v]) => v.trim());
    if (filled.length > 0) track("edit_started", { templateId: template.id });
    const required = extractTags(template);
    if (required.length > 0 && required.every((t) => (fieldValues[t] ?? "").trim())) {
      track("fields_complete", { templateId: template.id, value: required.length });
    }
  }, [fieldValues, template, isPreviewOnly]);

  useEffect(() => {
    if (template && musicFile) track("music_added", { templateId: template.id });
  }, [musicFile, template]);


  // ── transliteration ───────────────────────────────────────────────────────
  const tags = useMemo(() => (template ? extractTags(template) : []), [template]);

  const buildFromCandidates = useCallback(
    (candidates: WordCandidates[], indices: number[]): string =>
      candidates
        .map((wc, i) => wc.candidates[indices[i] ?? 0] ?? wc.candidates[0] ?? wc.word)
        .join(" "),
    [],
  );

  const handleCandidateSelect = useCallback(
    (tag: string, wordIdx: number, candidateIdx: number) => {
      setSelectedCandidateIndices((prev) => {
        const tagIndices = [...(prev[tag] ?? [])];
        tagIndices[wordIdx] = candidateIdx;
        const candidates = transliterationCandidates[tag];
        if (candidates) {
          const rebuilt = buildFromCandidates(candidates, tagIndices);
          const current = useEditorStore.getState().transliteratedValues;
          setTransliteratedValues({ ...current, [tag]: rebuilt });
          const word = candidates[wordIdx];
          const chosen = word?.candidates[candidateIdx];
          if (word && chosen) {
            setTranslitChoices({
              ...useEditorStore.getState().translitChoices,
              [word.word]: chosen,
            });
          }
        }
        return { ...prev, [tag]: tagIndices };
      });
    },
    [transliterationCandidates, buildFromCandidates, setTransliteratedValues],
  );

  /* Picking a spelling for a word inside a whole-line override.
     The tag path below does the same thing keyed by tag; this one is keyed by
     block, because in advanced mode the customer owns the entire line and the
     words they may want to re-spell include the designer's own. Without it the
     alternatives only ever covered the tag — so "tanu {weds} manu" offered
     choices for "weds" and nothing for the two names. */
  const handleBlockCandidateSelect = useCallback(
    (blockId: string, wordIdx: number, candidateIdx: number) => {
      setSelectedBlockCandidateIndices((prev) => {
        const idx = [...(prev[blockId] ?? [])];
        idx[wordIdx] = candidateIdx;
        const words = blockTransliterationCandidates[blockId];
        if (words) {
          const rebuilt = buildFromCandidates(words, idx);
          setTransliteratedBlockOverrides({
            ...useEditorStore.getState().transliteratedBlockOverrides,
            [blockId]: rebuilt,
          });
          const word = words[wordIdx];
          const chosen = word?.candidates[candidateIdx];
          if (word && chosen) {
            setTranslitChoices({
              ...useEditorStore.getState().translitChoices,
              [word.word]: chosen,
            });
          }
        }
        return { ...prev, [blockId]: idx };
      });
    },
    [blockTransliterationCandidates, buildFromCandidates, setTransliteratedBlockOverrides, setTranslitChoices],
  );

  // Admin-chosen spellings, merged across every block: {latin_word: chosen}.
  const adminTranslitOverrides = useMemo(() => {
    const merged: Record<string, string> = {};
    for (const block of template?.text_blocks ?? []) {
      if (block.transliteration_overrides) Object.assign(merged, block.transliteration_overrides);
    }
    return merged;
  }, [template]);

  const doTransliterate = useCallback(
    (values: Record<string, string>, language: string) => {
      if (language === "english" || !language) {
        setTransliteratedValues({});
        setTransliterationCandidates({});
        setSelectedCandidateIndices({});
        return;
      }
      const nonEmpty: Record<string, string> = {};
      for (const [k, v] of Object.entries(values)) if (v.trim()) nonEmpty[k] = v;
      if (Object.keys(nonEmpty).length === 0) {
        setTransliteratedValues({});
        setTransliterationCandidates({});
        setSelectedCandidateIndices({});
        return;
      }
      transliterateBatchCandidates(nonEmpty, language)
        .then((result) => {
          setTransliterationCandidates(result);
          const transliterated: Record<string, string> = {};
          const indices: Record<string, number[]> = {};
          for (const [key, words] of Object.entries(result)) {
            const wordIndices: number[] = [];
            transliterated[key] = words
              .map((wc, i) => {
                // The customer's own pick wins over everything: it is the one
                // choice they made by hand, and losing it on a reload was the
                // whole bug. Matched on the Latin word rather than on a saved
                // position, because this candidate list is freshly fetched and
                // its order is not guaranteed to be the same as last time.
                const ownChoice = useEditorStore.getState().translitChoices[wc.word];
                if (ownChoice) {
                  const idx = wc.candidates.indexOf(ownChoice);
                  if (idx >= 0) {
                    wordIndices[i] = idx;
                    return ownChoice;
                  }
                }
                // Then an admin-picked spelling for this word.
                const adminChoice = adminTranslitOverrides[wc.word];
                if (adminChoice) {
                  const idx = wc.candidates.indexOf(adminChoice);
                  if (idx >= 0) {
                    wordIndices[i] = idx;
                    return adminChoice;
                  }
                }
                wordIndices[i] = 0;
                return wc.candidates[0] ?? wc.word;
              })
              .join(" ");
            indices[key] = wordIndices;
          }
          setTransliteratedValues(transliterated);
          setSelectedCandidateIndices((prev) => {
            const next = { ...prev };
            for (const [key, idx] of Object.entries(indices)) {
              if (!next[key] || next[key].length === 0) next[key] = idx;
            }
            return next;
          });
        })
        .catch((err) => console.error("Transliteration failed:", err));
    },
    [setTransliteratedValues, adminTranslitOverrides],
  );

  // Effective script: override font > template default font > any block font.
  const effectiveLanguage = useMemo(() => {
    if (font && font.language !== "english") return font.language;
    if (template?.default_font_id) {
      const defFont = fonts.find((f) => f.id === template.default_font_id);
      if (defFont && defFont.language !== "english") return defFont.language;
    }
    for (const block of template?.text_blocks ?? []) {
      if (block.font_id) {
        const blockFont = fonts.find((f) => f.id === block.font_id);
        if (blockFont && blockFont.language !== "english") return blockFont.language;
      }
    }
    return "english";
  }, [font, template, fonts]);

  const isRegionalFont = effectiveLanguage !== "english";

  // Unfilled tags render as their own name, so those defaults get converted
  // too — otherwise an untouched field shows Latin text in a Devanagari film.
  const placeholderMap = useMemo(() => {
    if (!template) return {};
    const map: Record<string, string> = {};
    for (const tag of extractTags(template)) map[tag] = tag;
    return map;
  }, [template]);

  useEffect(() => {
    if (effectiveLanguage === "english") {
      setTransliteratedValues({});
      return;
    }
    clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => {
      const merged = { ...placeholderMap };
      for (const [k, v] of Object.entries(fieldValues)) if (v) merged[k] = v;
      doTransliterate(merged, effectiveLanguage);
    }, 400);
    return () => clearTimeout(debounceTimer.current);
  }, [fieldValues, effectiveLanguage, doTransliterate, placeholderMap, setTransliteratedValues]);

  useEffect(() => {
    if (editorMode !== "advanced" || effectiveLanguage === "english") {
      setTransliteratedBlockOverrides({});
      setBlockTransliterationCandidates({});
      setSelectedBlockCandidateIndices({});
      return;
    }
    clearTimeout(blockOverrideDebounceTimer.current);
    blockOverrideDebounceTimer.current = setTimeout(() => {
      const nonEmpty: Record<string, string> = {};
      for (const [k, v] of Object.entries(blockOverrides)) if (v.trim()) nonEmpty[k] = v;
      if (Object.keys(nonEmpty).length === 0) {
        setTransliteratedBlockOverrides({});
        setBlockTransliterationCandidates({});
        setSelectedBlockCandidateIndices({});
        return;
      }
      transliterateBatchCandidates(nonEmpty, effectiveLanguage)
        .then((result) => {
          setBlockTransliterationCandidates(result);
          const transliterated: Record<string, string> = {};
          const indices: Record<string, number[]> = {};
          for (const [key, words] of Object.entries(result)) {
            const wordIndices: number[] = [];
            transliterated[key] = words
              .map((wc, i) => {
                // The customer's own pick wins here too, or a spelling chosen on a
                // rewritten line was lost on reload while the same pick on a tag
                // survived — see translit_choices.
                const ownChoice = useEditorStore.getState().translitChoices[wc.word];
                if (ownChoice) {
                  const oi = wc.candidates.indexOf(ownChoice);
                  if (oi >= 0) {
                    wordIndices[i] = oi;
                    return ownChoice;
                  }
                }
                const adminChoice = adminTranslitOverrides[wc.word];
                if (adminChoice) {
                  const idx = wc.candidates.indexOf(adminChoice);
                  if (idx >= 0) {
                    wordIndices[i] = idx;
                    return adminChoice;
                  }
                }
                wordIndices[i] = 0;
                return wc.candidates[0] ?? wc.word;
              })
              .join(" ");
            indices[key] = wordIndices;
          }
          setTransliteratedBlockOverrides(transliterated);
          setSelectedBlockCandidateIndices((prev) => {
            const next = { ...prev };
            for (const [key, idx] of Object.entries(indices)) {
              if (!next[key] || next[key].length === 0) next[key] = idx;
            }
            return next;
          });
        })
        .catch((err) => console.error("Block override transliteration failed:", err));
    }, 400);
    return () => clearTimeout(blockOverrideDebounceTimer.current);
  }, [
    blockOverrides,
    editorMode,
    effectiveLanguage,
    adminTranslitOverrides,
    setTransliteratedBlockOverrides,
  ]);

  const effectiveValues = useMemo(() => {
    if (Object.keys(transliteratedValues).length === 0) return fieldValues;
    const merged = { ...fieldValues };
    for (const [k, v] of Object.entries(transliteratedValues)) if (v) merged[k] = v;
    return merged;
  }, [fieldValues, transliteratedValues]);

  /* Switching between filling the blanks and rewriting every line.
     Going advanced has to seed every block with the words it currently shows,
     or the render arrives with the one line the customer touched filled in and
     the rest blank. Coming back drops those whole-line overrides and leaves
     the tag values, which is what "the design as the designer set it, with my
     names in it" means. */
  const handleModeChange = useCallback(
    (next: "express" | "advanced") => {
      if (!template || next === editorMode) return;
      if (next === "advanced") {
        const current = useEditorStore.getState().blockOverrides;
        const expanded: Record<string, string> = { ...current };
        for (const b of template.text_blocks ?? []) {
          if (!b.content) continue;
          /* Only seed a line that has never been rewritten. One that has keeps
             the customer's own words — they replaced that line deliberately, and
             re-seeding would throw it away every time they toggled.

             Seeded from what was typed, not from the conversion: effectiveValues
             holds the transliterated text, and putting that in the field breaks
             the rule that the field holds Latin while the frame shows script. */
          if (current[b.id] === undefined) expanded[b.id] = resolveBlockText(b, fieldValues);
        }
        initAdvancedMode(expanded);
      } else {
        /* Leaving advanced keeps the rewritten lines rather than discarding
           them — express simply stops rendering them (see useFilmPreview), so
           they are still there if the customer switches back. */
        exitAdvancedMode();
      }
      setSelectedBlockId(null);
    },
    [template, editorMode, fieldValues, initAdvancedMode, exitAdvancedMode, setBlockOverrides],
  );

  // ── music ─────────────────────────────────────────────────────────────────
  const videoDurationSeconds = template ? template.duration_frames / template.fps : 0;
  const musicMaxStartSeconds = musicDurationSeconds
    ? Math.max(0, musicDurationSeconds - videoDurationSeconds)
    : 0;

  const handleMusicFileSelect = (file: File) => {
    setMusicError("");

    const objectUrl = URL.createObjectURL(file);
    const probe = new Audio();
    probe.preload = "metadata";
    probe.onloadedmetadata = () => {
      const duration = probe.duration;
      if (!isFinite(duration) || duration <= 0) {
        setMusicError("Couldn't read that audio file.");
        URL.revokeObjectURL(objectUrl);
        return;
      }
      if (duration < videoDurationSeconds) {
        // Rejected outright before, which left the customer holding a song they
        // liked and no way forward. It is accepted and the shortfall is stated:
        // the picker shows the whole song selected, and the invitation simply
        // ends in silence after it runs out.
        setMusicError(
          `Heads up: this song is ${formatMmSs(duration)} and the invitation runs ${formatMmSs(videoDurationSeconds)}, so the last ${formatMmSs(videoDurationSeconds - duration)} will be silent.`,
        );
      }
      setMusic(file, objectUrl, duration);
    };
    probe.onerror = () => {
      setMusicError("Couldn't read that audio file.");
      URL.revokeObjectURL(objectUrl);
    };
    probe.src = objectUrl;
  };

  // The picker's window is exactly as wide as the invitation and cannot be
  // dragged past the end of the song, so the old clamp-and-warn is gone: there
  // is no longer an out-of-range value to report.
  const handleMusicStartChange = (seconds: number) => {
    setMusicStartSeconds(Math.max(0, Math.min(musicMaxStartSeconds, seconds)));
  };

  // ── checkout ──────────────────────────────────────────────────────────────
  const handleOrderClick = () => {
    if (template) track("checkout_opened", { templateId: template.id });
    if (!template) return;
    if (!isLoggedIn) {
      openAuthModal(() => setCheckoutOpen(true));
      return;
    }
    setCheckoutOpen(true);
  };

  // Editing an already-paid manual order: no payment, just PATCH the job.
  const handleSaveRenderEdit = async () => {
    if (!editingRender) return;
    setSubmitting(true);
    try {
      const colorOverride = Object.keys(textColorOverrides).length > 0 ? textColorOverrides : null;
      const advancedBlockOverrides =
        editorMode === "advanced"
          ? Object.keys(transliteratedBlockOverrides).length > 0
            ? { ...blockOverrides, ...transliteratedBlockOverrides }
            : blockOverrides
          : null;
      const advancedBlockFormatOverrides =
        editorMode === "advanced" && Object.keys(blockFormatOverrides).length > 0
          ? blockFormatOverrides
          : null;

      const currentTagValues: Record<string, string> = {};
      for (const tag of tags) {
        if (effectiveValues[tag] !== undefined) currentTagValues[tag] = effectiveValues[tag];
      }

      await updateRender(editingRender.id, {
        font_id: font?.id ?? null,
        field_values: currentTagValues,
        text_color_override: colorOverride,
        block_overrides: advancedBlockOverrides,
        block_format_overrides: advancedBlockFormatOverrides,
        location_url: locationUrl || null,
      });
      navigate(`/render/${editingRender.id}`);
    } catch (err: any) {
      toast.error(errorMessage(err, "Failed to save changes"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleProceedToPayment = async () => {
    if (!template) return;
    // Kicked off in parallel with order creation (not awaited yet) so loading
    // the SDK on demand doesn't add serial latency to checkout.
    const razorpayReady = loadRazorpayCheckout();

    if (!authUser?.is_admin && !authUser?.phone_number) {
      const digits = phoneNumber.replace(/\D/g, "");
      if (!/^[6-9]\d{9}$/.test(digits)) {
        setPhoneError("Enter a valid 10-digit mobile number");
        return;
      }
      setPhoneError("");
    }

    setCheckoutOpen(false);
    setSubmitting(true);
    try {
      const colorOverride =
        Object.keys(textColorOverrides).length > 0 ? textColorOverrides : undefined;
      const advancedBlockOverrides =
        editorMode === "advanced"
          ? Object.keys(transliteratedBlockOverrides).length > 0
            ? { ...blockOverrides, ...transliteratedBlockOverrides }
            : blockOverrides
          : undefined;
      const advancedBlockFormatOverrides =
        editorMode === "advanced" && Object.keys(blockFormatOverrides).length > 0
          ? blockFormatOverrides
          : undefined;

      const currentTagValues: Record<string, string> = {};
      for (const tag of tags) {
        if (effectiveValues[tag] !== undefined) currentTagValues[tag] = effectiveValues[tag];
      }

      // Music is uploaded only now, at confirm time — not when picked — so an
      // abandoned selection never leaves an orphan file in storage.
      let musicKey: string | undefined;
      if (musicFile) {
        const musicUpload = await uploadUserMusic(template.id, musicFile);
        musicKey = musicUpload.music_key;
      }

      if (authUser?.is_admin) {
        const skipRender = import.meta.env.DEV && !actuallyRender;
        const result = await adminRender(
          template.id,
          font?.id ?? null,
          currentTagValues,
          colorOverride,
          advancedBlockOverrides,
          advancedBlockFormatOverrides,
          locationUrl || undefined,
          skipRender,
          musicKey,
          musicStartSeconds,
        );
        navigate(`/render/${result.render_job_id}`);
        return;
      }

      if (template) track("payment_started", { templateId: template.id });
      const order = await createOrder(
        template.id,
        font?.id ?? null,
        currentTagValues,
        colorOverride,
        advancedBlockOverrides,
        advancedBlockFormatOverrides,
        locationUrl || undefined,
        watermarkOptIn,
        musicKey,
        musicStartSeconds,
        !authUser?.phone_number ? phoneNumber.replace(/\D/g, "") : undefined,
      );

      // The order succeeded, so the backend accepted (and saved) the phone
      // number — reflect it locally so the field never asks again, without
      // waiting on a full profile refetch.
      if (!authUser?.phone_number && phoneNumber) {
        useAuthStore.setState((s) => ({
          user: s.user
            ? { ...s.user, phone_number: `+91${phoneNumber.replace(/\D/g, "")}` }
            : s.user,
        }));
      }

      const options = {
        key: order.key_id,
        amount: order.amount,
        currency: order.currency,
        name: SITE_NAME,
        description: "Video Render",
        order_id: order.razorpay_order_id,
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            if (template) track("payment_paid", { templateId: template.id });
            const result = await verifyPayment(
              order.payment_id,
              response.razorpay_order_id,
              response.razorpay_payment_id,
              response.razorpay_signature,
            );
            navigate(`/render/${result.render_job_id}`);
          } catch (err: any) {
            toast.error(errorMessage(err, "Payment verification failed"));
          }
        },
        modal: { ondismiss: () => setSubmitting(false) },
        method: { upi: true, card: true, netbanking: true, wallet: true },
        theme: { color: "#E9A63C" },
      };

      await razorpayReady;
      const rzp = new window.Razorpay(options);
      rzp.open();
    } catch (err: any) {
      toast.error(errorMessage(err, "Failed to create payment order"));
      setSubmitting(false);
    }
  };

  // Switching films inside the strip carries the typed words across, so the
  // customer can audition the same invitation in several designs.
  const switchTemplate = (next: Template) => {
    if (!template || next.id === template.id) return;
    flushDraftSave();
    setPrefill({
      fieldValues: useEditorStore.getState().fieldValues,
      fontId: font?.id ?? null,
      textColorOverrides: null,
      editorMode: null,
      blockOverrides: null,
      blockFormatOverrides: null,
    });
    setSelectedBlockId(null);
    draftApplied.current = false;
    navigate(`/editor/${next.slug}`);
  };

  const hasLocationTag = useMemo(
    () => tags.includes("location") || tags.includes("Location"),
    [tags],
  );

  // ── SEO ───────────────────────────────────────────────────────────────────
  // These /editor/{slug} URLs are what the sitemap submits as the indexable
  // page per template, and what link-preview bots hit (Caddy routes them to
  // the backend's server-rendered card). Keep the shape identical.
  const seoName = template?.name ?? "";
  const seoTitle = seoName ? `${seoName} — Invitation Video Template` : "Invitation Video Template";
  const seoDescription =
    template?.seo_description ||
    (seoName
      ? `Personalise the ${seoName} video invitation online — type your names, date and venue straight onto the video in English, Hindi or Gujarati, then download an HD video and PDF card in minutes.`
      : SITE_DESCRIPTION);
  const seoImage =
    template?.thumbnail_key && template?.slug
      ? `${API_URL}/templates/${template.slug}/thumbnail`
      : undefined;

  useSeo({
    title: seoTitle,
    description: seoDescription,
    path: `/editor/${slug ?? ""}`,
    noIndex: isPreviewOnly,
    image: seoImage,
    imageAlt: seoName ? `${seoName} invitation video template preview` : undefined,
    jsonLd: template
      ? {
          "@context": "https://schema.org",
          "@type": "Product",
          name: seoTitle,
          description: seoDescription,
          ...(seoImage ? { image: seoImage } : {}),
          brand: { "@type": "Brand", name: SITE_NAME },
          category: "Video Invitation Template",
          ...(template.price
            ? {
                offers: {
                  "@type": "Offer",
                  price: (template.price / 100).toFixed(2),
                  priceCurrency: "INR",
                  availability: "https://schema.org/InStock",
                  url: `${SITE_URL}/editor/${template.slug}`,
                },
              }
            : {}),
        }
      : undefined,
  });

  /* Publishing the preview.
   *
   * The link has to keep up with the customer: someone sends it, carries on
   * typing, and the person who opens it should see the current invitation, not
   * a snapshot of the moment Share was tapped. So the words live in a row on
   * the server that every later edit rewrites, and the link is just its id.
   *
   * It is published on demand rather than as you type — nothing is put on a
   * public URL until the customer actually asks to share — and once published,
   * edits are pushed to that same row. */
  const publishShare = useCallback(async (): Promise<string | null> => {
    if (!template) return null;
    const payload = {
      field_values: fieldValues,
      block_overrides: editorMode === "advanced" ? blockOverrides : null,
      editor_mode: editorMode === "advanced" ? "advanced" : null,
      music_start_seconds: musicStartSeconds,
    };
    try {
      let handle = shareHandle.current ?? recallShare(template.id);
      if (handle) {
        await updateShare(handle, payload);
      } else {
        handle = await createShare({ template_id: template.id, ...payload });
        rememberShare(template.id, handle);
      }
      shareHandle.current = handle;
      // The track is a separate upload and only needs sending once per file.
      if (musicFile && sharedMusicFile.current !== musicFile) {
        await uploadShareMusic(handle, musicFile);
        sharedMusicFile.current = musicFile;
      } else if (!musicFile && sharedMusicFile.current) {
        await clearShareMusic(handle);
        sharedMusicFile.current = null;
      }
      return `${window.location.origin}/editor/${slug}?preview=1&s=${handle.id}`;
    } catch {
      return null;
    }
  }, [template, slug, fieldValues, editorMode, blockOverrides, musicStartSeconds, musicFile]);

  /* Keep an already-published link current. Debounced, and only ever after the
   * customer has shared once — before that there is nothing published to keep
   * up to date. */
  useEffect(() => {
    if (!shareHandle.current || !template) return;
    const t = setTimeout(() => {
      void publishShare();
    }, 1200);
    return () => clearTimeout(t);
  }, [fieldValues, blockOverrides, editorMode, musicStartSeconds, musicFile, template, publishShare]);

  const handleShare = useCallback(async () => {
    setSharePublishing(true);
    const url = await publishShare();
    setSharePublishing(false);
    if (!url) return null;
    setShareUrl(url);
    return url;
  }, [publishShare]);

  // Falls back to the plain template link until the first publish lands, so the
  // button always has somewhere to point.
  const previewLink = shareUrl ?? `${window.location.origin}/editor/${slug}?preview=1`;

  if (!template) {
    return (
      <div className="flex min-h-[70svh] items-center justify-center">
        <p className="inv-label animate-accent-pulse">Opening your invitation</p>
      </div>
    );
  }

  // Preview-only: the invitation and nothing else, for the person it was shared
  // with. No account, no editing — the words come from the link (see the shared
  // payload above), so what they watch is what the sender typed.
  if (isPreviewOnly) {
    return (
      <div className="mx-auto flex max-w-[1600px] flex-col items-center px-5 pb-20 pt-24 sm:px-8">
        <p className="inv-label">A preview of</p>
        <h1 className="inv-display mt-2 mb-8 text-center text-[clamp(2rem,6vw,3.5rem)] text-lumen-ink">
          {template.name}
        </h1>
        <StudioStage selectedBlockId={null} onSelectBlock={() => {}} interactive={false} />
        <button onClick={() => navigate(`/editor/${slug}`)} className="btn-aurora mt-10">
          Make this one mine
        </button>
        <p className="mt-3 text-center text-[11px] tracking-[0.01em] text-lumen-muted">
          No account needed to watch
        </p>
      </div>
    );
  }

  const fullPaise = template.price ?? 9900;
  const discountPaise = template.discount_amount_paise ?? 0;
  const finalPaise = watermarkOptIn ? Math.max(fullPaise - discountPaise, 0) : fullPaise;

  return (
    <div className="mx-auto max-w-[1400px] px-4 pb-40 pt-4 sm:px-8 sm:pt-6 lg:pb-16">
      {editRenderError && (
        <p className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {editRenderError}
        </p>
      )}

      {/* Kept deliberately short: every line here is height the film does not
          get, and the film is the interface. */}
      <header className="mb-2 text-center sm:mb-3">
        <h1 className="inv-display text-[clamp(1.35rem,5.5vw,2.1rem)]">
          {editingRender ? `Editing — ${template.name}` : template.name}
        </h1>
        <p className="mt-0.5 text-[12px] text-lumen-muted sm:mt-1 sm:text-[13px]">
          Tap the words on the video to change them
        </p>
      </header>

      {/* The film has the whole page. No side form: the only editing surface is
          the frame itself, which is why the column that used to sit here is
          gone and the canvas took the space. */}
      <StudioStage
        selectedBlockId={selectedBlockId}
        onSelectBlock={setSelectedBlockId}
        isRegionalFont={isRegionalFont}
        candidates={transliterationCandidates}
        candidateIndices={selectedCandidateIndices}
        onCandidateSelect={handleCandidateSelect}
        blockCandidates={blockTransliterationCandidates}
        blockCandidateIndices={selectedBlockCandidateIndices}
        onBlockCandidateSelect={handleBlockCandidateSelect}
        onWatchedToEnd={markWatched}
        onModeChange={handleModeChange}
        tagCount={tags.length}
      />

      {/* The two things a customer reaches for while looking at their
          invitation — swap the track, share it with family — are buttons here
          rather than tabs inside a panel. The venue link stays behind "More",
          which only exists for templates that ask for one. */}
      <div className="mx-auto mt-4 w-full max-w-3xl sm:mt-6">
        <StudioActions
          musicFile={musicFile}
          musicObjectUrl={musicObjectUrl}
          musicError={musicError}
          musicDurationSeconds={musicDurationSeconds}
          musicStartSeconds={musicStartSeconds}
          videoDurationSeconds={videoDurationSeconds}
          onMusicFileSelect={handleMusicFileSelect}
          onMusicStartChange={handleMusicStartChange}
          onClearMusic={clearMusic}
          onShare={handleShare}
          sharing={sharePublishing}
          hasMoreOptions={hasLocationTag}
          moreOpen={extrasOpen}
          onToggleMore={() => setExtrasOpen((v) => !v)}
        />

        <div className="mt-3 hidden justify-center lg:flex">
          <OrderButton
            editing={!!editingRender}
            submitting={submitting}
            finalPaise={finalPaise}
            onClick={editingRender ? handleSaveRenderEdit : handleOrderClick}
          />
        </div>

        <p className="mt-3 hidden text-center text-[11px] tracking-[0.01em] text-lumen-muted lg:block">
          {watched ? (
            <span className="text-aurora-600">✦ You've watched it through — ready when you are</span>
          ) : (
            "Play it once end to end before you order"
          )}
        </p>

        {/* Animated by grid-rows so opening it pushes the page rather than
            jumping it. */}
        <div
          className={`grid transition-[grid-template-rows] duration-300 ease-in-out ${
            extrasOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
          }`}
        >
          <div className="overflow-hidden">
            <ExtrasPanel
              hasLocationTag={hasLocationTag}
              locationUrl={locationUrl}
              onLocationUrlChange={setLocationUrl}
            />
          </div>
        </div>
      </div>

      <Filmstrip templates={others} currentId={template.id} onPick={switchTemplate} />

      {/* Pinned action on phones, where the button above is far down the page. */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-lumen-line bg-lumen-page/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2.5 backdrop-blur-xl lg:hidden">
        {/* The watch hint rides in the bar on a phone rather than taking a row
            of its own above it — that row was height the film wanted. */}
        <p className="mb-2 text-center text-[11px] tracking-[0.01em] text-lumen-muted">
          {watched ? (
            <span className="text-aurora-600">✦ Watched through — ready when you are</span>
          ) : (
            "Play it once end to end before you order"
          )}
        </p>
        <OrderButton
          editing={!!editingRender}
          submitting={submitting}
          finalPaise={finalPaise}
          onClick={editingRender ? handleSaveRenderEdit : handleOrderClick}
        />
      </div>

      {!editingRender && checkoutOpen && (
        <CheckoutSheet
          template={template}
          tags={tags}
          fieldValues={fieldValues}
          watermarkOptIn={watermarkOptIn}
          onWatermarkOptIn={setWatermarkOptIn}
          isAdmin={!!authUser?.is_admin}
          actuallyRender={actuallyRender}
          onActuallyRender={setActuallyRender}
          needsPhone={!authUser?.is_admin && !authUser?.phone_number}
          phoneNumber={phoneNumber}
          phoneError={phoneError}
          onPhoneChange={(v) => {
            setPhoneNumber(v.replace(/\D/g, "").slice(0, 10));
            setPhoneError("");
          }}
          previewLink={previewLink}
          onClose={() => setCheckoutOpen(false)}
          onProceed={handleProceedToPayment}
        />
      )}
    </div>
  );
}


function OrderButton({
  editing,
  submitting,
  finalPaise,
  onClick,
}: {
  editing: boolean;
  submitting: boolean;
  finalPaise: number;
  onClick: () => void;
}) {
  return (
    <button onClick={onClick} disabled={submitting} className="btn-aurora w-full text-center">
      {editing
        ? submitting
          ? "Saving…"
          : "Save changes"
        : submitting
          ? "Processing…"
          : `Get this invitation — ₹${(finalPaise / 100).toFixed(0)}`}
    </button>
  );
}

export function formatMmSs(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
