import { create } from 'zustand';
import type { Group, GroupMember, GroupRequest } from '../types/database';

interface EkipState {
  groups: Group[];
  members: GroupMember[];
  requests: GroupRequest[];
  addGroup: (g: Group) => void;
  upsertGroup: (g: Group) => void;
  addRequest: (r: GroupRequest) => void;
  updateRequest: (id: string, status: GroupRequest['status']) => void;
  resetEkip: () => void;
}

export const useEkipStore = create<EkipState>((set) => ({
  groups: [],
  members: [],
  requests: [],

  addGroup: (g) =>
    set((state) => ({
      groups: [g, ...state.groups.filter((item) => item.id !== g.id)],
    })),

  upsertGroup: (g) =>
    set((state) => ({
      groups: state.groups.some((item) => item.id === g.id)
        ? state.groups.map((item) => (item.id === g.id ? g : item))
        : [g, ...state.groups],
    })),

  addRequest: (r) =>
    set((state) => ({
      requests: [r, ...state.requests],
    })),

  updateRequest: (id, status) =>
    set((state) => ({
      requests: state.requests.map((r) => (r.id === id ? { ...r, status } : r)),
    })),

  resetEkip: () => set({ groups: [], members: [], requests: [] }),
}));
