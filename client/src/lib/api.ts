import type { Note, NoteInput, Tag, User, Attachment } from '../types';

async function request<T>(path: string, init: RequestInit & { silent?: boolean } = {}): Promise<T> {
  const { silent, ...fetchInit } = init;
  const headers: Record<string, string> = {
    ...(fetchInit.headers as Record<string, string> | undefined),
  };
  if (fetchInit.body && !(fetchInit.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(path, { ...fetchInit, headers, credentials: 'include' });
  if (res.status === 401) {
    if (!silent) window.location.href = '/login';
    throw new Error('Unauthorized');
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || `Request failed: ${res.status}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export const api = {
  me: () => request<User>('/api/auth/me', { silent: true }),

  logout: () => request<void>('/api/auth/logout', { method: 'POST' }),

  listNotes: (opts: { archived?: boolean; q?: string } = {}) => {
    const params = new URLSearchParams();
    if (opts.archived) params.set('archived', 'true');
    if (opts.q) params.set('q', opts.q);
    const qs = params.toString();
    return request<Note[]>(`/api/notes${qs ? `?${qs}` : ''}`);
  },

  createNote: (data: NoteInput) =>
    request<Note>('/api/notes', { method: 'POST', body: JSON.stringify(data) }),

  updateNote: (id: string, data: NoteInput) =>
    request<Note>(`/api/notes/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),

  deleteNote: (id: string) =>
    request<void>(`/api/notes/${id}`, { method: 'DELETE' }),

  listTags: () => request<Tag[]>('/api/tags'),

  uploadAttachment: (noteId: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<Attachment>(`/api/attachments/${noteId}`, {
      method: 'POST',
      body: fd,
    });
  },

  deleteAttachment: (id: string) =>
    request<void>(`/api/attachments/${id}`, { method: 'DELETE' }),
};
