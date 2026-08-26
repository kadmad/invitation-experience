import RichTextEditor from "@/components/admin/RichTextEditor";
import TranslitWord, { type WordCandidates } from "@/components/common/TranslitWord";
import { blockTags, resolveBlockText } from "./blockGeometry";
import type { FormatRange, TextBlock } from "@/types";

interface Props {
  blocks: TextBlock[];
  values: Record<string, string>;
  blockOverrides: Record<string, string>;
  blockFormatOverrides: Record<string, FormatRange[]>;
  selectedBlockId: string | null;
  editorMode: "express" | "advanced";
  isRegionalFont: boolean;
  transliterationCandidates: Record<string, WordCandidates[]>;
  selectedCandidateIndices: Record<string, number[]>;
  onCandidateSelect: (tag: string, wordIdx: number, candidateIdx: number) => void;
  blockTransliterationCandidates: Record<string, WordCandidates[]>;
  selectedBlockCandidateIndices: Record<string, number[]>;
  onBlockCandidateSelect: (blockId: string, wordIdx: number, candidateIdx: number) => void;
  onSelect: (block: TextBlock) => void;
  onOverrideChange: (blockId: string, content: string, ranges: FormatRange[] | null) => void;
  onEnterFineTune: () => void;
  onExitFineTune: () => void;
}

/**
 * The film's script, line by line — a table of contents for the canvas rather
 * than a form. Tapping a line jumps the playhead to that moment and opens it
 * for editing on the frame itself; the words shown here are the words
 * currently baked into the render.
 *
 * "Fine-tune" is the old advanced mode: it swaps every line for a rich-text
 * editor over the whole line (block_overrides), which is the only way to
 * change designed text that has no {tag} in it, and the only place rich-text
 * ranges can be set. It has to seed every block at once — a render with one
 * overridden line and blanks elsewhere is the failure mode this guards.
 */
export default function LineRail({
  blocks,
  values,
  blockOverrides,
  blockFormatOverrides,
  selectedBlockId,
  editorMode,
  isRegionalFont,
  transliterationCandidates,
  selectedCandidateIndices,
  onCandidateSelect,
  blockTransliterationCandidates,
  selectedBlockCandidateIndices,
  onBlockCandidateSelect,
  onSelect,
  onOverrideChange,
  onEnterFineTune,
  onExitFineTune,
}: Props) {
  const advanced = editorMode === "advanced";

  return (
    <section className="cine-panel">
      <header className="flex items-center justify-between border-b border-cinema-hair px-4 py-3">
        <h2 className="cine-label text-cinema-bone">The script</h2>
        <button
          type="button"
          onClick={advanced ? onExitFineTune : onEnterFineTune}
          className="cine-label transition-colors hover:text-ember-300"
        >
          {advanced ? "Done fine-tuning" : "Fine-tune"}
        </button>
      </header>

      <ol className="max-h-[46svh] overflow-y-auto lg:max-h-[52svh]">
        {blocks.map((block, idx) => {
          const text = resolveBlockText(block, values, blockOverrides[block.id]);
          const tags = Array.from(new Set(blockTags(block)));
          const selected = block.id === selectedBlockId;

          return (
            <li
              key={block.id}
              className={[
                "border-b border-cinema-hair/60 px-4 py-3 transition-colors",
                selected ? "bg-ember-400/[0.07]" : "",
              ].join(" ")}
            >
              <div className="flex items-start gap-3">
                <span className="cine-label mt-1 w-6 shrink-0 tabular-nums">
                  {String(idx + 1).padStart(2, "0")}
                </span>

                <div className="min-w-0 flex-1">
                  {advanced ? (
                    <RichTextEditor
                      content={blockOverrides[block.id] ?? ""}
                      formatRanges={blockFormatOverrides[block.id] ?? null}
                      onChange={(content, ranges) => onOverrideChange(block.id, content, ranges)}
                      showLabel={false}
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => onSelect(block)}
                      className="block w-full text-left"
                    >
                      <span
                        className={[
                          "block truncate text-[15px] transition-colors",
                          selected ? "text-ember-200" : "text-cinema-bone hover:text-ember-200",
                        ].join(" ")}
                      >
                        {text.replace(/\n/g, " ") || "—"}
                      </span>
                      <span className="cine-label mt-1 block">
                        {tags.length > 0 ? tags.map((t) => t.replace(/_/g, " ")).join(" · ") : "Fixed line"}
                      </span>
                    </button>
                  )}

                  {/* Per-word spelling control for Hindi/Gujarati. Google Input
                      Tools returns several candidates per word; the customer
                      picks, and the choice feeds straight into the render. */}
                  {isRegionalFont && !advanced && (
                    <TranslitRow
                      tags={tags}
                      candidates={transliterationCandidates}
                      indices={selectedCandidateIndices}
                      onSelect={onCandidateSelect}
                    />
                  )}

                  {isRegionalFont && advanced && blockTransliterationCandidates[block.id]?.length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-1">
                      {blockTransliterationCandidates[block.id].map((wc, wordIdx) => (
                        <TranslitWord
                          key={wordIdx}
                          word={wc}
                          selectedIndex={selectedBlockCandidateIndices[block.id]?.[wordIdx] ?? 0}
                          onSelect={(i) => onBlockCandidateSelect(block.id, wordIdx, i)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </li>
          );
        })}

        {blocks.length === 0 && (
          <li className="px-4 py-8 text-center text-sm text-cinema-smoke">
            This film has no editable lines.
          </li>
        )}
      </ol>
    </section>
  );
}

/** Candidate chips for every tag used in one line. A tag can appear in more
 *  than one line; showing it under each is intentional — the customer edits
 *  wherever they happen to be looking, and the value is shared. */
function TranslitRow({
  tags,
  candidates,
  indices,
  onSelect,
}: {
  tags: string[];
  candidates: Record<string, WordCandidates[]>;
  indices: Record<string, number[]>;
  onSelect: (tag: string, wordIdx: number, candidateIdx: number) => void;
}) {
  const withCandidates = tags.filter((t) => (candidates[t]?.length ?? 0) > 0);
  if (withCandidates.length === 0) return null;

  return (
    <div className="mt-2 space-y-1.5">
      {withCandidates.map((tag) => (
        <div key={tag} className="flex flex-wrap items-center gap-1">
          {candidates[tag].map((wc, wordIdx) => (
            <TranslitWord
              key={wordIdx}
              word={wc}
              selectedIndex={indices[tag]?.[wordIdx] ?? 0}
              onSelect={(i) => onSelect(tag, wordIdx, i)}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
