import { useEffect, useRef, useState } from "react";
import { useStore } from "zustand";
import { useParams, Link } from "react-router-dom";
import type { PlayerRef } from "@remotion/player";
import {
  getAdminTemplate,
  updateTemplate,
  updateTextBlock,
  deleteTextBlock,
  getTemplateVideoUrl,
  listAdminCategories,
  listAdminFonts,
} from "@/api/admin";
import { useAdminTemplateStore } from "@/store/adminTemplateStore";
import { createTextBlock } from "@/api/admin";
import TextBlockPanel from "@/components/admin/TextBlockPanel";
import VideoPreviewCanvas from "@/components/admin/VideoPreviewCanvas";
import TimelineFooter from "@/components/admin/TimelineFooter";
import AEImportModal from "@/components/admin/AEImportModal";
import Toggle from "@/components/common/Toggle";
import FontPicker from "@/components/editor/FontPicker";
import type { Category, Font } from "@/types";
import {
  loadAdminDraft,
  clearAdminDraft,
  cleanExpiredDrafts,
} from "@/lib/adminDraft";
import { toast, errorMessage } from "@/store/toastStore";

export default function AdminTemplateEditorPage() {
  const { id } = useParams<{ id: string }>();
  const {
    template,
    saving,
    setTemplate,
    setVideoUrl,
    setSaving,
    addBlock,
    reset,
    currentTime,
    placingText,
    setPlacingText,
    setEditingBlockId,
    selectBlock,
  } = useAdminTemplateStore();

  /* Everything set once per template, and the long tail for a selected block,
     live behind this. Closed by default and overlaid, so the frame keeps the
     full width whether it is open or not. */
  const [settingsOpen, setSettingsOpen] = useState(false);

  const playerRef = useRef<PlayerRef | null>(null);

  /* Drop a text block where the admin clicked, then open it for typing.
     The old flow was: press Add, get a block in the middle of the frame, then
     drag it where you wanted it. Placing it by clicking removes both steps,
     and the block opens in edit mode so the next thing you do is type.
     Anything written in {braces} becomes a customer-fillable tag on its own —
     the tag list is parsed from the content (extractTags), never configured. */
  const handlePlaceText = async (x: number, y: number) => {
    if (!id || !template) return;
    const start = Math.round(currentTime * 10) / 10;
    try {
      const block = await createTextBlock(id, {
        content: "New Text",
        sort_order: template.text_blocks?.length ?? 0,
        position_x: x,
        position_y: y,
        max_width: 0.8,
        font_size_ratio: 0.04,
        text_color: defaultTextColor,
        text_align: "center",
        animation_type: "none",
        animation_out: "none",
        anim_in_direction: "ltr",
        anim_out_direction: "ltr",
        anim_in_duration: 1.0,
        anim_out_duration: 1.0,
        start_time: start,
        end_time: start + 3,
      });
      addBlock(block);
      selectBlock(block.id);
      setEditingBlockId(block.id);
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't add that text block"));
    }
  };

  /* Clicking away from a block deselects it, wherever the click lands — the
     canvas already handled its own empty space, but a click on the header, the
     timeline or the page around them left the block selected with its toolbar
     still up. The toolbar is portalled to <body>, so it has to be excluded by
     element rather than by being inside the canvas. */
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      if (!t) return;
      if (t.closest("[data-block-id]") || t.closest("[data-block-toolbar]")) return;
      const store = useAdminTemplateStore.getState();
      if (store.selectedBlockId || store.selectedBlockIds.length || store.selectedImageBlockId) {
        store.selectBlock(null);
        store.selectImageBlock(null);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  // Esc leaves placing mode — the cursor is a crosshair until it does.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPlacingText(false);
        setSettingsOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [setPlacingText]);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [showAeImport, setShowAeImport] = useState(false);
  const [isPublished, setIsPublished] = useState(false);
  const [defaultTextColor, setDefaultTextColor] = useState("#FFFFFF");
  const [defaultFontId, setDefaultFontId] = useState<string | null>(null);
  const [fonts, setFonts] = useState<Font[]>([]);
  const [renderNotes, setRenderNotes] = useState("");
  const [seoDescription, setSeoDescription] = useState("");
  const [price, setPrice] = useState<number | null>(null);
  const [discountAmount, setDiscountAmount] = useState<number | null>(null);
  const [watermarkX, setWatermarkX] = useState(0.39);
  const [watermarkY, setWatermarkY] = useState(0.88);
  const [watermarkWidth, setWatermarkWidth] = useState(0.22);
  const [watermarkRotation, setWatermarkRotation] = useState(0);
  const [watermarkOpacity, setWatermarkOpacity] = useState(0.85);
  const [editingWatermark, setEditingWatermark] = useState(false);
  const [draftRecovered, setDraftRecovered] = useState(false);
  const [hasDraft, setHasDraft] = useState(false);
  const [renderPreview, setRenderPreview] = useState(false);
  const [pdfSnapshotTimestamps, setPdfSnapshotTimestamps] = useState<number[]>([]);
  const [newTimestamp, setNewTimestamp] = useState("");

  // Undo/redo reactive state
  const canUndo = useStore(useAdminTemplateStore.temporal, (s) => s.pastStates.length > 0);
  const canRedo = useStore(useAdminTemplateStore.temporal, (s) => s.futureStates.length > 0);

  useEffect(() => {
    cleanExpiredDrafts();
  }, []);

  // Seek to block midpoint when selection changes
  const prevSelectedRef = useRef<string | null>(null);
  useEffect(() => {
    const unsub = useAdminTemplateStore.subscribe((state) => {
      const blockId = state.selectedBlockId;
      if (blockId === prevSelectedRef.current) return;
      prevSelectedRef.current = blockId;
      if (!blockId || !playerRef.current) return;
      const block = state.template?.text_blocks?.find((b) => b.id === blockId);
      if (!block) return;
      const fps = state.template?.fps || 30;
      const midTime = (block.start_time + block.end_time) / 2;
      const midFrame = Math.round(midTime * fps);
      playerRef.current.seekTo(midFrame);
      state.setCurrentTime(midTime);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!id) return;

    const loadData = async () => {
      setLoading(true);
      try {
        const [tmpl, cats, fontList] = await Promise.all([
          getAdminTemplate(id),
          listAdminCategories(),
          listAdminFonts(),
        ]);
        setFonts(fontList);

        // Check for recovered draft
        const draft = loadAdminDraft(id);
        if (draft) {
          setTemplate(draft);
          setDraftRecovered(true);
          setHasDraft(true);
        } else {
          setTemplate(tmpl);
        }

        setName(tmpl.name);
        setCategoryId(tmpl.category_id);
        setIsPublished(tmpl.is_published ?? false);
        setDefaultTextColor(tmpl.default_text_color ?? "#FFFFFF");
        setDefaultFontId(tmpl.default_font_id ?? null);
        setRenderNotes(tmpl.render_notes ?? "");
        setSeoDescription(tmpl.seo_description ?? "");
        setPrice(tmpl.price ?? null);
        setDiscountAmount(tmpl.discount_amount_paise ?? null);
        setWatermarkX(tmpl.watermark_position_x ?? 0.39);
        setWatermarkY(tmpl.watermark_position_y ?? 0.88);
        setWatermarkWidth(tmpl.watermark_width ?? 0.22);
        setWatermarkRotation(tmpl.watermark_rotation ?? 0);
        setWatermarkOpacity(tmpl.watermark_opacity ?? 0.85);
        setPdfSnapshotTimestamps(tmpl.pdf_snapshot_timestamps ?? []);
        setCategories(cats);

        if (tmpl.video_key) {
          const url = await getTemplateVideoUrl(id);
          setVideoUrl(url);
        }
      } catch (err) {
        console.error("Failed to load template", err);
        toast.error(errorMessage(err, "Failed to load this template"));
      } finally {
        setLoading(false);
      }
    };

    loadData();
    return () => {
      reset();
      useAdminTemplateStore.temporal.getState().clear();
    };
  }, [id]);

  // Click outside block panel + canvas to deselect
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const target = e.target as Node;
      // Keep selection when clicking inside panel or canvas (overlays handle own selection)
      if (canvasRef.current?.contains(target)) return;
      const state = useAdminTemplateStore.getState();
      if (state.selectedBlockId || state.selectedBlockIds.length > 0) state.selectBlock(null);
      if (state.selectedImageBlockId) state.selectImageBlock(null);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  // Keyboard shortcuts: spacebar play/pause + undo/redo
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const tag = target.tagName;
      const inInput = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;

      // Ctrl/Cmd+Z = undo, Ctrl/Cmd+Shift+Z = redo
      if ((e.ctrlKey || e.metaKey) && e.key === "z") {
        if (inInput) return; // let browser handle undo in inputs
        e.preventDefault();
        if (e.shiftKey) {
          useAdminTemplateStore.temporal.getState().redo();
        } else {
          useAdminTemplateStore.temporal.getState().undo();
        }
        return;
      }

      // Ctrl/Cmd+Y = redo (Windows convention)
      if ((e.ctrlKey || e.metaKey) && e.key === "y") {
        if (inInput) return;
        e.preventDefault();
        useAdminTemplateStore.temporal.getState().redo();
        return;
      }

      // Delete/Backspace = delete selected blocks
      if (e.key === "Delete" || e.key === "Backspace") {
        if (inInput) return;
        const state = useAdminTemplateStore.getState();
        const ids = state.selectedBlockIds;
        if (ids.length === 0 || !id) return;
        e.preventDefault();
        ids.forEach(async (bid) => {
          try {
            await deleteTextBlock(id, bid);
            state.removeBlock(bid);
          } catch (err) { console.error("Failed to delete block", err); }
        });
        return;
      }

      // Spacebar play/pause
      if (e.code !== "Space") return;
      if (inInput) return;
      e.preventDefault();
      const player = playerRef.current;
      if (!player) return;
      if (player.isPlaying()) {
        player.pause();
      } else {
        useAdminTemplateStore.getState().setPreviewEndFrame(null);
        player.play();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const handleSave = async () => {
    if (!id || !template) return;
    if (isPublished && (!price || !discountAmount || discountAmount >= price)) {
      toast.error("Price and a watermark discount smaller than price are required before publishing.");
      return;
    }
    setSaving(true);
    try {
      // Save all text blocks FIRST (so preview render picks up latest data)
      const blocks = template.text_blocks ?? [];
      if (blocks.length > 0) {
        await Promise.all(
          blocks.map((block) => updateTextBlock(id, block.id, block))
        );
      }

      // Save template metadata (triggers preview re-render only when checkbox ticked)
      const updated = await updateTemplate(id, {
        name,
        category_id: categoryId,
        is_published: isPublished,
        default_text_color: defaultTextColor,
        default_font_id: defaultFontId,
        render_notes: renderNotes || null,
        seo_description: seoDescription || null,
        price,
        discount_amount_paise: discountAmount,
        watermark_position_x: watermarkX,
        watermark_position_y: watermarkY,
        watermark_width: watermarkWidth,
        watermark_rotation: watermarkRotation,
        watermark_opacity: watermarkOpacity,
        pdf_snapshot_timestamps: pdfSnapshotTimestamps.length > 0 ? pdfSnapshotTimestamps : null,
        render_preview: renderPreview,
      } as any);

      // Merge: use server metadata but keep local text_blocks (already saved above)
      setTemplate({ ...updated, text_blocks: blocks, image_blocks: template.image_blocks ?? [] });
      clearAdminDraft(id);
      setHasDraft(false);
      setDraftRecovered(false);
      setRenderPreview(false);
      toast.success("Template saved");
    } catch (err: any) {
      console.error("Failed to save template", err);
      toast.error(errorMessage(err, "Failed to save template"));
    } finally {
      setSaving(false);
    }
  };

  const handleDiscardDraft = async () => {
    if (!id) return;
    clearAdminDraft(id);
    setDraftRecovered(false);
    setHasDraft(false);
    // Reload from DB
    try {
      const tmpl = await getAdminTemplate(id);
      setTemplate(tmpl);
      useAdminTemplateStore.temporal.getState().clear();
    } catch (err) {
      console.error("Failed to reload template", err);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="card px-5 py-3.5 h-[4.5rem] border border-edge" />
        <div className="flex gap-4">
          <div className="flex-1 card h-96 border border-edge" />
          <div className="w-80 card h-96 border border-edge" />
        </div>
      </div>
    );
  }

  if (!template) {
    return <p className="text-red-500">Template not found.</p>;
  }

  return (
    <div className="flex flex-col" style={{ height: "calc(100vh - 2.5rem)" }}>
      {/* Save success toast */}

      {/* Draft recovery banner */}
      {draftRecovered && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-amber-50 border border-amber-200 text-amber-800 px-5 py-2.5 rounded-xl shadow-lg text-sm font-medium flex items-center gap-3 animate-slide-up">
          <svg className="w-4 h-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
          </svg>
          Unsaved changes recovered
          <button
            onClick={handleDiscardDraft}
            className="ml-1 text-xs font-semibold text-amber-600 hover:text-amber-800 underline"
          >
            Discard
          </button>
          <button
            onClick={() => setDraftRecovered(false)}
            className="text-amber-400 hover:text-amber-600 ml-1"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}

      {/* Top bar. Wraps instead of squeezing — with ~13 controls this was
          compressing inputs (and Save) to unusable widths on smaller screens.
          Fields wrap onto additional lines; the action group is pinned right
          via ml-auto and never shrinks, so Save is always reachable. */}
      <div
        /* Essentials only. Everything set once per template moved into the
           settings drawer, so there is nothing left here worth collapsing. */
        className="card flex-shrink-0 border border-edge overflow-visible relative z-20 px-3 py-2 flex flex-wrap items-center gap-x-3 gap-y-2"
      >
        {/* Back */}
        <Link
          to="/admin/templates"
          className="header-always text-ink-muted hover:text-ink-muted transition p-1 -ml-1"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
          </svg>
        </Link>

        <div className="w-px h-6 bg-slate-200" />

        {/* Name */}
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="header-always input-field text-sm font-medium w-40 flex-shrink-0"
          title="Template name"
        />

        {/* Actions — pinned right, never shrink. */}
        <div className="header-always flex items-center gap-3 ml-auto flex-shrink-0">
          {/* Add text: the entry point used to live in the side panel, which is
              gone. Double-clicking the frame does the same thing. */}
          <button
            onClick={() => setPlacingText(!placingText)}
            className={`text-xs px-3 py-1.5 rounded-lg font-medium transition ${
              placingText ? "bg-primary-600 text-white" : "bg-primary-50 text-primary-700 hover:bg-primary-100"
            }`}
            title="Click the frame to place text — or just double-click it"
          >
            {placingText ? "Click the frame…" : "+ Text"}
          </button>

          <button
            onClick={() => setSettingsOpen(true)}
            className="p-1.5 rounded text-ink-muted hover:text-ink hover:bg-surface-alt transition"
            title="Template settings and text block options"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M10.343 3.94c.09-.542.56-.94 1.11-.94h1.093c.55 0 1.02.398 1.11.94l.149.894c.07.424.384.764.78.93.398.164.855.142 1.205-.108l.737-.527a1.125 1.125 0 011.45.12l.773.774c.39.389.44 1.002.12 1.45l-.527.737c-.25.35-.272.806-.107 1.204.165.397.505.71.93.78l.893.15c.543.09.94.559.94 1.109v1.094c0 .55-.397 1.02-.94 1.11l-.893.149c-.425.07-.765.383-.93.78-.165.398-.143.854.107 1.204l.527.738c.32.447.269 1.06-.12 1.45l-.774.773a1.125 1.125 0 01-1.449.12l-.738-.527c-.35-.25-.806-.272-1.203-.107-.398.165-.71.505-.781.929l-.149.894c-.09.542-.56.94-1.11.94h-1.094c-.55 0-1.019-.398-1.11-.94l-.148-.894c-.071-.424-.384-.764-.78-.93-.398-.164-.855-.142-1.205.108l-.737.527a1.125 1.125 0 01-1.45-.12l-.773-.774a1.125 1.125 0 01-.12-1.45l.527-.737c.25-.35.273-.806.108-1.204-.165-.397-.505-.71-.93-.78l-.894-.15c-.542-.09-.94-.56-.94-1.109v-1.094c0-.55.398-1.02.94-1.11l.894-.149c.424-.07.765-.383.93-.78.165-.398.143-.854-.107-1.204l-.528-.738a1.125 1.125 0 01.12-1.45l.774-.773a1.125 1.125 0 011.45-.12l.737.527c.35.25.807.272 1.204.107.397-.165.71-.505.78-.929l.15-.894z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </button>
        <div className="w-px h-6 bg-edge" />

        {/* Undo/Redo */}
        <div className="flex items-center gap-0.5">
          <button
            onClick={() => useAdminTemplateStore.temporal.getState().undo()}
            disabled={!canUndo}
            className="p-1 rounded text-ink-muted hover:text-ink-muted hover:bg-surface-alt disabled:opacity-30 transition"
            title="Undo (Ctrl+Z)"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 15L3 9m0 0l6-6M3 9h12a6 6 0 010 12h-3" />
            </svg>
          </button>
          <button
            onClick={() => useAdminTemplateStore.temporal.getState().redo()}
            disabled={!canRedo}
            className="p-1 rounded text-ink-muted hover:text-ink-muted hover:bg-surface-alt disabled:opacity-30 transition"
            title="Redo (Ctrl+Shift+Z)"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 15l6-6m0 0l-6-6m6 6H9a6 6 0 000 12h3" />
            </svg>
          </button>
        </div>

        {/* Published toggle */}
        <Toggle checked={isPublished} onChange={(v) => { setIsPublished(v); }} />

        {/* Render checkbox + Save */}
        <label className="flex items-center gap-1 cursor-pointer select-none" title="Queue preview render on save">
          <input
            type="checkbox"
            checked={renderPreview}
            onChange={(e) => setRenderPreview(e.target.checked)}
            className="w-3.5 h-3.5 rounded border-slate-300 text-primary-500 focus:ring-primary-500"
          />
          <span className="text-[10px] text-ink-muted">Render</span>
        </label>
        <button
          onClick={() => setShowAeImport(true)}
          className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium text-primary-600 bg-primary-50 hover:bg-primary-100 transition"
          title="Import from After Effects (font, color, position, timing)"
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
          </svg>
          Import AE
        </button>

        <div className="relative">
          <button
            onClick={handleSave}
            disabled={saving}
            className="btn-primary text-xs px-3 py-1.5 disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save"}
          </button>
          {canUndo && (
            <span className="absolute -top-1 -right-1 w-2 h-2 bg-amber-400 rounded-full border-2 border-white" />
          )}
        </div>
        </div>
      </div>


      {/* Settings drawer.
          Everything that is set once per template, plus the long tail for the
          selected block, behind one control. It is closed by default and
          overlays rather than displaces, so the frame keeps the full width
          whether it is open or not — which was the point of removing the
          permanent panel. */}
      {settingsOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/20"
            onMouseDown={() => setSettingsOpen(false)}
          />
          <aside className="fixed right-0 top-0 bottom-0 z-50 w-[400px] max-w-[92vw] bg-surface border-l border-edge shadow-2xl flex flex-col animate-slide-left">
            <div className="flex items-center justify-between border-b border-edge px-4 py-3 flex-shrink-0">
              <h2 className="text-sm font-semibold text-ink">Settings</h2>
              <button
                onClick={() => setSettingsOpen(false)}
                className="p-1 rounded text-ink-muted hover:text-ink hover:bg-surface-alt transition"
                title="Close (Esc)"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              <section className="px-4 py-3 border-b border-edge">
                <h3 className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted mb-3">
                  This template
                </h3>
                {/* The controls that used to fill the top bar. Stacked rather
                    than wrapped, so each one has room for its label. */}
                <div className="flex flex-col gap-3 [&_.input-field]:w-full [&>*]:flex-shrink">
          {/* Category */}
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="input-field text-xs w-28"
          >
            <option value="">Category</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>

          <div className="w-px h-6 bg-slate-200" />

          {/* Default color */}
          <input
            type="color"
            value={defaultTextColor}
            onChange={(e) => {
              setDefaultTextColor(e.target.value);
              if (template) setTemplate({ ...template, default_text_color: e.target.value });
            }}
            className="w-6 h-6 rounded border border-edge cursor-pointer p-0.5"
            title="Default text color"
          />

          {/* Default font */}
          <div className="w-44">
            <FontPicker
              fonts={fonts}
              selectedId={defaultFontId}
              onSelect={(id) => {
                setDefaultFontId(id);
                if (template) setTemplate({ ...template, default_font_id: id });
              }}
              compact
            />
          </div>

          {/* Price */}
          <div className="flex items-center gap-1 flex-shrink-0">
            <span className="text-[10px] text-ink-muted">₹</span>
            <input
              type="number"
              value={price === null ? "" : price / 100}
              onChange={(e) => {
                const v = e.target.value;
                setPrice(v === "" ? null : Math.max(0, Math.round(parseFloat(v) * 100)) || 0);
              }}
              placeholder="Price"
              title="Price (required before publishing)"
              className={`input-field text-xs w-16 text-center ${price === null ? "border-red-300" : ""}`}
              min="0"
              step="1"
            />
          </div>

          {/* Watermark discount */}
          <div className="flex items-center gap-1 flex-shrink-0">
            <span className="text-[10px] text-ink-muted">−₹</span>
            <input
              type="number"
              value={discountAmount === null ? "" : discountAmount / 100}
              onChange={(e) => {
                const v = e.target.value;
                setDiscountAmount(v === "" ? null : Math.max(0, Math.round(parseFloat(v) * 100)) || 0);
              }}
              placeholder="Discount"
              title="Watermarked-render discount (required before publishing)"
              className={`input-field text-xs w-16 text-center ${discountAmount === null ? "border-red-300" : ""}`}
              min="0"
              step="1"
            />
          </div>

          {/* Watermark placement */}
          <button
            onClick={() => setEditingWatermark((v) => !v)}
            className={`text-[10px] font-medium px-2 py-1.5 rounded-lg transition flex-shrink-0 ${
              editingWatermark ? "bg-amber-100 text-amber-700" : "text-ink-muted hover:text-ink-muted hover:bg-surface-alt"
            }`}
            title="Only ONE small watermark, placed in a corner — drag/resize/rotate to place it. Keep it small: it's a discreet brand mark on the discounted render, not a full-frame overlay."
          >
            Watermark
          </button>
          {editingWatermark && (
            <>
              <label className="flex items-center gap-1.5 flex-shrink-0" title="Watermark opacity on the rendered video">
                <span className="text-[10px] text-ink-muted">Opacity</span>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={watermarkOpacity}
                  onChange={(e) => setWatermarkOpacity(parseFloat(e.target.value))}
                  className="w-20 accent-amber-500 cursor-pointer"
                />
                <span className="text-[10px] text-ink-muted tabular-nums w-7">
                  {Math.round(watermarkOpacity * 100)}%
                </span>
              </label>
              <span className="text-[10px] text-amber-600 flex-shrink-0">
                One small watermark only — place it in a corner
              </span>
            </>
          )}

          {/* Render notes */}
          <input
            type="text"
            value={renderNotes}
            onChange={(e) => setRenderNotes(e.target.value)}
            placeholder="Render notes..."
            className="input-field text-xs flex-1 min-w-[10rem]"
          />

          {/* SEO meta description for this template's public /editor/{slug}
              page. Left blank, the page falls back to a generated sentence —
              hand-written copy mentioning occasion/style/language ranks better. */}
          <input
            type="text"
            value={seoDescription}
            onChange={(e) => setSeoDescription(e.target.value)}
            placeholder="SEO description..."
            title="Meta description for this template's public page (~150-160 chars). Blank = auto-generated."
            maxLength={300}
            className="input-field text-xs flex-1 min-w-[12rem]"
          />
                </div>

                {/* PDF snapshots — another per-template setting, and it used to
                    hold a row of height on its own outside the bar. */}
                <div className="mt-4 [&>div]:!p-0 [&>div]:!border-0 [&>div]:!mt-0 [&>div]:!bg-transparent [&>div]:flex-wrap">
          <div className="card flex-shrink-0 border border-edge px-3 py-1.5 mt-1 flex items-center gap-2 flex-wrap">
            <span className="text-[10px] font-medium text-ink-muted uppercase tracking-wider flex-shrink-0">PDF Snapshots</span>
            <div className="w-px h-5 bg-slate-200" />
            {pdfSnapshotTimestamps.map((ts, idx) => (
              <span key={idx} className="inline-flex items-center gap-1 bg-primary-50 text-primary-700 text-xs font-medium px-2 py-0.5 rounded-full">
                {ts}s
                <button
                  onClick={() => setPdfSnapshotTimestamps((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-primary-400 hover:text-red-500 transition"
                >
                  <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </span>
            ))}
            <button
              onClick={() => {
                const player = playerRef.current;
                if (!player || !template) return;
                const frame = player.getCurrentFrame();
                const sec = Math.round((frame / template.fps) * 10) / 10;
                if (!pdfSnapshotTimestamps.includes(sec)) {
                  setPdfSnapshotTimestamps((prev) => [...prev, sec].sort((a, b) => a - b));
                }
              }}
              className="btn-secondary text-xs px-2 py-1 flex items-center gap-1"
              title="Add current video time as PDF page"
            >
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
              </svg>
              Capture
            </button>
            <div className="flex items-center gap-1">
              <input
                type="number"
                value={newTimestamp}
                onChange={(e) => setNewTimestamp(e.target.value)}
                placeholder="0.0"
                step="0.1"
                min="0"
                className="input-field text-xs w-16 text-center"
              />
              <button
                onClick={() => {
                  const val = parseFloat(newTimestamp);
                  if (!isNaN(val) && val >= 0) {
                    setPdfSnapshotTimestamps((prev) => [...prev, val].sort((a, b) => a - b));
                    setNewTimestamp("");
                  }
                }}
                className="btn-secondary text-xs px-2 py-1"
              >
                Add
              </button>
            </div>
            {pdfSnapshotTimestamps.length === 0 && (
              <span className="text-[10px] text-ink-muted">No timestamps — PDF generation disabled</span>
            )}
          </div>
                </div>
              </section>

              <section className="px-4 py-3">
                <h3 className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted mb-3">
                  Text blocks
                </h3>
                {/* The long tail for a block — per-tag labels, placeholders,
                    limits, timing, rich text. Everything you reach for while
                    looking at the frame is on the block itself instead. */}
                <TextBlockPanel />
              </section>
            </div>
          </aside>
        </>
      )}

      {showAeImport && id && (
        <AEImportModal
          templateId={id}
          sortOrderStart={template?.text_blocks?.length ?? 0}
          fallbackFontId={template?.default_font_id ?? null}
          onClose={() => setShowAeImport(false)}
          onImported={(blocks) => blocks.forEach((b) => addBlock(b))}
        />
      )}

      {/* Editor area */}
      <div className="flex flex-1 min-h-0 overflow-hidden mt-1 relative">
        {/* The frame now has the whole width. */}
        <div ref={canvasRef} className="flex-1 flex flex-col min-h-0">
          <VideoPreviewCanvas
            playerRef={playerRef}
            onPlaceText={handlePlaceText}
            watermarkEditing={editingWatermark}
            watermarkX={watermarkX}
            watermarkY={watermarkY}
            watermarkWidth={watermarkWidth}
            watermarkRotation={watermarkRotation}
            watermarkOpacity={watermarkOpacity}
            onWatermarkChange={(x, y, w, r) => {
              setWatermarkX(x);
              setWatermarkY(y);
              setWatermarkWidth(w);
              setWatermarkRotation(r);
            }}
          />
        </div>

        {/* The side panel is gone: the frame is the editing surface now, and a
            420px column of controls beside it was taking width the canvas
            wanted. Everything for a selected block is on the block
            (BlockToolbar); template-wide settings are in the bar above, which
            collapses. TextBlockPanel.tsx is kept in the tree unrendered — the
            long tail it holds (per-tag labels, placeholders, limits, timing)
            still needs a home and will come back as a drawer. */}
      </div>

      {/* Full-width timeline footer */}
      <div className="mt-1">
        <TimelineFooter
          playerRef={playerRef}
          pdfSnapshotTimestamps={pdfSnapshotTimestamps}
          onPdfSnapshotTimestampsChange={setPdfSnapshotTimestamps}
        />
      </div>
    </div>
  );
}
