import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { getTemplate, listTemplates, uploadUserImage, uploadUserMusic } from "@/api/templates";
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
import LineRail from "@/components/studio/LineRail";
import ExtrasPanel from "@/components/studio/ExtrasPanel";
import { orderedBlocks, resolveBlockText } from "@/components/studio/blockGeometry";
import type { Font, RenderJob, Template } from "@/types";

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
    imageUploads,
    setImageUpload,
    seekTo,
    initAdvancedMode,
    exitAdvancedMode,
    setBlockOverride,
    setBlockFormatOverride,
    setBlockFormatOverrides,
    setTransliteratedBlockOverrides,
    watermarkPreview: watermarkOptIn,
    setWatermarkPreview: setWatermarkOptIn,
    musicFile,
    musicDurationSeconds,
    musicStartSeconds,
    setMusic,
    setMusicStartSeconds,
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
  const [musicLimitHit, setMusicLimitHit] = useState(false);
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

  const musicLimitTimer = useRef<ReturnType<typeof setTimeout>>();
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

    const hasValues = Object.values(state.fieldValues).some((v) => v.trim());
    const hasBlockOverrides =
      state.editorMode === "advanced" && Object.values(state.blockOverrides).some((v) => v.trim());
    if (!hasValues && !hasBlockOverrides) return;

    const draftData: {
      field_values: Record<string, string>;
      font_id: string | null;
      text_color_override: Record<string, string> | null;
      editor_mode?: string;
      block_overrides?: Record<string, string>;
      block_format_overrides?: Record<string, any[]>;
    } = {
      field_values: state.fieldValues,
      font_id: state.font?.id ?? null,
      text_color_override:
        Object.keys(state.textColorOverrides).length > 0 ? state.textColorOverrides : null,
    };

    if (state.editorMode === "advanced") {
      draftData.editor_mode = state.editorMode;
      draftData.block_overrides = state.blockOverrides;
      if (Object.keys(state.blockFormatOverrides).length > 0) {
        draftData.block_format_overrides = state.blockFormatOverrides;
      }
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
    ) => {
      const current = useEditorStore.getState().template;
      if (!current) return;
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

    // Words carried over from another film in the strip, or from a re-edit.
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
        );
      }
    }
  }, [template, fonts, editRenderId, isLoggedIn, applyDraftData, consumePrefill]);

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
    flushDraftSave,
  ]);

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
        }
        return { ...prev, [tag]: tagIndices };
      });
    },
    [transliterationCandidates, buildFromCandidates, setTransliteratedValues],
  );

  const handleBlockCandidateSelect = useCallback(
    (blockId: string, wordIdx: number, candidateIdx: number) => {
      setSelectedBlockCandidateIndices((prev) => {
        const indices = [...(prev[blockId] ?? [])];
        indices[wordIdx] = candidateIdx;
        const candidates = blockTransliterationCandidates[blockId];
        if (candidates) {
          const rebuilt = buildFromCandidates(candidates, indices);
          const current = useEditorStore.getState().transliteratedBlockOverrides;
          setTransliteratedBlockOverrides({ ...current, [blockId]: rebuilt });
        }
        return { ...prev, [blockId]: indices };
      });
    },
    [blockTransliterationCandidates, buildFromCandidates, setTransliteratedBlockOverrides],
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
                // An admin-picked spelling for this word wins the default.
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

  // ── music ─────────────────────────────────────────────────────────────────
  const videoDurationSeconds = template ? template.duration_frames / template.fps : 0;
  const musicMaxStartSeconds = musicDurationSeconds
    ? Math.max(0, musicDurationSeconds - videoDurationSeconds)
    : 0;

  const handleMusicFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-selecting the same file after an error
    if (!file) return;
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
        setMusicError(
          `That track is ${formatMmSs(duration)} long — needs to be at least ${formatMmSs(videoDurationSeconds)} (the film's length).`,
        );
        URL.revokeObjectURL(objectUrl);
        return;
      }
      setMusic(file, objectUrl, duration);
    };
    probe.onerror = () => {
      setMusicError("Couldn't read that audio file.");
      URL.revokeObjectURL(objectUrl);
    };
    probe.src = objectUrl;
  };

  // The slider spans the whole track, but dragging past the point where the
  // audio would run out before the film ends clamps back and flashes a note.
  const handleMusicSliderChange = (e: ChangeEvent<HTMLInputElement>) => {
    const raw = parseFloat(e.target.value);
    if (raw > musicMaxStartSeconds) {
      setMusicStartSeconds(musicMaxStartSeconds);
      setMusicLimitHit(true);
      clearTimeout(musicLimitTimer.current);
      musicLimitTimer.current = setTimeout(() => setMusicLimitHit(false), 1800);
    } else {
      setMusicStartSeconds(raw);
      setMusicLimitHit(false);
    }
  };

  // ── line editing helpers ──────────────────────────────────────────────────
  const lines = useMemo(() => orderedBlocks(template?.text_blocks ?? []), [template]);

  const enterFineTune = useCallback(() => {
    if (!template) return;
    // Always re-expand from the CURRENT values: reusing stale overrides meant a
    // value changed after a previous visit wouldn't show up on the way back in.
    const expanded: Record<string, string> = {};
    for (const block of template.text_blocks ?? []) {
      if (!block.content) continue;
      expanded[block.id] = resolveBlockText(block, effectiveValues);
    }
    initAdvancedMode(expanded);
  }, [template, effectiveValues, initAdvancedMode]);

  // ── checkout ──────────────────────────────────────────────────────────────
  const handleOrderClick = () => {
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

  const uploadableImageBlocks = useMemo(
    () => (template?.image_blocks ?? []).filter((b) => b.is_user_uploadable),
    [template],
  );

  const handleImageUpload = async (blockId: string, file: File) => {
    if (!template) return;
    try {
      const result = await uploadUserImage(template.id, blockId, file);
      setImageUpload(blockId, result.url);
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't upload that image. Please try another."));
    }
  };

  // ── SEO ───────────────────────────────────────────────────────────────────
  // These /editor/{slug} URLs are what the sitemap submits as the indexable
  // page per template, and what link-preview bots hit (Caddy routes them to
  // the backend's server-rendered card). Keep the shape identical.
  const seoName = template?.name ?? "";
  const seoTitle = seoName ? `${seoName} — Invitation Video Template` : "Invitation Video Template";
  const seoDescription =
    template?.seo_description ||
    (seoName
      ? `Personalise the ${seoName} video invitation online — type your names, date and venue straight onto the film in English, Hindi or Gujarati, then download an HD video and PDF card in minutes.`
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

  if (!template) {
    return (
      <div className="flex min-h-[70svh] items-center justify-center">
        <p className="cine-label animate-ember-pulse">Threading the reel</p>
      </div>
    );
  }

  // Shared preview link: family can watch the film without seeing the account.
  const previewLink = `${window.location.origin}/editor/${slug}?preview=1`;

  // Preview-only: the film and nothing else, for the person it was shared with.
  if (isPreviewOnly) {
    return (
      <div className="mx-auto flex max-w-[1600px] flex-col items-center px-5 pb-20 pt-24 sm:px-8">
        <p className="cine-label">A preview of</p>
        <h1 className="cine-display mt-2 mb-8 text-center text-[clamp(2rem,6vw,3.5rem)] text-cinema-bone">
          {template.name}
        </h1>
        <StudioStage selectedBlockId={null} onSelectBlock={() => {}} interactive={false} />
        <button onClick={() => navigate(`/editor/${slug}`)} className="btn-ember mt-10">
          Make this one mine
        </button>
      </div>
    );
  }

  const fullPaise = template.price ?? 9900;
  const discountPaise = template.discount_amount_paise ?? 0;
  const finalPaise = watermarkOptIn ? Math.max(fullPaise - discountPaise, 0) : fullPaise;

  return (
    <div className="mx-auto max-w-[1600px] px-4 pb-40 pt-6 sm:px-8 lg:pb-24">
      {editRenderError && (
        <p className="mb-4 border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {editRenderError}
        </p>
      )}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-10">
        {/* ── the film ── */}
        <div className="min-w-0">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="cine-label">{editingRender ? "Editing your order" : "Now editing"}</p>
              <h1 className="cine-display mt-2 text-[clamp(1.8rem,4vw,2.75rem)] text-cinema-bone">
                {template.name}
              </h1>
            </div>
            <p className="cine-label hidden sm:block">Click any words on the film to change them</p>
          </div>

          <StudioStage selectedBlockId={selectedBlockId} onSelectBlock={setSelectedBlockId} />
        </div>

        {/* ── the rail ── */}
        <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
          <LineRail
            blocks={lines}
            values={effectiveValues}
            blockOverrides={blockOverrides}
            selectedBlockId={selectedBlockId}
            isRegionalFont={isRegionalFont}
            transliterationCandidates={transliterationCandidates}
            selectedCandidateIndices={selectedCandidateIndices}
            onCandidateSelect={handleCandidateSelect}
            blockTransliterationCandidates={blockTransliterationCandidates}
            selectedBlockCandidateIndices={selectedBlockCandidateIndices}
            onBlockCandidateSelect={handleBlockCandidateSelect}
            editorMode={editorMode}
            blockFormatOverrides={blockFormatOverrides}
            onSelect={(block) => {
              setSelectedBlockId(block.id);
              seekTo(((block.start_time ?? 0) + (block.end_time ?? 0)) / 2);
            }}
            onOverrideChange={(blockId, content, ranges) => {
              setBlockOverride(blockId, content);
              // The editor reports "no formatting" as null; the store keeps an
              // array per block, so an empty one clears it.
              setBlockFormatOverride(blockId, ranges ?? []);
            }}
            onEnterFineTune={enterFineTune}
            onExitFineTune={exitAdvancedMode}
          />

          <ExtrasPanel
            hasLocationTag={hasLocationTag}
            locationUrl={locationUrl}
            onLocationUrlChange={setLocationUrl}
            imageBlocks={uploadableImageBlocks}
            imageUploads={imageUploads}
            onImageUpload={handleImageUpload}
            musicFile={musicFile}
            musicError={musicError}
            musicDurationSeconds={musicDurationSeconds}
            musicStartSeconds={musicStartSeconds}
            musicMaxStartSeconds={musicMaxStartSeconds}
            musicLimitHit={musicLimitHit}
            videoDurationSeconds={videoDurationSeconds}
            onMusicFileSelect={handleMusicFileSelect}
            onMusicSliderChange={handleMusicSliderChange}
            onClearMusic={clearMusic}
            previewLink={previewLink}
          />

          {/* Desktop action. The mobile equivalent is the pinned bar below. */}
          <div className="mt-6 hidden lg:block">
            <OrderButton
              editing={!!editingRender}
              submitting={submitting}
              finalPaise={finalPaise}
              onClick={editingRender ? handleSaveRenderEdit : handleOrderClick}
            />
          </div>
        </aside>
      </div>

      {/* ── other films ── */}
      <Filmstrip
        templates={others}
        currentId={template.id}
        onPick={switchTemplate}
      />

      {/* Pinned action on phones, where the rail is far below the fold. */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-cinema-hair bg-cinema-pit/95 p-4 backdrop-blur-xl lg:hidden">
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
    <button onClick={onClick} disabled={submitting} className="btn-ember w-full text-center">
      {editing
        ? submitting
          ? "Saving…"
          : "Save changes"
        : submitting
          ? "Processing…"
          : `Order this film — ₹${(finalPaise / 100).toFixed(0)}`}
    </button>
  );
}

export function formatMmSs(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
