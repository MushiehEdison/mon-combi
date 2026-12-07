import { create } from 'zustand';
import type { ActiveRole } from './active-role';
type Pending = { phone: string; flow: 'signup' | 'login'; role: ActiveRole; fullName?: string; email?: string };
type State = { pending: Pending | null; set: (pending: Pending) => void; clear: () => void };
export const usePendingAuth = create<State>((set) => ({ pending: null, set: (pending) => set({ pending }), clear: () => set({ pending: null }) }));
