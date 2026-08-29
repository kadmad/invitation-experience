import client from "./client";

export interface SharePublic {
  id: string;
  template_id: string;
  template_slug: string;
  field_values: Record<string, string>;
  block_overrides: Record<string, string> | null;
  editor_mode: string | null;
  music_url: string | null;
  music_start_seconds: number;
}

export interface ShareHandle {
  id: string;
  edit_token: string;
}

export async function createShare(body: {
  template_id: string;
  field_values: Record<string, string>;
  block_overrides?: Record<string, string> | null;
  editor_mode?: string | null;
  music_start_seconds?: number;
}): Promise<ShareHandle> {
  const { data } = await client.post<ShareHandle>("/shares/", body);
  return data;
}

export async function updateShare(
  handle: ShareHandle,
  body: {
    field_values: Record<string, string>;
    block_overrides?: Record<string, string> | null;
    editor_mode?: string | null;
    music_start_seconds?: number;
  },
): Promise<void> {
  await client.put(`/shares/${handle.id}`, body, { params: { token: handle.edit_token } });
}

export async function uploadShareMusic(handle: ShareHandle, file: File): Promise<void> {
  const form = new FormData();
  form.append("file", file);
  await client.post(`/shares/${handle.id}/music`, form, {
    params: { token: handle.edit_token },
    headers: { "Content-Type": "multipart/form-data" },
  });
}

export async function clearShareMusic(handle: ShareHandle): Promise<void> {
  await client.delete(`/shares/${handle.id}/music`, { params: { token: handle.edit_token } });
}

export async function getShare(id: string): Promise<SharePublic> {
  const { data } = await client.get<SharePublic>(`/shares/${id}`);
  return data;
}

/* The sender's browser keeps the handle so the same link keeps being updated
 * rather than a new one being minted on every share — a customer who sends a
 * link, edits, then sends again should not have two links in circulation with
 * different words on them. */
const KEY = "preview_shares";

export function rememberShare(templateId: string, handle: ShareHandle) {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) || "{}");
    all[templateId] = handle;
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Private mode or a full quota: the share still works for this session.
  }
}

export function recallShare(templateId: string): ShareHandle | null {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) || "{}");
    const h = all[templateId];
    return h && h.id && h.edit_token ? h : null;
  } catch {
    return null;
  }
}
