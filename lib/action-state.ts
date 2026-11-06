export interface ActionState {
  ok: boolean;
  message: string | null;
  /** Returned exactly once by create/rotate actions that reveal a new secret. */
  secret?: string | null;
  endpointId?: string | null;
}

export const initialActionState: ActionState = { ok: false, message: null };
