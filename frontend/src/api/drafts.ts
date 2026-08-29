import client from "./client";

interface DraftData {
  field_values: Record<string, string>;
  font_id: string | null;
  text_color_override: Record<string, string> | null;
  editor_mode?: string;
  block_overrides?: Record<string, string>;
  block_format_overrides?: Record<string, any[]>;
  /** {latin_word: chosen_script} — the customer's own pick from the
   *  transliteration alternatives. Stored as the chosen word rather than its
   *  index, because the candidate list is regenerated on each visit and its
   *  order is not guaranteed. */
  translit_choices?: Record<string, string> | null;
}

export interface DraftListItem {
  template_id: string;
  template_name: string;
  template_slug: string;
  field_values: Record<string, string>;
  font_id: string | null;
  text_color_override: Record<string, string> | null;
  editor_mode?: string | null;
  block_overrides?: Record<string, string> | null;
  block_format_overrides?: Record<string, any[]> | null;
  updated_at: string;
}

export async function listDrafts(): Promise<DraftListItem[]> {
  const { data } = await client.get<DraftListItem[]>("/drafts/");
  return data;
}

export async function getDraft(templateId: string): Promise<DraftData | null> {
  try {
    const { data } = await client.get<DraftData | null>(`/drafts/${templateId}`);
    return data;
  } catch {
    return null;
  }
}

export async function saveDraft(templateId: string, draft: DraftData): Promise<void> {
  await client.put(`/drafts/${templateId}`, draft);
}

export async function deleteDraft(templateId: string): Promise<void> {
  await client.delete(`/drafts/${templateId}`);
}

// localStorage fallback for guest users
const DRAFT_KEY = "guest_drafts";

function getGuestDrafts(): Record<string, DraftData> {
  try {
    return JSON.parse(localStorage.getItem(DRAFT_KEY) || "{}");
  } catch {
    return {};
  }
}

export function getGuestDraft(templateId: string): DraftData | null {
  return getGuestDrafts()[templateId] || null;
}

/** Where a signed-out customer's work lives — which, before anyone signs up, is
 *  everywhere it lives. A write that throws (private browsing, a full quota)
 *  must not take the studio down with it: losing the draft is bad, losing the
 *  page mid-edit is worse. */
export function saveGuestDraft(templateId: string, draft: DraftData): void {
  try {
    const all = getGuestDrafts();
    all[templateId] = draft;
    localStorage.setItem(DRAFT_KEY, JSON.stringify(all));
  } catch {
    /* nothing useful to do — the next save will try again */
  }
}

export function deleteGuestDraft(templateId: string): void {
  const all = getGuestDrafts();
  delete all[templateId];
  localStorage.setItem(DRAFT_KEY, JSON.stringify(all));
}
